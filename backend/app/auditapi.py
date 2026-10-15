"""D70: the audit log's API. Head office sees its whole corporation, Zonal office its zone, Field has no access (403,
auth.POLICY). A row is visible when the PERSON or the AREA belongs to what the reader may see; failed sign-ins with an
unknown user name belong to no corporation and are shown to every Head office."""
import csv
import io
from datetime import date, datetime, time as dtime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter(tags=["audit"])
IST = timezone(timedelta(hours=5, minutes=30))          # the corporation's day boundaries for the date filter
LIST_COLS = audit.COLS + ("row_hash", "is_test")
CSV_MAX = 50000
OPEN_KINDS = ("building", "asset", "unmapped", "evidence_photo", "review_item", "work_order")


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, detail="The database is not reachable: the audit log can't be read right now.")
    return D.pool


def scope_sql(p):
    """the rows this reader may see"""
    if p.role == "head":
        return ("(corporation_id = %(corp)s or area_corporation_id = %(corp)s "
                "or (corporation_id is null and area_corporation_id is null))"), {"corp": p.corporation_id}
    if p.role == "zonal":
        return "(zone_id = %(zone)s or area_zone_id = %(zone)s)", {"zone": p.zone_id}
    raise auth.forbidden("Field users can't open the Audit log.")


def _day(s, name):
    try:
        return date.fromisoformat(s)
    except ValueError:
        raise HTTPException(422, f"{name} must be a date, YYYY-MM-DD") from None


def test_ok(p, test):
    """test activity (rows by automated tests / test users) is hidden unless Head office asks for it"""
    if test and p.role != "head":
        raise auth.forbidden("only Head office can show test activity.")
    return bool(test)


def filters_sql(p, user, role, action, area, result, date_from, date_to, test=False):
    where, args = scope_sql(p)
    w = [where]
    if not test_ok(p, test):
        w.append("not is_test")
    if user:
        w.append("user_name = %(user)s"); args["user"] = user
    if role:
        w.append("role = %(role)s"); args["role"] = role
    if action:
        w.append("action = %(action)s"); args["action"] = action
    if area:
        w.append("area = %(area)s"); args["area"] = area
    if result:
        if result not in ("ok", "denied", "failed"):
            raise HTTPException(422, "result must be ok, denied or failed")
        w.append("result = %(result)s"); args["result"] = result
    if date_from:
        w.append("at >= %(from)s"); args["from"] = datetime.combine(_day(date_from, "from"), dtime(0), IST)
    if date_to:
        w.append("at < %(to)s"); args["to"] = datetime.combine(_day(date_to, "to") + timedelta(days=1), dtime(0), IST)
    return " and ".join(w), args


def _rows(c, where, args, limit, offset=0):
    rows = c.execute(f"select {', '.join(LIST_COLS)} from audit_events where {where} order by id desc limit %(lim)s offset %(off)s",
                     {**args, "lim": limit, "off": offset}).fetchall()
    out = []
    for r in rows:
        d = dict(zip(LIST_COLS, r))
        d["at"] = audit.iso(d["at"])
        d["what"] = audit.sentence(d)
        d["action_label"] = audit.ACTION_LABEL.get(d["action"], d["action"])
        out.append(d)
    return out


@router.get("/audit")
def audit_list(request: Request, user: Optional[str] = None, role: Optional[str] = None, action: Optional[str] = None,
               area: Optional[str] = None, result: Optional[str] = None,
               date_from: Optional[str] = Query(None, alias="from", description="YYYY-MM-DD (India time)"),
               date_to: Optional[str] = Query(None, alias="to", description="YYYY-MM-DD, inclusive"),
               test: bool = Query(False, description="Head office: include test activity (automated tests, test users)"),
               page: int = 1, page_size: int = 50):
    """the audit log, newest first, filtered and paginated; each row with `what` in plain words"""
    p = auth.need_principal(request)
    page, page_size = max(1, page), max(1, min(page_size, 200))
    where, args = filters_sql(p, user, role, action, area, result, date_from, date_to, test)
    with _pool(request).connection() as c:
        total = c.execute(f"select count(*) from audit_events where {where}", args).fetchone()[0]
        rows = _rows(c, where, args, page_size, (page - 1) * page_size)
        hidden = None
        if p.role == "head" and not test:              # how many test entries the same filters hide (Head office only)
            w2, a2 = filters_sql(p, user, role, action, area, result, date_from, date_to, True)
            hidden = c.execute(f"select count(*) from audit_events where {w2} and is_test", a2).fetchone()[0]
    return {"offline": False, "total": total, "page": page, "page_size": page_size, "rows": rows, "test_shown": bool(test),
            "test_hidden": hidden,
            "scope": "corporation" if p.role == "head" else "zone",
            "scope_name": p.corporation_name if p.role == "head" else p.zone_name}


