"""geo-admin: exact city / zone / ward geography.

Sources (decided by docs/studies/ward_boundaries_check.md; nothing else is searched):
- the ward -> zone lists of the Tamil Nadu Government Gazette Extraordinary No. 594 (14 Dec 2021), parsed once by
  tools/parse_gazette_594.py into data/boundaries/gazette/tn_gazette_ex_594_2021.json;
- ward shapes: OpenCity (data.opencity.in "<city>-wards-map", KML, Esri India Living Atlas layer) or OpenStreetMap
  (boundary=administrative admin_level 10 inside the corporation); never OSM's Coimbatore wards (the 2011 layout);
- the corporation outline: the union of its wards where wards pass the checks, else the OSM corporation relation, else
  the approximate stored square (labelled so).

Every rule is exact: a ward set is used only when it passes ALL the checks below; otherwise it is reported and the
city's zones stay manual. Areas in square metres use a local equirectangular projection around the city (error < 0.1 %
at city scale), so no projection library is needed.

Checks (`validate`), each with a plain sentence:
1. wards: the ward numbers are exactly 1..N of the Gazette list (none missing, none extra, none twice);
2. shapes: every ward is a valid polygon;
3. overlaps: no two wards overlap by more than OVERLAP_M2 (smaller slivers are digitising noise);
4. gaps: no hole inside the wards' union larger than GAP_M2, and the union is one piece. A WARNING, not a failure
   (changed 15 Oct after the Trichy result, docs D73): a gap leaves a point in no ward, which is placed as "outside every
   ward" and handled by hand; an overlap (check 3) would put one point in two wards, so it fails the set;
5. zones: where the source names a zone for each ward, it equals the Gazette's committee for that ward, ward by ward
   (OSM: each ward lies inside its zone relation); a source with no zones is checked on 1–4 only and the zones come
   from the Gazette list.
"""
import json
import logging
import math
import os
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date

from shapely import make_valid
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, mapping, shape
from shapely.ops import polygonize, transform, unary_union

log = logging.getLogger("geo_cascadia.geography")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BOUNDARIES = os.path.join(ROOT, "data", "boundaries")
GAZETTE_FILE = os.path.join(BOUNDARIES, "gazette", "tn_gazette_ex_594_2021.json")
GAZETTE_NAME = "TN Gazette Extraordinary No. 594 (14 Dec 2021)"
OVERLAP_M2 = 100.0          # a 10 m x 10 m patch
GAP_M2 = 100.0
REPAIR_M2 = 500.0           # D88: an overlap or gap smaller than this is drawing noise and is repaired by a fixed rule
UA = {"User-Agent": "geo-cascadia/0.3 (city geography; contact: project owner)"}
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
OPENCITY = "https://data.opencity.in"
OPENCITY_LICENCE = "Public Domain per OpenCity, source Esri India Living Atlas; licence to be confirmed"
OSM_LICENCE = "© OpenStreetMap contributors, ODbL 1.0"
# the platform team's sanity bounds for a city corporation's outline (not an official figure): Tamil Nadu's
# corporations range from a few tens of km² to Greater Chennai's 426 km²
OUTLINE_KM2 = (10.0, 500.0)


# ------------------------------------------------------------------------------------------------ the Gazette lists
def gazette():
    with open(GAZETTE_FILE, encoding="utf-8") as f:
        return json.load(f)


def norm_city(s):
    return re.sub(r"[^a-z]", "", (s or "").lower())


# other spellings people type for the Gazette's corporation names
ALIASES = {"trichy": "tiruchirappalli", "tiruchi": "tiruchirappalli", "tirupur": "tiruppur", "chennai": "greaterchennai",
           "kanchipuram": "kancheepuram", "tuticorin": "thoothukudi", "tanjore": "thanjavur"}


def gazette_corp(city):
    """the Gazette entry of a city (by name, case and spaces ignored, a few common spellings), or None"""
    want = ALIASES.get(norm_city(city), norm_city(city))
    for c in gazette()["corporations"]:
        if norm_city(c["corporation"]) == want and c["ok"]:
            return c
    return None


def zone_label(committee):
    """the zone's name in the app: the Gazette's committee name ("North", "Suramangalam"), else "Zone I" """
    return committee["name"] or f"Zone {committee['no']}"


