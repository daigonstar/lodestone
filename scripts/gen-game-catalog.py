#!/usr/bin/env python3
"""Writes beacon/server/src/game_catalog.json: the prices of everything in the Beacon Games shop, read from the shop's own
file (beacon/app/ui/games/cosmetics.js), so the server can check purchases against the same prices. Run it after
changing a price; CI fails if the committed file is out of date (`--check`)."""
import json, re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / "beacon/app/ui/games/cosmetics.js").read_text()
out = root / "beacon/server/src/game_catalog.json"

def section(name):
    m = re.search(r"const %s = \[(.*?)\n  \];" % name, src, re.S)
    if not m:
        sys.exit(f"can't find {name} in cosmetics.js")
    items = {}
    for line in m.group(1).splitlines():
        i = re.search(r'\bid:\s*"([^"]+)"', line)
        c = re.search(r"\bcost:\s*(\d+)", line)
        if i and c:
            items[i.group(1)] = int(c.group(1))
    return items

def tiers():
    m = re.search(r"const COSTUME_TIERS = \[(.*?)\n  \];", src, re.S)
    res = {}
    for line in m.group(1).splitlines():
        i = re.search(r'\bid:\s*"([^"]+)"', line)
        c = re.search(r"\bcost:\s*(\d+)", line)
        only = re.search(r'\bonly:\s*"([^"]+)"', line)
        if i and c:
            res[i.group(1)] = {"cost": int(c.group(1)), "only": only.group(1) if only else None}
    return res

cat = {
    "heroes": section("HEROES"),
    "costume_tiers": tiers(),
    "bombs": section("BOMBS"),
    "tables": section("CARD_TABLES"),
    "backs": section("CARD_BACKS"),
    "vfx": section("VFX_PACKS"),
    "titles": section("TITLES"),
    "frames": section("FRAMES"),
    "music": section("MUSIC_DISCS"),
}
text = json.dumps(cat, indent=1, sort_keys=True) + "\n"
if "--check" in sys.argv:
    if not out.exists() or out.read_text() != text:
        sys.exit("game_catalog.json is out of date: run scripts/gen-game-catalog.py")
else:
    out.write_text(text)
    print({k: len(v) for k, v in cat.items()})
