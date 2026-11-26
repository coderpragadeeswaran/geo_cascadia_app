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
import random
import threading
import time
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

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
POOL_FILE = ("landing", "story_pool.json")      # D79: tools/build_story_pool.py; approved on /story-review
ROLES = ("building", "sign", "pole", "streetlight")
DIFFERS = ("extra_floor", "use_change", "area_understated", "location_shift")     # what can differ ("missing_record" = no_record)


def pool(settings):
    """D79: the story candidates (data/landing/story_pool.json), re-read when the file changes. [] when missing."""
    path = os.path.join(settings.data_dir, *POOL_FILE)
    try:
        stamp = os.path.getmtime(path)
    except OSError:
        return []
    with _lock:
        hit = _cache.get("pool")
        if hit and hit[0] == stamp:
            return hit[1]
    try:
        with open(path, encoding="utf-8") as f:
            cands = json.load(f).get("candidates") or []
    except (OSError, ValueError):
        cands = []
    with _lock:
        _cache["pool"] = (stamp, cands)
    return cands


def _first_confirmed(request):
    """the hero's Field Officer screen ticks this order to Verified (D78, unchanged by D79): the first not-in-register
    building order of the showcase area that a field officer visited and confirmed (ward set first), or None"""
    from . import workorders
    D = request.app.state.data
    with D.pool.connection() as c:
        r = c.cursor(row_factory=workorders.dict_row).execute(
            """select w.number from work_orders w where w.area_slug = %s and w.kind = 'not_in_register'
                  and w.field_result = 'confirmed' and w.object_type = 'building' and not w.is_test
                order by (w.ward_id is null), w.number limit 1""", (SHOWCASE,)).fetchone()
    return r["number"] if r else None


def _real_order(request, building_id):
    """the building's real work order (a visited one first), only what the story card shows; None when it has none"""
    from . import workorders
    D = request.app.state.data
    with D.pool.connection() as c:
        r = c.cursor(row_factory=workorders.dict_row).execute(
            workorders.SELECT + """ where w.area_slug = %s and w.object_type = 'building' and w.object_id = %s
                                    and not w.is_test order by (w.visited_at is null), w.number limit 1""",
            (SHOWCASE, building_id)).fetchone()
        if r is None:
            return None
        events = {a: (at.date().isoformat() if at else None) for a, at in c.execute(
            "select action, min(at) from work_order_events where work_order_id = %s group by action", (r["id"],)).fetchall()}
    org = request.app.state.org
    return {"number": r["number"], "kind": r["kind"], "zone": (org.zones.get(r["zone_id"]) or {}).get("name"),
            "ward": r.get("ward_number"), "department": workorders.depts(request).name(r["department"]),
            "created": events.get("created"), "assigned": events.get("assigned"),
            "visited": r["visited_at"].date().isoformat() if r.get("visited_at") else events.get("visited"),
            "result": r["field_result"], "photo": bool(r.get("field_photo"))}


def _placed(request, building_id):
    """where the building is placed (ward boundaries, D73): its zone and ward, or Nones"""
    D = request.app.state.data
    with D.pool.connection() as c:
        r = c.execute("""select z.name, w.number from placements p left join wards w on w.id = p.ward_id
                         left join zones z on z.id = p.zone_id
                         where p.area_slug = %s and p.object_type = 'building' and p.object_id = %s""",
                      (SHOWCASE, building_id)).fetchone()
    return {"zone": r[0] if r else None, "ward": r[1] if r else None}


def _public_story(request, bundle, cand):
    """D79: one pool candidate as the landing page draws it: the building (outline, position, street), the 2-3 chosen
    detection boxes at their own pixels in the 640x640 view and the frame's window on it, the register result (status
    and what differs — no register fields), and steps 5-6: the building's REAL work order and field visit when it has
    them, else example = true (the page labels steps 5-6 "Example flow"; the zone / ward shown is where the building is
    really placed). Public: no names, no photo, no panorama id."""
    b = next((x for x in bundle.get("buildings", []) if x["id"] == cand["building"]), None)
    if b is None:
        return None
    poly = ((b.get("footprint") or {}).get("polygon_latlon")) or []
    order = _real_order(request, b["id"])
    route = {"zone": order["zone"], "ward": order["ward"]} if order else _placed(request, b["id"])
    return {
        "id": cand["id"], "building": b["id"], "street": b.get("street"), "lat": _r(b["lat"]), "lon": _r(b["lon"]),
        "footprint": [[_r(lo), _r(la)] for la, lo in poly],
        "boxes": [{"role": x["role"], "cls": x["cls"], "target": x["role"] == "building", "conf": round(float(x["conf"]), 2),
                   "box": [round(float(v), 1) for v in x["box"]], **({"text": x["text"]} if x.get("text") else {})}
                  for x in cand.get("boxes") or [] if x.get("role") in ROLES],
        "crop": {"wide": cand["crop"]["wide"], "square": cand["crop"]["square"]},
        "match_status": b.get("match_status"),
        "register": {"status": b.get("match_status"), "differs": [d for d in b.get("discrepancies") or [] if d in DIFFERS]},
        "order": order, "example": not (order and order.get("visited")), "route": route,
        "date": (cand.get("view") or {}).get("date"),
    }


