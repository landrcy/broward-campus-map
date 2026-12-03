#!/usr/bin/env python3
"""
Build geographically accurate 3D scene data for Broward College Central Campus
(Davie, FL) + surrounding neighborhoods from:
  1. Real Esri World Imagery aerial tiles (stitched to assets/satellite_ground.jpg)
  2. Real OpenStreetMap building footprints & water polygons (data/campus_data.json)
  3. Real tree canopy positions sampled directly from the satellite imagery
"""

import json
import math
import os
import random
import urllib.request
import xml.etree.ElementTree as ET
from io import BytesIO
from PIL import Image

# Bounding box centered on Broward College A. Hugh Adams Central Campus (Davie, FL)
WEST, SOUTH, EAST, NORTH = -80.2425, 26.0745, -80.2275, 26.0868
ZOOM = 17
EARTH_R = 6378137.0

OUT_DIR = "/home/antigravity/landrcy/broward-campus-map"
OSM_PATH = "/tmp/broward_full.osm"


def lonlat_to_merc(lon, lat):
    x = math.radians(lon) * EARTH_R
    y = math.log(math.tan(math.pi / 4.0 + math.radians(lat) / 2.0)) * EARTH_R
    return x, y


def lonlat_to_tile(lon, lat, z):
    n = 2 ** z
    xtile = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    ytile = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return xtile, ytile


def tile_to_lonlat(xtile, ytile, z):
    n = 2 ** z
    lon = xtile / n * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * ytile / n)))
    lat = math.degrees(lat_rad)
    return lon, lat


