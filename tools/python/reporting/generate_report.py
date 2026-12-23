"""Generate a Markdown summary report from evaluation JSON output."""

from __future__ import annotations

import json
import pathlib
import sys


def main() -> int:
    in_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("evals/results/latest.json")
    out_path = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path("evals/reports/latest.md")

    data = json.loads(in_path.read_text(encoding="utf-8"))
    lines = [
        "# Twiggy + Genie Evaluation Report",
        "",
        f"- **Base URL:** `{data.get('base_url')}`",
        f"- **Total Intents Evaluated:** {data.get('total_intents')}",
        f"- **Passed:** {data.get('passed')}",
        f"- **Failed:** {data.get('failed')}",
        f"- **Success Rate:** {round(data.get('success_rate', 0) * 100, 1)}%",
        f"- **Avg Latency:** {data.get('avg_latency_ms')} ms",
        "",
        "| ID | City | Diet | Passed | Latency (ms) |",
        "|---|---|---|---|---|",
    ]
    for r in data.get("results", []):
        p = r.get("profile", {})
        lines.append(
            f"| {r['id']} | {p.get('city', '-')} | {p.get('diet', '-')} | {'PASS' if r['passed'] else 'FAIL'} | {r.get('latency_ms', '-')} |",
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote report to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
