param(
  [Parameter(Mandatory=$true)][ValidateSet("A1","A2","A3","B1","B2","B3")] [string]$Style,
  [Parameter(Mandatory=$true)] [string]$Input,
  [Parameter(Mandatory=$true)] [string]$Project,
  [string]$Language = "",
  [ValidateSet("small","medium","large-v3")] [string]$WhisperModel = "small"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Ensure-Dir($p) { if (!(Test-Path $p)) { New-Item -ItemType Directory -Path $p | Out-Null } }

# --- Sequential pipeline directories
$root = Get-Location
$runDir = Join-Path $root "projects\$Project"
$ingest = Join-Path $runDir "ingest"
$plans  = Join-Path $runDir "plans"
$cuts   = Join-Path $runDir "cuts"
$caps   = Join-Path $runDir "captions"
$exports= Join-Path $runDir "exports"
$vars   = Join-Path $runDir "variants"
$logs   = Join-Path $runDir "logs"

Ensure-Dir $runDir; Ensure-Dir $ingest; Ensure-Dir $plans; Ensure-Dir $cuts; Ensure-Dir $caps; Ensure-Dir $exports; Ensure-Dir $vars; Ensure-Dir $logs

$styleYaml = (Get-ChildItem (Join-Path $root "styles") | Where-Object { $_.Name -like "$Style*" -and $_.Extension -eq ".yaml" } | Select-Object -First 1).FullName
if (-not $styleYaml) { throw "Style YAML not found for $Style" }

# --- 1) Ingest + normalize to vertical working file
$work = Join-Path $ingest "work.mp4"
Write-Host "[1] Ingest -> normalize framing"
& ffmpeg -y -i $Input `
  -vf "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2" `
  -r 30 -c:v libx264 -preset veryfast -crf 20 -c:a aac -b:a 160k $work 2> (Join-Path $logs "ffmpeg_ingest.log")

# --- 2) Transcribe
Write-Host "[2] Transcribe"
$transcribeOut = $ingest
$transcribeCmd = @(".\.venv\Scripts\python.exe","tools\transcribe.py","--input",$work,"--outdir",$transcribeOut,"--model",$WhisperModel)
if ($Language -ne "") { $transcribeCmd += @("--language",$Language) }
& $transcribeCmd[0] $transcribeCmd[1..($transcribeCmd.Count-1)] 2> (Join-Path $logs "transcribe.log")

$txt = Join-Path $ingest "transcript.txt"
$srt = Join-Path $ingest "transcript.srt"

# --- 3) Plan (objective -> hooks -> beat map)
Write-Host "[3] Plan"
& .\.venv\Scripts\python.exe tools\plan.py --style_yaml $styleYaml --transcript_txt $txt --outdir $plans --project $Project 2> (Join-Path $logs "plan.log")

# --- 4) Assembly cut (silence cutting / speed ramp) using auto-editor
Write-Host "[4] Assembly cut"
$cutOut = Join-Path $cuts "assembly.mp4"
$threshold = "0.20s"
$margin = "0.05s"
$speedFactor = ""

switch ($Style) {
  "A1" { $threshold="0.15s"; $margin="0.05s" }
  "A2" { $threshold="0.20s"; $margin="0.05s" }
  "A3" { $threshold="0.00s"; $margin="0.00s" }
  "B1" { $threshold="0.35s"; $margin="0.08s" }
  "B2" { $threshold="0.12s"; $margin="0.03s"; $speedFactor="1.25" }
  "B3" { $threshold="0.22s"; $margin="0.05s" }
}

if ($Style -eq "A3") {
  Copy-Item $work $cutOut -Force
} else {
  & .\.venv\Scripts\auto-editor.exe $work --no-open --output $cutOut --margin $margin --silent-threshold $threshold 2> (Join-Path $logs "autoeditor.log")
}

if ($speedFactor -ne "") {
  Write-Host "    Speed ramp: $speedFactor"
  $tmp = Join-Path $cuts "assembly_speed.mp4"
  & ffmpeg -y -i $cutOut -filter_complex "[0:v]setpts=PTS/$speedFactor[v];[0:a]atempo=$speedFactor[a]" -map "[v]" -map "[a]" -c:v libx264 -preset veryfast -crf 20 -c:a aac -b:a 160k $tmp 2> (Join-Path $logs "speed.log")
  Move-Item $tmp $cutOut -Force
}

# --- 5) Caption pass (burn-in) + keep separate SRT
Write-Host "[5] Captions"
$captioned = Join-Path $exports "final_v1.mp4"
& .\.venv\Scripts\python.exe tools\render_captions.py --input $cutOut --srt $srt --output $captioned --font_size 56 2> (Join-Path $logs "captions.log")
Copy-Item $srt (Join-Path $exports "final_v1.srt") -Force
Copy-Item $txt (Join-Path $exports "transcript.txt") -Force

# --- 6) SFX/Music pass (lightweight, deterministic)
Write-Host "[6] SFX/Music (light)"
$music = Join-Path $root "assets\music\bed_01.wav"
if (Test-Path $music) {
  $mixed = Join-Path $exports "final_v1_mixed.mp4"
  & ffmpeg -y -i $captioned -i $music `
    -filter_complex "[1:a]volume=0.08[m];[0:a][m]amix=inputs=2:duration=shortest[a]" `
    -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k $mixed 2> (Join-Path $logs "mix.log")
  Move-Item $mixed $captioned -Force
}

# --- 7) Variant pack (hooks/CTA)
Write-Host "[7] Variants"
$hooksJson = Join-Path $plans "hooks.json"
$hooksData = Get-Content $hooksJson | ConvertFrom-Json
$hooks = $hooksData.hooks
$ctas  = $hooksData.ctas

function Make-Variant($idx, $hookText, $ctaText) {
  $out = Join-Path $vars ("final_v" + $idx + ".mp4")
  $hookEsc = $hookText.Replace(":", "\:").Replace("'", "\'")
  $ctaEsc  = $ctaText.Replace(":", "\:").Replace("'", "\'")
  $vf = "drawtext=text='$hookEsc':x=(w-text_w)/2:y=h*0.12:fontsize=56:box=1:boxborderw=16,drawtext=text='$ctaEsc':x=(w-text_w)/2:y=h*0.86:fontsize=48:box=1:boxborderw=14:enable='between(t,0,999)'"
  & ffmpeg -y -i $captioned -vf $vf -c:a copy $out 2> (Join-Path $logs ("variant_" + $idx + ".log"))
}

$hCount = [Math]::Min(3, $hooks.Count)
$cCount = [Math]::Min(2, $ctas.Count)
$vidx = 2
for ($h=0; $h -lt $hCount; $h++) {
  for ($c=0; $c -lt $cCount; $c++) {
    if ($vidx -gt 7) { break }
    Make-Variant $vidx $hooks[$h] $ctas[$c]
    $vidx++
  }
}

# --- 8) Post-mortem
Write-Host "[8] Post-mortem"
& .\.venv\Scripts\python.exe tools\postmortem.py --plan_md (Join-Path $plans "edit_plan.md") --out (Join-Path $runDir "postmortem.json") 2> (Join-Path $logs "postmortem.log")

# --- 9) Package metadata stubs
Write-Host "[9] Package"
$metaDir = Join-Path $runDir "package"
Ensure-Dir $metaDir
"Titles:`n- " + ($hooks[0..([Math]::Min(4,$hooks.Count-1))] -join "`n- ") | Out-File (Join-Path $metaDir "titles.txt") -Encoding utf8
"Captions:`n- " + ($ctas[0..([Math]::Min(2,$ctas.Count-1))] -join "`n- ") | Out-File (Join-Path $metaDir "captions.txt") -Encoding utf8
"Hashtags:`n#lifehack #shorts #viral #tips" | Out-File (Join-Path $metaDir "hashtags.txt") -Encoding utf8

Write-Host "`nDONE:"
Write-Host "  Export: $captioned"
Write-Host "  Variants: $vars"
Write-Host "  Plan: $plans"
Write-Host "  Postmortem: $(Join-Path $runDir 'postmortem.json')"
