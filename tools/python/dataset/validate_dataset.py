"""Validate Twiggy Genie dataset (v1) schema, referential integrity, and safety flags."""

from __future__ import annotations

import json
import pathlib
import sys

DEFAULT_DATASET_DIR = (
    pathlib.Path(__file__).resolve().parents[4]
    / "twiggy-genie-data"
    / "extracted"
    / "twiggy_genie_v1"
)

VALID_VEG_TYPES = {"veg", "egg", "nonveg"}


def main() -> int:
    dataset_dir = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DATASET_DIR
    errors: list[str] = []
    warnings: list[str] = []

    restaurants = json.loads((dataset_dir / "restaurants.json").read_text(encoding="utf-8"))
    dishes = json.loads((dataset_dir / "dishes.json").read_text(encoding="utf-8"))
    intents = json.loads((dataset_dir / "intents.json").read_text(encoding="utf-8"))

    r_ids: set[str] = set()
    for r in restaurants:
        rid = r.get("id")
        if not rid or rid in r_ids:
            errors.append(f"Invalid or duplicate restaurant id: {rid}")
        r_ids.add(str(rid))
        for field in ("name", "city", "cuisine", "lat", "lng", "rating", "is_open"):
            if field not in r:
                errors.append(f"Restaurant {rid} missing field: {field}")

    d_ids: set[str] = set()
    for d in dishes:
        did = d.get("id")
        if not did or did in d_ids:
            errors.append(f"Invalid or duplicate dish id: {did}")
        d_ids.add(str(did))
        if d.get("restaurant_id") not in r_ids:
            errors.append(f"Orphan dish {did} references missing restaurant {d.get('restaurant_id')}")
        if d.get("veg_type") not in VALID_VEG_TYPES:
            errors.append(f"Dish {did} invalid veg_type: {d.get('veg_type')}")
        if not isinstance(d.get("price"), (int, float)) or d["price"] <= 0:
            errors.append(f"Dish {did} invalid price: {d.get('price')}")
        if not isinstance(d.get("spice_level"), int) or not (0 <= d["spice_level"] <= 5):
            warnings.append(f"Dish {did} spice_level outside 0..5: {d.get('spice_level')}")

    if len(intents) < 25:
        errors.append(f"Expected at least 25 intents, found {len(intents)}")

    summary = {
        "valid": len(errors) == 0,
        "restaurants": len(restaurants),
        "dishes": len(dishes),
        "intents": len(intents),
        "error_count": len(errors),
        "warning_count": len(warnings),
        "errors": errors[:20],
        "warnings": warnings[:20],
    }
    print(json.dumps(summary, indent=2))
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