def _story_for(request, bundle, cand):
    """the public story of one candidate, cached STORY_TTL_S (its work order may change)"""
    now = time.monotonic()
    key = ("story", cand["id"])
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < STORY_TTL_S:
            return hit[1]
    s = _public_story(request, bundle, cand)
    with _lock:
        _cache[key] = (now, s)
    return s


def _pick(cands, last):
    """a random approved candidate, not the one this browser saw last (when there is another)"""
    ok = [c for c in cands if c.get("approved")]
    rest = [c for c in ok if c["id"] != last] or ok
    return random.choice(rest) if rest else None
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
def showcase_story(request: Request, response: Response, last: Optional[str] = Query(None, alias="not", max_length=80)):
    """D77 → D79: the landing page's story — a random APPROVED candidate of the story pool (data/landing/story_pool.json),
    not `?not=<id>` (the one this browser saw last) when there is another — plus the showcase corporation's zones / wards
    and the hero's real orders (cached 5 minutes). Every visit may differ, so the answer is no-store. Works offline with
    story = null."""
    response.headers["Cache-Control"] = "no-store"
    now = time.monotonic()
    D = request.app.state.data
    b, off = D.read(lambda s: s.bundle(SHOWCASE))
    if b is None:
        raise HTTPException(404, "The showcase area isn't loaded.")
    with _lock:
        hit = _cache.get("base")
    base = hit[1] if hit and now - hit[0] < STORY_TTL_S and hit[1]["offline"] == off else None
    if base is None:
        org, orders = None, []
        if not off:
            try:
                request.app.state.org.ensure(D.pool)
                zid = request.app.state.org.zone_of(SHOWCASE, b)
                corp = request.app.state.org.corp_of(zid) if zid else None
                org = _org_counts(request, corp or "ccmc")
                if org is not None:
                    org["pilot_zone"] = (request.app.state.org.zones.get(zid) or {}).get("name")
                orders = _orders(request, zid, _first_confirmed(request)) if zid else []
            except Exception:                            # noqa: BLE001 — the hero falls back to its drawing
                org, orders = None, []
        base = {"offline": off, "area": audit.short_area(b.get("name")), "assets": len(b.get("assets") or []),
                "org": org, "orders": orders}
        with _lock:
            _cache["base"] = (now, base)
    story = None
    if not off:
        try:
            cand = _pick(pool(request.app.state.settings), last)
            story = _story_for(request, b, cand) if cand else None
        except Exception:                                # noqa: BLE001 — the landing page never fails on its story
            story = None
    return {**base, "story": story}


def _served_pano(request, v):
    """the panorama to ask Google for, for a stored view: its own id when Google still serves it (or it is unknown), the
    verified re-issue of the same image (D61: the boxes stay valid), else None — a retired panorama is never asked for
    (the free metadata check's cache; no request is made here)"""
    from . import photos
    s = request.app.state.settings
    st = photos.status(request.app.state.photometa, v["pano_id"], v.get("camera"), lookup=False,
                       same=photos.same_images(s.areas_dir))
    if st["served"] is False:
        cur = st.get("current") or {}
        return cur["pano_id"] if cur.get("same_image") else None
    return v["pano_id"]


class StoryPhotoIn(BaseModel):
    id: str = Field(min_length=1, max_length=80)


