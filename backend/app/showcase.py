"""D74: the landing page (signed out). Ward 29's real key numbers and a light drawing of it, from the API — never typed
into the page. Public: no sign-in, no owner names, no register fields; nothing here asks Google. D78: the one exception is
the story building's photo (POST /public/showcase/story/photo): counted here under the demo photo caps, then loaded by
the visitor's browser straight from Google (never stored, proxied or cached here).

The numbers are report.kpis() of the stored area (the same formulas as the app's key numbers, web/src/lib/derive.ts),
with "waiting for review" from the review items' current status. The drawing: the ward outline (OpenCity, the same
polygon as data/study_area), the analysed street lines (OpenStreetMap), the building outlines coloured by the finding
(not in the register / differs / matches), and the possible dark stretches — coordinates rounded to ~1 m.
"""
import json
import os
import threading
import time

from fastapi import APIRouter, HTTPException, Request, Response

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
        with _lock:                                      # D78: the photo's view stays on the server (no panorama id public)
            _cache["story_view"] = {k: v.get(k) for k in ("pano_id", "heading", "pitch", "fov", "camera")}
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
            "wards": corp.get("wards_with_shape"), "shapes": _zone_shapes(org, zones)}


def _zone_shapes(org, zones):
    """D78: each zone's outline (the union of its wards: OpenCity / Gazette, public), simplified to ~150 m and rounded to
    4 decimals (~10 m) — enough for the hero's small city map, a few KB. [] when the wards have no shapes."""
    out = []
    for z in zones:
        g = (org.zone_outlines.get(z["id"]) or (None,))[0]
        if g is None or g.is_empty:
            continue
        s = g.simplify(0.0015, preserve_topology=True)
        polys = list(s.geoms) if s.geom_type == "MultiPolygon" else [s]
        rings = [[[round(x, 4), round(y, 4)] for x, y in p.exterior.coords] for p in polys if p.area > 1e-6]
        if rings:
            out.append({"name": z["name"], "rings": rings})
    return out


ORDER_KINDS = ("not_in_register", "extra_floor", "use_change", "bigger_area", "wrong_pin", "dark_stretch",
               "asset_not_in_register")


def _orders(request, zone_id, first=None):
    """D78: the real work orders behind the hero's Zonal Officer and Field Officer screens: up to 6 of the story zone's
    orders that were assigned to someone (the demo Field Officer's first), by number. Only what a card shows: number, kind,
    street, ward, department, status / result, due / assigned / visit dates, the assignee's ROLE and whether it is the
    demo Field Officer (the account "Try as Field Officer" opens). No names (D77), notes, photos or positions."""
    from . import auth, workorders
    D = request.app.state.data
    with D.pool.connection() as c:
        rows = c.cursor(row_factory=workorders.dict_row).execute(
            """select w.number, w.kind, w.street, w.department, w.status, w.field_result, w.due_date, w.assigned_at,
                      w.visited_at, wd.number as ward, u.username, u.role as assignee_role
                 from work_orders w left join wards wd on wd.id = w.ward_id left join users u on u.id = w.assigned_to
                where w.area_slug = %s and w.zone_id = %s and not w.is_test and w.assigned_to is not null
                  and w.kind = any(%s)
                order by (w.number = %s) desc, (u.username = %s) desc, w.number limit 6""",
            (SHOWCASE, zone_id, list(ORDER_KINDS), first or "", auth.DEMO_ACCOUNTS["field"])).fetchall()
    deps = workorders.depts(request)
    return [{"number": r["number"], "kind": r["kind"], "street": r["street"], "ward": r["ward"],
             "department": deps.name(r["department"]), "status": r["status"], "result": r["field_result"],
             "due": r["due_date"].isoformat() if r["due_date"] else None,
             "assigned": r["assigned_at"].date().isoformat() if r["assigned_at"] else None,
             "visited": r["visited_at"].date().isoformat() if r["visited_at"] else None,
             "assignee_role": r["assignee_role"] if r["assignee_role"] in ("field", "zonal") else None,
             "demo_field": r["username"] == auth.DEMO_ACCOUNTS["field"]} for r in rows]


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
    org, orders = None, []
    if story is not None or not off:
        zid = request.app.state.org.zone_of(SHOWCASE, b)
        corp = request.app.state.org.corp_of(zid) if zid else None
        org = _org_counts(request, corp or "ccmc")
        if org is not None:
            org["pilot_zone"] = (request.app.state.org.zones.get(zid) or {}).get("name")
        try:
            orders = _orders(request, zid, (story or {}).get("order", {}).get("number")) if zid and not off else []
        except Exception:                                # noqa: BLE001 — the hero falls back to its drawing
            orders = []
    out = {"offline": off, "area": audit.short_area(b.get("name")), "assets": len(b.get("assets") or []),
           "story": story, "org": org, "orders": orders}
    with _lock:
        _cache["story"] = (now, out)
    return out


@router.post("/public/showcase/story/photo", tags=["public"])
def showcase_story_photo(request: Request, response: Response):
    """D78: the story building's REAL Street View photo, for the landing page's steps 1–2. Counted on the server (the
    demo's photo table and caps, demophotos.serve_landing), then the live Google URL with the referrer-restricted browser
    key: the browser loads the image from Google; nothing here stores, proxies or caches it (the answer itself is
    no-store). A panorama Google is known to have retired (the free metadata check's cache; no request is made here) is
    never asked for. {"url": null} — offline, no key, no story, retired, or over a cap — and the page keeps its drawing."""
    from . import demophotos, photos
    response.headers["Cache-Control"] = "no-store"
    audit.skip(request)
    D = request.app.state.data
    s = request.app.state.settings
    none = {"url": None, "capped": None, "attribution": "Google"}
    if not s.maps_browser_key or not D.db_online or D.pool is None:
        return none
    if "story_view" not in _cache:
        showcase_story(request)                          # fills the story (and its view) once
    with _lock:
        v = _cache.get("story_view")
    if not v or not v.get("pano_id"):
        return none
    pano = v["pano_id"]
    st = photos.status(request.app.state.photometa, pano, v.get("camera"), lookup=False,
                       same=photos.same_images(s.areas_dir))
    if st["served"] is False:
        cur = st.get("current") or {}
        if not cur.get("same_image"):                    # D61: boxes only on the verified same image
            return none
        pano = cur["pano_id"]
    heading, pitch, fov = float(v["heading"]), float(v.get("pitch") or 0), float(v.get("fov") or 90)
    key = demophotos.view_key(pano, heading, pitch, fov, "640x640")
    client = request.client.host if request.client else None
    addr = request.app.state.audit.address.hash(client) or "unknown"
    with D.pool.connection() as c:
        with c.transaction():
            ok, cap = demophotos.serve_landing(c, addr, key, demophotos.today_ist())
    if not ok:
        return {**none, "capped": cap}
    return {"url": demophotos.static_url(s.maps_browser_key, pano, heading, pitch, fov, "640x640"), "capped": None,
            "attribution": "Google"}
