r"""overture_compare.py — D68: building coverage and (if the gate passes) the places reference, from the saved files.
Rules: docs/OVERTURE_RULES.md (fixed before any result was looked at; amendments 2-4 after the first results; values in
data/overture/config.json). Writes data/areas/<slug>/overture.json; the API reads that file (database and offline mode
answer the same). Reads data/overture/<slug>/*.parquet, the area's export /
streets / plan, and the app's local OpenStreetMap + Microsoft outlines (D53, database) for the "why missed" reasons.

    backend\.venv\Scripts\python tools\overture_compare.py [slug ...]
    backend\.venv\Scripts\python tools\overture_compare.py --gate ward29        (step 3: places by category, no file written)
    backend\.venv\Scripts\python tools\overture_compare.py --places [slug ...]  (also the places reference)
"""
import argparse
import datetime as dt
import difflib
import json
import math
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "backend"), os.path.join(ROOT, "tools")]

from shapely import wkt as _wkt  # noqa: E402
from shapely.geometry import LineString, Point, Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402
from shapely.strtree import STRtree  # noqa: E402

AREAS = os.path.join(ROOT, "data", "areas")
OV = os.path.join(ROOT, "data", "overture")
OUT_FILE = "overture.json"

CONFIG = os.path.join(OV, "config.json")    # D68 rule values (visibility rays, dropped / generic words), read by the API too
with open(CONFIG, encoding="utf-8") as _f:
    CFG = json.load(_f)
REACH_M = 40.0               # old Y ("within 40 m"): Overture outlines this close to an analysed street line
VIS = CFG["visible"]         # new Y: buildings visible from the street (first outline a ray hits)
OVERLAP = 0.5                # same building: overlap >= 50 % of the smaller outline
SCOPE_M = 30.0               # places in scope: this close to an analysed street line (as Businesses vs OpenStreetMap)
NAME_M = 40.0                # same business: similar name and this close
NEAR_M = 15.0                # near each other, different name
RATIO = 0.80                 # similar name: difflib ratio of the normalised names
CONTAIN_MIN = 5              # ... or one contains the other, the shorter at least this many letters
GATE_MIN = 40                # fewer relevant Overture places than this (Ward 29) -> no places reference
COMMON = set(CFG["dropped_words"])
GENERIC = set(CFG["generic_words"]["words"])   # amendment 2: containment needs a word of the shorter name outside this list
# Overture basic categories / taxonomy roots that are NOT a business with a sign (see OVERTURE_RULES.md)
NOT_BUSINESS = re.compile(r"(religio|worship|temple|church|mosque|(?<!specialty_)school|college|universit|park\b|playground|"
                          r"(?<!home_and_)garden|"
                          r"government|public_service|civic|police|fire_station|post_office|bus_stop|bus_station|transit|"
                          r"train|airport|landmark|monument|residential|apartment|housing|neighborhood|structure_and_geography|"
                          r"natural|water|road|parking|toilet|atm\b|community_center|library|cemetery|military)", re.I)
ATTRIBUTION = "© Overture Maps Foundation"
LABEL = "Overture Places (open data, not an official register)"


# ------------------------------------------------------------------------------------------------------------ helpers
class Frame:
    def __init__(self, lat, lon):
        self.k = 111320 * math.cos(math.radians(lat))
        self.lat, self.lon = lat, lon

    def xy(self, la, lo):
        return ((lo - self.lon) * self.k, (la - self.lat) * 110540)

    def geom(self, g):
        from shapely.ops import transform
        return transform(lambda x, y, z=None: ((x - self.lon) * self.k, (y - self.lat) * 110540), g)


