# Video CLI — Ship Pipeline

A deterministic, sequential video editing pipeline with 6 house styles, automatic variant generation, and a real-time web dashboard. Built for short-form content creators who want repeatable, measurable output every run.

![Dashboard](https://img.shields.io/badge/dashboard-React-6366f1) ![Pipeline](https://img.shields.io/badge/pipeline-PowerShell-blue) ![AI](https://img.shields.io/badge/transcription-Whisper-green)

## What It Does

One command (or one click in the dashboard) takes raw video footage through a 9-step pipeline:

**Ingest → Transcribe → Plan → Assembly Cut → Captions → SFX/Music → Variants → Postmortem → Package**

You get:
- Normalized vertical video (1080x1920)
- AI-powered transcription (faster-whisper)
- Auto-generated hooks, beat maps, and CTAs
- Silence-cut assembly with optional speed ramp
- Burned-in captions
- Background music mixing
- Hook × CTA variant combinations
- Risk checklist + next content ideas
- Ready-to-post metadata (titles, captions, hashtags)

## 6 House Styles

| ID | Name | Category | Length | Key Feature |
|----|------|----------|--------|-------------|
| A1 | Proof-in-1.2s Utility Smashcut | lifehack | 18–32s | Kinetic captions, fast proof |
| A2 | Mythbreaker X/Check | lifehack | 20–40s | Wrong/right overlays |
| A3 | Silent-Watcher Blueprint | lifehack | 25–45s | Text cards, no silence cut |
| B1 | Deadpan Overcommit Cinema | spoof | 12–25s | Bass hit hooks, deadpan |
| B2 | Speedrun Chaos Template | spoof | 10–20s | 1.25x speed, chaotic captions |
| B3 | Comment Section Theater | spoof | 25–45s | Persona overlays |

## Quick Start

### Prerequisites (Windows PowerShell)

```powershell
winget install Gyan.FFmpeg
winget install Python.Python.3.12
winget install OpenJS.NodeJS.LTS
```

Restart PowerShell, then confirm:

```powershell
ffmpeg -version
python --version
node --version
```

### Setup

```powershell
# Clone the repo
git clone https://github.com/YOUR_USERNAME/video-cli.git
cd video-cli

# Install Node dependencies (for the web dashboard)
npm install

# Create Python venv and install tools
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install faster-whisper auto-editor pyyaml numpy
```

### Run the Dashboard

```powershell
npm start
```

Open **http://localhost:3333** — select a style, enter your video path, name your project, and click **Ship It**.

### Run via Command Line

```powershell
.\ship.ps1 -Style A1 -Input .\raw\hack01.mp4 -Project lifehack_001
```

### Output

```
projects/<Project>/
  ingest/work.mp4 + transcript.*
  plans/edit_plan.md + hooks.json + beat_map.json
  cuts/assembly.mp4
  exports/final_v1.mp4 + final_v1.srt
  variants/final_v2.mp4 ...
  postmortem.json
  package/titles.txt + captions.txt + hashtags.txt
```

## Project Structure

```
video-cli/
  server/index.js          # Express + WebSocket backend
  client/index.html         # React dashboard (single-file SPA)
  ship.ps1                  # Pipeline entrypoint
  styles/*.yaml             # 6 house style profiles
  tools/                    # Python scripts
    transcribe.py            # faster-whisper → SRT + TXT
    plan.py                  # hooks → beat map → CTAs
    render_captions.py       # ffmpeg subtitle burn-in
    postmortem.py            # risk checklist + ideas
  assets/sfx/               # Sound effects
  assets/music/             # Background music beds
  assets/overlays/          # Image overlays
  raw/                      # Your input videos
  projects/                 # Auto-created per run
```

## Integration with Editors

- **DaVinci Resolve Free**: Import `exports/final_v1.mp4`, convert SRT → Text+ for styling
- **Kdenlive**: Rearrange `cuts/assembly.mp4` if needed, re-export through pipeline
- **OpenShot**: Meme overlay heavy spoofs, then back to pipeline for packaging

## License

MIT
