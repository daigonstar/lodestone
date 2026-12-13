#!/usr/bin/env python3
"""Slice a 3-sheet (+ optional dedicated walk strip) Beacon Fighter sprite pack into
`<char>_frames.json` and per-move animated preview GIFs for QA.

Uses full-sheet connected-component clustering with fragment merging (so floating petals,
embers, and tall flame auras attach cleanly to their parent sprite without ever clipping
against row bands), then clusters sprites into 4 rows by vertical center.
"""
import argparse
import json
from collections import deque
from pathlib import Path
from PIL import Image


def extract_sheet_rows(img: Image.Image, expected_rows: int = 4, petal_gap: int = 24, alpha_thr: int = 64):
    """Extract all sprites on a sheet and group them into `expected_rows` left-to-right rows."""
    w, h = img.size
    px = img.load()
    visited = bytearray(w * h)
    boxes = []

    for y in range(h):
        off = y * w
        for x in range(w):
            if visited[off + x] or px[x, y][3] <= alpha_thr:
                continue
            q = deque([(x, y)])
            visited[off + x] = 1
            bx0 = bx1 = x
            by0 = by1 = y
            area = 0
            while q:
                cx, cy = q.popleft()
                area += 1
                if cx < bx0: bx0 = cx
                if cx > bx1: bx1 = cx
                if cy < by0: by0 = cy
                if cy > by1: by1 = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        idx = ny * w + nx
                        if not visited[idx] and px[nx, ny][3] > alpha_thr:
                            visited[idx] = 1
                            q.append((nx, ny))
            if area >= 4:
                boxes.append([bx0, by0, bx1, by1, area])

    boxes.sort(key=lambda b: b[4], reverse=True)
    # Main fighter bodies (area >= 900); smaller pieces are petals, sparks, detached staffs/orbs.
    # Keep distinct main bodies separate even if their bounding boxes overlap slightly at a corner
    # (e.g., a tall flame aura rising near a sprite in the row above).
    merged_mains = [b for b in boxes if b[4] >= 900]
    smalls = [b for b in boxes if b[4] < 900]

    # Attach floating petals/sparks/embers to their nearest main sprite
    for s in smalls:
        sx0, sy0, sx1, sy1, sa = s
        best = None
        best_d = petal_gap + 1
        for m in merged_mains:
            gx = max(0, max(sx0 - m[2], m[0] - sx1))
            gy = max(0, max(sy0 - m[3], m[1] - sy1))
            d = max(gx, gy)
            if d < best_d:
                best_d = d
                best = m
        if best is not None:
            best[0] = min(best[0], sx0)
            best[1] = min(best[1], sy0)
            best[2] = max(best[2], sx1)
            best[3] = max(best[3], sy1)
            best[4] += sa

    # Group into rows by clustering sorted y-centers using the largest (expected_rows - 1) gaps
    merged_mains.sort(key=lambda b: (b[1] + b[3]) / 2.0)
    ycs = [(b[1] + b[3]) / 2.0 for b in merged_mains]
    gaps = sorted(
        ((ycs[i + 1] - ycs[i], i) for i in range(len(ycs) - 1)),
        key=lambda t: t[0],
        reverse=True,
    )
    split_indices = sorted(idx for _, idx in gaps[: expected_rows - 1])

    rows_raw = []
    start = 0
    for si in split_indices:
        rows_raw.append(merged_mains[start : si + 1])
        start = si + 1
    rows_raw.append(merged_mains[start:])

    rows_out = []
    for row in rows_raw:
        row.sort(key=lambda b: b[0])
        sprites = []
        for bx0, by0, bx1, by1, _ in row:
            sw = bx1 - bx0 + 1
            sh = by1 - by0 + 1
            if sw > sh * 1.35:
                ax = sw // 2
            else:
                xs = [
                    xx - bx0
                    for xx in range(bx0, bx1 + 1)
                    for yy in range(by0, by0 + max(1, int(sh * 0.55)))
                    if px[xx, yy][3] > 24
                ]
                ax = sum(xs) // len(xs) if xs else sw // 2
            sprites.append({"x": bx0, "y": by0, "w": sw, "h": sh, "ax": ax, "ay": sh})
        rows_out.append(sprites)
    return rows_out


