#!/usr/bin/env python3
"""Pack the Nano Banana 3 3-sheet fighter packs (beacon/app/ui/games/fighter/sprites/)
into unified 10-row hero atlases (beacon/app/ui/games/sprites/<hero>.png) shared by
Beacon Streets, Beacon Brawl, Beacon Bombers, and the BeaconCosmetics shop.

Row layout (100% backwards-compatible with existing 5-row games + new Brawl/Fighter rows):
  Row 0: Idle (0..3, idleN=4) + Walk (4..9, 6 frames) = 10 frames
  Row 1: Light Attack (3 frames)
  Row 2: Heavy Attack (4 frames)
  Row 3: Special 1 Attack (4 frames)
  Row 4: Jump Arc (5 frames: crouch, takeoff, apex, fall, crouch)
  Row 5: Defense & Hurt (5 frames: block, light_hit, heavy_hit, launched, knockdown)
  Row 6: Air Attack / Air Slash (3 frames)
  Row 7: Crouching Low Sweep (4 frames)
  Row 8: Special 2 / Up-Special Anti-Air (4 frames)
  Row 9: Super Art (5 frames)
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
SPECIAL2_KEY = {
    "renji": "rising_ember",
    "sakura": "blossom_spiral",
    "kuro": "shadow_blink",
    "volt": "valkyrie_rise",
    "astrella": "celestial_pillar",
    "ignis": "volcano_fist",
    "chrono": "phase_rewind",
    "voss": "loom_spire",
}


def pack_hero(hero_id: str, fighter_dir: Path, out_dir: Path, sheet_dir: Path = None, out_name: str = None):
    meta = json.loads((fighter_dir / f"{hero_id}_frames.json").read_text())
    anims = meta["animations"]
    sheets = {}
    src_dir = sheet_dir or fighter_dir

    def get_sheet(name: str):
        if name not in sheets:
            sheets[name] = Image.open(src_dir / name).convert("RGBA")
        return sheets[name]

    def grab(anim_key: str):
        return list(anims[anim_key]["frames"])

    sp1 = SPECIAL1_KEY[hero_id]
    sp2 = SPECIAL2_KEY[hero_id]
    rows_spec = [
        grab("idle") + grab("walk"),                                       # Row 0: 4 idle + 6 walk = 10
        grab("light"),                                                     # Row 1: 3 light
        grab("heavy"),                                                     # Row 2: 4 heavy
        grab(sp1),                                                         # Row 3: 4 special 1
        grab("crouch") + grab("jump") + grab("crouch"),                    # Row 4: 5 jump
        grab("block") + grab("hitstun") + grab("launched") + grab("knockdown"),  # Row 5: 5 block/hurt
        grab("air_slash"),                                                 # Row 6: 3 air attack
        grab("sweep"),                                                     # Row 7: 4 low sweep
        grab(sp2),                                                         # Row 8: 4 up-special anti-air
        grab("super_art"),                                                 # Row 9: 5 super art
        grab("victory"),                                                   # Row 10: victory pose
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
            py = y_cur + (rh - f["h"])
            atlas.alpha_composite(crop, (x_cur, py))
            row_boxes.append([x_cur, py, f["w"], f["h"], f["ax"]])
            x_cur += f["w"] + pad
        frames_out.append(row_boxes)
        y_cur += rh + pad

    out_path = out_dir / f"{out_name or hero_id}.png"
    atlas.save(out_path, optimize=True)
    print(f"[{out_name or hero_id}] packed {atlas_w}x{atlas_h} -> {out_path} (rows={[len(r) for r in frames_out]})")
    return frames_out


SKIN_MAP = {
    "streetwear": "street",
    "beach": "beach",
    "cyber": "cyber",
    "festival": "yukata",
    "ultimate": "legend",
}
COSTUME_HEROES = ["renji", "sakura", "kuro", "volt", "astrella", "ignis", "chrono"]


def main():
    fighter_dir = Path("beacon/app/ui/games/fighter/sprites")
    skins_dir = fighter_dir / "skins"
    out_dir = Path("beacon/app/ui/games/sprites")
    out_dir.mkdir(parents=True, exist_ok=True)

    all_frames = {}
    for hid in HERO_ORDER:
        all_frames[hid] = pack_hero(hid, fighter_dir, out_dir)

    for folder, tier in SKIN_MAP.items():
        sdir = skins_dir / folder
        if not sdir.is_dir():
            continue
        for hid in COSTUME_HEROES:
            if (sdir / f"{hid}_move.png").is_file():
                pack_hero(hid, fighter_dir, out_dir, sheet_dir=sdir, out_name=f"{hid}_{tier}")

    out_json = Path("beacon/app/ui/games/sprites/base_frames_packed.json")
    out_json.write_text(json.dumps(all_frames, separators=(",", ":")))
    print(f"Wrote 10-row frame coordinates to {out_json}")


if __name__ == "__main__":
    main()
