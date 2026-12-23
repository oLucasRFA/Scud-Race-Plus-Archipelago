#!/usr/bin/env python3
"""Fail CI when desktop, APWorld and release versions drift apart."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    expected = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    package = json.loads((ROOT / "client" / "package.json").read_text(encoding="utf-8"))
    lock = json.loads((ROOT / "client/package-lock.json").read_text(encoding="utf-8"))
    gradle = (ROOT / "client/android/app/build.gradle").read_text(encoding="utf-8")
    fallback = re.search(r'gradleProperty\("scudapVersion"\)\.orElse\("([^"]+)"\)', gradle)
    manifest = json.loads((ROOT / "apworld" / "scudrace" / "archipelago.json").read_text(encoding="utf-8"))
    source = (ROOT / "apworld" / "scudrace" / "__init__.py").read_text(encoding="utf-8")
    match = re.search(r'^WORLD_VERSION\s*=\s*["\']([^"\']+)["\']', source, re.M)
    world_source = match.group(1) if match else None
    versions = {
        "VERSION": expected,
        "client/package.json": package.get("version"),
        "client/package-lock.json": lock.get("version"),
        "client/package-lock.json root": lock["packages"][""].get("version"),
        "Android fallback": fallback.group(1) if fallback else None,
        "apworld/scudrace/archipelago.json": manifest.get("world_version"),
        "apworld/scudrace/__init__.py": world_source,
    }
    failures = {name: value for name, value in versions.items() if value != expected}
    for name, value in versions.items():
        print(f"{'ERROR' if value != expected else 'OK'} {name}: {value}")
    if failures:
        raise SystemExit("Release version mismatch. Update all version sources together.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
