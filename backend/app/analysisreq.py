"""D74 + Fix 1: Zonal "Request analysis". A zonal office uses the SAME Analyse flow on the map as Head office (pick a
street or type ward numbers -> coverage check -> photos / time / cost), and its last step is "Send request" instead of
"Start". The request keeps what was picked (`pick`: the street's click, trimmed stretch / the rest of its name, or the
ward numbers). Status: Requested -> Approved / Declined (Head office, on the Requests page) -> Started: Head office opens
the approved request on the map (the same flow, pre-picked), presses Start, and the job is linked to the request
(`job_id`, POST /jobs {request_id}). Approving alone starts nothing: no job, no worker, no Street View, no cloud model.
The street's name comes from the flow (the app's OpenStreetMap copy) — nothing is asked of Google here.

Refused with one plain sentence: a point outside the corporation's outline, or outside the zone's outline (a zone with no
outline: outside the corporation is the only check, and the zone is the office's own), or wards of another zone. Every
create / decision is one audit row (D70); reads are not logged. Rules in auth.POLICY; the zone / corporation checks below.
"""
from datetime import datetime
import json
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter()
STATUS_LABEL = {"requested": "Requested", "approved": "Approved", "declined": "Declined", "done": "Started"}
NAME_SEARCH_M = 40                      # the nearest named road within this distance names the request


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, detail="The database is not reachable: analysis requests come back with it.")
    return D.pool


SELECT = """select r.*, ur.name as requested_name, ud.name as decided_name, un.name as done_name, w.number as ward_number
            from analysis_requests r left join users ur on ur.id = r.requested_by left join users ud on ud.id = r.decided_by
            left join users un on un.id = r.done_by left join wards w on w.id = r.ward_id"""


def public(request, r):
    org = request.app.state.org
    iso = lambda v: v.isoformat() if isinstance(v, datetime) else v          # noqa: E731
    return {"id": r["id"], "number": f"AR-{r['id']:04d}", "zone_id": r["zone_id"],
            "zone_name": (org.zones.get(r["zone_id"]) or {}).get("name"), "ward_name": f"Ward {r['ward_number']}" if r.get("ward_number") else None,
            "lat": r["lat"], "lon": r["lon"], "street": r["street"] or "Unnamed road", "note": r["note"],
            "status": r["status"], "status_label": STATUS_LABEL[r["status"]],
            "requested_by": r["requested_name"], "created_at": iso(r["created_at"]),
            "decided_by": r["decided_name"], "decided_at": iso(r["decided_at"]), "decision_note": r["decision_note"],
            "done_by": r["done_name"], "done_at": iso(r["done_at"]), "pick": r.get("pick"),
            "job_id": str(r["job_id"]) if r.get("job_id") else None}


def scope(p):
    if p.role == "head":
        return "r.corporation_id = %(corp)s", {"corp": p.corporation_id}
    if p.role == "zonal":
        return "r.zone_id = %(zone)s", {"zone": p.zone_id}
    raise auth.forbidden("Field users can't see analysis requests.")


@router.get("/requests", tags=["requests"])
def list_requests(request: Request, status: Optional[str] = Query(None)):
    """Head office: every request of its corporation; a zonal office: its zone's. Newest first; counts by status
    ("requested" = waiting for Head office: the badge on the rail)."""
    p = auth.need_principal(request)
    where, args = scope(p)
    w = [where]
    if not audit.is_test_request(request.scope, p):
        w.append("not r.is_test")
    base = " and ".join(w)
    if status:
        if status not in STATUS_LABEL:
            raise HTTPException(422, "Choose a status: Requested, Approved, Declined or Done.")
        w.append("r.status = %(st)s")
        args["st"] = status
    with _pool(request).connection() as c:
        cur = c.cursor(row_factory=dict_row)
        rows = cur.execute(SELECT + f" where {' and '.join(w)} order by (r.status = 'requested') desc, r.created_at desc limit 200",
                           args).fetchall()
        counts = dict(c.execute(f"select r.status, count(*) from analysis_requests r where {base} group by 1", args).fetchall())
    return {"offline": False, "scope": p.role, "rows": [public(request, r) for r in rows],
            "counts": {k: counts.get(k, 0) for k in STATUS_LABEL}, "waiting": counts.get("requested", 0)}


