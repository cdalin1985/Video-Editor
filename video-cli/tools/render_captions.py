import argparse
from pathlib import Path
import subprocess

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--srt", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--font_size", type=int, default=56)
    args = ap.parse_args()

    inp = Path(args.input)
    srt = Path(args.srt)
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)

    srt_path = str(srt.resolve()).replace("\\", "/")
    vf = f"subtitles='{srt_path}':force_style='FontSize={args.font_size},Outline=2,Shadow=0,MarginV=140'"
    cmd = ["ffmpeg", "-y", "-i", str(inp), "-vf", vf, "-c:a", "copy", str(out)]
    subprocess.check_call(cmd)

if __name__ == "__main__":
    main()
