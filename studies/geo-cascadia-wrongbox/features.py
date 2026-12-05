"""Part 2 (2b): per item, per building box, the evidence each method uses. Pure geometry from the run's saved files
(no photo is read here except by M11, which has its own script). READ-ONLY on the repo.

    python features.py   -> features.json
Column rays: one ray per 4 px image column (161 per photo) from the camera, cast into every outline (no range cap other
than 60 m): first hit (outline, distance) and every outline it crosses. The target's visible columns V = columns whose
FIRST hit is the target; its total columns T = columns whose ray crosses the target at all.
"""
import json
import math
import os
from collections import defaultdict

from shapely.geometry import LineString, Point

import wb
from geo_cascadia.geo import pixel_to_bearing

STEP = 4
COLS = list(range(0, 641, STEP))
MAX_R = 60.0
CAM_H = wb.CFG.cam_h
FLOOR_M = 3.0


def cols_cast(a, cam, ph):
    """per image column: (bearing, [(dist, fp) sorted by distance])"""
    from shapely.geometry import box as sbox
    near = [int(i) for i in a.tree.query(sbox(cam[0] - MAX_R, cam[1] - MAX_R, cam[0] + MAX_R, cam[1] + MAX_R))]
    polys = [(a.fp_ids[i], a.footprints[i]) for i in near]
    out = []
    for u in COLS:
        b = pixel_to_bearing(ph["heading"], u, 640, ph["fov"])
        r = math.radians(b)
        ray = LineString([(cam[0] + 1.5 * math.sin(r), cam[1] + 1.5 * math.cos(r)), (cam[0] + MAX_R * math.sin(r), cam[1] + MAX_R * math.cos(r))])
        hits = []
        for fp, p in polys:
            it = ray.intersection(p)
            if not it.is_empty:
                hits.append((Point(cam).distance(it), fp))
        hits.sort()
        out.append((b, hits))
    return out


def inside_cam(a, cam):
    """outlines the camera stands in (their 'first hit' would be the camera's own building)"""
    p = Point(cam)
    return {a.fp_ids[int(i)] for i in a.tree.query(p) if a.footprints[int(i)].contains(p)}


def ground_dist(y2, ph):
    """the pipeline's rough ground-contact distance (geometry._rough_distance) from the box's bottom edge"""
    if y2 >= 640 - 4:
        return None
    ratio = (2.0 * y2 / 640 - 1.0) * math.tan(math.radians(ph["fov"]) / 2.0)
    if ph["pitch"]:
        F = 320 / math.tan(math.radians(ph["fov"]) / 2)
        ang = math.atan((y2 - 320) / F) + math.radians(-ph["pitch"])
        return CAM_H / math.tan(ang) if ang > 0.01 else None
    if ratio <= 0.01:
        return None
    return CAM_H / ratio


def iou1(a, b):
    a, b = set(a), set(b)
    return len(a & b) / len(a | b) if a | b else 0.0