def make_preview_gif(sheets: dict, anim: dict, out_path: Path, scale: int = 3):
    frames = anim["frames"]
    if not frames:
        return
    max_l = max(f["ax"] for f in frames)
    max_r = max(f["w"] - f["ax"] for f in frames)
    max_h = max(f["h"] for f in frames)
    cw = max(160, (max(max_l, max_r) + 16) * 2)
    ch = max(160, max_h + 28)
    anchor_x = cw // 2
    ground_y = ch - 14

    gif_frames = []
    for f in frames:
        sheet = sheets[f["sheet"]]
        crop = sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))
        bg = Image.new("RGBA", (cw, ch), (24, 24, 34, 255))
        bpx = bg.load()
        for gx in range(16, cw - 16):
            bpx[gx, ground_y] = (68, 72, 98, 255)
        px_off = anchor_x - f["ax"]
        py_off = ground_y - f["ay"]
        bg.alpha_composite(crop, (px_off, py_off))
        big = bg.resize((cw * scale, ch * scale), Image.Resampling.NEAREST)
        gif_frames.append(big.convert("P", palette=Image.Palette.ADAPTIVE))

    dur = max(40, int(round(1000 / anim.get("fps", 8))))
    gif_frames[0].save(out_path, save_all=True, append_images=gif_frames[1:], duration=dur, loop=0)


CHARACTERS = {
    "renji": {
        "display": "Renji",
        "accent": "#ff8426",
        "use_walk_strip": False,
        "reverse_walk": True,
        "specials": ("flame_dash", "Special: Flame Dash", "rising_ember", "Special: Rising Ember", "super_art", "Super: Cinder-Ward"),
    },
    "sakura": {
        "display": "Sakura",
        "accent": "#f472b6",
        "use_walk_strip": False,
        "reverse_walk": True,
        "specials": ("sakura_wave", "Special: Sakura Wave", "blossom_spiral", "Special: Blossom Spiral", "super_art", "Super: Kurogane Storm"),
    },
    "kuro": {
        "display": "Kuro",
        "accent": "#f43f5e",
        "use_walk_strip": False,
        "reverse_walk": True,
        "specials": ("shuriken_fan", "Special: Shuriken Fan", "shadow_blink", "Special: Shadow Blink", "super_art", "Super: Ash-Veil Execution"),
    },
    "volt": {
        "display": "Volt",
        "accent": "#38bdf8",
        "use_walk_strip": False,
        "reverse_walk": False,
        "specials": ("arc_pulse", "Special: Arc Pulse", "valkyrie_rise", "Special: Valkyrie Rise", "super_art", "Super: Overclock Railbeam"),
    },
    "ignis": {
        "display": "Ignis",
        "accent": "#fbbf24",
        "use_walk_strip": False,
        "reverse_walk": True,
        "specials": ("inferno_rush", "Special: Inferno Rush", "volcano_fist", "Special: Volcano Fist", "super_art", "Super: Cinder Cataclysm"),
    },
    "chrono": {
        "display": "Chrono",
        "accent": "#34d399",
        "use_walk_strip": False,
        "reverse_walk": True,
        "specials": ("time_rift", "Special: Time Rift", "phase_rewind", "Special: Phase Rewind", "super_art", "Super: Chronos Fracture"),
    },
    "astrella": {
        "display": "Astrella",
        "accent": "#c084fc",
        "use_walk_strip": False,
        "reverse_walk": False,
        "specials": ("astral_comet", "Special: Astral Comet", "celestial_pillar", "Special: Celestial Pillar", "super_art", "Super: Eclipse Convergence"),
    },
    "voss": {
        "display": "Kaelen Voss",
        "accent": "#a855f7",
        "use_walk_strip": False,
        "reverse_walk": True,
        "specials": ("phase_lance", "Special: Phase Lance", "loom_spire", "Special: Loom Spire", "super_art", "Super: The Hollowing"),
    },
}