def fetch_satellite_ground():
    """Download Esri World Imagery zoom-17 tiles and crop to exact bbox."""
    tx0_f, ty0_f = lonlat_to_tile(WEST, NORTH, ZOOM)
    tx1_f, ty1_f = lonlat_to_tile(EAST, SOUTH, ZOOM)

    tx0, tx1 = int(math.floor(tx0_f)), int(math.floor(tx1_f))
    ty0, ty1 = int(math.floor(ty0_f)), int(math.floor(ty1_f))

    cols = tx1 - tx0 + 1
    rows = ty1 - ty0 + 1
    print(f"Fetching {cols}x{rows} = {cols*rows} Esri satellite tiles at zoom {ZOOM}...")

    mosaic = Image.new("RGB", (cols * 256, rows * 256))
    for r, ty in enumerate(range(ty0, ty1 + 1)):
        for c, tx in enumerate(range(tx0, tx1 + 1)):
            url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{ZOOM}/{ty}/{tx}"
            req = urllib.request.Request(url, headers={"User-Agent": "BrowardCampus3D/1.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                tile_img = Image.open(BytesIO(resp.read())).convert("RGB")
            mosaic.paste(tile_img, (c * 256, r * 256))

    # Exact pixel crop matching (WEST, NORTH) -> (EAST, SOUTH)
    px0 = (tx0_f - tx0) * 256.0
    py0 = (ty0_f - ty0) * 256.0
    px1 = (tx1_f - tx0) * 256.0
    py1 = (ty1_f - ty0) * 256.0

    cropped = mosaic.crop((px0, py0, px1, py1))
    # Resize cleanly to max 2048px wide for crisp, fast WebGL texture
    target_w = 2048
    target_h = int(round(cropped.height * (target_w / cropped.width)))
    final_img = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)

    os.makedirs(os.path.join(OUT_DIR, "assets"), exist_ok=True)
    out_path = os.path.join(OUT_DIR, "assets", "satellite_ground.jpg")
    final_img.save(out_path, "JPEG", quality=88, optimize=True)
    print(f"Saved stitched satellite ground: {out_path} ({target_w}x{target_h})")
    return final_img


def poly_area_m2(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        a += x1 * z2 - x2 * z1
    return abs(a) * 0.5


def point_in_poly(x, z, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


# Known Broward College Central Campus & FAU Davie real building specs
# Matched by proximity to real centroid (lat, lon)
KNOWN_BUILDINGS = [
    # (lat, lon, max_dist_deg, name, height_m, style, roof)
    (26.08013, -80.23758, 0.00045, "Building 108 · Parking Garage", 16.5, "garage", "garage"),
    (26.07980, -80.23546, 0.00045, "Building 17 · University/College Library", 19.0, "campus_modern", "flat"),
    (26.07931, -80.23408, 0.00045, "Building 19 · Student Affairs Center", 14.0, "campus_modern", "flat"),
    (26.07849, -80.23640, 0.00045, "Building 4 · Bailey Hall", 16.0, "campus_warm", "theater"),
    (26.08165, -80.23537, 0.00045, "Building 49 · FAU Liberal Arts", 17.5, "fau_brick", "flat"),
    (26.08198, -80.23409, 0.00045, "Building 52 · FAU Education & Science", 17.5, "fau_brick", "flat"),
    (26.08257, -80.23576, 0.00045, "Building 54 · FAU Student Union", 12.0, "fau_brick", "flat"),
    (26.08068, -80.23675, 0.00040, "Building 8 · Health Science Simulation Center", 14.0, "campus_modern", "flat"),
    (26.08138, -80.23180, 0.00045, "Building 22 · Institute for Public Safety", 12.5, "campus_modern", "flat"),
    (26.08058, -80.23197, 0.00045, "Building 21 · Institute for Public Safety", 12.5, "campus_modern", "flat"),
    (26.07978, -80.23455, 0.00035, "Building 16 · Buehler Planetarium", 9.0, "campus_modern", "dome"),
    (26.08045, -80.23482, 0.00035, "Building 15 · Science Rotunda", 10.5, "campus_modern", "flat"),
    (26.08183, -80.23619, 0.00040, "Building 10 · Gym & Wellness", 11.5, "campus_warm", "flat"),
    (26.07820, -80.23571, 0.00035, "Building 3 · Honors College", 11.5, "campus_warm", "flat"),
    (26.08033, -80.23598, 0.00035, "Building 9 · Academic Hall", 13.0, "campus_warm", "flat"),
    (26.07985, -80.23605, 0.00035, "Building 7 · Academic Hall", 12.5, "campus_warm", "flat"),
    (26.08105, -80.23433, 0.00035, "Building 13 · Academic Hall", 11.5, "campus_warm", "flat"),
    (26.07910, -80.23672, 0.00035, "Building 5 · College Academy", 11.0, "campus_warm", "flat"),
    (26.07883, -80.23718, 0.00035, "Building 6 · Visual Arts", 10.5, "campus_warm", "flat"),
]


def classify_building(lat, lon, area, tags):
    # Check curated real Broward College / FAU specs first
    for klat, klon, maxd, kname, kh, kstyle, kroof in KNOWN_BUILDINGS:
        if math.hypot(lat - klat, lon - klon) <= maxd:
            return kname, kh, kstyle, kroof

    name = tags.get("name", "")
    btype = tags.get("building", "yes").lower()
    levels = tags.get("building:levels")
    height_tag = tags.get("height")

    # Parse explicit OSM height or levels if present
    explicit_h = None
    if height_tag:
        try:
            explicit_h = float(str(height_tag).replace("m", "").strip())
        except ValueError:
            pass
    elif levels:
        try:
            explicit_h = float(levels) * 3.6
        except ValueError:
            pass

    in_campus = (26.0766 <= lat <= 26.0846 and -80.2386 <= lon <= -80.2305)
    in_nsu = (lon < -80.2386 and 26.0765 <= lat <= 26.0835)

    if btype in ("house", "detached", "residential") or (not in_campus and not in_nsu and area < 340):
        h = explicit_h or (4.4 if area < 190 else 5.8)
        return name or "Davie Residence", round(h, 1), "residential", "hipped"

    if btype == "apartments" or (not in_campus and 900 <= area <= 2600 and lon > -80.2315):
        h = explicit_h or 12.5
        return name or "Residential Complex", round(h, 1), "apartment", "hipped"

    if in_campus or in_nsu or btype in ("university", "college", "school"):
        if explicit_h:
            h = explicit_h
        elif area > 3200:
            h = 15.5
        elif area > 1800:
            h = 12.5
        elif area > 800:
            h = 10.0
        else:
            h = 7.2
        style = "fau_brick" if ("fau" in name.lower()) else ("campus_modern" if area > 2000 else "campus_warm")
        return name or "Campus Building", round(h, 1), style, "flat"

    # Commercial / retail / misc
    h = explicit_h or (7.5 if area > 1000 else 5.8)
    return name or "Commercial Building", round(h, 1), "commercial", "flat"


def build_scene_json(sat_img):
    mx0, my0 = lonlat_to_merc(WEST, SOUTH)
    mx1, my1 = lonlat_to_merc(EAST, NORTH)
    mid_lat = (SOUTH + NORTH) * 0.5
    # Web Mercator scale factor -> real ground meters
    merc_to_meters = math.cos(math.radians(mid_lat))

    cx_m = (mx0 + mx1) * 0.5
    cy_m = (my0 + my1) * 0.5
    width_m = (mx1 - mx0) * merc_to_meters
    depth_m = (my1 - my0) * merc_to_meters

    def lonlat_to_local(lon, lat):
        mx, my = lonlat_to_merc(lon, lat)
        x = (mx - cx_m) * merc_to_meters
        z = -(my - cy_m) * merc_to_meters  # North is -Z in Three.js
        return round(x, 2), round(z, 2)

    root = ET.parse(OSM_PATH).getroot()
    nodes = {n.attrib["id"]: (float(n.attrib["lat"]), float(n.attrib["lon"])) for n in root.findall("node")}

    buildings = []
    waters = []

    for w in root.findall("way"):
        tags = {t.attrib["k"]: t.attrib["v"] for t in w.findall("tag")}
        nds = [nodes[nd.attrib["ref"]] for nd in w.findall("nd") if nd.attrib["ref"] in nodes]
        if len(nds) < 3:
            continue

        # Close check
        is_closed = (nds[0] == nds[-1]) or (len(nds) >= 4)

        if "building" in tags and is_closed:
            pts = [lonlat_to_local(lon, lat) for lat, lon in nds[:-1]]
            if len(pts) < 3:
                continue
            area = poly_area_m2(pts)
            if area < 18:
                continue
            avg_lat = sum(p[0] for p in nds[:-1]) / len(nds[:-1])
            avg_lon = sum(p[1] for p in nds[:-1]) / len(nds[:-1])
            cx = round(sum(p[0] for p in pts) / len(pts), 2)
            cz = round(sum(p[1] for p in pts) / len(pts), 2)

            # Skip buildings outside our ground plane
            if abs(cx) > width_m * 0.495 or abs(cz) > depth_m * 0.495:
                continue

            name, height, style, roof = classify_building(avg_lat, avg_lon, area, tags)
            buildings.append({
                "n": name,
                "h": height,
                "s": style,
                "r": roof,
                "c": [cx, cz],
                "a": round(area),
                "p": pts
            })

        elif (tags.get("natural") == "water" or "water" in tags) and is_closed:
            pts = [lonlat_to_local(lon, lat) for lat, lon in nds[:-1]]
            if len(pts) >= 3 and poly_area_m2(pts) > 150:
                waters.append(pts)

    # Sample real 3D tree positions directly from green tree canopy pixels in satellite_ground.jpg!
    print("Sampling real tree canopy locations from satellite imagery...")
    w_px, h_px = sat_img.size
    px = sat_img.load()
    random.seed(42)

    # Precompute building bounding boxes for fast exclusion
    bld_bboxes = []
    for b in buildings:
        xs = [p[0] for p in b["p"]]
        zs = [p[1] for p in b["p"]]
        bld_bboxes.append((min(xs) - 2.5, max(xs) + 2.5, min(zs) - 2.5, max(zs) + 2.5, b["p"]))

    water_bboxes = []
    for wp in waters:
        xs = [p[0] for p in wp]
        zs = [p[1] for p in wp]
        water_bboxes.append((min(xs) - 2.0, max(xs) + 2.0, min(zs) - 2.0, max(zs) + 2.0, wp))

    trees = []
    # Grid step ~16m in world space with jitter -> realistic dense tree cover without overlapping
    step_px = 20
    for py in range(14, h_px - 14, step_px):
        for pxx in range(14, w_px - 14, step_px):
            jx = pxx + random.randint(-6, 6)
            jy = py + random.randint(-6, 6)
            r, g, b = px[jx, jy]

            # Real South Florida dark/medium tree canopy signature (excludes bright pale grass, gray asphalt, blue water)
            is_canopy = (
                g > r + 7
                and g > b + 10
                and 35 <= g <= 122
                and r < 105
                and b < 95
            )
            if not is_canopy:
                continue

            wx = (jx / w_px - 0.5) * width_m
            wz = (jy / h_px - 0.5) * depth_m

            # Exclude inside buildings
            blocked = False
            for x0, x1, z0, z1, poly in bld_bboxes:
                if x0 <= wx <= x1 and z0 <= wz <= z1 and point_in_poly(wx, wz, poly):
                    blocked = True
                    break
            if blocked:
                continue

            # Exclude inside water
            for x0, x1, z0, z1, poly in water_bboxes:
                if x0 <= wx <= x1 and z0 <= wz <= z1 and point_in_poly(wx, wz, poly):
                    blocked = True
                    break
            if blocked:
                continue

            # ~28% palm trees, ~72% South Florida live oaks / broadleaf canopy trees
            kind = 1 if random.random() < 0.28 else 0
            scale = round(random.uniform(0.75, 1.35), 2)
            trees.append([round(wx, 1), round(wz, 1), kind, scale])

    # Cap to ~1500 trees for buttery 60fps across all devices
    if len(trees) > 1500:
        random.shuffle(trees)
        trees = trees[:1500]

    # Landmarks with exact local (x, z)
    raw_landmarks = [
        ("17", "University / College Library", -80.23546, 26.07980, "bc", "4-story Joint Broward College & FAU Library"),
        ("16", "Buehler Planetarium", -80.23455, 26.07978, "bc", "Observatory & Planetarium Dome"),
        ("15", "Science Rotunda", -80.23482, 26.08045, "bc", "Circular Science Lecture Hall"),
        ("4", "Bailey Hall", -80.23640, 26.07849, "bc", "Performing Arts & Concert Hall"),
        ("8", "Health Science Simulation", -80.23675, 26.08068, "bc", "Nursing & Health Sciences"),
        ("19", "Student Affairs Center", -80.23408, 26.07931, "bc", "Admissions, Bookstore & Student Life"),
        ("108", "Parking Garage", -80.23758, 26.08013, "bc", "5-Level Parking Structure along College Ave"),
        ("49", "FAU Liberal Arts", -80.23537, 26.08165, "fau", "4-story Florida Atlantic University Davie"),
        ("52", "FAU Education & Science", -80.23409, 26.08198, "fau", "4-story FAU Davie Science & Classrooms"),
        ("54", "FAU Student Union", -80.23576, 26.08257, "fau", "FAU Davie Student Union & Dining"),
        ("21", "Institute for Public Safety", -80.23180, 26.08138, "bc", "Law Enforcement & Driving Track"),
        ("ML", "Memorial Lake", -80.23110, 26.08015, "water", "Scenic Campus Lake along Seahawk Lane"),
        ("RP", "Reflection Pond", -80.23830, 26.07775, "water", "Southwest Campus Pond along College Ave"),
        ("WH", "Wetlands Habitat", -80.23360, 26.08420, "water", "Northern Natural Wetlands Lake & Island"),
    ]
    landmarks = []
    for code, title, lon, lat, ltype, desc in raw_landmarks:
        lx, lz = lonlat_to_local(lon, lat)
        landmarks.append({
            "id": code,
            "name": title,
            "x": lx,
            "z": lz,
            "type": ltype,
            "desc": desc
        })

    scene_data = {
        "meta": {
            "campus": "Broward College · A. Hugh Adams Central Campus",
            "location": "Davie, FL",
            "widthMeters": round(width_m, 2),
            "depthMeters": round(depth_m, 2),
            "bounds": [WEST, SOUTH, EAST, NORTH]
        },
        "buildings": buildings,
        "waters": waters,
        "trees": trees,
        "landmarks": landmarks
    }

    os.makedirs(os.path.join(OUT_DIR, "data"), exist_ok=True)
    json_path = os.path.join(OUT_DIR, "data", "campus_data.json")
    with open(json_path, "w") as f:
        json.dump(scene_data, f, separators=(",", ":"))
    size_kb = os.path.getsize(json_path) / 1024.0
    print(f"Saved {json_path} ({size_kb:.1f} KB): {len(buildings)} buildings, {len(waters)} water bodies, {len(trees)} real-canopy trees")


if __name__ == "__main__":
    sat = fetch_satellite_ground()
    build_scene_json(sat)