def ward_zone_map(gz):
    """ward number -> committee (no, name) from the Gazette entry"""
    return {w: c for c in gz["committees"] for w in c["wards"]}


# ------------------------------------------------------------------------------------------------ metres
def local_metric(geom):
    """lon/lat -> metres (equirectangular around the geometry's centre)"""
    c = geom.centroid
    k = math.cos(math.radians(c.y))
    return transform(lambda x, y, z=None: ((x - c.x) * 111320.0 * k, (y - c.y) * 110540.0), geom)


def area_m2(geom, ref=None):
    ref = ref or geom
    c = ref.centroid
    k = math.cos(math.radians(c.y))
    return transform(lambda x, y, z=None: ((x - c.x) * 111320.0 * k, (y - c.y) * 110540.0), geom).area


def length_m(geom, ref):
    c = ref.centroid
    k = math.cos(math.radians(c.y))
    return transform(lambda x, y, z=None: ((x - c.x) * 111320.0 * k, (y - c.y) * 110540.0), geom).length


def as_multi(g):
    g = g if g.is_valid else make_valid(g)
    if g.geom_type == "Polygon":
        return MultiPolygon([g])
    if g.geom_type == "MultiPolygon":
        return g
    parts = [p for p in getattr(g, "geoms", []) if p.geom_type in ("Polygon", "MultiPolygon")]
    polys = [q for p in parts for q in (p.geoms if p.geom_type == "MultiPolygon" else [p])]
    return MultiPolygon(polys)


# ------------------------------------------------------------------------------------------------ fetching
def _get(url, timeout=90, data=None):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


class OsmBusy(RuntimeError):
    """Fix 4: no OpenStreetMap server answered within the time allowed (City setup step 1: 90 s since D93, then "Map
    server busy - try again" with a Retry button instead of waiting 6+ minutes)."""


# D93: with a wall-clock budget the main server gets at most this share of it, each other server at most OTHER_S, so a
# hung or busy main server still leaves time for the others (before: the first server used all 30 s)
MAIN_SHARE, OTHER_S = 0.45, 25.0


def overpass(query, timeout=240, budget_s=None):
    """the Overpass answer (JSON); tries each public server in turn; raises when none answers. `budget_s`: the whole
    look-up's wall-clock limit (every server and retry inside it); OsmBusy when it runs out."""
    last = None
    end = time.monotonic() + budget_s if budget_s else None
    if end:
        return _overpass_budget(query, timeout, end)
    for ep in OVERPASS:
        for attempt in range(2):
            left = end - time.monotonic() if end else timeout
            if end and left < 3:
                raise OsmBusy("Map server busy - try again in a minute.")
            try:
                b = _get(ep, timeout=min(timeout, left), data=urllib.parse.urlencode({"data": query}).encode())
                return json.loads(b)
            except Exception as e:                       # noqa: BLE001 - next server
                last = e
                pause = 2 + attempt * 3
                if end and end - time.monotonic() < pause + 3:
                    raise OsmBusy("Map server busy - try again in a minute.") from None
                time.sleep(pause)
    if end:
        raise OsmBusy("Map server busy - try again in a minute.")
    raise RuntimeError(f"OpenStreetMap's public servers did not answer ({type(last).__name__})")


def _overpass_budget(query, timeout, end):
    """D93: one try per server inside the budget: the main public server first (at most MAIN_SHARE of the budget), then
    the others (at most OTHER_S each, the last one gets what is left). A refusal or error (busy, 429, 502, 504) moves on
    at once. OsmBusy when none answered."""
    data = urllib.parse.urlencode({"data": query}).encode()
    budget = end - time.monotonic()
    for i, ep in enumerate(OVERPASS):
        left = end - time.monotonic()
        if left < 3:
            break
        cap = budget * MAIN_SHARE if i == 0 else (left if i == len(OVERPASS) - 1 else OTHER_S)
        t0 = time.monotonic()
        try:
            out = json.loads(_get(ep, timeout=max(3.0, min(timeout, left, cap)), data=data))
            if i:
                log.info("OpenStreetMap: %s answered after the main server failed (%.0f s)", urllib.parse.urlsplit(ep).hostname,
                         time.monotonic() - t0)
            return out
        except Exception as e:                           # noqa: BLE001 - the next server
            log.info("OpenStreetMap: %s did not answer (%s after %.0f s) - trying the next server",
                     urllib.parse.urlsplit(ep).hostname, type(e).__name__, time.monotonic() - t0)
    raise OsmBusy("Map server busy - try again in a minute.")


