#!/usr/bin/env python3
"""
Seamlessly feather-stitch the 4 overlapping Isometric-SF-style painted tiles
into a single high-resolution 2400x1350 map (assets/broward_isometric_sf.jpg)
using pure Pillow cosine-feathered hem blending (no numpy required).
"""

import glob
import math
import os
from PIL import Image

BRAIN = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f3992946-b716-4f6e-990a-41aaca9630ad"
OUT_DIR = "/home/antigravity/landrcy/broward-campus-map"

CW, CH = 2400, 1350
TW, TH = 1376, 774
OVERLAP_X = TW - (CW - TW)  # 352 px
OVERLAP_Y = TH - (CH - TH)  # 198 px


def load_tile(prefix):
    matches = sorted(glob.glob(os.path.join(BRAIN, f"{prefix}_*.jpg")))
    if not matches:
        raise FileNotFoundError(f"No generated tile found for {prefix}")
    return Image.open(matches[-1]).convert("RGB").resize((TW, TH), Image.Resampling.LANCZOS)


def horizontal_blend(left_img, right_img):
    """Blend left (TW x TH) and right (TW x TH) into a CW x TH strip with cosine hem."""
    strip = Image.new("RGB", (CW, TH))
    strip.paste(left_img, (0, 0))

    # Build 1D cosine ramp mask across OVERLAP_X
    mask = Image.new("L", (TW, TH), 255)
    mpx = mask.load()
    for x in range(OVERLAP_X):
        val = int(round((0.5 - 0.5 * math.cos(math.pi * x / (OVERLAP_X - 1))) * 255))
        for y in range(TH):
            mpx[x, y] = val

    strip.paste(right_img, (CW - TW, 0), mask)
    return strip


def vertical_blend(top_strip, bottom_strip):
    """Blend top (CW x TH) and bottom (CW x TH) into CW x CH with cosine hem."""
    full = Image.new("RGB", (CW, CH))
    full.paste(top_strip, (0, 0))

    mask = Image.new("L", (CW, TH), 255)
    mpx = mask.load()
    for y in range(OVERLAP_Y):
        val = int(round((0.5 - 0.5 * math.cos(math.pi * y / (OVERLAP_Y - 1))) * 255))
        for x in range(CW):
            mpx[x, y] = val

    full.paste(bottom_strip, (0, CH - TH), mask)
    return full


def main():
    t00 = load_tile("iso_tile_0_0")
    t10 = load_tile("iso_tile_1_0")
    t01 = load_tile("iso_tile_0_1")
    t11 = load_tile("iso_tile_1_1")

    top = horizontal_blend(t00, t10)
    bot = horizontal_blend(t01, t11)
    full = vertical_blend(top, bot)

    out_path = os.path.join(OUT_DIR, "assets", "broward_isometric_sf.jpg")
    full.save(out_path, "JPEG", quality=92, optimize=True)
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Saved seamless stitched Isometric SF map: {out_path} ({CW}x{CH}, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
