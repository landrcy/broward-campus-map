#!/usr/bin/env python3
"""
Build geographically accurate 3D scene data for Broward College Central Campus
(Davie, FL) + surrounding neighborhoods:
  - 275 real OpenStreetMap building footprints with accurate heights,
    true Broward College / FAU wall styles, and real satellite-sampled roof colors
  - ~1500 real-location 3D trees & palms sampled from satellite canopy
  - ~480 realistic parked car positions neatly aligned inside real OSM parking lots
  - Complete 26 campus building & highlighted student hangout landmarks
"""

import json
import math
import os
import random
import xml.etree.ElementTree as ET
from PIL import Image

WEST, SOUTH, EAST, NORTH = -80.2425, 26.0745, -80.2275, 26.0868
EARTH_R = 6378137.0

OUT_DIR = "/home/antigravity/landrcy/broward-campus-map"
OSM_PATH = "/tmp/broward_full.osm"


def lonlat_to_merc(lon, lat):
    x = math.radians(lon) * EARTH_R
    y = math.log(math.tan(math.pi / 4.0 + math.radians(lat) / 2.0)) * EARTH_R
    return x, y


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


def longest_edge_angle(pts):
    """Return orientation angle (radians) of the longest edge of a polygon."""
    best_len = -1.0
    best_ang = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        dx, dz = x2 - x1, z2 - z1
        L = math.hypot(dx, dz)
        if L > best_len:
            best_len = L
            best_ang = math.atan2(dz, dx)
    return best_ang


def sample_roof_color(sat_img, cx, cz, width_m, depth_m):
    """Sample real roof color from stitched Esri satellite imagery & brighten cleanly."""
    sw, sh = sat_img.size
    u = int(max(2, min(sw - 3, (cx / width_m + 0.5) * sw)))
    v = int(max(2, min(sh - 3, (cz / depth_m + 0.5) * sh)))
    rs, gs, bs = [], [], []
    px = sat_img.load()
    for dv in (-2, 0, 2):
        for du in (-2, 0, 2):
            r, g, b = px[u + du, v + dv]
            rs.append(r)
            gs.append(g)
            bs.append(b)
    r = sum(rs) / len(rs)
    g = sum(gs) / len(gs)
    b = sum(bs) / len(bs)

    # Lift dark tar/shadowed roofs gently into the clean bright Isometric SF daylight range
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    if lum < 155:
        boost = 155 / max(lum, 55)
        boost = min(boost, 1.9)
        r = min(238, r * boost + 18)
        g = min(236, g * boost + 18)
        b = min(232, b * boost + 16)
    else:
        r = min(240, r * 1.04 + 6)
        g = min(238, g * 1.04 + 6)
        b = min(234, b * 1.04 + 5)

    return "#{:02x}{:02x}{:02x}".format(int(r), int(g), int(b))


# Curated real Broward College Central Campus & FAU Davie building specs
KNOWN_BUILDINGS = [
    # (lat, lon, max_dist_deg, name, height_m, style, roof)
    (26.08013, -80.23758, 0.00045, "Building 108 · Parking Garage", 16.5, "garage", "garage"),
    (26.07980, -80.23546, 0.00045, "Building 17 · University/College Library", 19.0, "bc_glass", "flat"),
    (26.07931, -80.23408, 0.00045, "Building 19 · Student Services & Seahawk Cafe", 14.0, "bc_glass", "flat"),
    (26.07849, -80.23640, 0.00045, "Building 4 · Bailey Hall (Performing Arts)", 16.0, "bc_stucco", "theater"),
    (26.08165, -80.23537, 0.00045, "Building 49 · FAU Liberal Arts", 17.5, "fau_brick", "flat"),
    (26.08198, -80.23409, 0.00045, "Building 52 · FAU Education & Science", 17.5, "fau_brick", "flat"),
    (26.08257, -80.23576, 0.00045, "Building 54 · FAU Student Union & Oasis Lounge", 12.0, "fau_brick", "flat"),
    (26.08068, -80.23675, 0.00040, "Building 1008 · Health Science Simulation Center", 14.0, "bc_glass", "flat"),
    (26.08138, -80.23180, 0.00045, "Building 22 · Institute of Public Safety", 12.5, "bc_modern", "flat"),
    (26.08058, -80.23197, 0.00045, "Building 21 · Institute of Public Safety", 12.5, "bc_modern", "flat"),
    (26.07978, -80.23455, 0.00035, "Building 16 · Buehler Planetarium & Observatory", 9.0, "bc_modern", "dome"),
    (26.08045, -80.23482, 0.00035, "Building 15 · Science Rotunda", 10.5, "bc_stucco", "flat"),
    (26.08183, -80.23619, 0.00040, "Building 10 · Gym & Seahawk Athletics", 11.5, "bc_stucco", "flat"),
    (26.07820, -80.23571, 0.00035, "Building 3 · Honors College & Honors Lounge", 11.5, "bc_honors", "flat"),
    (26.08033, -80.23598, 0.00035, "Building 8 · Health Sciences", 13.0, "bc_stucco", "flat"),
    (26.07985, -80.23605, 0.00035, "Building 7 · Science & Math Hall", 12.5, "bc_stucco", "flat"),
    (26.08100, -80.23565, 0.00035, "Building 9 · Business & Communications", 13.0, "bc_stucco", "flat"),
    (26.08105, -80.23433, 0.00035, "Building 13 · Architecture & Engineering", 11.5, "bc_stucco", "flat"),
    (26.07910, -80.23672, 0.00035, "Building 5 · The College Academy", 11.0, "bc_stucco", "flat"),
    (26.07883, -80.23718, 0.00035, "Building 6 · Fine Arts Theatre & Art Gallery", 10.5, "bc_stucco", "flat"),
]


