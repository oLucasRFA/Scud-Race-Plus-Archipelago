#!/usr/bin/env python3
"""
Packs apworld/scudrace into dist/scudrace.apworld (a zip containing the "scudrace/" folder).

For OFFICIAL releases, prefer the Archipelago Launcher's "Build APWorlds"
component: it adds to archipelago.json the container version fields
("version"/"compatible_version") required for packaged .apworld files.
This script is meant for quick tests and CI. If you know the values used by
your Archipelago version, pass them with --container-version.

Usage:
    python tools/build_apworld.py
    python tools/build_apworld.py --container-version 7
"""
from __future__ import annotations

import argparse
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "apworld" / "scudrace"
OUT = ROOT / "dist" / "scudrace.apworld"
SKIP_DIRS = {"__pycache__", ".pytest_cache"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--container-version", type=int, default=None)
    args = ap.parse_args()

    OUT.parent.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((SRC / "archipelago.json").read_text(encoding="utf-8"))
    if args.container_version is not None:
        manifest["version"] = args.container_version
        manifest["compatible_version"] = args.container_version

    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(SRC.rglob("*")):
            # Skip folders, caches and compiled files.
            if path.is_dir() or any(p in SKIP_DIRS for p in path.parts) or path.suffix == ".pyc":
                continue
            arc = (Path("scudrace") / path.relative_to(SRC)).as_posix()
            if path.name == "archipelago.json":
                # Write the (possibly updated) manifest instead of the raw file.
                zf.writestr(arc, json.dumps(manifest, indent=2))
            else:
                zf.write(path, arc)
    print(f"Built: {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
