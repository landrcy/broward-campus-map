#!/usr/bin/env python3
"""
Build the expanded South Florida / Broward County 3D Isometric Map covering
~11.3 km x 10.4 km:
  - Broward College A. Hugh Adams Central Campus & FAU Davie (full detail)
  - ALL of Cooper City (Brian Piccolo Park, Cooper City High, Embassy Lakes, Rock Creek)
  - ALL of Davie (NSU, Tree Tops Park, Downtown Davie / Rodeo, I-595, University Dr)
  - Plantation (Westfield Broward Mall, Central Park, Pine Island Rd)
  - Seminole Hard Rock Hotel & Casino (Guitar Hotel!)

Pulls 36 real OpenFreeMap Zoom-14 vector tiles (real OSM buildings, roads,
canals, lakes, parks) + Esri Zoom-14 satellite tiles.
"""

import json
import math
import os
import random
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import mapbox_vector_tile
from PIL import Image, ImageDraw

OUT_DIR = "/home/antigravity/landrcy/broward-campus-map"

# Expanded South Florida / Broward County bounds (~11.3 km x 10.4 km)
WEST, SOUTH, EAST, NORTH = -80.315, 26.028, -80.202, 26.122
EARTH_R = 6378137.0
Z_MVT = 14
Z_SAT = 14


def lonlat_to_merc(lon, lat):
    x = math.radians(lon) * EARTH_R
    y = math.log(math.tan(math.pi / 4.0 + math.radians(lat) / 2.0)) * EARTH_R
    return x, y


def lonlat_to_tile_f(lon, lat, z):
    n = 2 ** z
    xt = (lon + 180.0) / 360.0 * n
    r = math.radians(lat)
    yt = (1.0 - math.asinh(math.tan(r)) / math.pi) / 2.0 * n
    return xt, yt


def tile_merc_bounds(tx, ty, z):
    n = 2 ** z
    lon0 = tx / n * 360.0 - 180.0
    lon1 = (tx + 1) / n * 360.0 - 180.0
    lat1 = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * ty / n))))
    lat0 = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * (ty + 1) / n))))
    mx0, my0 = lonlat_to_merc(lon0, lat0)
    mx1, my1 = lonlat_to_merc(lon1, lat1)
    return mx0, my0, mx1, my1


def poly_area(pts):
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        a += x1 * y2 - x2 * y1
    return abs(a) * 0.5


def simplify_ring(pts, tol=1.2):
    """Simple vertex distance filter to keep regional building footprints light & crisp."""
    if len(pts) <= 4:
        return pts
    out = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= tol:
            out.append(p)
    if len(out) > 2 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) < tol:
        out.pop()
    return out


