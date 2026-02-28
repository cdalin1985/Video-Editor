import argparse, json
from pathlib import Path

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan_md", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    plan = Path(args.plan_md).read_text(encoding="utf-8")
    risks = [
        "Hook promise unclear in first 2s (mute test).",
        "Beats too long without a visual change (>=7s).",
        "Proof arrives after skepticism point.",
        "CTA mismatched to awareness level.",
        "Captions too dense / unreadable on small screens."
    ]
    next_ideas = [
        "Same product: '3 hidden uses' series (Part 1/2/3).",
        "Mythbreaker: 'Everyone does X—here's why it fails.'",
        "Budget test: '$5 vs $50 version' comparison.",
        "Spoof: over-serious documentary voice on absurd hack.",
        "Comment theater: act out 3 archetype comments."
    ]

    Path(args.out).write_text(
        json.dumps({"top_risks": risks, "next_ideas": next_ideas}, indent=2),
        encoding="utf-8"
    )

if __name__ == "__main__":
    main()
