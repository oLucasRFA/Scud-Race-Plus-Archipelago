#!/usr/bin/env python3
"""
Ensures the APWorld (Python) and the client (JavaScript) use exactly the same
item and location names, in the same order (the order defines the IDs).

Usage (from the repository root):
    python tools/check_names.py

Requires Node.js on PATH.
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PY_DATA = ROOT / "apworld" / "scudrace" / "data.py"
JS_DATA = ROOT / "client" / "src" / "overlay" / "ap-data.js"


def load_python() -> dict:
    # Load data.py directly (it has no Archipelago imports).
    spec = importlib.util.spec_from_file_location("scud_data", PY_DATA)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return {"items": mod.all_item_names(), "locations": mod.all_location_names()}


def load_js() -> dict:
    # Ask Node to require ap-data.js and print the name lists as JSON.
    script = (
        f"const d=require({json.dumps(str(JS_DATA))});"
        "process.stdout.write(JSON.stringify({items:d.allItemNames(),locations:d.allLocationNames()}));"
    )
    out = subprocess.run(["node", "-e", script], check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def compare(kind: str, py: list, js: list) -> bool:
    if py == js:
        print(f"OK    {kind}: {len(py)} identical names")
        return True
    print(f"ERROR {kind}: Python={len(py)} JS={len(js)}")
    for i, (a, b) in enumerate(zip(py, js)):
        if a != b:
            print(f"      first difference at index {i}: {a!r} != {b!r}")
            break
    print(f"      Python only: {sorted(set(py) - set(js))}")
    print(f"      JS only    : {sorted(set(js) - set(py))}")
    return False


def main() -> int:
    py, js = load_python(), load_js()
    ok = compare("items", py["items"], js["items"])
    ok &= compare("locations", py["locations"], js["locations"])
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
