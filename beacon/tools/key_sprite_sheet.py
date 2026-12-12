#!/usr/bin/env python3
"""Key a solid #FF00FF sprite sheet (as AI image tools produce) into a clean transparent PNG.

Edge pixels are blends of the sprite colour and magenta (plus JPEG noise). Instead of just
thresholding, this un-mixes the magenta out of each edge pixel so outlines stay dark instead
of getting a purple halo, then snaps alpha to fully opaque / fully transparent (pixel art).

Usage: key_sprite_sheet.py INPUT.jpg OUTPUT.png
"""
import sys
from PIL import Image


def key(src_path: str, dst_path: str) -> None:
    img = Image.open(src_path).convert("RGB")
    w, h = img.size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sp, op = img.load(), out.load()
    for y in range(h):
        for x in range(w):
            r, g, b = sp[x, y]
            # How much magenta is mixed in: magenta raises R and B together but not G.
            spill = (r + b) / 2 - g
            if spill <= 12:
                op[x, y] = (r, g, b, 255)
                continue
            a = 1.0 - min(spill, 255) / 255.0  # estimated sprite coverage of this pixel
            if a < 0.45:
                continue  # mostly background
            # fg = (c - (1-a)*magenta) / a
            fr = (r - (1 - a) * 255) / a
            fg = g / a
            fb = (b - (1 - a) * 255) / a
            op[x, y] = tuple(max(0, min(255, int(round(v)))) for v in (fr, fg, fb)) + (255,)
    out.save(dst_path, format="PNG", optimize=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    key(sys.argv[1], sys.argv[2])
