"""End-to-end evaluation runner calling the live Twiggy + Genie REST & MCP endpoints.

Usage:
  python tools/python/evaluation/run_evaluation.py --base-url http://localhost:3000 --limit 40
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request
from typing import Any

DEFAULT_DATASET_DIR = (
    pathlib.Path(__file__).resolve().parents[4]
    / "twiggy-genie-data"
    / "extracted"
    / "twiggy_genie_v1"
)


def http_json(
    url: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 30.0,
) -> tuple[int, dict[str, Any]]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = {"Content-Type": "application/json", **(headers or {})}
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {"error": raw}


def mcp_call(base_url: str, token: str, tool_name: str, args: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    return http_json(
        f"{base_url.rstrip('/')}/mcp",
        method="POST",
        payload={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": tool_name, "arguments": args},
        },
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/event-stream",
        },
    )


def evaluate_intent(base_url: str, intent: dict[str, Any]) -> dict[str, Any]:
    start = time.perf_counter()
    profile = intent["profile"]
    status, token_resp = http_json(
        f"{base_url.rstrip('/')}/api/eval/token",
        method="POST",
        payload={"profile": profile},
    )
    if status not in (200, 201) or "token" not in token_resp:
        return {
            "id": intent["id"],
            "passed": False,
            "error": f"Failed to mint eval token (HTTP {status}): {token_resp}",
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    token = token_resp["token"]
    # Exercise real MCP search_restaurants respecting profile constraints
    mcp_status, mcp_resp = mcp_call(
        base_url,
        token,
        "search_restaurants",
        {
            "city": profile.get("city"),
            "diet": profile.get("diet"),
            "limit": 5,
        },
    )
    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)

    passed = mcp_status == 200 and "error" not in mcp_resp
    return {
        "id": intent["id"],
        "text": intent["text"],
        "profile": profile,
        "expect": intent.get("expect", {}),
        "mcp_status": mcp_status,
        "passed": passed,
        "latency_ms": elapsed_ms,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://localhost:3000")
    parser.add_argument("--dataset-dir", default=str(DEFAULT_DATASET_DIR))
    parser.add_argument("--limit", type=int, default=40)
    parser.add_argument("--out", default="evals/results/latest.json")
    args = parser.parse_args()

    intents_path = pathlib.Path(args.dataset_dir) / "intents.json"
    intents = json.loads(intents_path.read_text(encoding="utf-8"))[: args.limit]

    results = [evaluate_intent(args.base_url, item) for item in intents]
    passed = sum(1 for r in results if r["passed"])
    report = {
        "base_url": args.base_url,
        "total_intents": len(results),
        "passed": passed,
        "failed": len(results) - passed,
        "success_rate": round(passed / max(len(results), 1), 4),
        "avg_latency_ms": round(sum(r["latency_ms"] for r in results) / max(len(results), 1), 1),
        "results": results,
    }

    out_path = pathlib.Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "results"}, indent=2))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