def slice_character(char_id: str, base: Path):
    cfg = CHARACTERS[char_id]
    sdir = base / "sprites"
    pdir = base / "previews"
    pdir.mkdir(parents=True, exist_ok=True)

    move_name = f"{char_id}_move.png"
    norm_name = f"{char_id}_normals.png"
    spec_name = f"{char_id}_specials.png"

    move_img = Image.open(sdir / move_name).convert("RGBA")
    norm_img = Image.open(sdir / norm_name).convert("RGBA")
    spec_img = Image.open(sdir / spec_name).convert("RGBA")

    sheets = {
        move_name: move_img,
        norm_name: norm_img,
        spec_name: spec_img,
    }

    def tag(sheet_name, lst):
        return [{**f, "sheet": sheet_name} for f in lst]

    mv_rows = [tag(move_name, r) for r in extract_sheet_rows(move_img, 4)]
    nm_rows = [tag(norm_name, r) for r in extract_sheet_rows(norm_img, 4)]
    sp_rows = [tag(spec_name, r) for r in extract_sheet_rows(spec_img, 4)]

    mv_r0, mv_r1, mv_r2, mv_r3 = mv_rows
    nm_r0, nm_r1, nm_r2, nm_r3 = nm_rows
    sp_r0, sp_r1, sp_r2, sp_r3 = sp_rows

    walk_strip_path = sdir / f"{char_id}_walk.png"
    walk_json_path = sdir / f"{char_id}_walk.json"
    if cfg.get("use_walk_strip") and walk_strip_path.exists() and walk_json_path.exists():
        walk_img = Image.open(walk_strip_path).convert("RGBA")
        sheets[f"{char_id}_walk.png"] = walk_img
        walk_meta = json.loads(walk_json_path.read_text())
        walk_frames = [
            {
                "sheet": f"{char_id}_walk.png",
                "x": f["x"], "y": f["y"], "w": f["w"], "h": f["h"],
                "ax": f["foot_anchor_x"], "ay": f["foot_y"],
            }
            for f in walk_meta["frames"]
        ]
    else:
        walk_frames = list(reversed(mv_r1)) if cfg.get("reverse_walk") else mv_r1

    print(
        f"[{char_id}] move: {[len(r) for r in mv_rows]} | "
        f"normals: {[len(r) for r in nm_rows]} | "
        f"specials: {[len(r) for r in sp_rows]} | walk={len(walk_frames)}"
    )

    s1_key, s1_lbl, s2_key, s2_lbl, sup_key, sup_lbl = cfg["specials"]

    # For Sakura, her Sheet 3 Row 4 Frame 3 had a light-pink jacket mismatch;
    # pair the katana flourish (sp_r3[2]) with the poised petal-fall finisher (sp_r2[4])
    # and sheathed crimson haori stance (sp_r3[0]) for 100% palette consistency.
    if char_id == "sakura" and len(sp_r3) >= 3 and len(sp_r2) >= 5:
        victory_frames = [sp_r3[2], sp_r2[4], sp_r3[0]]
    else:
        victory_frames = sp_r3[2:4]

    animations = {
        "idle":         {"label": "Idle",               "fps": 6,  "loop": True, "frames": mv_r0},
        "walk":         {"label": "Walk Cycle",         "fps": 10, "loop": True, "frames": walk_frames},
        "crouch":       {"label": "Crouch",             "fps": 4,  "loop": True, "frames": mv_r2[0:1]},
        "crouch_block": {"label": "Crouch Block",       "fps": 4,  "loop": True, "frames": mv_r2[1:2]},
        "jump":         {"label": "Jump Arc",           "fps": 6,  "loop": True, "frames": mv_r2[2:5]},
        "block":        {"label": "Stand Block",        "fps": 4,  "loop": True, "frames": mv_r3[0:1]},
        "hitstun":      {"label": "Hitstun",            "fps": 6,  "loop": True, "frames": mv_r3[1:3]},
        "launched":     {"label": "Air Launched",       "fps": 6,  "loop": True, "frames": mv_r3[3:4]},
        "knockdown":    {"label": "Knockdown",          "fps": 4,  "loop": True, "frames": mv_r3[4:5]},
        "light":        {"label": "Standing Light",     "fps": 10, "loop": True, "frames": nm_r0},
        "heavy":        {"label": "Standing Heavy",     "fps": 8,  "loop": True, "frames": nm_r1},
        "sweep":        {"label": "Crouching Sweep",    "fps": 9,  "loop": True, "frames": nm_r2},
        "air_slash":    {"label": "Air Slash",          "fps": 9,  "loop": True, "frames": nm_r3[0:3]},
        "throw":        {"label": "Grab / Throw",       "fps": 6,  "loop": True, "frames": nm_r3[3:5]},
        s1_key:         {"label": s1_lbl,               "fps": 10, "loop": True, "frames": sp_r0},
        s2_key:         {"label": s2_lbl,               "fps": 9,  "loop": True, "frames": sp_r1},
        sup_key:        {"label": sup_lbl,              "fps": 8,  "loop": True, "frames": sp_r2},
        "intro":        {"label": "Pre-Fight Intro",    "fps": 4,  "loop": True, "frames": sp_r3[0:2]},
        "victory":      {"label": "Victory Pose",       "fps": 3,  "loop": True, "frames": victory_frames},
    }

    out_json = sdir / f"{char_id}_frames.json"
    out_json.write_text(json.dumps({
        "character": char_id,
        "display": cfg["display"],
        "accent": cfg["accent"],
        "animations": animations,
    }, indent=2))
    print(f"[{char_id}] Wrote {out_json}")

    for key, anim in animations.items():
        if anim["frames"]:
            make_preview_gif(sheets, anim, pdir / f"{char_id}_{key}.gif")
    print(f"[{char_id}] Generated {len(animations)} preview GIFs in {pdir}")