def _read(slug, name, default=None):
    p = os.path.join(AREAS, slug, name)
    if not os.path.isfile(p):
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def overture_rows(slug, theme):
    import duckdb
    c = duckdb.connect()
    c.execute("INSTALL spatial; LOAD spatial;")
    p = os.path.join(OV, slug, f"{theme}.parquet").replace("\\", "/")
    if theme == "buildings":
        q = f"SELECT id, source, ST_AsText(geometry) FROM read_parquet('{p}') WHERE ST_GeometryType(geometry) IN ('POLYGON','MULTIPOLYGON')"
        return [{"id": i, "source": s, "geom": _wkt.loads(g)} for i, s, g in c.execute(q).fetchall()]
    q = f"""SELECT id, name, basic_category, category, hierarchy, confidence, operating_status, source, ST_Y(geometry), ST_X(geometry)
            FROM read_parquet('{p}') WHERE ST_GeometryType(geometry) = 'POINT'"""
    return [dict(zip(("id", "name", "basic_category", "category", "hierarchy", "confidence", "operating_status", "source",
                      "lat", "lon"), r)) for r in c.execute(q).fetchall()]


def street_parts(slug, fr):
    out = []
    for s in _read(slug, "streets.json", []):
        for part in s.get("lines_latlon") or []:
            if len(part) > 1:
                out.append(LineString([fr.xy(la, lo) for la, lo in part]))
    return out


def street_lines(slug, fr):
    out = street_parts(slug, fr)
    return unary_union(out) if out else None


def overlaps(a, b):
    try:
        i = a.intersection(b).area
    except Exception:                                        # noqa: BLE001 - an invalid ring counts as no overlap
        return False
    return i >= OVERLAP * min(a.area, b.area) > 0


def local_outlines(box_wsen):
    """the app's local OSM + Microsoft outlines (D53) in the box: [(id, kind, shapely geom lon/lat)]"""
    from app.db import connect
    w, s, e, n = box_wsen
    with connect() as c:
        rows = c.execute("""select id, 'osm', ST_AsText(geom) from osm_buildings where geom && ST_MakeEnvelope(%s,%s,%s,%s,4326)
                            union all
                            select id::text, 'ms', ST_AsText(geom) from ms_buildings where geom && ST_MakeEnvelope(%s,%s,%s,%s,4326)""",
                         (w, s, e, n, w, s, e, n)).fetchall()
    return [(i, k, _wkt.loads(g)) for i, k, g in rows]


def faced(slug):
    """outline ids (and Microsoft points from ms_<lat>_<lon> ids) that a planned photo was aimed at"""
    ids, ms_pts = set(), []
    for e in _read(slug, "plan.json", []) or []:
        for v in e.get("views") or []:
            fp = v.get("footprint")
            if not fp:
                continue
            ids.add(fp)
            m = re.match(r"^ms_(-?\d+\.\d+)_(-?\d+\.\d+)$", fp)
            if m:
                ms_pts.append((float(m.group(1)), float(m.group(2))))
    return ids, ms_pts


# ------------------------------------------------------------------------------------------------------------ coverage
def context(slug):
    """the shared geometry of one area, in metres: street lines, every Overture outline, our analysed outlines"""
    meta = json.load(open(os.path.join(OV, slug, "overture.json"), encoding="utf-8"))
    exp = _read(slug, "export.json")
    B = exp["buildings"]
    lat0 = sum(b["lat"] for b in B) / len(B) if B else (meta["box_wsen"][1] + meta["box_wsen"][3]) / 2
    lon0 = sum(b["lon"] for b in B) / len(B) if B else (meta["box_wsen"][0] + meta["box_wsen"][2]) / 2
    fr = Frame(lat0, lon0)
    parts = street_parts(slug, fr)
    ov = overture_rows(slug, "buildings")
    for o in ov:
        o["g"] = fr.geom(o["geom"]).buffer(0)
    ana = []
    for b in B:
        ring = (b.get("footprint") or {}).get("polygon_latlon") or []
        g = Polygon([fr.xy(la, lo) for la, lo in ring]).buffer(0) if len(ring) >= 4 else None
        ana.append((b["id"], g, Point(fr.xy(b["lat"], b["lon"]))))
    return {"meta": meta, "exp": exp, "fr": fr, "parts": parts, "lines": unary_union(parts) if parts else None,
            "ov": ov, "ana": ana}