class PickIn(BaseModel):
    by: str = Field("street", description="street (clicked on the map) | wards (typed numbers)")
    street: Optional[str] = Field(None, max_length=160, description="the street's name as the flow showed it")
    length_m: Optional[float] = Field(None, ge=0, le=50000)
    trim: Optional[dict] = Field(None, description="{a, b}: the kept stretch in metres along the street")
    include_elsewhere: bool = False
    wards: List[int] = Field(default_factory=list, max_length=100)


class RequestIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    note: Optional[str] = Field(None, max_length=500)
    pick: Optional[PickIn] = Field(None, description="Fix 1: what the Analyse flow picked (shown to Head office, and "
                                   "used to open the same pick on the map)")


def street_name(c, lat, lon):
    """the nearest named OpenStreetMap road within NAME_SEARCH_M (the app's local copy), or None"""
    try:
        r = c.execute("""select name from osm_roads where name is not null and name <> ''
                           and ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, %s)
                         order by geom::geography <-> ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography limit 1""",
                      (lon, lat, NAME_SEARCH_M, lon, lat)).fetchone()
    except Exception:                                       # noqa: BLE001 - no local map copy: the request has no name
        return None
    return r[0] if r else None


def where_problem(request, p, lat, lon):
    """None when (lat, lon) is inside the user's corporation AND zone outline; else the one plain sentence"""
    org = request.app.state.org
    org.ensure(_pool(request))
    if not auth.in_city(request, p, lat, lon):
        return auth.outside_city(request, p)
    zo = org.zone_outlines.get(p.zone_id)
    if zo is not None:
        from shapely.geometry import Point
        if not zo[1].covers(Point(lon, lat)):
            return f"This street is outside {p.zone_name} zone. Its own zone office, or Head office, can ask for it."
    return None


def ward_at(c, corp, lat, lon):
    r = c.execute("""select id, number from wards where corporation_id = %s and geom is not null
                       and ST_Covers(geom, ST_SetSRID(ST_MakePoint(%s, %s), 4326)) order by number limit 1""",
                  (corp, lon, lat)).fetchone()
    return r


@router.get("/requests/check", tags=["requests"])
def check(request: Request, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)):
    """before sending: the street's name (the app's OpenStreetMap copy) and its ward, or why it can't be requested.
    Nothing is written or logged; nothing is asked of Google."""
    p = auth.need_principal(request)
    audit.skip(request)
    bad = where_problem(request, p, lat, lon)
    if bad:
        return {"offline": False, "ok": False, "message": bad}
    with _pool(request).connection() as c:
        w = ward_at(c, p.corporation_id, lat, lon)
        name = street_name(c, lat, lon)
    return {"offline": False, "ok": True, "street": name or "Unnamed road", "named": bool(name),
            "ward_name": f"Ward {w[1]}" if w else None, "zone_name": p.zone_name}


