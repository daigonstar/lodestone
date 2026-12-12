#!/usr/bin/env python3
"""Build a clean walk cycle for Renji out of the (nearly static) stride frame the AI gave us.

The generated walk row is 7 near-identical stride poses, so there is no real leg cycle to use.
Instead the single stride pose is split into three pieces and re-posed:

  torso      everything above the hip line (head, arms, sword arm, katana, coat top) - never sheared
  front leg  the leg that is forward at heel-strike (x >= CUT_X below the hip line)
  rear leg   the trailing leg plus the coat hem behind it (x <  CUT_X below the hip line)

Each leg is sheared around the hip (the foot moves, the hip stays put) and optionally lifted.
A side-view walk looks identical on both steps (legs just swap roles), so 4 poses loop forever:

  0 contact  - the original stride
  1 down     - weight lands on the front foot, rear heel lifts, body drops 1px
  2 passing  - legs cross under the hips, swing foot raised, body at its highest
  3 reach    - swing leg reaches forward again, planted leg trailing, ready to strike

Outputs a transparent horizontal strip + JSON frame data.
"""
import json
import sys
from pathlib import Path

from PIL import Image

HIP_Y = 86       # legs start here (relative to the stride frame crop)
FOOT_Y = 125     # bottom of the boots
CUT_X = 60       # front-leg / rear-leg split line below the hip
CELL_W, CELL_H = 140, 140
ORIGIN = (24, 4)  # where the stride crop's top-left lands in each cell (room for shear left/right)

# Per pose: (front_dx, front_lift, rear_dx, rear_lift, body_dy)
#   dx   = how far the FOOT end is sheared horizontally (the hip end stays fixed)
#   lift = how many px the foot end is raised
POSES = [
    ("contact", 0,   0,  0,   0,  0),
    ("down",   -13,  0,  11,  4,  1),
    ("passing", -27, 0,  26,  10, -1),
    ("reach",  -17,  5,  4,   0,  0),
]


def load_stride(sheet: Path) -> Image.Image:
    img = Image.open(sheet).convert("RGBA")
    px = img.load()
    w, h = img.size

    def bands(vals, minlen):
        out, s = [], None
        for i, v in enumerate(vals):
            if v and s is None:
                s = i
            elif not v and s is not None:
                if i - s >= minlen:
                    out.append((s, i))
                s = None
        if s is not None and len(vals) - s >= minlen:
            out.append((s, len(vals)))
        return out

    rows = bands([any(px[x, y][3] > 0 for x in range(w)) for y in range(h)], 20)
    y0, y1 = rows[1]  # row 2 of the sheet = walk row
    cols = bands([any(px[x, y][3] > 0 for y in range(y0, y1)) for x in range(w)], 15)
    x0, x1 = cols[0]  # first walk frame = clean heel-strike stride
    return img.crop((x0, y0, x1, y1))


def remap_leg(src: Image.Image, mask_fn, dx_foot: float, lift: float, body_dy: float) -> Image.Image:
    """Shear + lift the part of `src` selected by mask_fn(x, y) around the hip. Inverse-mapped."""
    w, h = src.size
    sp = src.load()
    out = Image.new("RGBA", (w + 80, h + 8), (0, 0, 0, 0))
    op = out.load()
    pad = 40  # horizontal room for shear

    def t_of(ys):
        return max(0.0, min(1.0, (ys - HIP_Y) / (FOOT_Y - HIP_Y)))

    def dy_of(ys):
        t = t_of(ys)
        # hip end follows the body bob, foot end stays on the ground (unless lifted)
        return body_dy * (1 - t) - lift * (t ** 1.6)

    for yd in range(HIP_Y - 2, h + 6):
        # find the source row that lands nearest this destination row
        best, bestd = None, 9e9
        for ys in range(HIP_Y, h):
            d = abs(ys + dy_of(ys) - yd)
            if d < bestd:
                best, bestd = ys, d
        if best is None or bestd > 1.0:
            continue
        ys = best
        dx = dx_of_row(ys, dx_foot)
        for xs in range(w):
            if not mask_fn(xs, ys):
                continue
            c = sp[xs, ys]
            if c[3] == 0:
                continue
            xd = int(round(xs + dx)) + pad
            if 0 <= xd < out.width and 0 <= yd < out.height:
                op[xd, yd] = c
    return out


def dx_of_row(ys, dx_foot):
    t = max(0.0, min(1.0, (ys - HIP_Y) / (FOOT_Y - HIP_Y)))
    return dx_foot * t


def compose(stride: Image.Image, pose) -> Image.Image:
    name, f_dx, f_lift, r_dx, r_lift, body_dy = pose
    w, h = stride.size
    sp = stride.load()

    cell = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))

    # torso layer (above the hip line), moves only with the body bob
    torso = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    tp = torso.load()
    for y in range(HIP_Y):
        for x in range(w):
            tp[x, y] = sp[x, y]
    ox, oy = ORIGIN

    # rear leg + coat hem first (it sits behind), then the front leg, then the torso on top
    rear = remap_leg(stride, lambda x, y: x < CUT_X, r_dx, r_lift, body_dy)
    front = remap_leg(stride, lambda x, y: x >= CUT_X, f_dx, f_lift, body_dy)
    cell.alpha_composite(rear, (ox - 40, oy))
    cell.alpha_composite(front, (ox - 40, oy))
    cell.alpha_composite(torso, (ox, oy + body_dy))
    return cell


def main(sheet: str, out_png: str, out_json: str):
    stride = load_stride(Path(sheet))
    frames = [compose(stride, p) for p in POSES]
    strip = Image.new("RGBA", (CELL_W * len(frames), CELL_H), (0, 0, 0, 0))
    meta = []
    for i, (fr, p) in enumerate(zip(frames, POSES)):
        strip.alpha_composite(fr, (i * CELL_W, 0))
        meta.append({"name": p[0], "x": i * CELL_W, "y": 0, "w": CELL_W, "h": CELL_H,
                     "foot_anchor_x": ORIGIN[0] + 60, "foot_y": ORIGIN[1] + FOOT_Y})
    strip.save(out_png, format="PNG", optimize=True)
    Path(out_json).write_text(json.dumps({"fps": 8, "loop": True, "frames": meta}, indent=2))
    print(f"wrote {out_png} ({strip.size[0]}x{strip.size[1]}) and {out_json}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("usage: build_renji_walk.py renji_move.png out_strip.png out_frames.json")
    main(*sys.argv[1:])
