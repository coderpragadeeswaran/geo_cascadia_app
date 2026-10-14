r"""study_not_faced.py — D69 study (changes nothing in the app): why did no planned photo face Ward 29's Overture buildings
that are visible from the street and sit on an OpenStreetMap / Microsoft outline ("in OSM, but no photo faced it")?

15 of them are drawn at random with a fixed seed. Each gets ONE reason, the first rule that applies (rules fixed in this
file before any sample was looked at):
  1. split      Overture splits one OSM building: the OSM / Microsoft outline it overlaps is also overlapped (>= 50 % of the
                smaller) by another Overture outline.
  2. cross      reached by a cross-street ray: every street-line ray that meets it first starts on a street other than the
                one nearest to it.
  3. gap        gap between camera stops: on its nearest street, the nearest camera position is more than GAP_M along the
                street from the point of the street nearest to the building.
  4. setback    set back but first-hit: more than SETBACK_M from the street line, and a perpendicular ray meets it first.
  5. other      none of the above.
Writes docs/studies/d69_not_faced/: one plan image (SVG) per building and README.md with the table and the split.
Reads the area's files and (read only) the app's local OpenStreetMap / Microsoft outlines.

    backend\.venv\Scripts\python tools\study_not_faced.py [--slug ward29] [--n 15] [--seed 69]
"""
import argparse
import json
import math
import os
import random
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "tools"), os.path.join(ROOT, "backend")]

import numpy as np  # noqa: E402
import shapely  # noqa: E402
from shapely.geometry import LineString, Point  # noqa: E402
from shapely.strtree import STRtree  # noqa: E402

import overture_compare as oc  # noqa: E402

OUT = os.path.join(ROOT, "docs", "studies", "d69_not_faced")
GAP_M = 10.0
SETBACK_M = 10.0
LABEL = {"split": "Overture splits one OSM building", "cross": "reached by a cross-street ray",
         "gap": "gap between camera stops", "setback": "set back but first-hit", "other": "other"}