def classify_building(lat, lon, area, tags):
    for klat, klon, maxd, kname, kh, kstyle, kroof in KNOWN_BUILDINGS:
        if math.hypot(lat - klat, lon - klon) <= maxd:
            return kname, kh, kstyle, kroof

    name = tags.get("name", "")
    btype = tags.get("building", "yes").lower()
    levels = tags.get("building:levels")
    height_tag = tags.get("height")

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
        return name or "Davie Apartments", round(h, 1), "apartment", "hipped"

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
        style = "fau_brick" if ("fau" in name.lower()) else ("bc_modern" if area > 2000 else "bc_stucco")
        return name or "Campus Building", round(h, 1), style, "flat"

    h = explicit_h or (7.5 if area > 1000 else 5.8)
    return name or "Commercial Building", round(h, 1), "commercial", "flat"


def main():
    sat_img = Image.open(os.path.join(OUT_DIR, "assets", "satellite_ground.jpg")).convert("RGB")

    mx0, my0 = lonlat_to_merc(WEST, SOUTH)
    mx1, my1 = lonlat_to_merc(EAST, NORTH)
    mid_lat = (SOUTH + NORTH) * 0.5
    merc_to_meters = math.cos(math.radians(mid_lat))

    cx_m = (mx0 + mx1) * 0.5
    cy_m = (my0 + my1) * 0.5
    width_m = (mx1 - mx0) * merc_to_meters
    depth_m = (my1 - my0) * merc_to_meters

    def lonlat_to_local(lon, lat):
        mx, my = lonlat_to_merc(lon, lat)
        x = (mx - cx_m) * merc_to_meters
        z = -(my - cy_m) * merc_to_meters
        return round(x, 2), round(z, 2)

    root = ET.parse(OSM_PATH).getroot()
    nodes = {n.attrib["id"]: (float(n.attrib["lat"]), float(n.attrib["lon"])) for n in root.findall("node")}

    buildings = []
    waters = []
    parkings = []

    for w in root.findall("way"):
        tags = {t.attrib["k"]: t.attrib["v"] for t in w.findall("tag")}
        nds = [nodes[nd.attrib["ref"]] for nd in w.findall("nd") if nd.attrib["ref"] in nodes]
        if len(nds) < 3:
            continue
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
            if abs(cx) > width_m * 0.495 or abs(cz) > depth_m * 0.495:
                continue

            name, height, style, roof = classify_building(avg_lat, avg_lon, area, tags)
            roof_hex = sample_roof_color(sat_img, cx, cz, width_m, depth_m)
            buildings.append({
                "n": name,
                "h": height,
                "s": style,
                "r": roof,
                "rc": roof_hex,
                "c": [cx, cz],
                "a": round(area),
                "p": pts
            })
        elif (tags.get("natural") == "water" or "water" in tags) and is_closed:
            pts = [lonlat_to_local(lon, lat) for lat, lon in nds[:-1]]
            if len(pts) >= 3 and poly_area_m2(pts) > 150:
                waters.append(pts)
        elif tags.get("amenity") == "parking" and is_closed:
            pts = [lonlat_to_local(lon, lat) for lat, lon in nds[:-1]]
            if len(pts) >= 3 and poly_area_m2(pts) > 250:
                parkings.append(pts)

    # Precompute exclusion bboxes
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

    # 1. Sample real 3D tree canopy positions directly from satellite_ground.jpg
    w_px, h_px = sat_img.size
    px = sat_img.load()
    random.seed(42)
    trees = []
    step_px = 20
    for py in range(14, h_px - 14, step_px):
        for pxx in range(14, w_px - 14, step_px):
            jx = pxx + random.randint(-6, 6)
            jy = py + random.randint(-6, 6)
            r, g, b = px[jx, jy]
            if not (g > r + 7 and g > b + 10 and 35 <= g <= 122 and r < 105 and b < 95):
                continue
            wx = (jx / w_px - 0.5) * width_m
            wz = (jy / h_px - 0.5) * depth_m
            blocked = False
            for x0, x1, z0, z1, poly in bld_bboxes:
                if x0 <= wx <= x1 and z0 <= wz <= z1 and point_in_poly(wx, wz, poly):
                    blocked = True
                    break
            if blocked:
                continue
            for x0, x1, z0, z1, poly in water_bboxes:
                if x0 <= wx <= x1 and z0 <= wz <= z1 and point_in_poly(wx, wz, poly):
                    blocked = True
                    break
            if blocked:
                continue
            kind = 1 if random.random() < 0.28 else 0
            scale = round(random.uniform(0.78, 1.32), 2)
            trees.append([round(wx, 1), round(wz, 1), kind, scale])

    if len(trees) > 1500:
        random.shuffle(trees)
        trees = trees[:1500]

    # 2. Generate realistic parked 3D cars neatly aligned along each parking lot's true orientation!
    random.seed(108)
    cars = []
    for poly in parkings:
        ang = longest_edge_angle(poly)
        ca, sa = math.cos(ang), math.sin(ang)
        cx = sum(p[0] for p in poly) / len(poly)
        cz = sum(p[1] for p in poly) / len(poly)
        # Project polygon into its own aligned local frame (u along rows, v across aisles)
        lpts = [((p[0] - cx) * ca + (p[1] - cz) * sa, -(p[0] - cx) * sa + (p[1] - cz) * ca) for p in poly]
        u0, u1 = min(p[0] for p in lpts) + 4, max(p[0] for p in lpts) - 4
        v0, v1 = min(p[1] for p in lpts) + 4, max(p[1] for p in lpts) - 4
        if u1 - u0 < 10 or v1 - v0 < 10:
            continue

        # Park cars in realistic rows spaced 14m apart, stalls 3.4m wide, ~42% occupancy
        v = v0 + 2.5
        while v < v1 - 2.0:
            u = u0 + 2.0
            while u < u1 - 2.0:
                if random.random() < 0.42:
                    wx = cx + u * ca - v * sa
                    wz = cz + u * sa + v * ca
                    if point_in_poly(wx, wz, poly):
                        # Make sure not inside any building (e.g., parking garage)
                        in_b = False
                        for x0, x1, z0, z1, bp in bld_bboxes:
                            if x0 <= wx <= x1 and z0 <= wz <= z1 and point_in_poly(wx, wz, bp):
                                in_b = True
                                break
                        if not in_b:
                            # Car faces perpendicular to the row (ang + pi/2)
                            car_rot = round(ang + math.pi * 0.5 + (math.pi if random.random() < 0.5 else 0), 2)
                            cars.append([round(wx, 1), round(wz, 1), car_rot, random.randint(0, 6)])
                u += 3.5
            v += 13.5

    if len(cars) > 520:
        random.shuffle(cars)
        cars = cars[:520]

    # 3. Complete Broward College & FAU Central Campus building + highlight landmarks!
    # type: 'highlight' (gold star student spots), 'bc', 'fau', 'water', 'rec'
    raw_landmarks = [
        # Highlighted student spots & lounges
        ("3", "Honors College & Honors Lounge", -80.23571, 26.07820, "highlight", "Building 3 · Robert 'Bob' Elmore Honors College & Student Honors Lounge"),
        ("17", "Library & Study Commons", -80.23546, 26.07980, "highlight", "Building 17 · 4-Story University/College Library, Quiet Study & Tutoring"),
        ("19", "Student Life & Seahawk Cafe", -80.23408, 26.07931, "highlight", "Building 19 · Student Life (Rm 101), Bookstore, Admissions & Cafe"),
        ("54", "FAU Student Union & Oasis Lounge", -80.23576, 26.08257, "highlight", "Building 54 · Oasis Lounge, Heritage Hall, Dining & Computer Lounge"),
        ("16", "Buehler Planetarium", -80.23455, 26.07978, "highlight", "Building 16 · Observatory Dome & Free Public Planetarium Shows"),
        ("4", "Bailey Hall", -80.23640, 26.07849, "highlight", "Building 4 · Performing Arts Center & Main Concert Hall"),
        ("6", "Fine Arts & Art Gallery", -80.23718, 26.07883, "highlight", "Building 6 · Rosemary Duffy Larson Art Gallery & Fine Arts Theatre"),
        ("Q", "Central Quad & Gazebo", -80.23495, 26.08220, "highlight", "Landscaped Diamond Walkway Quad & Campus Gathering Lawn"),

        # All other Broward College & FAU academic buildings
        ("5", "College Academy", -80.23672, 26.07910, "bc", "Building 5 · The College Academy at Broward College"),
        ("7", "Science & Math Hall", -80.23605, 26.07985, "bc", "Building 7 · Biological, Physical Sciences & Math"),
        ("8", "Health Sciences", -80.23598, 26.08033, "bc", "Building 8 · Health Sciences & Classrooms"),
        ("1008", "Health Sim Center", -80.23675, 26.08068, "bc", "Building 1008 · Health Sciences Simulation Center (HSSC)"),
        ("9", "Business & Comms", -80.23565, 26.08100, "bc", "Building 9 · Business Administration, Communications & Nursing"),
        ("10", "Gym & Athletics", -80.23619, 26.08183, "bc", "Building 10 · Seahawk Gymnasium & Athletics"),
        ("11", "Wellness Center", -80.23695, 26.08160, "bc", "Building 11 · Student Wellness & Fitness Center"),
        ("13", "Architecture & Eng.", -80.23433, 26.08105, "bc", "Building 13 · Architecture, Engineering & Classrooms"),
        ("15", "Science Rotunda", -80.23482, 26.08045, "bc", "Building 15 · Circular Science Lecture Hall"),
        ("21", "Public Safety (IPS)", -80.23197, 26.08058, "bc", "Buildings 21 & 22 · Institute of Public Safety"),
        ("27", "Int'l Services (ISSO)", -80.23415, 26.08145, "bc", "Building 27 · International Student Enrollment Services"),
        ("108", "Parking Garage", -80.23758, 26.08013, "bc", "Building 108 · 5-Level Student Parking Garage"),
        ("49", "FAU Liberal Arts", -80.23537, 26.08165, "fau", "Building 49 · FAU Liberal Arts & 3rd Floor Study Lounge"),
        ("52", "FAU Ed & Science", -80.23409, 26.08198, "fau", "Building 52 · FAU Education & Science Building"),

        # Lakes & Recreation
        ("ML", "Memorial Lake", -80.23110, 26.08015, "water", "Scenic Campus Lake along Seahawk Lane"),
        ("RP", "Reflection Pond", -80.23830, 26.07775, "water", "Southwest Campus Pond along College Ave"),
        ("WH", "Wetlands Habitat", -80.23360, 26.08420, "water", "Northern Natural Wetlands Lake & Wildlife Trail"),
        ("TC", "Tennis & Baseball", -80.23520, 26.08350, "rec", "Campus Tennis Courts & Intramural Baseball Field"),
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
        "cars": cars,
        "landmarks": landmarks
    }

    json_path = os.path.join(OUT_DIR, "data", "campus_data.json")
    with open(json_path, "w") as f:
        json.dump(scene_data, f, separators=(",", ":"))
    size_kb = os.path.getsize(json_path) / 1024.0
    print(f"Saved {json_path} ({size_kb:.1f} KB): {len(buildings)} buildings (with real roof colors), {len(trees)} trees, {len(cars)} parked cars, {len(landmarks)} landmarks")


if __name__ == "__main__":
    main()