def slice_projectiles(base: Path):
    """Slice `projectiles_core.png` into `vfx_frames.json` and looping preview GIFs."""
    sdir = base / "sprites"
    pdir = base / "previews"
    pdir.mkdir(parents=True, exist_ok=True)

    sheet_name = "projectiles_core.png"
    im = Image.open(sdir / sheet_name).convert("RGBA")
    w, h = im.size
    px = im.load()

    # Exact 4 horizontal bands + per-row merge gaps (ignoring <20px stray tips from adjacent rows)
    bands = [(0, 150, 18), (150, 290, 14), (290, 436, 14), (436, h, 14)]
    rows = []
    for y0, y1, gap in bands:
        cols = []
        in_c = False
        for x in range(w):
            has = any(px[x, y][3] > 30 for y in range(y0, y1))
            if has and not in_c:
                x0 = x
                in_c = True
            elif not has and in_c:
                if cols and x0 - cols[-1][1] <= gap:
                    cols[-1] = (cols[-1][0], x)
                else:
                    cols.append((x0, x))
                in_c = False
        if in_c:
            if cols and x0 - cols[-1][1] <= gap:
                cols[-1] = (cols[-1][0], w)
            else:
                cols.append((x0, w))
        sprites = []
        for x0, x1 in cols:
            if x1 - x0 < 20:
                continue
            # Tight vertical trim within [y0, y1)
            ys = [y for y in range(y0, y1) if any(px[x, y][3] > 30 for x in range(x0, x1))]
            if not ys:
                continue
            ty0, ty1 = ys[0], ys[-1] + 1
            sw, sh = x1 - x0, ty1 - ty0
            sprites.append({
                "sheet": sheet_name,
                "x": x0, "y": ty0, "w": sw, "h": sh,
                "ax": sw // 2, "ay": sh // 2 + 45,
            })
        rows.append(sprites)

    r0, r1, r2, r3 = rows
    print(f"[vfx] projectiles_core rows: {[len(r) for r in rows]}")

    animations = {
        "sakura_wave_travel":   {"label": "Sakura Wave (Travel)",   "fps": 10, "loop": True, "frames": r0[0:3]},
        "sakura_wave_impact":   {"label": "Sakura Wave (Impact)",   "fps": 8,  "loop": True, "frames": r0[3:5]},
        "kuro_shuriken_travel": {"label": "Kuro Shuriken (Spin)",   "fps": 14, "loop": True, "frames": r1[0:2]},
        "kuro_shuriken_impact": {"label": "Kuro Shuriken (Impact)", "fps": 8,  "loop": True, "frames": r1[2:3]},
        "volt_arc_travel":      {"label": "Volt Arc Pulse (Travel)","fps": 12, "loop": True, "frames": r1[3:5]},
        "volt_arc_impact":      {"label": "Volt Arc Pulse (Impact)","fps": 8,  "loop": True, "frames": r1[5:6]},
        "chrono_rift_travel":   {"label": "Chrono Time Rift (Travel)","fps": 10,"loop": True, "frames": r2[0:3]},
        "chrono_rift_impact":   {"label": "Chrono Time Rift (Impact)","fps": 8, "loop": True, "frames": r2[3:5]},
        "astrella_comet_travel":{"label": "Astrella Comet (Travel)","fps": 10, "loop": True, "frames": r3[0:2]},
        "astrella_comet_impact":{"label": "Astrella Comet (Impact)","fps": 8,  "loop": True, "frames": r3[2:4]},
        "hit_spark":            {"label": "Universal Hit Spark",    "fps": 6,  "loop": True, "frames": r3[4:5]},
        "block_spark":          {"label": "Universal Block Spark",  "fps": 6,  "loop": True, "frames": r3[5:6]},
    }

    sheets = {sheet_name: im}

    # Optional Voss Phase Lance projectile strip (single horizontal row of 4 sprites)
    voss_proj_path = sdir / "voss_projectile.png"
    if voss_proj_path.exists():
        vim = Image.open(voss_proj_path).convert("RGBA")
        vw, vh = vim.size
        vpx = vim.load()
        vcols = []
        in_c = False
        for x in range(vw):
            has = any(vpx[x, y][3] > 60 for y in range(vh))
            if has and not in_c:
                x0 = x; in_c = True
            elif not has and in_c:
                if vcols and x0 - vcols[-1][1] <= 14:
                    vcols[-1] = (vcols[-1][0], x)
                else:
                    vcols.append((x0, x))
                in_c = False
        if in_c:
            if vcols and x0 - vcols[-1][1] <= 14:
                vcols[-1] = (vcols[-1][0], vw)
            else:
                vcols.append((x0, vw))
        vsprites = []
        for x0, x1 in vcols:
            if x1 - x0 < 20: continue
            ys = [y for y in range(vh) if any(vpx[x, y][3] > 30 for x in range(x0, x1))]
            if not ys: continue
            ty0, ty1 = ys[0], ys[-1] + 1
            sw, sh = x1 - x0, ty1 - ty0
            vsprites.append({
                "sheet": "voss_projectile.png",
                "x": x0, "y": ty0, "w": sw, "h": sh,
                "ax": sw // 2, "ay": sh // 2 + 45,
            })
        print(f"[vfx] voss_projectile sprites: {len(vsprites)}")
        if len(vsprites) >= 4:
            sheets["voss_projectile.png"] = vim
            animations["voss_lance_travel"] = {"label": "Voss Phase Lance (Travel)", "fps": 12, "loop": True, "frames": vsprites[0:2]}
            animations["voss_lance_impact"] = {"label": "Voss Phase Lance (Impact)", "fps": 8,  "loop": True, "frames": vsprites[2:4]}

    out_json = sdir / "vfx_frames.json"
    out_json.write_text(json.dumps({
        "character": "vfx",
        "display": "Projectiles & VFX",
        "accent": "#e2e8f0",
        "animations": animations,
    }, indent=2))
    print(f"[vfx] Wrote {out_json}")

    for key, anim in animations.items():
        if anim["frames"]:
            make_preview_gif(sheets, anim, pdir / f"vfx_{key}.gif", scale=2)
    print(f"[vfx] Generated {len(animations)} preview GIFs in {pdir}")


def main():
    parser = argparse.ArgumentParser(description="Slice Beacon Fighter sprite sheets.")
    parser.add_argument("--character", default="all", choices=["all", "vfx", *CHARACTERS.keys()])
    args = parser.parse_args()

    base = Path("beacon/app/ui/games/fighter")
    if args.character == "vfx":
        slice_projectiles(base)
        return
    targets = list(CHARACTERS.keys()) if args.character == "all" else [args.character]
    for cid in targets:
        slice_character(cid, base)
    if args.character == "all" and (base / "sprites" / "projectiles_core.png").exists():
        slice_projectiles(base)


if __name__ == "__main__":
    main()
