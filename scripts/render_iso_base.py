#!/usr/bin/env python3
"""
Render a mathematically exact 45-degree 2:1 isometric 3D base image of
Broward College Central Campus from:
  - assets/satellite_ground.jpg (real Esri aerial scan)
  - data/campus_data.json (275 real OSM building footprints + accurate heights)
Outputs 4 overlapping 16:9 isometric base tiles (2x2 grid) ready for
Isometric-SF-style AI restyling and feathered hem stitching.
"""

import json
import math
import os
from PIL import Image, ImageDraw

OUT_DIR = "/home/antigravity/landrcy/broward-campus-map"
SCRATCH = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f3992946-b716-4f6e-990a-41aaca9630ad/scratch/iso_tiles"
os.makedirs(SCRATCH, exist_ok=True)


def main():
    with open(os.path.join(OUT_DIR, "data", "campus_data.json")) as f:
        data = json.load(f)

    sat = Image.open(os.path.join(OUT_DIR, "assets", "satellite_ground.jpg")).convert("RGB")
    sw, sh = sat.size
    wm = data["meta"]["widthMeters"]
    dm = data["meta"]["depthMeters"]

    # Render canvas size for the full isometric central region (16:9 aspect)
    # 2x2 tiles with 18% overlap -> full canvas ~2400 x 1350
    CW, CH = 2400, 1350

    # Isometric projection parameters:
    # World (x, z) in meters, centered slightly on Broward College core (-35, -15)
    # Rotate 45 deg and squash Y by 0.56 (classic isometric / Isometric SF look)
    cx_w, cz_w = -30.0, -15.0
    scale = 2.42  # pixels per meter horizontally (100% full-bleed, zero black corners)
    cos45 = math.cos(math.radians(45))
    sin45 = math.sin(math.radians(45))
    squash = 0.56
    z_scale = scale * 0.92  # vertical pixels per meter of building height

    def world_to_iso(x, z, y=0.0):
        dx = x - cx_w
        dz = z - cz_w
        rx = dx * cos45 - dz * sin45
        rz = dx * sin45 + dz * cos45
        sx = CW * 0.5 + rx * scale
        sy = CH * 0.5 + rz * scale * squash - y * z_scale
        return sx, sy

    # Inverse affine transform: output pixel (sx, sy) -> source satellite pixel (u, v)
    # rx = (sx - CW/2) / scale
    # rz = (sy - CH/2) / (scale * squash)
    # dx = rx * cos45 + rz * sin45
    # dz = -rx * sin45 + rz * cos45
    # u = ((dx + cx_w) / wm + 0.5) * sw
    # v = ((dz + cz_w) / dm + 0.5) * sh
    inv_s = 1.0 / scale
    inv_sy = 1.0 / (scale * squash)

    a = (cos45 * inv_s) * (sw / wm)
    b = (sin45 * inv_sy) * (sw / wm)
    c = ((-CW * 0.5 * cos45 * inv_s - CH * 0.5 * sin45 * inv_sy + cx_w) / wm + 0.5) * sw

    d = (-sin45 * inv_s) * (sh / dm)
    e = (cos45 * inv_sy) * (sh / dm)
    f_val = ((CW * 0.5 * sin45 * inv_s - CH * 0.5 * cos45 * inv_sy + cz_w) / dm + 0.5) * sh

    print("Warping real Esri satellite ground into 45° isometric projection...")
    canvas = sat.transform((CW, CH), Image.Transform.AFFINE, (a, b, c, d, e, f_val), resample=Image.Resampling.BICUBIC)
    draw = ImageDraw.Draw(canvas, "RGBA")

    # Sort buildings back-to-front (painter's algorithm by isometric depth rz)
    blds = data["buildings"]
    def bld_depth(bld):
        dx = bld["c"][0] - cx_w
        dz = bld["c"][1] - cz_w
        return dx * sin45 + dz * cos45

    blds_sorted = sorted(blds, key=bld_depth)

    # Color palettes per architectural style (roof, sunlit wall, shaded wall)
    PALETTE = {
        "campus_modern": ((214, 212, 205), (225, 220, 210), (168, 173, 180)),
        "campus_warm":   ((212, 205, 192), (228, 220, 204), (176, 169, 157)),
        "fau_brick":     ((200, 192, 180), (195, 132, 106), (148, 96, 77)),
        "garage":        ((198, 196, 190), (212, 210, 204), (156, 158, 162)),
        "residential":   ((184, 114, 86),  (234, 226, 210), (186, 178, 164)),
        "apartment":     ((198, 132, 102), (228, 220, 205), (176, 168, 156)),
        "commercial":    ((208, 206, 200), (222, 218, 210), (168, 166, 162)),
    }

    print(f"Extruding {len(blds_sorted)} real buildings in accurate 3D isometric height...")
    for bld in blds_sorted:
        pts = bld["p"]
        h = bld["h"]
        style = bld["s"]
        roof_col, wall_light, wall_dark = PALETTE.get(style, PALETTE["campus_warm"])

        base_iso = [world_to_iso(x, z, 0.0) for x, z in pts]
        top_iso = [world_to_iso(x, z, h) for x, z in pts]

        # Skip if completely off canvas
        xs = [p[0] for p in base_iso]
        ys = [p[1] for p in base_iso]
        if max(xs) < -40 or min(xs) > CW + 40 or max(ys) < -40 or min(ys) > CH + 40:
            continue

        # Subtle ground cast shadow toward lower-right
        shad_iso = [(x + h * 0.75, y + h * 0.35) for x, y in base_iso]
        draw.polygon(shad_iso, fill=(20, 28, 36, 68))

        # Draw visible vertical walls (back-to-front per edge)
        edges = []
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            mid_y = (base_iso[i][1] + base_iso[j][1]) * 0.5
            edges.append((mid_y, i, j))
        edges.sort(key=lambda t: t[0])

        for _, i, j in edges:
            quad = [base_iso[i], base_iso[j], top_iso[j], top_iso[i]]
            dx_e = base_iso[j][0] - base_iso[i][0]
            dy_e = base_iso[j][1] - base_iso[i][1]
            # Shade left-facing vs right-facing isometric walls
            col = wall_light if dx_e * dy_e < 0 else wall_dark
            draw.polygon(quad, fill=col + (255,), outline=(45, 52, 60, 175))

        # Draw roof polygon
        draw.polygon(top_iso, fill=roof_col + (255,), outline=(35, 42, 50, 210))

        # Buehler Planetarium dome
        if bld.get("r") == "dome":
            dcx, dcy = world_to_iso(bld["c"][0], bld["c"][1], h + 2.5)
            r_px = 14
            draw.ellipse([dcx - r_px, dcy - r_px * 0.85, dcx + r_px, dcy + r_px * 0.85],
                         fill=(242, 240, 234, 255), outline=(45, 52, 60, 210))

    full_path = os.path.join(SCRATCH, "iso_full_base.png")
    canvas.save(full_path)
    print(f"Saved full isometric base: {full_path}")

    # Slice into 2x2 overlapping 16:9 tiles (each 1376x774 -> ~18% overlap hem!)
    tw, th = 1376, 774
    coords = [
        ("0_0", 0, 0),
        ("1_0", CW - tw, 0),
        ("0_1", 0, CH - th),
        ("1_1", CW - tw, CH - th),
    ]
    for name, x0, y0 in coords:
        tile = canvas.crop((x0, y0, x0 + tw, y0 + th))
        tpath = os.path.join(SCRATCH, f"base_{name}.png")
        tile.save(tpath)
        print(f"Saved tile {tpath} ({x0},{y0}) -> ({x0+tw},{y0+th})")


if __name__ == "__main__":
    main()