def opencity_find(city):
    """OpenCity's "<city> wards map" dataset: (metadata, resource) or (None, None). Only that dataset name is accepted."""
    slug = f"{norm_city(city)}-wards-map"
    try:
        meta = json.loads(_get(f"{OPENCITY}/api/3/action/package_show?id={urllib.parse.quote(slug)}", timeout=40))["result"]
    except Exception:                                    # noqa: BLE001 - not found / not reachable
        return None, None
    res = next((r for r in meta.get("resources", []) if (r.get("format") or "").upper() == "KML"), None)
    return meta, res


def parse_opencity_kml(raw):
    """[{number, zone_text, geom, attrs}] from an OpenCity / Esri ward KML (schema: ward_lgd_name, zone, …)"""
    k = "{http://www.opengis.net/kml/2.2}"
    out = []
    for pm in ET.fromstring(raw).iter(k + "Placemark"):
        a = {sd.get("name"): sd.text for sd in pm.iter(k + "SimpleData")}
        polys = []
        for pg in pm.iter(k + "Polygon"):
            ring = lambda el: [tuple(map(float, p.split(",")[:2])) for p in el.text.split()]   # noqa: E731
            outer = pg.find(f".//{k}outerBoundaryIs//{k}coordinates")
            holes = [ring(h) for h in pg.findall(f".//{k}innerBoundaryIs//{k}coordinates")]
            polys.append(Polygon(ring(outer), holes))
        num = a.get("ward_lgd_name") or a.get("sourcewardcode")
        out.append({"number": int(re.search(r"\d+", num).group()) if num and re.search(r"\d+", num) else None,
                    "zone_text": a.get("zone"), "geom": MultiPolygon(polys) if len(polys) > 1 else polys[0], "attrs": a})
    return out


def relation_polygon(rel):
    """an Overpass relation (out geom) -> (MultiPolygon or None, closed: bool)"""
    outer, inner = [], []
    for m in rel.get("members", []):
        if m.get("type") != "way" or "geometry" not in m:
            continue
        ls = LineString([(p["lon"], p["lat"]) for p in m["geometry"]])
        (inner if m.get("role") == "inner" else outer).append(ls)
    if not outer:
        return None, False
    ends = {}
    for l in outer:
        for pt in (l.coords[0], l.coords[-1]):
            ends[pt] = ends.get(pt, 0) + 1
    closed = all(v % 2 == 0 for v in ends.values())
    polys = list(polygonize(unary_union(outer)))
    if not polys:
        return None, closed
    g = unary_union(polys)
    if inner:
        holes = list(polygonize(unary_union(inner)))
        if holes:
            g = g.difference(unary_union(holes))
    return as_multi(g), closed


