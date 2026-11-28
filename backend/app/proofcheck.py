"""D84: proof of visit — the GPS gate, the local photo check, the zonal office's review of flagged visits.

1. GPS gate (Field app, buildings): Send is allowed only within the corporation's radius (default RADIUS_M = 50 m, Head
   office edits it in Settings: visit_proof_rules) of the building's FRONT POINT — the point of its outline nearest the
   nearest mapped road (OpenStreetMap), else the order's own point. The server checks it again (`gate`). When the phone
   reports an accuracy worse than the radius the visit may still be sent and is marked "weak GPS".
2. Photo check, run LOCALLY (no cloud AI, no cost but one Street View photo per view): tools/clip_check.py in the
   detector venv (DETECTOR_PYTHON, or CLIP_PYTHON) compares the officer's live-camera photo with the building's
   Street View view (CLIP image embeddings, cosine similarity), plus the officer's floor count with the system's.
   Match -> "Verified ✓"; Unsure / Mismatch -> the zone's zonal office is notified and the event goes on the timeline.
   One check at a time (8 GB laptop); it runs after the answer is saved, so Send never waits for it. D85: the field
   officer gets the result as a notification ("photo_result"), the zonal office only when it is not a match.
3. Review (zonal office its zone, Head office its corporation): flagged visits side by side, Approve / Send back
   (back to Assigned: the officer visits again).

The thresholds are NOT calibrated on officer photos (none existed). One small measurement (27 Nov 2026, Ward 29, 3
buildings, 9 Street View photos): the same building from another panorama scored 0.84 / 0.85 / 0.90; the nearest
neighbouring building 15–30 m away 0.73 / 0.82 / 0.88; a blank test image 0.32. So CLIP separates "a building on this
street" from "something else" (wrong place, indoors, a blank photo), but NOT this building from its neighbour: a lone
score is a hint, never a verdict; the person decides on everything not "Match".
"""
import base64
import json
import logging
import os
import subprocess
import threading
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter(tags=["workorders"])
log = logging.getLogger("geo_cascadia")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

RADIUS_M = 50                      # default gate radius (metres from the building's front point)
RADIUS_MIN, RADIUS_MAX = 20, 300
MATCH_AT = 0.85                    # CLIP cosine similarity: at least this = the photo matches
MISMATCH_BELOW = 0.70              # below this = it does not
FLOORS_TOLERANCE = 1               # officer vs system floors: more than this apart = the floors differ
STALE_MIN = 10                     # a check still "checking" after this long did not finish (API restart): unsure
CHECK_TIMEOUT_S = 180
_lock = threading.Lock()           # one CLIP process at a time

PROOF_LABEL = {"checking": "Checking the photo…", "verified": "Verified ✓", "unsure": "Photo check: unsure",
               "mismatch": "Photo doesn't match", "not_checked": "Photo not checked"}
FLAG_TITLE = "Photo doesn't match this building - please check"
USE_WORD = {"shop": "Shop", "house": "House", "mixed": "Mixed", "other": "Other"}
SYSTEM = SimpleNamespace(id=None, username="system", name="Photo check (on this computer)", role="system",
                         corporation_id=None, zone_id=None)


def _pool(request):
    from .workorders import _pool as p
    return p(request)


# ------------------------------------------------------------------------------------------------ 1 · the radius
def radius(c, corp):
    try:
        r = c.execute("select radius_m from visit_proof_rules where corporation_id = %s", (corp,)).fetchone()
    except Exception:                                          # noqa: BLE001 - before migration 025
        return RADIUS_M
    return int(r[0]) if r else RADIUS_M


