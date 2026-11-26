"""D74: the landing page (signed out). Ward 29's real key numbers and a light drawing of it, from the API — never typed
into the page. Public: no sign-in, no owner names, no register fields, no photos; nothing here asks Google.

The numbers are report.kpis() of the stored area (the same formulas as the app's key numbers, web/src/lib/derive.ts),
with "waiting for review" from the review items' current status. The drawing: the ward outline (OpenCity, the same
polygon as data/study_area), the analysed street lines (OpenStreetMap), the building outlines coloured by the finding
(not in the register / differs / matches), and the possible dark stretches — coordinates rounded to ~1 m.
"""
import json
import os
import threading
import time

from fastapi import APIRouter, HTTPException, Request

from . import audit, report

router = APIRouter()
SHOWCASE = "ward29"
_cache, _lock = {}, threading.Lock()


def _r(x):
    return round(float(x), 5)


def drawing(areas_dir, root, bundle):
    """outline + streets + buildings + dark stretches; read once per process (the files don't change)"""
    with _lock:
        if "d" in _cache:
            return _cache["d"]
    d = {"outline": [], "streets": [], "buildings": [], "dark": []}
    try:
        with open(os.path.join(root, "study_area", "Study_area.geojson"), encoding="utf-8") as f:
            g = json.load(f)["features"][0]["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        d["outline"] = [[[_r(lo), _r(la)] for lo, la in ring] for poly in polys for ring in poly[:1]]
    except (OSError, ValueError, KeyError, IndexError):
        pass
    try:
        with open(os.path.join(areas_dir, SHOWCASE, "streets.json"), encoding="utf-8") as f:
            for s in json.load(f):
                for line in s.get("lines_latlon") or []:
                    d["streets"].append([[_r(lo), _r(la)] for la, lo in line])
    except (OSError, ValueError):
        pass
    for b in bundle.get("buildings", []):
        poly = ((b.get("footprint") or {}).get("polygon_latlon")) or []
        if len(poly) >= 3:
            d["buildings"].append({"s": {"no_record": "n", "discrepancy": "d"}.get(b.get("match_status"), "m"),
                                   "p": [[_r(lo), _r(la)] for la, lo in poly]})
    try:
        with open(os.path.join(areas_dir, SHOWCASE, "export.geojson"), encoding="utf-8") as f:
            for ft in json.load(f)["features"]:
                if ft["geometry"]["type"] == "LineString" and (ft.get("properties") or {}).get("kind") == "streetlight_gap":
                    d["dark"].append([[_r(lo), _r(la)] for lo, la in ft["geometry"]["coordinates"]])
    except (OSError, ValueError, KeyError):
        pass
    with _lock:
        _cache["d"] = d
    return d


@router.get("/public/showcase", tags=["public"])
def showcase(request: Request):
    """Ward 29's key numbers (buildings checked · not in the register · differ · possible dark stretches · use not known ·
    waiting for review) and its drawing, for the landing page. Works offline (from the stored files) too."""
    D = request.app.state.data
    st = request.app.state.settings
    b, off = D.read(lambda s: s.bundle(SHOWCASE))
    if b is None:
        raise HTTPException(404, "The showcase area isn't loaded.")
    k = report.kpis(b)
    label = {key: (one if k[key] == 1 and one else lab) for key, lab, one in report.KPI_DEFS}
    nums = [{"key": key, "label": label[key], "value": k[key]}
            for key in ("buildings_analysed", "unmatched_properties", "buildings_with_discrepancy", "streetlight_gaps",
                        "use_not_classified", "waiting_for_review")]
    return {"offline": off, "area": audit.short_area(b.get("name")),
            "numbers": nums, "streets": k["streets_covered"], "assets": len(b.get("assets") or []), "poles": k["poles"], "streetlights": k["streetlights"],
            "drawing": drawing(st.areas_dir, st.data_dir, b)}


# ------------------------------------------------------------------------------------------------ landing v2 (D77)
STORY_TTL_S = 300


def _story(request, bundle):
    """D77: "How it works" follows ONE real building: the first not-in-register work order of the showcase area that a
    field officer visited and confirmed (preferring one whose ward is set), with the detection boxes of its best photo.
    Public, so only what the page draws: no names, no photo, no panorama id, no register fields beyond the status.
    None when the database is offline or no such order exists (the page then tells the story without the numbers)."""
    from . import evidence, workorders
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        return None
    with D.pool.connection() as c:
        rows = c.cursor(row_factory=workorders.dict_row).execute(
            workorders.SELECT + """ where w.area_slug = %s and w.kind = 'not_in_register' and w.field_result = 'confirmed'
                                    and w.object_type = 'building' and not w.is_test
                                    order by (w.ward_id is null), w.number limit 8""", (SHOWCASE,)).fetchall()
    byid = {b["id"]: b for b in bundle.get("buildings", [])}
    for r in rows:
        b = byid.get(r["object_id"])
        if not b or b.get("match_status") != "no_record":
            continue
        views = evidence.evidence(request.app.state.detections, bundle, "building", b["id"]) or []
        v = next((v for v in views if any(x.get("target") for x in v.get("boxes") or [])), None)
        if v is None:
            continue
        poly = ((b.get("footprint") or {}).get("polygon_latlon")) or []
        events = {}
        with D.pool.connection() as c:
            for action, at in c.execute("select action, min(at) from work_order_events where work_order_id = %s group by action",
                                        (r["id"],)).fetchall():
                events[action] = at.date().isoformat() if at else None
        org = request.app.state.org
        return {
            "building": b["id"], "street": b.get("street"), "lat": _r(b["lat"]), "lon": _r(b["lon"]),
            "footprint": [[_r(lo), _r(la)] for la, lo in poly],
            "boxes": [{"cls": x.get("cls"), "target": bool(x.get("target")),
                       "box": [round(float(x[k]), 1) for k in ("x1", "y1", "x2", "y2")]} for x in v.get("boxes") or []],
            "match_status": b.get("match_status"),
            "order": {"number": r["number"], "zone": (org.zones.get(r["zone_id"]) or {}).get("name"),
                      "ward": r.get("ward_number"), "department": workorders.depts(request).name(r["department"]),
                      "created": events.get("created"), "assigned": events.get("assigned"),
                      "visited": r["visited_at"].date().isoformat() if r.get("visited_at") else events.get("visited"),
                      "result": r["field_result"], "photo": bool(r.get("field_photo"))},
        }
    return None


def _org_counts(request, corp_id):
    """D77: the showcase corporation's zones (without 'Unassigned') and wards with a shape, for the hierarchy drawing"""
    org = request.app.state.org
    corp = org.corps.get(corp_id) or {}
    zones = sorted((z for z in org.zones.values() if z["corporation_id"] == corp_id and z["name"] != "Unassigned"),
                   key=lambda z: z["ord"])
    if not corp or not zones:
        return None
    return {"corporation": corp.get("name"), "city": (corp.get("city") or "").title(), "zones": [z["name"] for z in zones],
            "wards": corp.get("wards_with_shape")}


@router.get("/public/showcase/story", tags=["public"])
def showcase_story(request: Request):
    """D77: the landing page's story building (see _story), the showcase corporation's zones / wards and the area's asset
    count. Cached 5 minutes. Works offline with story = null."""
    now = time.monotonic()
    with _lock:
        hit = _cache.get("story")
        if hit and now - hit[0] < STORY_TTL_S:
            return hit[1]
    D = request.app.state.data
    b, off = D.read(lambda s: s.bundle(SHOWCASE))
    if b is None:
        raise HTTPException(404, "The showcase area isn't loaded.")
    try:
        if not off:
            request.app.state.org.ensure(D.pool)
        story = None if off else _story(request, b)
    except Exception:                                    # noqa: BLE001 — the landing page never fails on its story
        story = None
    org = None
    if story is not None or not off:
        zid = request.app.state.org.zone_of(SHOWCASE, b)
        corp = request.app.state.org.corp_of(zid) if zid else None
        org = _org_counts(request, corp or "ccmc")
    out = {"offline": off, "area": audit.short_area(b.get("name")), "assets": len(b.get("assets") or []),
           "story": story, "org": org}
    with _lock:
        _cache["story"] = (now, out)
    return out
