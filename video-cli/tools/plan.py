import argparse, json, re
from pathlib import Path

DEFAULT_HOOKS = {
    "lifehack": [
        "Stop using {product} like this.",
        "This {product} trick saves you {benefit}.",
        "You're doing {product} wrong—do this instead."
    ],
    "spoof": [
        "This trend changed my life. Unfortunately.",
        "POV: you take the viral hack seriously.",
        "Trying the trend so you don't have to."
    ]
}

DEFAULT_CTAS = {
    "lifehack": ["Comment 'LINK' and I'll drop the setup.", "Follow for part 2 hacks."],
    "spoof": ["Follow for more unhinged tutorials.", "Comment what trend to ruin next."]
}

def read_yaml_min(path: Path) -> dict:
    import yaml
    return yaml.safe_load(path.read_text(encoding="utf-8"))

def guess_product(transcript: str) -> str:
    m = re.search(r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b", transcript)
    return m.group(1) if m else "this product"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--style_yaml", required=True)
    ap.add_argument("--transcript_txt", required=True)
    ap.add_argument("--outdir", required=True)
    ap.add_argument("--project", required=True)
    args = ap.parse_args()

    style = read_yaml_min(Path(args.style_yaml))
    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)

    transcript = Path(args.transcript_txt).read_text(encoding="utf-8").strip()
    product = guess_product(transcript)

    category = style.get("category", "lifehack")
    hooks = [h.format(product=product, benefit="$50", trend="trend") for h in DEFAULT_HOOKS[category]]
    ctas = DEFAULT_CTAS[category]

    sentences = [s.strip() for s in re.split(r"[.!?]\s+", transcript) if s.strip()]
    beat_min, beat_max = style.get("beat_seconds", [2, 4])
    beats = []
    for i, s in enumerate(sentences[:12]):
        beats.append({"beat": i+1, "text": s, "target_sec": min(beat_max, max(beat_min, 2))})

    plan_md = f"""# {args.project} — Edit Plan ({style['id']} {style['name']})

## Objective Lock
- Category: {category}
- Primary KPI: Completion + rewatches + shares
- Target length: {style.get('target_seconds')}

## Hook Options
{chr(10).join([f"- {h}" for h in hooks[:style.get('variants', {}).get('hooks', 2)]])}

## Beat Map (semantic)
{chr(10).join([f"- Beat {b['beat']}: {b['text']}" for b in beats])}

## CTA Options
{chr(10).join([f"- {c}" for c in ctas[:3]])}
"""

    (outdir / "edit_plan.md").write_text(plan_md, encoding="utf-8")
    (outdir / "hooks.json").write_text(json.dumps({"hooks": hooks, "ctas": ctas}, indent=2), encoding="utf-8")
    (outdir / "beat_map.json").write_text(json.dumps({"beats": beats}, indent=2), encoding="utf-8")

if __name__ == "__main__":
    main()
