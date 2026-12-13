#!/usr/bin/env python3
"""Slice a 3-sheet (+ dedicated walk strip) Beacon Fighter sprite pack into frames JSON
and per-move animated preview GIFs for QA.

Uses connected-component clustering per row band so tall flame/blade arcs that come close
to adjacent rows still split cleanly into individual sprites.
"""
import json
import os
from collections import deque
from pathlib import Path
from PIL import Image


def extract_sprites_in_band(img: Image.Image, y_min: int, y_max: int, merge_gap: int = 12):
    """Find sprite bounding boxes within [y_min, y_max) by clustering opaque components."""
    w, h = img.size
    y0_lim = max(0, y_min)
    y1_lim = min(h, y_max)
    px = img.load()
    visited = bytearray(w * (y1_lim - y0_lim))
    boxes = []

    for y in range(y0_lim, y1_lim):
        row_off = (y - y0_lim) * w
        for x in range(w):
            if visited[row_off + x] or px[x, y][3] <= 24:
                continue
            q = deque([(x, y)])
            visited[row_off + x] = 1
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
                    if 0 <= nx < w and y0_lim <= ny < y1_lim:
                        idx = (ny - y0_lim) * w + nx
                        if not visited[idx] and px[nx, ny][3] > 24:
                            visited[idx] = 1
                            q.append((nx, ny))
            if area >= 6:
                boxes.append([bx0, by0, bx1, by1, area])

    # Merge nearby disconnected fragments (sparks, floating embers, sword tips) into their parent sprite.
    # Sort largest first so small sparks attach to nearby main bodies rather than chaining two fighters.
    boxes.sort(key=lambda b: b[4], reverse=True)
    merged = []
    for b in boxes:
        bx0, by0, bx1, by1, area = b
        attached = False
        for m in merged:
            # Horizontal & vertical proximity check
            gx = max(0, max(bx0 - m[2], m[0] - bx1))
            gy = max(0, max(by0 - m[3], m[1] - by1))
            # Only merge small fragments (area < 400) with generous gap, or overlapping parts
            limit = merge_gap if area < 400 else 3
            if gx <= limit and gy <= limit:
                m[0] = min(m[0], bx0)
                m[1] = min(m[1], by0)
                m[2] = max(m[2], bx1)
                m[3] = max(m[3], by1)
                m[4] += area
                attached = True
                break
        if not attached:
            merged.append(b)

    # Filter out tiny stray specks and sort left-to-right
    sprites = [m for m in merged if m[4] >= 120 and (m[2] - m[0]) >= 18 and (m[3] - m[1]) >= 20]
    sprites.sort(key=lambda m: m[0])

    out = []
    for bx0, by0, bx1, by1, _ in sprites:
        sw = bx1 - bx0 + 1
        sh = by1 - by0 + 1
        # Compute torso-weighted horizontal anchor (upper 55% of sprite, ignoring trailing flame/sword)
        # Fallback to bottom foot center if very wide/flat (like knockdown)
        if sw > sh * 1.3:
            ax = sw // 2
        else:
            xs = [xx - bx0 for xx in range(bx0, bx1 + 1) for yy in range(by0, by0 + max(1, int(sh * 0.55))) if px[xx, yy][3] > 24]
            ax = sum(xs) // len(xs) if xs else sw // 2
        out.append({"x": bx0, "y": by0, "w": sw, "h": sh, "ax": ax, "ay": sh})
    return out


def make_preview_gif(sheets: dict, anim: dict, out_path: Path, scale: int = 3):
    frames = anim["frames"]
    if not frames:
        return
    # Size canvas to fit all frames comfortably around the shared anchor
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
        # Subtle ground line
        bpx = bg.load()
        for gx in range(16, cw - 16):
            bpx[gx, ground_y] = (68, 72, 98, 255)
        px = anchor_x - f["ax"]
        py = ground_y - f["ay"]
        bg.alpha_composite(crop, (px, py))
        big = bg.resize((cw * scale, ch * scale), Image.Resampling.NEAREST)
        gif_frames.append(big.convert("P", palette=Image.Palette.ADAPTIVE))

    dur = max(40, int(round(1000 / anim.get("fps", 8))))
    gif_frames[0].save(out_path, save_all=True, append_images=gif_frames[1:], duration=dur, loop=0)


