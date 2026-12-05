"""Part 2: the evaluation items and their strata. An item = (area, building, the photo the app shows for it), restricted
to photos Google still serves (Part 1 restored none). READ-ONLY on the repo.

    python items.py            -> items_all.json (every eligible item, with strata) + prints counts
"""
import json
import math
import os
from collections import Counter, defaultdict

from shapely.geometry import LineString, Point
from shapely.ops import unary_union

import wb

OUT = os.path.join(wb.HERE, "items_all.json")


def served_check(slug):
    c = wb.load(slug, "photo_check.json", {}) or {}
    gone = {r["old_pano"] for r in c.get("references") or []}
    return lambda pano: pano not in gone


def photo_of(slug, b, bv):
    """the photo the app shows first for this building: the attribute view (with its stored box), else the pipeline's
    best box (building_views), else none (no building box was ever matched)"""
    ev = b.get("evidence") or {}
    av = ev.get("attribute_view")
    if av and all(av.get(k) is not None for k in ("x1", "y1", "x2", "y2")):
        return {"key": "attr", "pano_id": av["pano_id"], "heading": float(av["heading"]), "pitch": float(av.get("pitch") or 0),
                "fov": float(av.get("fov") or 90), "box": [av[k] for k in ("x1", "y1", "x2", "y2")]}
    q = bv.get(b["id"])
    if q:
        return {"key": "best", "pano_id": q["pano_id"], "heading": float(q["heading"]), "pitch": float(q.get("pitch") or 0),
                "fov": float(q.get("fov") or 90), "box": [q[k] for k in ("x1", "y1", "x2", "y2")]}
    return None


def view_boxes(dets, ph):
    """every detection in that photo, in detections.json order (indices kept)"""
    return [(i, d) for i, d in enumerate(dets) if d["pano_id"] == ph["pano_id"] and float(d["heading"]) == ph["heading"]
            and float(d["pitch"]) == ph["pitch"] and float(d["fov"]) == ph["fov"]]


def iou(a, b):
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    if inter <= 0:
        return 0.0
    return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)


def strata(slug, a, b, fp_poly, cam, m0_cams, street_lines):
    """the 2a strata for one item"""
    s = set()
    s.add("multi_camera" if m0_cams >= 2 else "single_camera")
    area = fp_poly.area
    if area >= 500:
        s.add("large_outline")
    near = [p for p in a.tree.query(fp_poly.buffer(0.5))]
    others = [a.footprints[int(i)] for i in near if a.fp_ids[int(i)] != b["id"]]
    if any(o.distance(fp_poly) < 0.5 for o in others):
        s.add("row_attached")
    # small in front of big: a larger outline (>= 2x) behind the target, inside the camera's lines through the target
    C = Point(cam)
    xs = [math.atan2(x - cam[0], y - cam[1]) for x, y in fp_poly.exterior.coords]
    ref = xs[0]
    rel = [((t - ref + math.pi) % (2 * math.pi)) - math.pi for t in xs]
    lo, hi = ref + min(rel), ref + max(rel)
    dt = C.distance(fp_poly)
    for o in others:
        if o.area < 2 * area:
            continue
        cen = o.representative_point()
        t = math.atan2(cen.x - cam[0], cen.y - cam[1])
        tr = ((t - ref + math.pi) % (2 * math.pi)) - math.pi + ref
        wedge = LineString([cam, (cam[0] + 45 * math.sin(lo), cam[1] + 45 * math.cos(lo))]).union(
            LineString([cam, (cam[0] + 45 * math.sin(hi), cam[1] + 45 * math.cos(hi))]))
        if (lo <= tr <= hi or wedge.intersects(o)) and C.distance(o) > dt + 1.0:
            s.add("small_in_front_of_big")
            break
    if dt > 12.0:
        s.add("far_from_camera")
    # corner: two roads (OpenStreetMap, the app's local copy, read-only) within 8 m of the outline, >= 45 deg apart
    dirs = []
    for ln in street_lines:
        if ln.distance(fp_poly) > 8.0:
            continue
        seg = min(zip(ln.coords[:-1], ln.coords[1:]), key=lambda sg: LineString(sg).distance(fp_poly))
        dirs.append(math.degrees(math.atan2(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1])) % 180)
    if any(min(abs(x - y), 180 - abs(x - y)) >= 45 for i, x in enumerate(dirs) for y in dirs[i + 1:]):
        s.add("corner")
    s.add("microsoft_outline" if b["id"].startswith("ms_") else "osm_outline")
    s.add("ward29" if slug == "ward29" else "trichy" if slug.startswith("trichy") else "small_streets")
    return s


def roads(a):
    """OpenStreetMap roads around the area (not service / footways), as local-metre lines"""
    from app import mapdata
    mnx, mny, mxx, mxy = a.poly_ll.bounds
    out = []
    for w in mapdata.roads_in_box(mny, mnx, mxy, mxx) or []:
        if w["tags"].get("highway") in ("service", "footway", "path", "steps", "cycleway", "pedestrian", "track"):
            continue
        pts = [a.L(g["lat"], g["lon"]) for g in w["geometry"]]
        if len(pts) >= 2:
            out.append(LineString(pts))
    return out


def main():
    rows = []
    for slug in sorted(os.listdir(wb.AREAS)):
        exp = wb.load(slug, "export.json")
        dets = wb.load(slug, "detections.json")
        if not exp or not dets:
            continue
        a = wb.area(slug)
        bv = {q["fp"]: q for q in wb.load(slug, "building_views.json") or []}
        served = served_check(slug)
        m0 = wb.m0_assign(slug)
        cams_of = defaultdict(set)
        for i, (fp, _d) in m0.items():
            if fp:
                cams_of[fp].add(dets[i]["pano_id"])
        sl = roads(a)
        for b in exp["buildings"]:
            ph = photo_of(slug, b, bv)
            if not ph or not served(ph["pano_id"]):
                continue
            k = a.idx_of.get(b["id"])
            if k is None:
                continue
            boxes = view_boxes(dets, ph)
            bld = [(i, d) for i, d in boxes if d["cls"] == "building"]
            if not bld:
                continue
            m0i = max(bld, key=lambda t: iou(ph["box"], (t[1]["x1"], t[1]["y1"], t[1]["x2"], t[1]["y2"])))
            if iou(ph["box"], (m0i[1]["x1"], m0i[1]["y1"], m0i[1]["x2"], m0i[1]["y2"])) < 0.5:
                continue
            d0 = boxes[0][1]
            cam = a.L(d0["camera_lat"], d0["camera_lon"])
            st = strata(slug, a, b, a.footprints[k], cam, len(cams_of[b["id"]]), sl)
            rows.append({"slug": slug, "bid": b["id"], "street": b.get("street"), "photo": ph, "camera": [d0["camera_lat"], d0["camera_lon"]],
                         "source": d0.get("source"), "det_ids": [i for i, _ in boxes], "m0_det": m0i[0],
                         "n_building_boxes": len(bld), "m0_cameras": len(cams_of[b["id"]]), "strata": sorted(st)})
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(rows, f)
    print("eligible items", len(rows))
    print(Counter(s for r in rows for s in r["strata"]))
    print("by area", Counter(r["slug"] for r in rows))
    print("photos with >= 2 building boxes", sum(r["n_building_boxes"] >= 2 for r in rows))


if __name__ == "__main__":
    main()
