import argparse
from faster_whisper import WhisperModel
from pathlib import Path

def format_timestamp(seconds: float) -> str:
    ms = int((seconds - int(seconds)) * 1000)
    s = int(seconds) % 60
    m = (int(seconds) // 60) % 60
    h = int(seconds) // 3600
    return f"{h:02}:{m:02}:{s:02},{ms:03}"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--outdir", required=True)
    ap.add_argument("--model", default="small")
    ap.add_argument("--language", default=None)
    args = ap.parse_args()

    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        args.input,
        language=args.language,
        vad_filter=True,
        vad_parameters=dict(min_silence_duration_ms=350),
    )

    srt_path = outdir / "transcript.srt"
    txt_path = outdir / "transcript.txt"

    with srt_path.open("w", encoding="utf-8") as srt, txt_path.open("w", encoding="utf-8") as txt:
        i = 1
        for seg in segments:
            srt.write(f"{i}\n")
            srt.write(f"{format_timestamp(seg.start)} --> {format_timestamp(seg.end)}\n")
            line = seg.text.strip()
            srt.write(line + "\n\n")
            txt.write(line + "\n")
            i += 1

    meta_path = outdir / "transcribe_meta.txt"
    meta_path.write_text(f"language={info.language}\nprob={info.language_probability}\n", encoding="utf-8")

if __name__ == "__main__":
    main()