def rays_hitting(parts, names, ov, target):
    """the street-line rays (same rule as the coverage count) whose FIRST hit is Overture outline `target`:
    [(origin xy, end xy, street name, off-angle deg)]"""
    step, reach, obl = oc.VIS["step_m"], oc.VIS["reach_m"], math.radians(oc.VIS["oblique_deg"])
    O, E, meta = [], [], []
    tg = ov[target]["g"]
    for line, name in zip(parts, names):
        if line.distance(tg) > reach:
            continue
        L = line.length
        for k in range(int(L // step) + 1):
            d = min(k * step, L)
            p, a, b = line.interpolate(d), line.interpolate(max(d - 1, 0)), line.interpolate(min(d + 1, L))
            tx, ty = b.x - a.x, b.y - a.y
            if tx == 0 and ty == 0:
                continue
            base = math.atan2(ty, tx)
            for side in (math.pi / 2, -math.pi / 2):
                for off in (0.0, obl, -obl):
                    t = base + side + off
                    O.append((p.x, p.y)); E.append((p.x + reach * math.cos(t), p.y + reach * math.sin(t)))
                    meta.append((name, round(math.degrees(off))))
    if not O:
        return []
    o_arr = np.array(O)
    rays = shapely.linestrings(np.stack([o_arr, np.array(E)], axis=1))
    geoms = np.empty(len(ov), dtype=object)
    geoms[:] = [o["g"] for o in ov]
    ri, gi = STRtree(geoms).query(rays, predicate="intersects")
    d = shapely.distance(shapely.points(o_arr[ri]), shapely.intersection(rays[ri], geoms[gi]))
    first = {}
    for r, g, dd in zip(ri.tolist(), gi.tolist(), d.tolist()):
        if r not in first or dd < first[r][0]:
            first[r] = (dd, g)
    return [(O[r], E[r], meta[r][0], meta[r][1], first[r][0]) for r in first if first[r][1] == target]


def svg(fr, focus_g, items, size=360, half=60.0):
    """a small plan, north up, `half` metres around the building. items: (kind, geom in metres)"""
    cx, cy = focus_g.centroid.x, focus_g.centroid.y
    sc = size / (2 * half)
    X = lambda x: (x - cx + half) * sc
    Y = lambda y: (cy + half - y) * sc
    style = {"overture": 'fill="#e9e6df" stroke="#a8a294" stroke-width="0.6"',
             "ours": 'fill="#c9d8ea" stroke="#5b7aa6" stroke-width="0.8"',
             "osm": 'fill="none" stroke="#2f62c9" stroke-width="1.4" stroke-dasharray="4 2"',
             "target": 'fill="#e2554f" fill-opacity="0.55" stroke="#b3201a" stroke-width="1.6"',
             "street": 'fill="none" stroke="#e08a1e" stroke-width="3" stroke-linecap="round" stroke-opacity="0.75"',
             "ray": 'stroke="#b3201a" stroke-width="0.7" stroke-opacity="0.7"',
             "view": 'stroke="#222" stroke-width="0.6" stroke-opacity="0.45" stroke-dasharray="2 2"'}
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size + 54}" viewBox="0 0 {size} {size + 54}" '
           'font-family="Segoe UI, Arial, sans-serif" font-size="10">',
           f'<rect width="{size}" height="{size}" fill="#fbfaf7" stroke="#ccc"/>',
           f'<clipPath id="c"><rect width="{size}" height="{size}"/></clipPath><g clip-path="url(#c)">']
    for kind, g in items:
        if kind in ("overture", "ours", "osm", "target"):
            polys = [g] if g.geom_type == "Polygon" else list(getattr(g, "geoms", []))
            for p in polys:
                pts = " ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in p.exterior.coords)
                out.append(f'<polygon points="{pts}" {style[kind]}/>')
        elif kind in ("street", "ray", "view"):
            pts = " ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in g.coords)
            out.append(f'<polyline points="{pts}" {style[kind]}/>')
        elif kind == "camera":
            out.append(f'<circle cx="{X(g.x):.1f}" cy="{Y(g.y):.1f}" r="3.2" fill="#111" stroke="#fff" stroke-width="1"/>')
    out.append("</g>")
    bar = 20 * sc
    out.append(f'<line x1="10" y1="{size - 12}" x2="{10 + bar:.1f}" y2="{size - 12}" stroke="#111" stroke-width="2"/>'
               f'<text x="{14 + bar:.1f}" y="{size - 8}">20 m</text><text x="{size - 18}" y="16" font-weight="700">N↑</text>')
    lg = [("#e2554f", "this Overture building"), ("#c9d8ea", "analysed (ours)"), ("#e9e6df", "other Overture"),
          ("#2f62c9", "OSM / Microsoft outline (dashed)"), ("#e08a1e", "street line"), ("#111", "camera position"),
          ("#b3201a", "street ray meeting it first"), ("#777", "a photo's aim (dotted)")]
    for i, (col, t) in enumerate(lg):
        x, y = 8 + (i % 2) * (size / 2), size + 14 + (i // 2) * 12
        out.append(f'<rect x="{x}" y="{y - 8}" width="9" height="9" fill="{col}"/><text x="{x + 13}" y="{y}">{t}</text>')
    out.append("</svg>")
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--slug", default="ward29")
    ap.add_argument("--n", type=int, default=15)
    ap.add_argument("--seed", type=int, default=69)
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    doc = json.load(open(os.path.join(oc.AREAS, a.slug, "overture.json"), encoding="utf-8"))
    pool = sorted((m for m in doc["coverage"]["missed_buildings"] if m["visible"] and m["reason"] == "not_faced"),
                  key=lambda m: m["id"])
    sample = random.Random(a.seed).sample(pool, a.n)
    ctx = oc.context(a.slug)
    fr, ov, ana = ctx["fr"], ctx["ov"], ctx["ana"]
    # street parts with their names (same lines as the coverage count)
    parts, names = [], []
    for s in oc._read(a.slug, "streets.json", []):
        for part in s.get("lines_latlon") or []:
            if len(part) > 1:
                parts.append(LineString([fr.xy(la, lo) for la, lo in part])); names.append(s.get("name"))
    idx = {o["id"]: i for i, o in enumerate(ov)}
    loc = [(i, k, fr.geom(g).buffer(0)) for i, k, g in oc.local_outlines(ctx["meta"]["box_wsen"])]
    loc_by = {i: g for i, _, g in loc}
    otree = STRtree([o["g"] for o in ov])
    plan = oc._read(a.slug, "plan.json", [])
    cams = [(Point(fr.xy(e["camera_lat"], e["camera_lon"])), e.get("street"), e) for e in plan]
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for m in sample:
        t = idx[m["id"]]
        tg = ov[t]["g"]
        osm = [loc_by[i] for i in m["osm_or_ms"] if i in loc_by]
        # 1. split: the OSM outline is also overlapped by another Overture outline
        split = any(any(j != t and oc.overlaps(ov[j]["g"], g) for j in (int(x) for x in otree.query(g))) for g in osm)
        hits = rays_hitting(parts, names, ov, t)
        near_i = min(range(len(parts)), key=lambda i: parts[i].distance(tg))
        near_name = names[near_i]
        cross = bool(hits) and all(h[2] != near_name for h in hits)
        # 3. gap: nearest camera on that street, measured along the street from the street point nearest the building
        line = parts[near_i]
        s0 = line.project(line.interpolate(line.project(tg.centroid)))
        on_street = [c for c in cams if c[1] == near_name and line.distance(c[0]) < 15]
        along = min((abs(line.project(c[0]) - s0) for c in on_street), default=float("inf"))
        setback = m["street_m"] > SETBACK_M and any(h[3] == 0 for h in hits)
        reason = "split" if split else "cross" if cross else "gap" if along > GAP_M else "setback" if setback else "other"
        # the plan: everything within 60 m
        box = tg.centroid.buffer(85)
        items = [("overture", ov[int(j)]["g"]) for j in otree.query(box) if int(j) != t]
        items += [("ours", g) for _, g, _ in ana if g is not None and g.intersects(box)]
        items += [("osm", g) for g in osm]
        items += [("street", p) for p in parts if p.intersects(box)]
        items += [("ray", LineString([h[0], (h[0][0] + (h[1][0] - h[0][0]) * h[4] / oc.VIS["reach_m"],
                                             h[0][1] + (h[1][1] - h[0][1]) * h[4] / oc.VIS["reach_m"])])) for h in hits[:12]]
        for c, _, e in cams:
            if c.distance(tg) < 45:
                items.append(("camera", c))
                for v in e.get("views") or []:
                    if v.get("pitch", 0) == 0 and v.get("dist_m"):
                        h = math.radians(v["heading"])
                        dd = max(v["dist_m"], 4)
                        items.append(("view", LineString([(c.x, c.y), (c.x + dd * math.sin(h), c.y + dd * math.cos(h))])))
        items.append(("target", tg))
        with open(os.path.join(OUT, f"{m['id'].replace(':', '_')}.svg"), "w", encoding="utf-8") as f:
            f.write(svg(fr, tg, items))
        rows.append({"id": m["id"], "street": near_name, "street_m": m["street_m"], "osm_or_ms": m["osm_or_ms"],
                     "first_hit_rays": len(hits), "rays_from": sorted(Counter(h[2] for h in hits).items()),
                     "camera_along_m": None if along == float("inf") else round(along, 1), "reason": reason})
        print(f"{m['id'][:14]:14} {reason:8} street {near_name!s:38.38} {m['street_m']:5.1f} m  rays {len(hits):3}"
              f"  cam {rows[-1]['camera_along_m']}  osm {m['osm_or_ms']}", flush=True)
    split_n = Counter(r["reason"] for r in rows)
    with open(os.path.join(OUT, "rows.json"), "w", encoding="utf-8") as f:
        json.dump({"slug": a.slug, "seed": a.seed, "pool": len(pool), "n": a.n, "rules": __doc__, "rows": rows,
                   "split": dict(split_n)}, f, ensure_ascii=False, indent=1)
    print("split:", {LABEL[k]: split_n.get(k, 0) for k in LABEL})


if __name__ == "__main__":
    main()