@router.get("/org/visit-proof")
def proof_get(request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = radius(c, p.corporation_id)
    return {"offline": False, "radius_m": r, "default_m": RADIUS_M, "min_m": RADIUS_MIN, "max_m": RADIUS_MAX}


class RadiusIn(BaseModel):
    radius_m: int = Field(description=f"metres from the building's front point ({RADIUS_MIN}–{RADIUS_MAX})")


@router.put("/org/visit-proof")
def proof_put(body: RadiusIn, request: Request):
    """Head office: how close a field officer must be to send a building visit"""
    p = auth.need_principal(request)
    if not RADIUS_MIN <= body.radius_m <= RADIUS_MAX:
        raise HTTPException(422, f"Choose between {RADIUS_MIN} and {RADIUS_MAX} metres.")
    with _pool(request).connection() as c:
        before = radius(c, p.corporation_id)
        if body.radius_m == RADIUS_M:
            c.execute("delete from visit_proof_rules where corporation_id = %s", (p.corporation_id,))
        else:
            c.execute("""insert into visit_proof_rules (corporation_id, radius_m, updated_by) values (%s, %s, %s)
                         on conflict (corporation_id) do update set radius_m = excluded.radius_m,
                         updated_by = excluded.updated_by, updated_at = now()""", (p.corporation_id, body.radius_m, p.id))
    if before == body.radius_m:
        audit.skip(request)
    else:
        audit.note(request, changed={"radius_m": f"{before} → {body.radius_m}"}, object_corporation=p.corporation_id)
    return proof_get(request)


# ------------------------------------------------------------------------------------------------ the front point
def front_point(c, r):
    """(lat, lon) of a building's front: the point of its outline (the analysis' footprint, else the OpenStreetMap
    building of that id) nearest the nearest mapped road; the order's own point when either is missing"""
    if r["object_type"] != "building":
        return r["lat"], r["lon"]
    try:
        got = c.execute(
            """with f as (select coalesce(
                    (select b.footprint from buildings b join areas a on a.id = b.area_id
                      where a.slug = %(area)s and b.id = %(id)s),
                    (select o.geom from osm_buildings o where o.id = %(id)s limit 1)) as g),
               rd as (select o.geom from osm_roads o, f where f.g is not null and coalesce(o.name, '') <> ''
                      order by o.geom <-> f.g limit 1)
               select ST_Y(p), ST_X(p) from (select ST_ClosestPoint(f.g, rd.geom) as p from f, rd) x""",
            {"area": r["area_slug"], "id": r["object_id"]}).fetchone()
    except Exception as e:                                     # noqa: BLE001 - the order's point is a fair fallback
        log.warning("front point of %s not found (%s)", r["id"], type(e).__name__)
        got = None
    return (float(got[0]), float(got[1])) if got and got[0] is not None else (r["lat"], r["lon"])


def metres(c, a_lat, a_lon, b_lat, b_lon):
    return float(c.execute("""select ST_Distance(ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                                                 ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography)""",
                           (a_lon, a_lat, b_lon, b_lat)).fetchone()[0])


def gate(c, r, gps):
    """the server's own check: (front_m, weak_gps, radius) or HTTPException 422 with a plain sentence"""
    rad = radius(c, r["corporation_id"])
    if not gps:
        raise HTTPException(422, "Turn on location to send this visit: it shows you were at the building.")
    lat, lon = front_point(c, r)
    d = metres(c, gps[0], gps[1], lat, lon)
    weak = gps[2] is None or gps[2] > rad
    if d > rad and not weak:
        raise HTTPException(422, f"You're {round(d)} m from the building. Walk within {rad} m of its front to send.")
    return d, weak, rad


# ------------------------------------------------------------------------------------------------ 2 · the photo check
def _clip_python():
    """CLIP_PYTHON, else DETECTOR_PYTHON (backend/.env), else the detector venv next to the app (gc-detector)"""
    for p in (os.environ.get("CLIP_PYTHON"), os.environ.get("DETECTOR_PYTHON"),
              os.path.join(os.path.dirname(ROOT), "gc-detector", ".venv", "Scripts", "python.exe")):
        if p and os.path.exists(p.strip()):
            return p.strip()
    return ""


def system_facts(request_or_app, r):
    """the analysis' facts about the building: floors (measured only), use, the Street View views to compare with"""
    app = getattr(request_or_app, "app", request_or_app)
    try:
        b, _ = app.state.data.read(lambda s: s.bundle(r["area_slug"]))
    except Exception:                                          # noqa: BLE001 - e.g. demo orders: no analysed area
        b = None
    rec = next((x for x in (b or {}).get("buildings") or [] if x["id"] == r["object_id"]), None)
    if not rec:
        return {"floors": None, "use": None, "name": None, "views": []}
    at = rec.get("attributes") or {}
    fl = at.get("floors") or {}
    ev = rec.get("evidence") or {}
    views = []
    for v in [ev.get("attribute_view"), *(ev.get("views") or [])]:
        if v and v.get("pano_id") and all(v["pano_id"] != w["pano_id"] or v.get("heading") != w["heading"] for w in views):
            views.append({"pano_id": v["pano_id"], "heading": v.get("heading") or 0, "pitch": v.get("pitch") or 0,
                          "fov": v.get("fov") or 90})
    return {"floors": fl.get("value") if fl.get("status") == "measured" else None,
            "use": (at.get("use") or {}).get("value"), "name": (at.get("name") or {}).get("value"), "views": views[:3]}


def decide(sim, officer_floors, system_floors):
    """(verdict, reason). Match only when the photo matches AND the floors agree (or the system has none)"""
    floors_differ = (officer_floors is not None and system_floors is not None
                     and abs(int(officer_floors) - int(system_floors)) > FLOORS_TOLERANCE)
    fl = (f"; floors: you counted {officer_floors}, the system saw {system_floors}" if floors_differ else "")
    if sim is None:
        return "unsure", "The photo check couldn't run" + fl
    if sim < MISMATCH_BELOW:
        return "mismatch", f"The photo looks different from the street photo{fl}"
    if sim >= MATCH_AT and not floors_differ:
        return "verified", "The photo looks like the street photo" + (
            f"; floors agree ({officer_floors})" if officer_floors is not None and system_floors is not None else "")
    return "unsure", ("The photo is only partly like the street photo" if sim < MATCH_AT else "The photo looks like the street photo") + fl


def run_clip(photo, views, location):
    """the separate CLIP process: {"status", "similarity", ...}"""
    py = _clip_python()
    if not py or not os.path.exists(py):
        return {"status": "error", "message": "no local model configured (DETECTOR_PYTHON / CLIP_PYTHON)"}
    req = json.dumps({"photo_b64": base64.b64encode(photo).decode(), "views": views, "location": location})
    try:
        with _lock:
            out = subprocess.run([py, os.path.join(ROOT, "tools", "clip_check.py")], input=req, capture_output=True,
                                 text=True, timeout=CHECK_TIMEOUT_S, cwd=ROOT,
                                 env={**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_VERBOSITY": "error"},
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return json.loads(out.stdout.strip().splitlines()[-1]) if out.stdout.strip() else {
            "status": "error", "message": (out.stderr or "no answer")[-200:]}
    except (subprocess.SubprocessError, OSError, ValueError) as e:
        return {"status": "error", "message": f"{type(e).__name__}"}


def check(app, wid, photo, officer_floors):
    """the whole check for one visit (in a thread): compare, save, timeline, notify"""
    from . import deadlines
    from .workorders import _row, event
    D = app.state.data
    try:
        with D.pool.connection() as c:
            r = _row(c, wid)
        if not r or r["proof_status"] != "checking":
            return
        facts = system_facts(app, r)
        res = run_clip(photo, facts["views"], {"lat": r["lat"], "lon": r["lon"]})
        sim = res.get("similarity") if res.get("status") == "ok" else None
        verdict, reason = decide(sim, officer_floors, facts["floors"])
        if res.get("status") != "ok":
            log.warning("photo check of work order %s: %s", wid, res.get("message"))
        with D.pool.connection() as c:
            n = c.execute("""update work_orders set proof_status = %s, proof_score = %s, proof_reason = %s,
                             proof_floors_system = %s, proof_checked_at = now(), proof_views = %s
                             where id = %s and proof_status = 'checking'""",
                          (verdict, sim, reason, facts["floors"], res.get("views_compared") or 0, wid)).rowcount
            if n != 1:
                return
            event(c, wid, SYSTEM, "photo_checked", "visited", "visited", verdict=verdict,
                  score=round(sim, 2) if sim is not None else None, reason=reason,
                  floors_officer=officer_floors, floors_system=facts["floors"],
                  street_photos=res.get("photos_fetched") or 0)
            r2 = _row(c, wid)
            when = f"{r2['visited_at']:%Y%m%d%H%M%S}"
            if r2.get("practice"):
                # D94: a Practice visit: only the officer hears the result; the zonal office is never asked to check it
                deadlines.notify(c, [r2["visited_by"]], "photo_result", wid,
                                 {"verified": "Practice: photo checked: Verified ✓", "unsure": "Practice: photo checked: unsure",
                                  "mismatch": "Practice: photo checked: doesn’t match"}.get(verdict, "Practice: photo checked"),
                                 r2["street"] or r2["title"], f"photo_result:{wid}:{when}")
            elif not r2["is_test"]:
                # D85 (Fix 2): the field officer always hears the result; the zonal office only when it is not a match
                deadlines.notify(c, [r2["visited_by"]], "photo_result", wid,
                                 "Photo checked: Verified ✓" if verdict == "verified" else "Photo checked: your zonal office will look at it",
                                 r2["street"] or r2["title"], f"photo_result:{wid}:{when}")
                if verdict in ("unsure", "mismatch"):
                    deadlines.notify(c, deadlines._people(c, "zonal", zone=r2["zone_id"]), "photo_check", wid, FLAG_TITLE,
                                     f"{r2['visited_name'] or 'The field officer'} · {r2['street'] or r2['title']}",
                                     f"photo_check:{wid}:{when}")
    except Exception as e:                                     # noqa: BLE001 - a check never breaks the API
        log.warning("photo check of work order %s failed (%s)", wid, type(e).__name__)


def start_check(app, wid, photo, officer_floors):
    threading.Thread(target=check, args=(app, wid, photo, officer_floors), name=f"photo-check-{wid}", daemon=True).start()


def public(r):
    """the proof fields of one work order as the API answers them"""
    st = r.get("proof_status")
    if st == "checking" and r.get("visited_at") and r["visited_at"] < datetime.now(timezone.utc) - timedelta(minutes=STALE_MIN):
        st, reason = "unsure", "The photo check didn't finish"
    else:
        reason = r.get("proof_reason")
    if st is None:
        return None
    rv = r.get("proof_review")
    label = PROOF_LABEL.get(st, st)
    if rv == "approved":
        label = "Verified ✓ (checked by the zonal office)"
    return {"status": st, "label": label, "reason": reason,
            "score": round(r["proof_score"], 2) if r.get("proof_score") is not None else None,
            "floors_system": r.get("proof_floors_system"), "weak_gps": bool(r.get("weak_gps")),
            "front_m": round(r["front_m"]) if r.get("front_m") is not None else None,
            "review": rv, "reviewed_by": r.get("proof_reviewed_name"),
            # D94: a Practice visit is never waiting for the zonal office
            "flagged": st in ("unsure", "mismatch") and rv is None and r["status"] == "visited" and not r.get("practice")}


# ------------------------------------------------------------------------------------------------ 3 · review
FLAG_SQL = ("w.status = 'visited' and w.proof_review is null and (w.proof_status in ('unsure', 'mismatch') or "
            f"(w.proof_status = 'checking' and w.visited_at < now() - interval '{STALE_MIN} minutes'))")


@router.get("/visit-checks")
def checks_list(request: Request, limit: int = Query(50, ge=1, le=200)):
    """flagged visits (photo unsure / doesn't match) in the user's scope, oldest first, and the last decided ones"""
    from .workorders import SELECT, scope_sql
    p = auth.need_principal(request)
    audit.skip(request)
    where, args = scope_sql(p)
    with _pool(request).connection() as c:
        cur = c.cursor(row_factory=dict_row)
        # D94: a Practice visit is never a visit to check (its result goes only to the officer)
        rows = cur.execute(f"{SELECT} where {where} and {FLAG_SQL} and not w.practice order by w.visited_at limit %(lim)s",
                           {**args, "lim": limit}).fetchall()
        done = cur.execute(f"""{SELECT} where {where} and w.proof_reviewed_at is not null and not w.practice
                               order by w.proof_reviewed_at desc limit 8""", args).fetchall()
    return {"offline": False, "rows": [shape(request, r) for r in rows], "decided": [shape(request, r) for r in done],
            "total": len(rows)}


def shape(request, r):
    from .workorders import public as wo_public
    f = system_facts(request, r)
    return {**wo_public(request, r), "street_views": f["views"], "system_use": f["use"]}


class DecideIn(BaseModel):
    decision: str = Field(description="approve | send_back")
    note: Optional[str] = Field(None, max_length=300)


@router.post("/visit-checks/{wid}")
def checks_decide(wid: int, body: DecideIn, request: Request):
    """Approve (the visit stands, "Verified ✓ (checked by the zonal office)") or Send back (back to Assigned: the
    officer visits again; told by a notification)"""
    from . import deadlines
    from .workorders import _row, event, label_of, need_wo, public as wo_public
    p, r = need_wo(request, wid, field_ok=False)
    if body.decision not in ("approve", "send_back"):
        raise HTTPException(422, "Choose Approve or Send back.")
    if r["status"] != "visited" or r.get("proof_review"):
        raise HTTPException(409, "This visit was already decided or has moved on. Open it again.")
    note = (body.note or "").strip() or None
    # D98 (P10): the field officer who made the visit hears the decision (the reason too when it is sent back)
    officer = r.get("visited_by") or r["assigned_to"]
    when = f"{datetime.now(timezone.utc):%Y%m%d%H%M%S}"
    with _pool(request).connection() as c:
        if body.decision == "approve":
            c.execute("""update work_orders set proof_review = 'approved', proof_reviewed_by = %s, proof_reviewed_at = now(),
                         updated_at = now() where id = %s""", (p.id, wid))
            event(c, wid, p, "photo_approved", "visited", "visited", note=note)
            if officer and not r.get("is_test"):
                deadlines.notify(c, [officer], "photo_result", wid, "Visit approved by your zonal office",
                                 f"{r['street'] or 'This place'}" + (f": {note}" if note else ""), f"approved:{wid}:{when}")
        else:
            # the old photo stays stored (field_photo) until the next visit replaces it
            c.execute("""update work_orders set status = 'assigned', field_result = null, field_note = null,
                         visited_by = null, visited_at = null, onsite = null, onsite_m = null, field_details = null,
                         field_client_id = null, photo_taken_at = null, gps_lat = null, gps_lon = null, gps_accuracy_m = null,
                         proof_status = null, proof_score = null, proof_reason = null, proof_floors_system = null,
                         proof_checked_at = null, weak_gps = false, front_m = null, proof_review = null,
                         proof_reviewed_by = %s, proof_reviewed_at = now(), updated_at = now() where id = %s""", (p.id, wid))
            event(c, wid, p, "sent_back", "visited", "assigned", note=note, had_photo=bool(r["field_photo"]))
            if officer and not r.get("is_test"):
                why = note or (r.get("proof_reason") or "the photo didn't match the building").rstrip(".")
                deadlines.notify(c, [officer], "sent_back", wid, "Please visit again",
                                 f"{r['street'] or 'This place'}: {why}", f"sent_back:{wid}:{when}")
        r2 = _row(c, wid)
    audit.note(request, decision=body.decision, has_note=bool(note), label=label_of(r2))
    return {"offline": False, **wo_public(request, r2)}


# ------------------------------------------------------------------------------------------------ the Field helper
@router.get("/field/start")
def field_start(request: Request):
    """D84: where the day's route starts when the phone's location is off: the zone office (zones.office_lat/lon),
    else the centre of the officer's own wards, else of the zone's wards"""
    p = auth.need_principal(request)
    audit.skip(request)
    with _pool(request).connection() as c:
        z = c.execute("select office_lat, office_lon, name from zones where id = %s", (p.zone_id,)).fetchone()
        if z and z[0] is not None and z[1] is not None:
            return {"offline": False, "lat": z[0], "lon": z[1], "label": "your zone office"}
        for label, q in (("the centre of your wards", """select ST_Y(c), ST_X(c) from (select ST_Centroid(ST_Collect(w.geom)) c
                             from user_wards u join wards w on w.id = u.ward_id where u.user_id = %s and w.geom is not null) x"""),
                         ("the centre of your zone", """select ST_Y(c), ST_X(c) from (select ST_Centroid(ST_Collect(w.geom)) c
                             from wards w where w.zone_id = %s and w.geom is not null) x""")):
            got = c.execute(q, (p.id if label.endswith("wards") else p.zone_id,)).fetchone()
            if got and got[0] is not None:
                return {"offline": False, "lat": float(got[0]), "lon": float(got[1]), "label": label}
    return {"offline": False, "lat": None, "lon": None, "label": None}