def osm_corporation(city, expected_rel=None, budget_s=None):
    """the corporation outline in OpenStreetMap: a boundary=administrative admin_level 8 relation in Tamil Nadu whose
    name is the city or "<city> … Corporation" (a known relation id is used as is). Returns a dict with the
    relation, its polygon and plain flags, or {"found": False, "why": …}."""
    if expected_rel:
        q = f"[out:json][timeout:180];rel({int(expected_rel)});out body geom;"
    else:
        name = re.sub(r'["\\]', "", city.strip())
        q = (f'[out:json][timeout:180];area["name"="Tamil Nadu"]["admin_level"="4"]->.tn;'
             f'(rel["boundary"="administrative"]["admin_level"="8"]["name"~"^{name}( .*[Cc]orporation.*| [Cc]ity.*)?$",i](area.tn);'
             f' rel["boundary"="administrative"]["admin_level"="8"]["name:en"~"^{name}( .*[Cc]orporation.*)?$",i](area.tn););out body geom;')
    t0 = time.monotonic()
    els = [e for e in overpass(q, budget_s=budget_s).get("elements", []) if e.get("type") == "relation"]
    if not els:
        why = "no corporation boundary (admin_level 8) named after the city in OpenStreetMap"
        if not expected_rel:                         # say what IS there (a district or taluk is not the corporation)
            try:
                rest = max(5.0, budget_s - (time.monotonic() - t0)) if budget_s else None
                other = overpass(f'[out:json][timeout:120];area["name"="Tamil Nadu"]["admin_level"="4"]->.tn;'
                                 f'rel["boundary"="administrative"]["name"~"^{name}( |$)",i](area.tn);out tags;',
                                 budget_s=rest).get("elements", [])
                kinds = {"5": "district", "6": "taluk", "7": "block", "9": "zone", "10": "ward"}
                seen = sorted({f"{kinds.get(e['tags'].get('admin_level'), 'level ' + str(e['tags'].get('admin_level')))} "
                               f"“{e['tags'].get('name')}” (admin_level {e['tags'].get('admin_level')})" for e in other})
                if seen:
                    why += "; only " + ", ".join(seen) + ", which are not the corporation"
            except RuntimeError:
                pass
        return {"found": False, "why": why}
    rel = els[0]
    poly, closed = relation_polygon(rel)
    t = rel.get("tags", {})
    flags = []
    if len(els) > 1:
        flags.append(f"{len(els)} matching relations; the first (r{rel['id']}) was used")
    if not closed or poly is None or poly.is_empty:
        flags.append("its outline is not a closed polygon")
    km2 = area_m2(poly) / 1e6 if poly is not None and not poly.is_empty else 0.0
    lo, hi = OUTLINE_KM2
    if poly is not None and not (lo <= km2 <= hi):
        flags.append(f"its area ({km2:.0f} km²) is outside the expected {lo:.0f}–{hi:.0f} km² for a city corporation")
    return {"found": True, "relation": rel["id"], "name": t.get("name"), "admin_level": t.get("admin_level"),
            "version": rel.get("version"), "timestamp": rel.get("timestamp"), "km2": round(km2, 2),
            "geom": poly, "flags": flags, "suspicious": bool(flags)}


def osm_wards_in(outline, timeout=240, budget_s=None):
    """admin_level 10 (and 9) boundary relations inside an outline's box: (wards, zones), each [{number|name, geom, …}]"""
    w, s, e, n = outline.bounds
    q = (f'[out:json][timeout:{timeout}];(rel["boundary"~"administrative|political"]["admin_level"~"^(9|10)$"]'
         f'({s},{w},{n},{e}););out body geom;')
    wards, zones = [], []
    for el in overpass(q, timeout=timeout + 30, budget_s=budget_s).get("elements", []):
        if el.get("type") != "relation":
            continue
        t = el.get("tags", {})
        poly, closed = relation_polygon(el)
        if poly is None or not outline.buffer(0.002).covers(poly.representative_point()):
            continue                                         # outside this corporation
        item = {"osm_id": el["id"], "name": t.get("name"), "geom": poly, "closed": closed, "timestamp": el.get("timestamp"),
                "version": el.get("version")}
        if t.get("admin_level") == "10":
            m = re.search(r"\d+", t.get("ref") or t.get("ref:wno") or t.get("name") or "")
            item["number"] = int(m.group()) if m else None
            wards.append(item)
        else:
            zones.append(item)
    return wards, zones


# ------------------------------------------------------------------------------------------------ D88: tiny repairs
def _poly(g):
    """the polygonal part of a geometry, valid (a difference can leave slivers of lines / points)"""
    g = g if g.is_valid else make_valid(g)
    if g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    parts = [x for x in getattr(g, "geoms", []) if x.geom_type in ("Polygon", "MultiPolygon")]
    return unary_union(parts) if parts else g


def _shared(a, b, ref):
    """metres of border that shape `a` shares with shape `b`"""
    try:
        return length_m(a.boundary.intersection(b.buffer(1e-6)), ref)
    except Exception:                                    # noqa: BLE001 - a degenerate shape shares nothing
        return 0.0