def main():
    with open(os.path.join(wb.HERE, "sample.json"), encoding="utf-8") as f:
        rows = json.load(f)
    ctx = Ctx()
    out = [compute(r, ctx) for r in rows]
    with open(os.path.join(wb.HERE, "features.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
    print("items", len(out), "boxes", sum(len(o["boxes"]) for o in out))


class Ctx:
    """per-area caches of the run files"""
    def __init__(self, area_fn=None):
        self.area_fn = area_fn or wb.area
        self.c = {}

    def get(self, slug):
        if slug not in self.c:
            dets = wb.load(slug, "detections.json")
            self.c[slug] = (self.area_fn(slug), dets, {k: (v or {}).get("fp") for k, v in (wb.load(slug, "sign_links.json") or {}).items()},
                            {b["id"]: b for b in wb.load(slug, "export.json")["buildings"]}, wb.m0_assign(slug))
        return self.c[slug]


def compute(r, ctx):
    if True:
        slug = r["slug"]
        a, dets, links, exp, m0 = ctx.get(slug)
        ph = r["photo"]
        F = 320 / math.tan(math.radians(ph["fov"]) / 2)
        cam = a.L(*r["camera"])
        own = inside_cam(a, cam)
        cc = cols_cast(a, cam, ph)
        first = []
        for b, hits in cc:
            h = [x for x in hits if x[1] not in own]
            first.append(h[0] if h else (None, None))
        tgt = r["bid"]
        V = [i for i, (d, fp) in enumerate(first) if fp == tgt]
        T = [i for i, (b, hits) in enumerate(cc) if any(fp == tgt for _d, fp in hits)]
        dV = sorted(first[i][0] for i in V)
        d_t = dV[len(dV) // 2] if dV else None
        if d_t is None:                                       # hidden: its nearest crossing along the photo
            dT = sorted(min(d for d, fp in cc[i][1] if fp == tgt) for i in T)
            d_t = dT[len(dT) // 2] if dT else Point(cam).distance(a.footprints[a.idx_of[tgt]])
        floors = (((exp.get(tgt) or {}).get("attributes") or {}).get("floors") or {}).get("value")
        h_t = (floors * FLOOR_M + 1.0) if isinstance(floors, (int, float)) and floors else 7.0
        # other cameras' rays at the target (M0's own choices in other panoramas) for M8
        other = []
        for i, (fp, _d) in m0.items():
            dd = dets[i]
            if fp == tgt and dd["pano_id"] != ph["pano_id"]:
                other.append((a.L(dd["camera_lat"], dd["camera_lon"]), wb.bearing(dd)))
        signs = [(dets[i], links.get(os.path.basename(dets[i].get("crop") or ""))) for i in r["det_ids"] if dets[i]["cls"] == "signboard"]
        # every outline seen in the photo: visible columns per outline (M7)
        vis = defaultdict(list)
        for i, (d, fp) in enumerate(first):
            if fp:
                vis[fp].append(i)
        boxes = []
        for lab, di in r["labels"].items():
            if not lab[0].isdigit():
                continue
            d = dets[di]
            span = [i for i, u in enumerate(COLS) if d["x1"] <= u <= d["x2"]]
            if not span:
                span = [min(range(len(COLS)), key=lambda i: abs(COLS[i] - (d["x1"] + d["x2"]) / 2))]
            # M1: fraction of the box's columns whose first hit is the target; M1c: its centre column (M0 per box)
            m1 = sum(first[i][1] == tgt for i in span) / len(span)
            ci = min(range(len(COLS)), key=lambda i: abs(COLS[i] - d["u"]))
            dg = ground_dist(d["y2"], ph)
            # M5 alt: the distance to whatever the box's centre column hits first
            # M6: expected top edge
            y_exp = 320 - F * math.tan(math.atan((h_t - CAM_H) / d_t) - math.radians(ph["pitch"])) if d_t else None
            # M8: candidate's centre ray vs the other cameras' rays at the target
            m8 = None
            if other:
                bb = math.radians(wb.bearing(d))
                ds = []
                for (ox, oy), ob in other:
                    o = math.radians(ob)
                    den = math.sin(bb) * math.cos(o) - math.cos(bb) * math.sin(o)
                    if abs(den) < math.sin(math.radians(15)):
                        continue
                    t = ((ox - cam[0]) * math.cos(o) - (oy - cam[1]) * math.sin(o)) / den
                    if t <= 0 or t > MAX_R:
                        continue
                    P = Point(cam[0] + t * math.sin(bb), cam[1] + t * math.cos(bb))
                    ds.append(a.footprints[a.idx_of[tgt]].distance(P))
                m8 = sorted(ds)[len(ds) // 2] if ds else None
            # M9: signs linked to the target inside this box (>= 50 % of the sign's area)
            def inside(s):
                ix = max(0, min(s["x2"], d["x2"]) - max(s["x1"], d["x1"]))
                iy = max(0, min(s["y2"], d["y2"]) - max(s["y1"], d["y1"]))
                return ix * iy >= 0.5 * (s["x2"] - s["x1"]) * (s["y2"] - s["y1"])
            m9 = sum(1 for s, fp in signs if fp == tgt and inside(s))
            m9_other = sum(1 for s, fp in signs if fp and fp != tgt and inside(s))
            boxes.append({
                "label": lab, "det": di, "conf": d["conf"], "x1": d["x1"], "x2": d["x2"], "y1": d["y1"], "y2": d["y2"],
                "m0": di == r["m0_det"], "m1": round(m1, 3), "m1c": first[ci][1] == tgt,
                "centre_first": first[ci][1], "centre_first_d": first[ci][0],
                "m2": round(iou1(span, T), 3), "m3": round(iou1(span, V), 3),
                "w_box": len(span), "w_vis": len(V),
                "m4": round(min(len(span), len(V)) / max(len(span), len(V)), 3) if V else 0.0,
                "ground_d": dg, "m5": round(abs(math.log(dg / d_t)), 3) if dg and d_t else None,
                "y_exp": y_exp, "m6": round(abs(max(d["y1"], 0) - max(y_exp, 0)) / 640, 3) if y_exp is not None else None,
                "m8": m8, "m9": m9, "m9_other": m9_other,
                "m10": round(1 - abs((d["x1"] + d["x2"]) / 2 - 320) / 320, 3),
                "faced": d.get("footprint_faced") == tgt,
                "vis_other": {fp: round(iou1(span, cols), 3) for fp, cols in vis.items() if fp != tgt and iou1(span, cols) > 0},
            })
        return ({"n": r.get("n"), "split": r.get("split"), "slug": slug, "bid": tgt, "strata": r.get("strata"), "d_t": d_t,
                    "vis_cols": len(V), "tot_cols": len(T), "vis_frac": round(len(V) / len(T), 3) if T else 0.0,
                    "n_other_rays": len(other), "floors": floors, "h_t": h_t, "boxes": boxes,
                    "outlines_vis": {fp: len(c) for fp, c in vis.items()}})


if __name__ == "__main__":
    main()
