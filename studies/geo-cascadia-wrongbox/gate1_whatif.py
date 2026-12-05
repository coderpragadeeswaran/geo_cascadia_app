"""2c (reporting only): what the dev-chosen box method would do to Gate 1. For every building and every photo where
today's rule (M0) gave it a box, the method re-decides which box (or none) is the building's; the production position
rule (buildloc.predict_positions, unchanged) is re-run on those rays and scored like Trust's "camera-derived" row
(distance to the OSM front-wall centre, tools/eval_gate1.py). Nothing is written to the repo.

    python gate1_whatif.py [method name in methods.json]
"""
import json
import math
import os
import statistics
import sys
from collections import defaultdict

import wb  # noqa: F401  (sets the read-only map source first)
sys.path.insert(0, os.path.join(wb.REPO, "tools"))
from shapely.geometry import MultiLineString, Point, Polygon  # noqa: E402

import building_positions as BP  # noqa: E402  (repo tool, imported read-only; its write() is never called)
from geo_cascadia.buildloc import building_rays, predict_positions, road_facing_edge  # noqa: E402

import evaluate as EV  # noqa: E402
import features as FE  # noqa: E402

AREAS = ("ward29", "trichy_bharathidasan_salai")


def stats(xs):
    v = sorted(xs)
    return {"n": len(v), "median_m": round(statistics.median(v), 2) if v else None,
            "within_3_5_pct": round(100 * sum(x <= 3.5 for x in v) / len(v), 1) if v else None}


def score(slug, area, pos, blds):
    F = area.frame
    sl = BP.street_lines(slug, F)
    allg = MultiLineString([g for m in sl.values() for g in m.geoms]) if sl else None
    out = []
    for b in blds:
        p = pos.get(b["building_id"])
        if not p or p["method"] not in ("triangulated", "wall_hit"):
            continue
        poly = Polygon([F.xy(q[0], q[1]) for q in b["footprint_latlon"]])
        edge = road_facing_edge(poly, sl.get(b.get("street")) or allg)
        if edge is None:
            continue
        out.append(edge.interpolate(0.5, normalized=True).distance(Point(F.xy(p["lat"], p["lon"]))))
    return out


def main(name):
    m = json.load(open(os.path.join(wb.HERE, "methods.json")))[name]
    fn, p = getattr(EV, m["fn"]), m["p"]
    cfg = wb.CFG
    res = {}
    for slug in AREAS:
        area, dets, blds = BP.area_model(slug, cfg)
        ctx = FE.Ctx(area_fn=lambda s, a=area: a)
        rays = building_rays(dets, area)
        idx = [i for i, d in enumerate(dets) if d["cls"] == "building" and d.get("geom_ok")]
        ray_of = dict(zip(idx, rays))
        base = predict_positions(dets, area, blds, BP.street_lines(slug, area.frame), cfg, rays=rays)
        # (building, photo) pairs M0 made; the photo's boxes
        view_dets = defaultdict(list)
        for i, d in enumerate(dets):
            view_dets[(d["pano_id"], float(d["heading"]), float(d["pitch"]), float(d["fov"]))].append(i)
        pairs = {}
        for i, r in ray_of.items():
            if r["fp"] is None:
                continue
            d = dets[i]
            k = (r["fp"], (d["pano_id"], float(d["heading"]), float(d["pitch"]), float(d["fov"])))
            if k not in pairs or d["conf"] > dets[pairs[k]]["conf"]:
                pairs[k] = i
        new, changed, dropped = [], 0, 0
        for (fp, vk), i0 in pairs.items():
            if fp not in area.idx_of:
                continue
            ids = view_dets[vk]
            bld = [j for j in ids if dets[j]["cls"] == "building"]
            d0 = dets[i0]
            row = {"slug": slug, "bid": fp, "photo": {"pano_id": vk[0], "heading": vk[1], "pitch": vk[2], "fov": vk[3]},
                   "camera": [d0["camera_lat"], d0["camera_lon"]], "det_ids": ids, "m0_det": i0,
                   "labels": {str(k + 1): j for k, j in enumerate(bld)}}
            it = FE.compute(row, ctx)
            a = fn(it, p)
            if a[0] != "box":
                dropped += 1
                continue
            j = row["labels"][a[1]]
            if j not in ray_of:
                dropped += 1
                continue
            changed += j != i0
            new.append({**ray_of[j], "fp": fp})
        what = predict_positions(dets, area, blds, BP.street_lines(slug, area.frame), cfg, rays=new)
        res[slug] = {"pairs": len(pairs), "box_changed": changed, "no_box_now": dropped,
                     "today": stats(score(slug, area, base, blds)), "with_method": stats(score(slug, area, what, blds)),
                     "methods_today": dict(sorted(Counter(v["method"] for v in base.values()).items())),
                     "methods_with": dict(sorted(Counter(v["method"] for v in what.values()).items()))}
        print(slug, json.dumps(res[slug]))
    json.dump({name: res}, open(os.path.join(wb.HERE, "gate1_whatif.json"), "w"), indent=1)


from collections import Counter  # noqa: E402

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "all geometric (M1-M10)")