def repair_tiny(wards, ref):
    """D88: drawing noise, fixed by one deterministic rule before the checks, in place on the ward dicts.
    - an overlap of two wards smaller than REPAIR_M2 (and over 1 m²): the sliver stays with the ward that shares the
      longer border with it (tie: the lower ward number) and is cut from the other;
    - a hole inside the union smaller than REPAIR_M2: it joins the ward that shares the longest border with it.
    Larger overlaps / gaps are left for the checks (they fail or warn as before). Returns what was fixed."""
    fixed = []
    for i, a in enumerate(wards):
        for b in wards[i + 1:]:
            if not a["geom"].intersects(b["geom"]):
                continue
            inter = _poly(a["geom"].intersection(b["geom"]))
            x = area_m2(inter, ref)
            if x < 1.0 or x >= REPAIR_M2:
                continue
            ra, rb = _poly(a["geom"].difference(inter)), _poly(b["geom"].difference(inter))
            la, lb = _shared(inter, ra, ref), _shared(inter, rb, ref)
            na, nb = a["number"] or 0, b["number"] or 0
            keep, lose, rest = (a, b, rb) if (la > lb or (la == lb and na <= nb)) else (b, a, ra)
            lose["geom"] = rest
            fixed.append({"kind": "overlap", "wards": sorted([na, nb]), "to": keep["number"], "m2": round(x)})
    union = unary_union([w["geom"] for w in wards])
    parts = [union] if union.geom_type == "Polygon" else list(getattr(union, "geoms", []))
    for part in parts:
        for ring in part.interiors:
            hole = Polygon(ring)
            x = area_m2(hole, ref)
            if x < 1.0 or x >= REPAIR_M2:
                continue
            near = [w for w in wards if w["geom"].intersects(hole.buffer(1e-6))]
            if not near:
                continue
            best = max(near, key=lambda w: (_shared(hole, w["geom"], ref), -(w["number"] or 0)))
            best["geom"] = _poly(unary_union([best["geom"], hole]))
            fixed.append({"kind": "gap", "wards": [best["number"]], "to": best["number"], "m2": round(x)})
    return fixed


def repair_line(fixed):
    """'2 tiny overlaps fixed (141 m²) · 1 tiny gap filled (12 m²)' — the line the app shows"""
    out = []
    for kind, word, verb in (("overlap", "overlap", "fixed"), ("gap", "gap", "filled")):
        xs = [f for f in fixed if f["kind"] == kind]
        if xs:
            out.append(f"{len(xs)} tiny {word}{'s' if len(xs) != 1 else ''} {verb} "
                       f"({'largest ' if len(xs) > 1 else ''}{max(f['m2'] for f in xs):,} m²)")
    return " · ".join(out)


# ------------------------------------------------------------------------------------------------ validation
def _zone_key(text):
    """'North Zone' / 'East Zone-I' / 'Trichy Zone III' -> comparable keys {name, roman}"""
    t = (text or "").strip()
    roman = re.search(r"(?:Zone|Committee)[- ]?([IVX]+)\b", t)
    name = re.sub(r"(?i)\bzone\b|[-–]\s*[IVX]+$|\b[IVX]+$", "", t).strip(" -–")
    return {"name": name.lower() or None, "roman": roman.group(1) if roman else None}


def zone_matches(source_zone, committee):
    k = _zone_key(source_zone)
    if k["roman"] and k["roman"] == committee["no"]:
        return True
    return bool(committee["name"] and k["name"] and k["name"].split()[-1] == committee["name"].lower())


