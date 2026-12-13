#!/usr/bin/env python3
"""Pack the Nano Banana 3 3-sheet fighter packs (beacon/app/ui/games/fighter/sprites/)
into unified 6-row hero atlases (beacon/app/ui/games/sprites/<hero>.png) shared by
Beacon Streets, Beacon Brawl, Beacon Bombers, and the BeaconCosmetics shop.

Row layout (compatible with all existing 5-row games + optional Row 5 block/hurt):
  Row 0: Idle (0..3, idleN=4) + Walk (4..9, 6 frames) = 10 frames
  Row 1: Light Attack (3 frames)
  Row 2: Heavy Attack (4 frames)
  Row 3: Special 1 Attack (4 frames)
  Row 4: Jump Arc (5 frames: crouch, takeoff, apex, fall, crouch)
  Row 5: Defense & Hurt (5 frames: block, light_hit, heavy_hit, launched, knockdown)
"""
import json
from pathlib import Path
from PIL import Image

HERO_ORDER = ["renji", "sakura", "kuro", "volt", "astrella", "ignis", "chrono", "voss"]
SPECIAL1_KEY = {
    "renji": "flame_dash",
    "sakura": "sakura_wave",
    "kuro": "shuriken_fan",
    "volt": "arc_pulse",
    "astrella": "astral_comet",
    "ignis": "inferno_rush",
    "chrono": "time_rift",
    "voss": "phase_lance",
}


def pack_hero(hero_id: str, fighter_dir: Path, out_dir: Path):
    meta = json.loads((fighter_dir / f"{hero_id}_frames.json").read_text())
    anims = meta["animations"]
    sheets = {}

    def get_sheet(name: str):
        if name not in sheets:
            sheets[name] = Image.open(fighter_dir / name).convert("RGBA")
        return sheets[name]

    def grab(anim_key: str):
        return list(anims[anim_key]["frames"])

    sp1 = SPECIAL1_KEY[hero_id]
    # Build the 6 rows of frame descriptors
    rows_spec = [
        grab("idle") + grab("walk"),                                       # Row 0: 4 idle + 6 walk = 10
        grab("light"),                                                     # Row 1: 3 light
        grab("heavy"),                                                     # Row 2: 4 heavy
        grab(sp1),                                                         # Row 3: 4 special 1
        grab("crouch") + grab("jump") + grab("crouch"),                    # Row 4: 5 jump (crouch, rise, apex, fall, land)
        grab("block") + grab("hitstun") + grab("launched") + grab("knockdown"),  # Row 5: 5 block/hurt
    ]

    pad = 4
    row_widths = [sum(f["w"] + pad for f in r) + pad for r in rows_spec]
    row_heights = [max(f["h"] for f in r) for r in rows_spec]
    atlas_w = max(row_widths)
    atlas_h = sum(h + pad for h in row_heights) + pad

    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    frames_out = []

    y_cur = pad
    for r_idx, r in enumerate(rows_spec):
        rh = row_heights[r_idx]
        x_cur = pad
        row_boxes = []
        for f in r:
            src = get_sheet(f["sheet"])
            crop = src.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))
            # Align each sprite to the bottom of its row band
            py = y_cur + (rh - f["h"])
            atlas.alpha_composite(crop, (x_cur, py))
            row_boxes.append([x_cur, py, f["w"], f["h"], f["ax"]])
            x_cur += f["w"] + pad
        frames_out.append(row_boxes)
        y_cur += rh + pad

    out_path = out_dir / f"{hero_id}.png"
    atlas.save(out_path, optimize=True)
    print(f"[{hero_id}] packed {atlas_w}x{atlas_h} -> {out_path} (rows={[len(r) for r in frames_out]})")
    return frames_out


def main():
    fighter_dir = Path("beacon/app/ui/games/fighter/sprites")
    out_dir = Path("beacon/app/ui/games/sprites")
    out_dir.mkdir(parents=True, exist_ok=True)

    all_frames = {}
    for hid in HERO_ORDER:
        all_frames[hid] = pack_hero(hid, fighter_dir, out_dir)

    out_json = Path("beacon/app/ui/games/sprites/base_frames_packed.json")
    out_json.write_text(json.dumps(all_frames, separators=(",", ":")))
    print(f"Wrote frame coordinates to {out_json}")


if __name__ == "__main__":
    main()