@router.post("/requests", tags=["requests"], status_code=201)
def create(body: RequestIn, request: Request):
    """a zonal office asks Head office to analyse the street at (lat, lon), inside its own zone"""
    p = auth.need_principal(request)
    pool = _pool(request)
    bad = where_problem(request, p, body.lat, body.lon)
    if bad:
        raise HTTPException(422, bad)
    note = " ".join((body.note or "").split()) or None
    pk = body.pick
    with pool.connection() as c:
        if pk and pk.by == "wards":
            wards = sorted(set(pk.wards))
            if not wards:
                raise HTTPException(422, "Type the ward numbers first.")
            mine = {r[0] for r in c.execute("select number from wards where corporation_id = %s and zone_id = %s and number = any(%s)",
                                             (p.corporation_id, p.zone_id, wards)).fetchall()}
            if set(wards) - mine:
                raise HTTPException(422, f"Only wards of {p.zone_name} zone can be requested.")
        ward = ward_at(c, p.corporation_id, body.lat, body.lon)
        if pk and pk.by == "wards":
            name = "Ward" + ("s " if len(pk.wards) > 1 else " ") + ", ".join(str(n) for n in sorted(set(pk.wards)))
        else:
            name = (pk.street.strip() if pk and pk.street and pk.street.strip() else None) or street_name(c, body.lat, body.lon)
        pick = None
        if pk:
            pick = {"by": "wards" if pk.by == "wards" else "street", "street": name, "length_m": pk.length_m,
                    "include_elsewhere": bool(pk.include_elsewhere),
                    "trim": {k: float(pk.trim[k]) for k in ("a", "b")} if pk.trim and {"a", "b"} <= set(pk.trim) else None,
                    "wards": sorted(set(pk.wards)) if pk.by == "wards" else []}
        rid = c.execute("""insert into analysis_requests (corporation_id, zone_id, ward_id, requested_by, lat, lon, street, note,
                                                          is_test, pick)
                           values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id""",
                        (p.corporation_id, p.zone_id, ward[0] if ward else None, p.id, body.lat, body.lon, name, note,
                         audit.is_test_request(request.scope, p), json.dumps(pick) if pick else None)).fetchone()[0]
        r = c.cursor(row_factory=dict_row).execute(SELECT + " where r.id = %s", (rid,)).fetchone()
    out = public(request, r)
    audit.note(request, object_id=rid, label=f"{out['street']} ({out['number']})", zone_name=p.zone_name,
               ward=out["ward_name"], has_note=bool(note))
    return {"offline": False, **out}


def _get(request, rid):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.cursor(row_factory=dict_row).execute(SELECT + " where r.id = %s", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "That analysis request was not found.")
    audit.note(request, label=f"{r['street'] or 'Unnamed road'} (AR-{r['id']:04d})")
    if r["corporation_id"] != p.corporation_id:
        raise auth.forbidden("This analysis request is outside your corporation.")
    return p, r


class DecideIn(BaseModel):
    decision: str = Field(description="approve | decline")
    note: Optional[str] = Field(None, max_length=500)


@router.post("/requests/{rid}/decide", tags=["requests"])
def decide(rid: int, body: DecideIn, request: Request):
    """Head office approves or declines a waiting request. Approving starts nothing: Head office then opens it on the map
    (the Analyse flow, pre-picked) and presses Start there (Fix 1)."""
    p, r = _get(request, rid)
    if body.decision not in ("approve", "decline"):
        raise HTTPException(422, "Choose Approve or Decline.")
    if r["status"] != "requested":
        raise HTTPException(409, f"This request is already {STATUS_LABEL[r['status']].lower()}.")
    to = "approved" if body.decision == "approve" else "declined"
    note = " ".join((body.note or "").split()) or None
    with _pool(request).connection() as c:
        c.execute("""update analysis_requests set status = %s, decided_by = %s, decided_at = now(), decision_note = %s,
                     updated_at = now() where id = %s""", (to, p.id, note, rid))
        r2 = c.cursor(row_factory=dict_row).execute(SELECT + " where r.id = %s", (rid,)).fetchone()
    audit.note(request, decision=to, has_note=bool(note))
    return {"offline": False, **public(request, r2)}


@router.post("/requests/{rid}/done", tags=["requests"])
def done(rid: int, request: Request):
    """Kept for API compatibility (Fix 1): an approved request is marked started by POST /jobs {request_id}; the app no
    longer offers a separate "Mark done" button"""
    p, r = _get(request, rid)
    if r["status"] != "approved":
        raise HTTPException(409, "Only an approved request can be marked done.")
    with _pool(request).connection() as c:
        c.execute("update analysis_requests set status = 'done', done_by = %s, done_at = now(), updated_at = now() where id = %s",
                  (p.id, rid))
        r2 = c.cursor(row_factory=dict_row).execute(SELECT + " where r.id = %s", (rid,)).fetchone()
    return {"offline": False, **public(request, r2)}