def fetch_mvt_template():
    req = urllib.request.Request("https://tiles.openfreemap.org/planet", headers={"User-Agent": "IsometricBroward/2.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        meta = json.load(r)
    return meta["tiles"][0]


def download_mvt(args):
    tmpl, tx, ty = args
    url = tmpl.format(z=Z_MVT, x=tx, y=ty)
    req = urllib.request.Request(url, headers={"User-Agent": "IsometricBroward/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            raw = r.read()
        return tx, ty, mapbox_vector_tile.decode(raw)
    except Exception as e:
        print(f"  warn tile {tx},{ty}: {e}")
        return tx, ty, {}


def download_sat_tile(args):
    tx, ty = args
    url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{Z_SAT}/{ty}/{tx}"
    req = urllib.request.Request(url, headers={"User-Agent": "IsometricBroward/2.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        img = Image.open(BytesIO(r.read())).convert("RGB")
    return tx, ty, img


def main():
    mx0, my0 = lonlat_to_merc(WEST, SOUTH)
    mx1, my1 = lonlat_to_merc(EAST, NORTH)
    mid_lat = (SOUTH + NORTH) * 0.5
    m2m = math.cos(math.radians(mid_lat))

    cx_m = (mx0 + mx1) * 0.5
    cy_m = (my0 + my1) * 0.5
    width_m = (mx1 - mx0) * m2m
    depth_m = (my1 - my0) * m2m
    print(f"Region size: {width_m/1000:.2f} km x {depth_m/1000:.2f} km")

    def merc_to_local(mx, my):
        return (mx - cx_m) * m2m, -(my - cy_m) * m2m

    def lonlat_to_local(lon, lat):
        mx, my = lonlat_to_merc(lon, lat)
        return round((mx - cx_m) * m2m, 1), round(-(my - cy_m) * m2m, 1)

    # Load existing high-precision Broward College Central Campus data
    with open(os.path.join(OUT_DIR, "data", "campus_data.json")) as f:
        campus_data = json.load(f)

    # Compute exact offset of the detailed Broward College campus center in regional coords
    cw0, cs0, ce0, cn0 = campus_data["meta"]["bounds"]
    cmx0, cmy0 = lonlat_to_merc(cw0, cs0)
    cmx1, cmy1 = lonlat_to_merc(ce0, cn0)
    camp_cx, camp_cz = merc_to_local((cmx0 + cmx1) * 0.5, (cmy0 + cmy1) * 0.5)
    camp_w = campus_data["meta"]["widthMeters"]
    camp_d = campus_data["meta"]["depthMeters"]

    # 1. Fetch Esri Zoom-14 Satellite Mosaic for the full Broward region
    tx0_f, ty0_f = lonlat_to_tile_f(WEST, NORTH, Z_SAT)
    tx1_f, ty1_f = lonlat_to_tile_f(EAST, SOUTH, Z_SAT)
    stx0, stx1 = int(math.floor(tx0_f)), int(math.floor(tx1_f))
    sty0, sty1 = int(math.floor(ty0_f)), int(math.floor(ty1_f))

    sat_coords = [(tx, ty) for ty in range(sty0, sty1 + 1) for tx in range(stx0, stx1 + 1)]
    print(f"Fetching {len(sat_coords)} Esri satellite tiles (Z{Z_SAT})...")
    with ThreadPoolExecutor(max_workers=10) as ex:
        sat_tiles = list(ex.map(download_sat_tile, sat_coords))

    cols, rows = stx1 - stx0 + 1, sty1 - sty0 + 1
    mosaic = Image.new("RGB", (cols * 256, rows * 256))
    for tx, ty, im in sat_tiles:
        mosaic.paste(im, ((tx - stx0) * 256, (ty - sty0) * 256))

    px0, py0 = (tx0_f - stx0) * 256.0, (ty0_f - sty0) * 256.0
    px1, py1 = (tx1_f - stx0) * 256.0, (ty1_f - sty0) * 256.0
    sat_cropped = mosaic.crop((px0, py0, px1, py1))
    sat_w = 2048
    sat_h = int(round(sat_w * (depth_m / width_m)))
    sat_final = sat_cropped.resize((sat_w, sat_h), Image.Resampling.LANCZOS)
    sat_out = os.path.join(OUT_DIR, "assets", "broward_satellite.jpg")
    sat_final.save(sat_out, "JPEG", quality=86, optimize=True)
    print(f"Saved regional satellite: {sat_out} ({sat_w}x{sat_h})")

    # 2. Fetch 36 OpenFreeMap Zoom-14 Vector Tiles
    tmpl = fetch_mvt_template()
    mvt_coords = [(tmpl, tx, ty) for ty in range(sty0, sty1 + 1) for tx in range(stx0, stx1 + 1)]
    print(f"Fetching & decoding {len(mvt_coords)} OpenFreeMap vector tiles...")
    with ThreadPoolExecutor(max_workers=10) as ex:
        mvt_tiles = list(ex.map(download_mvt, mvt_coords))

    # 3. Render 4096px Bright Isometric-SF Vector Ground for ALL of Davie / Cooper City / Plantation
    W = 4096
    H = int(round(W * (depth_m / width_m)))
    px_per_m = W / width_m

    def local_to_px(x, z):
        return (x / width_m + 0.5) * W, (z / depth_m + 0.5) * H

    BG_GRASS = (148, 186, 110)
    PARK_GRASS = (130, 174, 94)
    RES_LAND = (162, 194, 126)
    COMM_LAND = (176, 182, 178)
    WATER_FILL = (86, 148, 172)
    WATER_RIM = (118, 176, 194)
    WATER_EDGE = (52, 92, 110)
    HWY_COL = (104, 112, 122)
    ROAD_COL = (126, 134, 142)
    STREET_COL = (146, 152, 158)
    CURB = (74, 82, 90)
    LANE_LINE = (232, 220, 170)

    img = Image.new("RGB", (W, H), BG_GRASS)
    draw = ImageDraw.Draw(img, "RGBA")

    parks, waters, waterways = [], [], []
    highways, arterials, locals_r = [], [], []
    regional_buildings = []

    for tx, ty, decoded in mvt_tiles:
        tmx0, tmy0, tmx1, tmy1 = tile_merc_bounds(tx, ty, Z_MVT)
        tw_m = tmx1 - tmx0
        th_m = tmy1 - tmy0

        def mvt_pt_to_local(pt, extent=4096.0):
            # mapbox_vector_tile uses y=0 at bottom of tile!
            mx = tmx0 + (pt[0] / extent) * tw_m
            my = tmy0 + (pt[1] / extent) * th_m
            return merc_to_local(mx, my)

        # Parks & landcover
        for lname in ("park", "landcover", "landuse"):
            layer = decoded.get(lname)
            if not layer:
                continue
            ext = float(layer.get("extent", 4096))
            for feat in layer.get("features", []):
                props = feat.get("properties", {})
                cls = props.get("class", "")
                geom = feat.get("geometry", {})
                gtype = geom.get("type")
                if gtype == "Polygon":
                    rings = [geom["coordinates"][0]]
                elif gtype == "MultiPolygon":
                    rings = [p[0] for p in geom["coordinates"]]
                else:
                    continue
                for ring in rings:
                    lpts = [mvt_pt_to_local(p, ext) for p in ring]
                    if len(lpts) >= 3:
                        parks.append((cls, lpts))

        # Water & canals
        wlayer = decoded.get("water")
        if wlayer:
            ext = float(wlayer.get("extent", 4096))
            for feat in wlayer.get("features", []):
                geom = feat.get("geometry", {})
                gtype = geom.get("type")
                rings = [geom["coordinates"][0]] if gtype == "Polygon" else ([p[0] for p in geom["coordinates"]] if gtype == "MultiPolygon" else [])
                for ring in rings:
                    lpts = [mvt_pt_to_local(p, ext) for p in ring]
                    if len(lpts) >= 3:
                        waters.append(lpts)

        wwlayer = decoded.get("waterway")
        if wwlayer:
            ext = float(wwlayer.get("extent", 4096))
            for feat in wwlayer.get("features", []):
                geom = feat.get("geometry", {})
                gtype = geom.get("type")
                lines = [geom["coordinates"]] if gtype == "LineString" else (geom["coordinates"] if gtype == "MultiLineString" else [])
                for line in lines:
                    lpts = [mvt_pt_to_local(p, ext) for p in line]
                    if len(lpts) >= 2:
                        waterways.append(lpts)

        # Roads & Highways
        tlayer = decoded.get("transportation")
        if tlayer:
            ext = float(tlayer.get("extent", 4096))
            for feat in tlayer.get("features", []):
                cls = feat.get("properties", {}).get("class", "")
                if cls in ("path", "track", "rail"):
                    continue
                geom = feat.get("geometry", {})
                gtype = geom.get("type")
                lines = [geom["coordinates"]] if gtype == "LineString" else (geom["coordinates"] if gtype == "MultiLineString" else [])
                for line in lines:
                    lpts = [mvt_pt_to_local(p, ext) for p in line]
                    if len(lpts) < 2:
                        continue
                    if cls in ("motorway", "trunk"):
                        highways.append(lpts)
                    elif cls in ("primary", "secondary", "tertiary"):
                        arterials.append(lpts)
                    else:
                        locals_r.append(lpts)

        # Regional Buildings
        blayer = decoded.get("building")
        if blayer:
            ext = float(blayer.get("extent", 4096))
            for feat in blayer.get("features", []):
                props = feat.get("properties", {})
                geom = feat.get("geometry", {})
                gtype = geom.get("type")
                rings = [geom["coordinates"][0]] if gtype == "Polygon" else ([p[0] for p in geom["coordinates"]] if gtype == "MultiPolygon" else [])
                for ring in rings:
                    lpts = [mvt_pt_to_local(p, ext) for p in ring[:-1]]
                    if len(lpts) < 3:
                        continue
                    cx = sum(p[0] for p in lpts) / len(lpts)
                    cz = sum(p[1] for p in lpts) / len(lpts)
                    # Skip outside region bounds
                    if abs(cx) > width_m * 0.495 or abs(cz) > depth_m * 0.495:
                        continue
                    # Skip inside our high-detail Broward College Central Campus inset (we merge exact campus buildings!)
                    if abs(cx - camp_cx) < camp_w * 0.48 and abs(cz - camp_cz) < camp_d * 0.48:
                        continue

                    area = poly_area(lpts)
                    if area < 90:
                        continue

                    simp = simplify_ring(lpts, tol=1.6)
                    if len(simp) < 3:
                        continue

                    rh = props.get("render_height")
                    if rh and float(rh) > 3:
                        h = float(rh)
                    elif area < 340:
                        h = 5.0
                    elif area < 1200:
                        h = 7.5
                    elif area < 3500:
                        h = 11.5
                    else:
                        h = 15.0

                    # Style bucket: 0=res_terra, 1=res_slate, 2=commercial, 3=campus/civic, 4=highrise
                    if h >= 22:
                        style = 4
                    elif area < 360:
                        style = 0 if (int(abs(cx + cz)) % 3 != 0) else 1
                    elif area < 1600:
                        style = 2
                    else:
                        style = 3

                    regional_buildings.append([
                        round(h, 1),
                        style,
                        [[int(round(p[0])), int(round(p[1]))] for p in simp]
                    ])

    print(f"Extracted {len(regional_buildings)} regional buildings, {len(waters)} water polygons, {len(arterials)+len(highways)} major roads")

    # Draw ground layers cleanly in order
    # 1. Landuse & parks
    for cls, lpts in parks:
        ppts = [local_to_px(x, z) for x, z in lpts]
        if cls in ("park", "wood", "grass", "wetland", "golf_course", "stadium", "pitch"):
            draw.polygon(ppts, fill=PARK_GRASS)
        elif cls in ("commercial", "retail", "industrial"):
            draw.polygon(ppts, fill=COMM_LAND)
        elif cls == "residential":
            draw.polygon(ppts, fill=RES_LAND)

    # 2. Water bodies & canals
    for lpts in waters:
        ppts = [local_to_px(x, z) for x, z in lpts]
        draw.polygon(ppts, fill=WATER_FILL, outline=WATER_EDGE)
        draw.line(ppts + [ppts[0]], fill=WATER_EDGE, width=2)

    for lpts in waterways:
        ppts = [local_to_px(x, z) for x, z in lpts]
        draw.line(ppts, fill=WATER_EDGE, width=6, joint="curve")
        draw.line(ppts, fill=WATER_FILL, width=4, joint="curve")

    # 3. Roads (local -> arterial -> highway)
    def draw_r(lines, w_px, col, curb=True, center=False):
        for lpts in lines:
            ppts = [local_to_px(x, z) for x, z in lpts]
            if curb:
                draw.line(ppts, fill=CURB, width=w_px + 2, joint="curve")
            draw.line(ppts, fill=col, width=w_px, joint="curve")
            if center:
                draw.line(ppts, fill=LANE_LINE, width=1, joint="curve")

    draw_r(locals_r, 3, STREET_COL, curb=False)
    draw_r(arterials, 6, ROAD_COL, curb=True, center=False)
    draw_r(highways, 10, HWY_COL, curb=True, center=True)

    ground_out = os.path.join(OUT_DIR, "assets", "broward_ground.jpg")
    img.save(ground_out, "JPEG", quality=90, optimize=True)
    print(f"Saved regional ground: {ground_out} ({W}x{H}, {os.path.getsize(ground_out)/1024:.1f} KB)")

    # Cap regional buildings cleanly if huge (prioritizing larger & closer to Cooper City/Davie)
    if len(regional_buildings) > 9500:
        regional_buildings.sort(key=lambda b: -(b[0] * 10 + len(b[2])))
        regional_buildings = regional_buildings[:9500]

    # Sample ~2,600 regional 3D trees directly from green canopy in broward_satellite.jpg
    print("Sampling regional 3D tree canopy from Broward satellite mosaic...")
    px = sat_final.load()
    random.seed(77)
    reg_trees = []
    for py in range(12, sat_h - 12, 18):
        for pxx in range(12, sat_w - 12, 18):
            jx = pxx + random.randint(-6, 6)
            jy = py + random.randint(-6, 6)
            r, g, b = px[jx, jy]
            if not (g > r + 7 and g > b + 9 and 34 <= g <= 118 and r < 100 and b < 90):
                continue
            wx = (jx / sat_w - 0.5) * width_m
            wz = (jy / sat_h - 0.5) * depth_m
            # Avoid duplicating inside the detailed Broward College inset
            if abs(wx - camp_cx) < camp_w * 0.48 and abs(wz - camp_cz) < camp_d * 0.48:
                continue
            kind = 1 if random.random() < 0.25 else 0
            scale = round(random.uniform(1.1, 1.85), 2)
            reg_trees.append([int(round(wx)), int(round(wz)), kind, scale])

    if len(reg_trees) > 2600:
        random.shuffle(reg_trees)
        reg_trees = reg_trees[:2600]

    # Regional City, Park & Landmark Highlights across Cooper City, Davie, Plantation & Hollywood
    raw_regional_landmarks = [
        # Cities & Major Hubs
        ("BC", "Broward College Central", -80.2350, 26.0806, "city", "A. Hugh Adams Central Campus · 3501 SW Davie Rd, Davie"),
        ("CC", "Cooper City", -80.2717, 26.0573, "city", "Cooper City · 'Someplace Special' (Stirling Rd & Hiatus Rd)"),
        ("DV", "Downtown Davie & Rodeo", -80.2330, 26.0628, "city", "Town of Davie Historic District & Bergeron Rodeo Grounds"),
        ("PL", "Plantation · Broward Mall", -80.2543, 26.1140, "city", "Plantation · Westfield Broward Mall & University Dr"),
        ("HR", "Seminole Hard Rock Guitar Hotel", -80.2102, 26.0512, "highlight", "Iconic 450-ft Guitar-Shaped Hotel & Casino · Hollywood, FL"),
        ("NSU", "Nova Southeastern Univ.", -80.2422, 26.0794, "city", "NSU Main Campus & HCA Florida University Hospital"),
        ("BP", "Brian Piccolo Sports Park", -80.2718, 26.0368, "rec", "Cooper City · Velodrome, Cricket, Soccer & Skate Park"),
        ("TT", "Tree Tops Park", -80.2798, 26.0695, "rec", "Davie · 243-Acre Tropical Hardwood Hammock & Observation Tower"),
        ("CCH", "Cooper City High School", -80.2704, 26.0522, "bc", "Cooper City High School · 9401 Stirling Rd"),
        ("EL", "Embassy Lakes", -80.2930, 26.0415, "water", "Cooper City · Embassy Lakes Community"),
        ("RC", "Rock Creek", -80.2975, 26.0545, "water", "Cooper City · Rock Creek Trails & Lakes"),
        ("MO", "Monterra", -80.2565, 26.0378, "water", "Cooper City · Monterra & Pine Island Corridor"),
        ("I595", "I-595 Express Corridor", -80.2500, 26.0975, "city", "Interstate 595 · East-West Broward Expressway"),
    ]

    reg_landmarks = []
    for code, name, lon, lat, ltype, desc in raw_regional_landmarks:
        lx, lz = lonlat_to_local(lon, lat)
        reg_landmarks.append({
            "id": code,
            "name": name,
            "x": lx,
            "z": lz,
            "type": ltype,
            "desc": desc
        })

    # Exact Hard Rock Guitar Hotel local coordinates for custom 3D Guitar tower!
    hr_x, hr_z = lonlat_to_local(-80.2102, 26.0512)

    region_payload = {
        "meta": {
            "title": "South Florida · Broward County & Cooper City",
            "widthMeters": round(width_m, 1),
            "depthMeters": round(depth_m, 1),
            "bounds": [WEST, SOUTH, EAST, NORTH],
            "campusOffset": [round(camp_cx, 2), round(camp_cz, 2)],
            "guitarHotel": [hr_x, hr_z]
        },
        "buildings": regional_buildings,
        "trees": reg_trees,
        "landmarks": reg_landmarks
    }

    reg_json = os.path.join(OUT_DIR, "data", "broward_region.json")
    with open(reg_json, "w") as f:
        json.dump(region_payload, f, separators=(",", ":"))
    print(f"Saved {reg_json} ({os.path.getsize(reg_json)/1024:.1f} KB): {len(regional_buildings)} regional buildings, {len(reg_trees)} regional trees, {len(reg_landmarks)} regional landmarks")


if __name__ == "__main__":
    main()