@router.post("/public/showcase/story/photo", tags=["public"])
def showcase_story_photo(request: Request, response: Response, body: Optional[StoryPhotoIn] = None):
    """D78 → D79: the REAL Street View photo of the story candidate `id` (approved only), for the landing page's steps
    1–2: exactly the view its boxes were detected on (pano, heading, pitch, fov, 640x640). Counted on the server (the
    demo's photo table and caps, demophotos.serve_landing), then the live Google URL with the referrer-restricted
    browser key: the browser loads the image from Google; nothing here stores, proxies or caches it (the answer itself is
    no-store). A panorama Google is known to have retired (the free metadata check's cache; no request is made here) is
    never asked for. {"url": null} — offline, no key, unknown / unapproved id, retired, or over a cap — and the page
    keeps its drawing."""
    from . import demophotos
    response.headers["Cache-Control"] = "no-store"
    audit.skip(request)
    D = request.app.state.data
    s = request.app.state.settings
    none = {"url": None, "capped": None, "attribution": "Google"}
    if not s.maps_browser_key or not D.db_online or D.pool is None or body is None:
        return none
    cand = next((c for c in pool(s) if c["id"] == body.id and c.get("approved")), None)
    v = (cand or {}).get("view") or {}
    if not v.get("pano_id"):
        return none
    pano = _served_pano(request, v)
    if not pano:
        return none
    heading, pitch, fov = float(v["heading"]), float(v.get("pitch") or 0), float(v.get("fov") or 90)
    key = demophotos.view_key(pano, heading, pitch, fov, "640x640")
    client = request.client.host if request.client else None
    addr = request.app.state.audit.address.hash(client) or "unknown"
    with D.pool.connection() as c:
        with c.transaction():
            ok, cap = demophotos.serve_landing(c, addr, key, demophotos.today_ist(), per_address=not _this_laptop(client))
    if not ok:
        return {**none, "capped": cap}
    return {"url": demophotos.static_url(s.maps_browser_key, pano, heading, pitch, fov, "640x640"), "capped": None,
            "attribution": "Google"}


# ------------------------------------------------------------------------------------------------ D79: local review
LOOPBACK = {"127.0.0.1", "::1", "localhost", "::ffff:127.0.0.1"}


def _own_addresses():
    """this machine's own IPv4 addresses (e.g. the Wi-Fi 10.171.166.146), read once"""
    if "own" not in _cache:
        import socket
        try:
            own = set(socket.gethostbyname_ex(socket.gethostname())[2])
        except OSError:
            own = set()
        _cache["own"] = own
    return _cache["own"]


def _this_laptop(host):
    """D81: the request comes from this laptop itself (loopback, or its own address through the HTTPS proxy)"""
    h = (host or "").removeprefix("::ffff:")
    return h in LOOPBACK or h in _own_addresses()


def _local_only(request):
    """the review page is for the owner on this laptop: refused for any other address (the phone, a tunnel)"""
    host = request.client.host if request.client else ""
    if host not in LOOPBACK or request.headers.get("cf-connecting-ip"):
        raise HTTPException(403, "The story review is only open on this laptop (https://localhost:5173/story-review).")


@router.get("/local/story-pool", tags=["local"])
def story_pool_review(request: Request, response: Response):
    """D79 (temporary, this laptop only): every pool candidate with its boxes, its frame windows, its real chain and the
    live Google URL of its exact view, for /story-review. Not counted under the landing caps (the owner's own check, one
    image per candidate per open); nothing stored. no-store."""
    from . import demophotos
    _local_only(request)
    response.headers["Cache-Control"] = "no-store"
    audit.skip(request)
    s = request.app.state.settings
    D = request.app.state.data
    b, off = D.read(lambda x: x.bundle(SHOWCASE))
    out = []
    for c in pool(s):
        v = c.get("view") or {}
        pano = _served_pano(request, v) if v.get("pano_id") else None
        story = None
        if not off and b is not None:
            try:
                story = _story_for(request, b, c)          # D81: cached 5 min (the uncached list took ~25 s)
            except Exception:                            # noqa: BLE001
                story = None
        out.append({"id": c["id"], "approved": bool(c.get("approved")), "score": c.get("score"),
                    "other_boxes": c.get("other_boxes"), "fits": (c.get("crop") or {}).get("fits"),
                    "view": {k: v.get(k) for k in ("heading", "pitch", "fov", "size", "date")},
                    "url": demophotos.static_url(s.maps_browser_key, pano, float(v["heading"]), float(v.get("pitch") or 0),
                                                 float(v.get("fov") or 90), "640x640") if s.maps_browser_key and pano else None,
                    "story": story})
    return {"candidates": out, "approved": sum(x["approved"] for x in out)}


class ApproveIn(BaseModel):
    approved: bool


@router.put("/local/story-pool/{cid}", tags=["local"])
def story_pool_approve(cid: str, body: ApproveIn, request: Request):
    """D79 (temporary, this laptop only): approve / reject one candidate — the only thing the review page saves (the
    `approved` flag in data/landing/story_pool.json; the live pool follows at once)"""
    _local_only(request)
    audit.skip(request)
    path = os.path.join(request.app.state.settings.data_dir, *POOL_FILE)
    with _lock:
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
        c = next((x for x in doc.get("candidates") or [] if x["id"] == cid), None)
        if c is None:
            raise HTTPException(404, "No such candidate.")
        c["approved"] = body.approved
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
        os.replace(tmp, path)
        _cache.pop("pool", None)
    return {"id": cid, "approved": body.approved, "approved_total": sum(bool(x.get("approved")) for x in doc["candidates"])}