def visible(parts, ov):
    """indices of the Overture outlines visible from the street: walk each street line every step_m; at each point cast
    rays to both sides (perpendicular and +/- oblique_deg) up to reach_m; a building counts when it is the FIRST outline
    a ray hits. Every Overture outline in the downloaded box blocks."""
    import numpy as np
    import shapely
    step, reach, obl = VIS["step_m"], VIS["reach_m"], math.radians(VIS["oblique_deg"])
    origins, ends = [], []
    for line in parts:
        L = line.length
        if L <= 0:
            continue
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
                    origins.append((p.x, p.y))
                    ends.append((p.x + reach * math.cos(t), p.y + reach * math.sin(t)))
    if not origins or not ov:
        return set()
    o_arr = np.array(origins)
    rays = shapely.linestrings(np.stack([o_arr, np.array(ends)], axis=1))
    geoms = np.empty(len(ov), dtype=object)
    geoms[:] = [o["g"] for o in ov]
    ri, gi = STRtree(geoms).query(rays, predicate="intersects")
    d = shapely.distance(shapely.points(o_arr[ri]), shapely.intersection(rays[ri], geoms[gi]))
    first = {}
    for r, g, dd in zip(ri.tolist(), gi.tolist(), d.tolist()):
        if r not in first or dd < first[r][0]:
            first[r] = (dd, g)
    return {g for _, g in first.values()}