def validate(wards, gz, osm_zones=None):
    """the five checks on a ward set [{number, geom, zone_text?}] against the Gazette entry. Returns
    {"ok", "checks": [{"check", "ok", "detail"}], "union": geometry or None, "wards_total"}"""
    checks = []
    n = gz["wards_total"]
    nums = [w["number"] for w in wards]
    missing = sorted(set(range(1, n + 1)) - set(x for x in nums if x))
    extra = sorted(set(x for x in nums if x and x > n)) + (["unnumbered"] * sum(1 for x in nums if not x))
    twice = sorted({x for x in nums if x and nums.count(x) > 1})
    ok1 = not missing and not extra and not twice
    checks.append({"check": "wards", "ok": ok1, "detail": (f"{len(wards)} wards, numbered 1–{n} as in the Gazette" if ok1 else
                   f"{len(wards)} wards for the Gazette's {n}" + (f"; missing {missing[:12]}{'…' if len(missing) > 12 else ''}" if missing else "")
                   + (f"; not in the Gazette {extra[:8]}" if extra else "") + (f"; twice {twice}" if twice else ""))})
    bad = [w["number"] for w in wards if not (w["geom"] is not None and w["geom"].is_valid and not w["geom"].is_empty)]
    checks.append({"check": "shapes", "ok": not bad, "detail": "every ward is a valid polygon" if not bad else
                   f"{len(bad)} ward shapes are not valid polygons (wards {sorted(x for x in bad if x)[:12]})"})
    good = [w for w in wards if w["number"] not in bad]
    ref = unary_union([w["geom"] for w in good]) if good else None
    # D88: overlaps and gaps under REPAIR_M2 are drawing noise: repaired by a fixed rule first (in place), then checked
    fixed = repair_tiny(good, ref) if good else []
    if fixed:
        ref = unary_union([w["geom"] for w in good])
        checks.append({"check": "repairs", "ok": True, "detail": repair_line(fixed) + ": each sliver stays with the ward "
                       "that shares the longer border with it (tie: the lower number); larger ones are not touched"})
    over = []
    for i, a in enumerate(good):
        for b in good[i + 1:]:
            if a["geom"].intersects(b["geom"]):
                x = area_m2(a["geom"].intersection(b["geom"]), ref)
                if x > OVERLAP_M2:
                    over.append((round(x), a["number"], b["number"]))
    checks.append({"check": "overlaps", "ok": not over, "detail": f"no two wards overlap by more than {OVERLAP_M2:.0f} m²" if not over else
                   f"{len(over)} pairs of wards overlap (largest {max(over)[0]:,} m², wards {max(over)[1]} and {max(over)[2]})"})
    union = ref
    gap_ok, gap_detail = True, "no ward union"
    if union is not None and not union.is_empty:
        parts = [union] if union.geom_type == "Polygon" else list(getattr(union, "geoms", []))
        holes = [area_m2(Polygon(r), ref) for p in parts for r in p.interiors]
        big = [h for h in holes if h > GAP_M2]
        gap_ok = not big and len(parts) == 1
        gap_detail = (f"the wards cover the corporation in one piece with no gap over {GAP_M2:.0f} m²" if gap_ok else
                      (f"{len(big)} gaps inside the wards (largest {max(big):,.0f} m²)" if big else "")
                      + ("; " if big and len(parts) > 1 else "") + (f"the wards form {len(parts)} separate pieces" if len(parts) > 1 else ""))
    checks.append({"check": "gaps", "ok": gap_ok, "warn_only": True, "detail": gap_detail})
    wz = ward_zone_map(gz)
    if osm_zones is not None:
        wrong = []
        for w in good:
            c = wz.get(w["number"])
            zin = [z for z in osm_zones if area_m2(z["geom"].intersection(w["geom"]), ref) > 0.5 * area_m2(w["geom"], ref)]
            if not c or len(zin) != 1 or not zone_matches(zin[0]["name"], c):
                wrong.append(w["number"])
        ok5 = not wrong and len(osm_zones) == len(gz["committees"])
        checks.append({"check": "zones", "ok": ok5, "detail": f"every ward lies in the zone the Gazette lists ({len(osm_zones)} zones)" if ok5 else
                       f"{len(wrong)} wards lie in another zone than the Gazette lists (wards {sorted(x for x in wrong if x)[:12]}); "
                       f"{len(osm_zones)} zones in OpenStreetMap for the Gazette's {len(gz['committees'])}"})
    elif any(w.get("zone_text") for w in wards):
        wrong = [w["number"] for w in wards if w["number"] in wz and not zone_matches(w.get("zone_text"), wz[w["number"]])]
        checks.append({"check": "zones", "ok": not wrong, "detail": "every ward's zone equals the Gazette's list" if not wrong else
                       f"{len(wrong)} wards carry another zone than the Gazette lists (wards {sorted(wrong)[:12]})"})
    else:
        checks.append({"check": "zones", "ok": True, "detail": "the source names no zones: zones come from the Gazette list"})
    ok = all(c["ok"] or c.get("warn_only") for c in checks)
    return {"ok": ok, "checks": checks, "union": union if ok else None, "wards_total": n, "repairs": fixed,
            "repair_line": repair_line(fixed) or None,
            "warnings": [c["detail"] for c in checks if not c["ok"] and c.get("warn_only")]}


def checklist_line(v):
    return " · ".join(f"{c['check']} {'✓' if c['ok'] else '⚠' if c.get('warn_only') else '✗'}" for c in v["checks"])


def geojson(g):
    return json.dumps(mapping(g))


def today():
    return date.today().isoformat()


def point(lat, lon):
    return Point(lon, lat)


def from_geojson(s):
    return shape(json.loads(s) if isinstance(s, str) else s)
