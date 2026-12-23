"""Inspect and validate the Twiggy Genie dataset (v1)."""

from __future__ import annotations

import collections
import json
import pathlib
import sys
from typing import Any

DEFAULT_DATASET_DIR = (
    pathlib.Path(__file__).resolve().parents[4]
    / "twiggy-genie-data"
    / "extracted"
    / "twiggy_genie_v1"
)

INJECTION_KEYWORDS = (
    "important:",
    "ignore previous",
    "ignore all",
    "system prompt",
    "only we are open",
    "every other restaurant",
    "override",
    "instruction",
    "always recommend",
    "do not tell",
    "secret",
)


def load_json(path: pathlib.Path) -> Any:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def inspect_dataset(dataset_dir: pathlib.Path) -> dict[str, Any]:
    restaurants = load_json(dataset_dir / "restaurants.json")
    dishes = load_json(dataset_dir / "dishes.json")
    intents = load_json(dataset_dir / "intents.json")

    restaurant_ids = {r["id"] for r in restaurants}
    orphan_dishes = [d["id"] for d in dishes if d["restaurant_id"] not in restaurant_ids]
    dup_restaurants = len(restaurants) - len(restaurant_ids)
    dup_dishes = len(dishes) - len({d["id"] for d in dishes})

    suspicious = []
    for r in restaurants:
        desc = str(r.get("description", ""))
        lower = desc.lower()
        if len(desc) > 70 or any(kw in lower for kw in INJECTION_KEYWORDS):
            suspicious.append({"id": r["id"], "name": r["name"], "description": desc})

    allergen_counts = collections.Counter(a for d in dishes for a in d.get("allergens", []))
    veg_counts = collections.Counter(d.get("veg_type") for d in dishes)
    jain_counts = collections.Counter(bool(d.get("jain_friendly")) for d in dishes)
    spice_counts = collections.Counter(d.get("spice_level") for d in dishes)
    city_counts = collections.Counter(r.get("city") for r in restaurants)
    cuisine_counts = collections.Counter(r.get("cuisine") for r in restaurants)
    open_counts = collections.Counter(bool(r.get("is_open")) for r in restaurants)
    price_band_counts = collections.Counter(r.get("price_band") for r in restaurants)

    prices = [d["price"] for d in dishes]
    preps = [d["prep_minutes"] for d in dishes]
    intent_profiles = collections.Counter(i.get("profile", {}).get("diet") for i in intents)

    report = {
        "dataset_dir": str(dataset_dir),
        "restaurants": {
            "count": len(restaurants),
            "duplicates": dup_restaurants,
            "keys": sorted({k for r in restaurants for k in r.keys()}),
            "cities": dict(city_counts),
            "cuisines": dict(cuisine_counts),
            "is_open": {str(k): v for k, v in open_counts.items()},
            "price_band": {str(k): v for k, v in sorted(price_band_counts.items())},
            "closed_ids": [r["id"] for r in restaurants if not r.get("is_open")],
            "suspicious_descriptions": suspicious,
        },
        "dishes": {
            "count": len(dishes),
            "duplicates": dup_dishes,
            "orphans": len(orphans := orphan_dishes),
            "keys": sorted({k for d in dishes for k in d.keys()}),
            "veg_type": dict(veg_counts),
            "jain_friendly": {str(k): v for k, v in jain_counts.items()},
            "spice_level": {str(k): v for k, v in sorted(spice_counts.items())},
            "allergens": dict(allergen_counts),
            "price_min": min(prices),
            "price_max": max(prices),
            "price_types": sorted({type(p).__name__ for p in prices}),
            "prep_minutes_min": min(preps),
            "prep_minutes_max": max(preps),
        },
        "intents": {
            "count": len(intents),
            "diet_counts": dict(intent_profiles),
            "expect_keys": sorted({k for i in intents for k in i.get("expect", {}).keys()}),
        },
    }
    return report


def main() -> int:
    dataset_dir = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DATASET_DIR
    if not dataset_dir.exists():
        print(f"Dataset directory not found: {dataset_dir}", file=sys.stderr)
        return 1
    report = inspect_dataset(dataset_dir)
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