def coverage(slug, ctx=None):
    ctx = ctx or context(slug)
    meta, B, fr, lines, ov, ana = ctx["meta"], ctx["exp"]["buildings"], ctx["fr"], ctx["lines"], ctx["ov"], ctx["ana"]
    near_i = [i for i, o in enumerate(ov) if lines is not None and o["g"].distance(lines) <= REACH_M]
    vis_i = visible(ctx["parts"], ov)
    gtree = STRtree([g for _, g, _ in ana if g is not None])
    gids = [i for i, g, _ in ana if g is not None]
    gby = {i: g for i, g, _ in ana}
    pts = {i: p for i, _, p in ana}
    loc = [(i, k, fr.geom(g).buffer(0)) for i, k, g in local_outlines(meta["box_wsen"])]
    ltree = STRtree([g for _, _, g in loc]) if loc else None
    f_ids, f_ms = faced(slug)
    f_ms_xy = [Point(fr.xy(la, lo)) for la, lo in f_ms]
    found, missed, matched = set(), [], {}
    for i in near_i:
        o = ov[i]
        hit = None
        for j in gtree.query(o["g"]):
            bid = gids[int(j)]
            if overlaps(o["g"], gby[bid]) or o["g"].contains(pts[bid]):
                hit = bid
                break
        if hit is None:
            hit = next((bid for bid, p in pts.items() if o["g"].contains(p)), None)
        if hit:
            found.add(i)
            matched[i] = hit
            continue
        cands = [loc[int(j)] for j in ltree.query(o["g"])] if ltree is not None else []
        cands = [(k_, kind, g) for k_, kind, g in cands if overlaps(o["g"], g)]
        if not cands:
            reason = "overture_only"
        else:
            is_faced = any((kind == "osm" and k_ in f_ids) or (kind == "ms" and any(g.contains(p) for p in f_ms_xy)) for k_, kind, g in cands)
            reason = "other" if is_faced else "not_faced"
        c = o["geom"].centroid
        missed.append({"id": o["id"], "reason": reason, "visible": i in vis_i, "source": o["source"],
                       "lat": round(c.y, 7), "lon": round(c.x, 7), "street_m": round(o["g"].distance(lines), 1),
                       "osm_or_ms": [k_ for k_, _, _ in cands][:3],
                       "ring": [[round(y, 7), round(x, 7)] for x, y in (o["geom"].exterior.coords if o["geom"].geom_type == "Polygon"
                                                                          else max(o["geom"].geoms, key=lambda q: q.area).exterior.coords)]})
    vis_near = [i for i in near_i if i in vis_i]          # a ray is at most reach_m long, so visible ones are all within 40 m
    mv = [m for m in missed if m["visible"]]
    reasons, reasons_all = Counter(m["reason"] for m in mv), Counter(m["reason"] for m in missed)
    band = lambda d: "0-10" if d <= 10 else "10-20" if d <= 20 else "20-40"
    bands, bands_all = Counter(band(m["street_m"]) for m in mv), Counter(band(m["street_m"]) for m in missed)
    ctx["matched"] = matched                              # Overture index -> our building id (the recall check uses it)
    # D69: each of OUR analysed buildings against Overture's visible set (explains "373 checked" vs X): in the visible set /
    # its Overture outline is hidden behind another outline (no ray meets it first) / no Overture outline overlaps it
    otree = STRtree([o["g"] for o in ov]) if ov else None
    ours = Counter()
    ours_ids = {"behind": [], "no_overture": []}
    for bid, g, p in ana:
        shape = g if g is not None else p
        hits = [int(j) for j in otree.query(shape)] if otree is not None else []
        hits = [j for j in hits if (g is not None and overlaps(ov[j]["g"], g)) or ov[j]["g"].contains(p)]
        k = "visible" if any(j in vis_i for j in hits) else "behind" if hits else "no_overture"
        ours[k] += 1
        if k != "visible":
            ours_ids[k].append(bid)
    return {"release": meta["release"], "fetched": meta["fetched"], "reach_m": REACH_M,
            "visible_rule": {k: v for k, v in VIS.items() if not k.startswith("_")},
            "x_analysed": len(B),
            # Y (D68 fix): Overture buildings visible from the street; X = those that overlap one of our buildings
            "y_visible": len(vis_near), "x_visible": sum(1 for i in vis_near if i in found),
            "missed": len(mv), "missed_by_reason": {k: reasons.get(k, 0) for k in ("overture_only", "not_faced", "other")},
            "missed_by_street_m": {k: bands.get(k, 0) for k in ("0-10", "10-20", "20-40")},
            # the first estimate (kept as the smaller line): every outline within 40 m, including those behind the front row
            "y_overture": len(near_i), "y_analysed": len(found), "analysed_in_overture": len(set(matched.values())),
            "missed_within_40m": len(missed), "behind_front_row": len(missed) - len(mv),
            "missed_within_40m_by_reason": {k: reasons_all.get(k, 0) for k in ("overture_only", "not_faced", "other")},
            "missed_within_40m_by_street_m": {k: bands_all.get(k, 0) for k in ("0-10", "10-20", "20-40")},
            "y_by_source": dict(Counter(ov[i]["source"] or "unknown" for i in vis_near)),
            "ours_vs_visible": {k: ours.get(k, 0) for k in ("visible", "behind", "no_overture")}, "ours_not_visible_ids": ours_ids,
            "missed_buildings": missed}


# ------------------------------------------------------------------------------------------------------------ places
def words(s):
    t = re.sub(r"[^a-z0-9]+", " ", (s or "").lower())
    return [w for w in t.split() if w not in COMMON]


def norm(s):
    return "".join(words(s))


def tamil(s):
    s = (s or "").replace(" ", "")
    return bool(s) and sum("஀" <= ch <= "௿" for ch in s) > 0.5 * len(s)


def similar(a, b):
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    r = difflib.SequenceMatcher(None, na, nb).ratio()
    (short, ws), (long_, _) = sorted(((na, words(a)), (nb, words(b))), key=lambda x: len(x[0]))
    # amendment 2: "traders" inside "Adithya Traders" is no evidence; the shorter name needs a word that is not generic
    if len(short) >= CONTAIN_MIN and short in long_ and any(w not in GENERIC for w in ws):
        r = max(r, 0.999)
    return r


def relevant(p):
    """a business with a sign: judged on the most specific label Overture gives (basic category, else the taxonomy's
    primary, else its hierarchy); a place with no category at all is not counted"""
    cat = p.get("basic_category") or p.get("category") or p.get("hierarchy")
    return bool(cat) and not NOT_BUSINESS.search(cat)