@router.get("/audit/options")
def audit_options(request: Request, test: bool = False):
    """the values the filters offer: people, roles, actions, areas seen in the reader's rows"""
    p = auth.need_principal(request)
    where, args = scope_sql(p)
    if not test_ok(p, test):
        where += " and not is_test"
    with _pool(request).connection() as c:
        people = c.execute(f"""select user_name, max(role) from audit_events where {where} and user_name is not null
                               group by user_name order by user_name""", args).fetchall()
        actions = [r[0] for r in c.execute(f"select distinct action from audit_events where {where} order by 1", args)]
        areas = [r[0] for r in c.execute(f"select distinct area from audit_events where {where} and area is not null order by 1", args)]
    names = {}
    try:
        res, _ = request.app.state.data.read(lambda s: {a: (s.bundle(a) or {}).get("name") for a in areas})
        names = {a: audit.short_area(n) or a for a, n in res.items()}
    except Exception:                                        # noqa: BLE001 - a deleted area keeps its slug
        pass
    return {"offline": False, "people": [{"user_name": u, "role": r} for u, r in people],
            "roles": [{"id": k, "label": v} for k, v in auth.ROLE_LABEL.items()],
            "actions": [{"id": a, "label": audit.ACTION_LABEL.get(a, a)} for a in actions],
            "areas": [{"slug": a, "name": names.get(a, a)} for a in areas],
            "results": ["ok", "denied", "failed"],
            "zones": {z: v["name"] for z, v in request.app.state.org.zones.items()},
            "corporations": {k: v["name"] for k, v in request.app.state.org.corps.items()}}


@router.get("/audit/export.csv")
def audit_export(request: Request, user: Optional[str] = None, role: Optional[str] = None, action: Optional[str] = None,
                 area: Optional[str] = None, result: Optional[str] = None,
                 date_from: Optional[str] = Query(None, alias="from"), date_to: Optional[str] = Query(None, alias="to"),
                 test: bool = Query(False, description="Head office: include test activity")):
    """the filtered list as CSV (newest first, at most 50,000 rows). The export itself is logged."""
    p = auth.need_principal(request)
    where, args = filters_sql(p, user, role, action, area, result, date_from, date_to, test)
    with _pool(request).connection() as c:
        rows = _rows(c, where, args, CSV_MAX)
    buf = io.StringIO()
    wr = csv.writer(buf)
    wr.writerow(["id", "time (India)", "user", "role", "corporation", "zone", "action", "what", "object type", "object id",
                 "area", "result", "review event", "client address hash", "details", "row hash", "test activity"])
    for r in rows:
        at = datetime.fromisoformat(r["at"]).astimezone(IST).isoformat(timespec="seconds")
        det = {k: v for k, v in (r["details"] or {}).items() if k not in ("label", "area_name")}
        wr.writerow([r["id"], at, r["user_name"] or "", auth.ROLE_LABEL.get(r["role"], r["role"] or ""),
                     r["corporation_id"] or "", r["zone_id"] or "", r["action"], r["what"], r["object_type"] or "",
                     r["object_id"] or "", r["area"] or "", r["result"], r["review_event_id"] or "", r["client_hash"] or "",
                     audit.json.dumps(det, ensure_ascii=False, sort_keys=True) if det else "", r["row_hash"],
                     "yes" if r["is_test"] else ""])
    audit.note(request, rows=len(rows), **{k: v for k, v in {"f_user": user, "f_role": role, "f_action": action,
                                                            "f_area": area, "f_result": result, "f_from": date_from,
                                                            "f_to": date_to, "f_test": test}.items() if v})
    name = f"audit_{(p.zone_id or p.corporation_id or 'log')}_{datetime.now(IST):%Y%m%d_%H%M}.csv"
    return Response("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})


@router.post("/audit/verify")
def audit_verify(request: Request):
    """recompute the whole hash chain (every corporation's rows: there is one chain) and report the first broken row"""
    auth.need_principal(request)
    with _pool(request).connection() as c:
        res = audit.verify(c)
    audit.note(request, checked=res["checked"], intact=res["intact"],
               first_broken=(res["first_broken"] or {}).get("id"))
    return {"offline": False, **res}


class OpenIn(BaseModel):
    kind: str = Field(description="building | asset | unmapped | evidence_photo | review_item | work_order")
    area: Optional[str] = Field(None, max_length=80, description="area slug (not needed for a review item)")
    id: str = Field(max_length=80, description="the object's id (review item: its number)")
    of: Optional[str] = Field(None, description="evidence_photo: building | asset | unmapped")
    photo: Optional[str] = Field(None, max_length=40, description="evidence_photo: which photo (e.g. 'live 360°', 'view 2')")


@router.post("/audit/open")
def audit_open(body: OpenIn, request: Request):
    """the app reports that the person OPENED an object (a drawer, an evidence photo, a review item; never pans or
    hovers). Checked like reading the object itself: not allowed -> 403, logged as denied."""
    p = auth.need_principal(request)
    if body.kind not in OPEN_KINDS:
        raise HTTPException(422, f"kind must be one of {list(OPEN_KINDS)}")
    if body.kind == "review_item":
        if not body.id.isdigit():
            raise HTTPException(422, "a review item id is a number")
        audit.note(request, object_type="review_item", object_id=body.id)
        auth.need_item(request, int(body.id))
        return {"offline": False, "logged": True}
    if body.kind == "work_order":                             # D71: checked like reading the order
        if not body.id.isdigit():
            raise HTTPException(422, "a work order id is a number")
        from .workorders import need_wo
        need_wo(request, int(body.id))
        return {"offline": False, "logged": True}
    if not body.area:
        raise HTTPException(422, "area is required")
    kind = body.of if body.kind == "evidence_photo" else body.kind
    if kind not in ("building", "asset", "unmapped"):
        raise HTTPException(422, "of must be building, asset or unmapped")
    audit.note(request, object_type=body.kind, object_id=body.id, area=body.area,
               **({"of": kind, "photo": body.photo} if body.kind == "evidence_photo" else {}))
    if p.role == "field":
        if (kind, body.area, body.id) not in auth.field_objects(request, p):
            raise auth.forbidden("Field users see only the review items assigned to them.")
    elif not auth.can_area(request, p, body.area):
        raise auth.forbidden(auth.outside(p))
    return {"offline": False, "logged": True}