def main():
    base = Path("beacon/app/ui/games/fighter")
    sdir = base / "sprites"
    pdir = base / "previews"
    pdir.mkdir(parents=True, exist_ok=True)

    move_img = Image.open(sdir / "renji_move.png").convert("RGBA")
    norm_img = Image.open(sdir / "renji_normals.png").convert("RGBA")
    spec_img = Image.open(sdir / "renji_specials.png").convert("RGBA")
    walk_img = Image.open(sdir / "renji_walk.png").convert("RGBA")
    walk_meta = json.loads((sdir / "renji_walk.json").read_text())

    sheets = {
        "renji_move.png": move_img,
        "renji_normals.png": norm_img,
        "renji_specials.png": spec_img,
        "renji_walk.png": walk_img,
    }

    def tag(sheet_name, lst):
        return [{**f, "sheet": sheet_name} for f in lst]

    # Exact row bands (height 571 across all three 1024x571 sheets)
    mv_r0 = tag("renji_move.png", extract_sprites_in_band(move_img, 0, 145))
    mv_r2 = tag("renji_move.png", extract_sprites_in_band(move_img, 286, 430))
    mv_r3 = tag("renji_move.png", extract_sprites_in_band(move_img, 430, 571))

    nm_r0 = tag("renji_normals.png", extract_sprites_in_band(norm_img, 0, 142))
    nm_r1 = tag("renji_normals.png", extract_sprites_in_band(norm_img, 142, 315))
    nm_r2 = tag("renji_normals.png", extract_sprites_in_band(norm_img, 315, 438))
    nm_r3 = tag("renji_normals.png", extract_sprites_in_band(norm_img, 438, 571))

    sp_r0 = tag("renji_specials.png", extract_sprites_in_band(spec_img, 0, 142))
    sp_r1 = tag("renji_specials.png", extract_sprites_in_band(spec_img, 142, 288))
    sp_r2 = tag("renji_specials.png", extract_sprites_in_band(spec_img, 288, 438))
    sp_r3 = tag("renji_specials.png", extract_sprites_in_band(spec_img, 438, 571))

    walk_frames = [
        {
            "sheet": "renji_walk.png",
            "x": f["x"], "y": f["y"], "w": f["w"], "h": f["h"],
            "ax": f["foot_anchor_x"], "ay": f["foot_y"],
        }
        for f in walk_meta["frames"]
    ]

    print(
        f"Sliced counts -> move: r0={len(mv_r0)} r2={len(mv_r2)} r3={len(mv_r3)} | "
        f"normals: r0={len(nm_r0)} r1={len(nm_r1)} r2={len(nm_r2)} r3={len(nm_r3)} | "
        f"specials: r0={len(sp_r0)} r1={len(sp_r1)} r2={len(sp_r2)} r3={len(sp_r3)} | "
        f"walk={len(walk_frames)}"
    )

    animations = {
        "idle":         {"label": "Idle",               "fps": 6,  "loop": True,  "frames": mv_r0},
        "walk":         {"label": "Walk Cycle",         "fps": 10, "loop": True,  "frames": walk_frames},
        "crouch":       {"label": "Crouch",             "fps": 4,  "loop": True,  "frames": mv_r2[0:1]},
        "crouch_block": {"label": "Crouch Block",       "fps": 4,  "loop": True,  "frames": mv_r2[1:2]},
        "jump":         {"label": "Jump Arc",           "fps": 6,  "loop": True,  "frames": mv_r2[2:5]},
        "block":        {"label": "Stand Block",        "fps": 4,  "loop": True,  "frames": mv_r3[0:1]},
        "hitstun":      {"label": "Hitstun",            "fps": 6,  "loop": True,  "frames": mv_r3[1:3]},
        "launched":     {"label": "Air Launched",       "fps": 6,  "loop": True,  "frames": mv_r3[3:4]},
        "knockdown":    {"label": "Knockdown",          "fps": 4,  "loop": True,  "frames": mv_r3[4:5]},
        "light":        {"label": "Standing Light",     "fps": 10, "loop": True,  "frames": nm_r0},
        "heavy":        {"label": "Standing Heavy",     "fps": 8,  "loop": True,  "frames": nm_r1},
        "sweep":        {"label": "Crouching Sweep",    "fps": 9,  "loop": True,  "frames": nm_r2},
        "air_slash":    {"label": "Air Slash",          "fps": 9,  "loop": True,  "frames": nm_r3[0:3]},
        "throw":        {"label": "Grab / Throw",       "fps": 6,  "loop": True,  "frames": nm_r3[3:5]},
        "flame_dash":   {"label": "Special: Flame Dash","fps": 10, "loop": True,  "frames": sp_r0},
        "rising_ember": {"label": "Special: Rising Ember","fps": 9,"loop": True,  "frames": sp_r1},
        "super_art":    {"label": "Super: Cinder-Ward", "fps": 8,  "loop": True,  "frames": sp_r2},
        "intro":        {"label": "Pre-Fight Intro",    "fps": 4,  "loop": True,  "frames": sp_r3[0:2]},
        "victory":      {"label": "Victory Pose",       "fps": 4,  "loop": True,  "frames": sp_r3[2:4]},
    }

    out_json = sdir / "renji_frames.json"
    out_json.write_text(json.dumps({"character": "renji", "animations": animations}, indent=2))
    print(f"Wrote {out_json}")

    for key, anim in animations.items():
        if anim["frames"]:
            make_preview_gif(sheets, anim, pdir / f"renji_{key}.gif")
    print(f"Generated {len(animations)} preview GIFs in {pdir}")


if __name__ == "__main__":
    main()