def places_in_scope(slug, fr, lines):
    out = []
    for p in overture_rows(slug, "places"):
        if (p.get("operating_status") or "open") not in ("open", None, ""):
            continue
        d = lines.distance(Point(fr.xy(p["lat"], p["lon"]))) if lines is not None else 1e9
        if d <= SCOPE_M:
            out.append({**p, "street_m": round(d, 1), "relevant": relevant(p)})
    return out


def gate(slug):
    exp = _read(slug, "export.json")
    B = exp["buildings"]
    fr = Frame(sum(b["lat"] for b in B) / len(B), sum(b["lon"] for b in B) / len(B))
    P = places_in_scope(slug, fr, street_lines(slug, fr))
    return {"in_scope": len(P), "relevant": sum(p["relevant"] for p in P),
            "by_basic_category": Counter(p.get("basic_category") or "none" for p in P).most_common(),
            "relevant_by_basic_category": Counter(p.get("basic_category") or "none" for p in P if p["relevant"]).most_common(),
            "not_relevant_by_basic_category": Counter(p.get("basic_category") or "none" for p in P if not p["relevant"]).most_common()}


def our_businesses(exp):
    out = []
    for b in exp["buildings"]:
        nm = (b.get("attributes") or {}).get("name") or {}
        if nm.get("quality") == "good" and nm.get("value"):
            out.append({"kind": "building", "id": b["id"], "street": b.get("street"), "lat": b["lat"], "lon": b["lon"],
                        "name": nm["value"], "ring": (b.get("footprint") or {}).get("polygon_latlon")})
    for u in exp.get("unmapped_businesses") or []:
        n = u.get("name") or u.get("ocr_text")
        if n:
            out.append({"kind": "sign", "id": u["id"], "street": u.get("street"), "lat": u["lat"], "lon": u["lon"],
                        "name": n, "ring": None})
    return out


