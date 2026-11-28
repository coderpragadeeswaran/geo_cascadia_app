"""D94: the Practice visit — every real step of a building visit, anywhere (e.g. a demo at a venue far from Coimbatore),
never a real work order.

    POST /practice  {lat, lon, accuracy_m?, assigned_to?}   zonal office: for one of its field officers; field officer:
                                                            for themself (assigned_to left out). The phone's own location.
    GET  /practice                                          the latest Practice visits (zonal office: its zone; field
                                                            officer: its own)

A Practice visit IS a work_orders row, so the field officer runs exactly the real Field helper: Navigate (the route
link), Look for this building, floors, use, the live camera, the GPS gate and the local photo check. What makes it
practice:
  - `practice = true` AND `is_test = true`: every list, count, scorecard, briefing line, escalation, notice list,
    timeline search and notification that leaves test rows out leaves it out. Only the officer's own job list asks for
    it (GET /workorders?practice=1) and shows it with the "Practice" label.
  - its building is the spot where the phone stood when it was made (no analysed building there): the GPS gate measures
    from that point with the corporation's own radius (default 50 m). The gate itself, its radius and its rule for REAL
    work orders are unchanged (proofcheck.gate): nothing is relaxed, a practice simply has its own point.
  - the photo check compares the officer's photo with Google's nearest outdoor Street View panorama aimed at that point
    (tools/clip_check.py's location mode); its result goes only to the officer (proofcheck.check), never to the zonal
    office's Flagged visits.
  - numbered PR-<zone letter>-NNNN (never WO-…), kind "practice", one open practice per officer (a new one closes the
    previous open one as "No issue found").
Every Practice visit writes its normal audit row ("practice.create"); its visit writes "workorder.visit" as usual.
"""
import secrets
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter(tags=["workorders"])

AREA = "practice"                    # work_orders.area_slug of every Practice visit (no analysed area)
TITLE = "Practice visit"


class PracticeIn(BaseModel):
    lat: float = Field(ge=-90, le=90, description="the phone's location (the practice building is here)")
    lon: float = Field(ge=-180, le=180)
    accuracy_m: Optional[float] = Field(None, ge=0, description="the phone's reported GPS accuracy")
    assigned_to: Optional[int] = Field(None, description="zonal office: one of its field officers; field: left out (self)")


def _pool(request):
    from .workorders import _pool as p
    return p(request)


@router.post("/practice")
def practice_create(body: PracticeIn, request: Request):
    from .analysisreq import street_name
    from .workorders import LOCK_KEY, _row, event, field_user, public, today, zone_letter
    p = auth.need_principal(request)
    auth.demo_refuse(p)
    if p.role == "field":
        uid, zone = p.id, p.zone_id
        if body.assigned_to not in (None, p.id):
            raise auth.forbidden("A field officer makes a Practice visit only for themself.")
    elif p.role == "zonal":
        if body.assigned_to is None:
            raise HTTPException(422, "Choose the field officer who practises.")
        uid, zone = body.assigned_to, p.zone_id
    else:
        raise auth.forbidden("Practice visits are made by a zonal office or a field officer.")
    org = request.app.state.org
    letter = zone_letter(org, zone)
    with _pool(request).connection() as c:
        name = field_user(c, uid, zone)
        dept = c.execute("select department from users where id = %s", (uid,)).fetchone()[0] or "revenue"
        street = street_name(c, body.lat, body.lon)
        c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
        # one open practice per officer: the previous open one is closed (it was never real work)
        old = c.execute("""update work_orders set status = 'no_issue', closed_at = now(), updated_at = now()
                           where practice and assigned_to = %s and status = 'assigned' returning id""", (uid,)).fetchall()
        for (oid,) in old:
            event(c, oid, p, "no_issue", "assigned", "no_issue", practice=True, replaced=True)
        last = c.execute("""select max(substring(number from '([0-9]+)$')::int) from work_orders
                            where corporation_id = %s and number like %s""", (p.corporation_id, f"PR-{letter}-%")).fetchone()[0]
        number = f"PR-{letter}-{(last or 0) + 1:04d}"
        wid = c.execute(
            """insert into work_orders (number, corporation_id, zone_id, area_slug, department, kind, findings, object_type,
                   object_id, street, lat, lon, title, priority, priority_source, status, created_by, assigned_to,
                   assigned_by, assigned_at, due_date, is_test, practice, zone_assigned_by, zone_assigned_at, route_rule)
               values (%s, %s, %s, %s, %s, 'practice', '{practice}', 'building', %s, %s, %s, %s, %s, 'Low', 'practice',
                       'assigned', %s, %s, %s, now(), %s, true, true, %s, now(), %s) returning id""",
            (number, p.corporation_id, zone, AREA, dept, f"practice-{secrets.token_hex(5)}", street, body.lat, body.lon,
             TITLE, p.id, uid, p.id, today() + timedelta(days=1), p.id,
             f"practice: made by {p.name}" if p.role == "zonal" else "practice: made on the officer's phone")).fetchone()[0]
        event(c, wid, p, "created", None, "assigned", practice=True, department=dept,
              accuracy_m=round(body.accuracy_m) if body.accuracy_m is not None else None)
        r = _row(c, wid)
    audit.note(request, object_type="work_order", object_id=str(wid), label=f"{TITLE} {number}", assigned_to=name,
               zone_name=p.zone_name, practice=True, replaced=len(old) or None,
               accuracy_m=round(body.accuracy_m) if body.accuracy_m is not None else None)
    return {"offline": False, **public(request, r)}


@router.get("/practice")
def practice_list(request: Request):
    """the latest Practice visits: a zonal office its zone's, a field officer its own (newest first, at most 10)"""
    from .workorders import SELECT, public
    p = auth.need_principal(request)
    audit.skip(request)
    if p.role == "zonal":
        where, args = "w.zone_id = %(z)s", {"z": p.zone_id}
    elif p.role == "field":
        where, args = "w.assigned_to = %(z)s", {"z": p.id}
    else:
        raise auth.forbidden("Practice visits are made by a zonal office or a field officer.")
    with _pool(request).connection() as c:
        rows = c.cursor(row_factory=dict_row).execute(
            f"{SELECT} where w.practice and {where} order by w.created_at desc limit 10", args).fetchall()
    return {"offline": False, "rows": [public(request, r) for r in rows]}