def places(slug, ctx=None):
    """ctx: the coverage context (context() + coverage(), which adds "matched") for the recall check"""
    if ctx is None:
        ctx = context(slug)
        coverage(slug, ctx)
    exp, fr, lines = ctx["exp"], ctx["fr"], ctx["lines"]
    P = [p for p in places_in_scope(slug, fr, lines) if p["relevant"]]
    ours = our_businesses(exp)
    skipped = [c for c in ours if tamil(c["name"])]
    ours = [c for c in ours if not tamil(c["name"])]
    geo = []
    for c in ours:
        ring = c.get("ring") or []
        geo.append(Polygon([fr.xy(la, lo) for la, lo in ring]).buffer(0) if len(ring) >= 4 else Point(fr.xy(c["lat"], c["lon"])))
    dist = lambda i, j: geo[i].distance(Point(fr.xy(P[j]["lat"], P[j]["lon"])))
    # 1. same business: similar name and <= NAME_M, best first
    cand = []
    for i, c in enumerate(ours):
        for j, p in enumerate(P):
            d = dist(i, j)
            if d <= NAME_M:
                r = similar(c["name"], p["name"])
                if r >= RATIO:
                    cand.append((-r, d, i, j, r))
    cand.sort()
    ui, uj, same = set(), set(), []
    for _, d, i, j, r in cand:
        if i in ui or j in uj:
            continue
        ui.add(i); uj.add(j)
        same.append((i, j, d, r))
    # 2. near each other, different name: <= NEAR_M, nearest first
    cand = sorted((dist(i, j), i, j) for i in range(len(ours)) if i not in ui for j in range(len(P)) if j not in uj
                  if dist(i, j) <= NEAR_M)
    near = []
    for d, i, j in cand:
        if i in ui or j in uj:
            continue
        ui.add(i); uj.add(j)
        near.append((i, j, d, similar(ours[i]["name"], P[j]["name"])))
    # recall check (D68 fix 4): the Overture businesses along these streets that our camera did not name (every place
    # not matched as the same business), by where Overture's point lies: inside one of our analysed buildings (or an
    # Overture outline that is one of them) / inside another outline (all Overture outlines) / in no outline
    same_j = {j for _, j, _, _ in same}
    ana_g = [g for _, g, _ in ctx["ana"] if g is not None] + [ctx["ov"][i]["g"] for i in ctx.get("matched", {})]
    ana_t = STRtree(ana_g) if ana_g else None
    all_g = [o["g"] for o in ctx["ov"]]
    all_t = STRtree(all_g) if all_g else None
    inside = lambda t, gs, pt: t is not None and any(gs[int(k)].contains(pt) for k in t.query(pt))
    recall = []
    for j, p in enumerate(P):
        if j in same_j:
            continue
        pt = Point(fr.xy(p["lat"], p["lon"]))
        where = "in_analysed" if inside(ana_t, ana_g, pt) else "in_other_outline" if inside(all_t, all_g, pt) else "no_outline"
        recall.append((j, where))
    rc = Counter(w for _, w in recall)
    out_c = lambda c: {k: c.get(k) for k in ("kind", "id", "street", "lat", "lon", "name")}
    out_p = lambda p: {"id": p["id"], "name": p["name"], "category": p.get("category") or p.get("basic_category"),
                       "basic_category": p.get("basic_category"), "confidence": round(p["confidence"] or 0, 2),
                       "lat": round(p["lat"], 7), "lon": round(p["lon"], 7), "source": p.get("source")}
    pair = lambda i, j, d, r: {"ours": out_c(ours[i]), "overture": out_p(P[j]), "distance_m": round(d, 1), "name_similarity": round(r, 2)}
    return {"label": LABEL, "scope_m": SCOPE_M, "name_m": NAME_M, "near_m": NEAR_M, "ratio": RATIO,
            "counts": {"ours": len(ours) + len(skipped), "ours_compared": len(ours), "tamil_skipped": len(skipped),
                       "overture": len(P), "same_business": len(same), "near_different_name": len(near),
                       "only_ours": len(ours) - len(same) - len(near), "only_overture": len(P) - len(same) - len(near)},
            "same_business": [pair(*x) for x in same], "near_different_name": [pair(*x) for x in near],
            "only_ours": [out_c(c) for i, c in enumerate(ours) if i not in ui],
            "only_overture": [out_p(p) for j, p in enumerate(P) if j not in uj],
            "tamil_skipped": [out_c(c) for c in skipped],
            "recall": {"not_named": len(recall), "by_where": {k: rc.get(k, 0) for k in ("in_analysed", "in_other_outline", "no_outline")},
                       "places": [{**out_p(P[j]), "where": w} for j, w in recall]}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--gate", action="store_true")
    ap.add_argument("--places", action="store_true")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    slugs = a.slugs or sorted(d for d in os.listdir(OV) if os.path.isfile(os.path.join(OV, d, "overture.json")))
    if a.gate:
        for s in slugs:
            print(s, json.dumps(gate(s), ensure_ascii=False, indent=1))
        return
    for s in slugs:
        meta = json.load(open(os.path.join(OV, s, "overture.json"), encoding="utf-8"))
        doc = {"generated": dt.date.today().isoformat(), "release": meta["release"], "attribution": ATTRIBUTION,
               "licences": meta["licences"], "rules": "docs/OVERTURE_RULES.md"}
        ctx = context(s)
        doc["coverage"] = coverage(s, ctx)
        if a.places:
            doc["places"] = places(s, ctx)
        with open(os.path.join(AREAS, s, OUT_FILE), "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False)
        cv = doc["coverage"]
        print(f"{s:50} old Y {cv['y_overture']:5} -> visible Y {cv['y_visible']:5}  X {cv['x_visible']:4} (ours {cv['x_analysed']})"
              f"  missed {cv['missed']:4} {cv['missed_by_reason']}"
              + (f"\n{'':50} places {doc['places']['counts']}  recall {doc['places']['recall']['not_named']} "
                 f"{doc['places']['recall']['by_where']}" if a.places else ""), flush=True)


if __name__ == "__main__":
    main()
