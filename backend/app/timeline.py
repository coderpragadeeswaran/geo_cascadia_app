"""D82: the property timeline — everything that happened to one building, pole / streetlight or dark stretch, in one
list, built from data that already exists (nothing new is stored):

  AI      the analysis run that found it (date, its evidence photo), the register comparison (synthetic register), the
          review queue it was put in
  Office  review decisions (and undos), every work-order step (created, sent to a zone, assigned, due date changed,
          escalated, notice drafted, fixed, closed), the owner's objection window after a notice
  Field   field answers to a review item, the field visit (answer, on site / off site, note, photo)

Who sees what (enforced here and in auth.POLICY): Head office any object of its corporation, Zonal office of its zone,
Field only the objects of the work orders assigned to it, as a minimal view (its own orders' steps; no review
decisions, no register details). No owner names anywhere (the synthetic register's owner fields are never read).
"""
import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from psycopg.rows import dict_row

from . import auth
from .deadlines import IST, due_state, today

router = APIRouter(tags=["timeline"])
KINDS = ("building", "asset", "dark_stretch")
USE = {"commercial": "shop / business", "residential": "house", "mixed": "shop + home", "institutional": "institution",
       "industrial": "industrial", "under_construction": "under construction", "other": "other use"}
MATCH = {"matched": "Matches the register", "discrepancy": "Differs from the register", "no_record": "Not in the register"}
DIFF = {"extra_floor": "more floors than recorded", "use_change": "used differently than recorded",
        "location_shift": "record pinned in the wrong place", "area_understated": "bigger than recorded"}
ASSET_REG = {"matched": "In the asset register", "discrepancy": "Differs from the asset register",
             "unrecorded_asset": "Not in the asset register",
             "unconfirmed_detection": "Seen in one photo only: needs a second look"}
REVIEW = {"approve": ("Confirmed in review", "check"), "reject": ("Rejected in review", "x"),
          "appeal": ("Sent for a site check", "flag"), "undo": ("Review decision undone", "undo")}
FIELD_REVIEW = {"approve": "Field answer: Yes", "reject": "Field answer: No", "appeal": "Field answer: Not sure"}
WO_ICON = {"created": "clipboard", "sent_to_zone": "send", "assigned": "user", "unassigned": "user", "due_changed": "calendar",
           "escalated": "alarm", "visited": "camera", "notice_drafted": "file", "fixed": "wrench", "closed": "done",
           "no_issue": "done", "photo_checked": "scan", "photo_approved": "check", "sent_back": "undo",
           "owner_link_sent": "message", "owner_opened": "message", "owner_confirmed": "check", "owner_disputed": "flag",
           "owner_link_revoked": "x"}
OWNER_WHAT = {"floors": "floors", "use": "use", "not_mine": "not my building", "other": "other"}
# D84 (Fix 3): one quiet line, never a stamp
REGISTER_NOTE = "sample data (no real register provided)"
VERDICT = {"verified": "Verified ✓", "unsure": "Unsure", "mismatch": "Doesn't match"}
ANSWER = {"confirmed": "Yes, it's there", "not_found": "Not there", "unsure": "Not sure", "different": "Different"}


def _iso(v):
    return v.isoformat() if v is not None else None


def _run_at(b):
    g = (b.get("meta") or {}).get("generated")
    try:
        return datetime.fromisoformat(g.replace("Z", "+00:00")) if g else None
    except ValueError:
        return None


def _bundle(request, slug):
    res, _ = request.app.state.data.read(lambda s: s.bundle(slug))
    return res


def _find(b, kind, oid):
    if not b:
        return None
    pool = b["buildings"] if kind == "building" else b["assets"] if kind == "asset" else b["streetlight_gaps"]
    return next((x for x in pool if x["id"] == oid), None)


def _title(kind, rec, wo=None):
    if kind == "building" and rec:
        name = ((rec.get("attributes") or {}).get("name") or {}).get("value")
        use = ((rec.get("attributes") or {}).get("use") or {}).get("value")
        what = name or (USE.get(use, "Building").capitalize() if use else "Building")
        return f"{what} on {rec.get('street') or '—'}"
    if kind == "asset" and rec:
        return f"{'Streetlight' if rec.get('type') == 'streetlight' else 'Pole'} on {rec.get('street') or '—'}"
    if kind == "dark_stretch" and rec:
        return f"Possible dark stretch on {rec.get('street') or '—'}"
    return (wo or {}).get("title") or "Object"


def _ai_events(b, kind, rec):
    """the run that found it, the register comparison, the review queue"""
    at = _run_at(b)
    out = []
    if not rec or at is None:
        return out
    area = (b.get("name") or b["slug"])
    if kind == "building":
        a = rec.get("attributes") or {}
        use, fl = (a.get("use") or {}).get("value"), (a.get("floors") or {}).get("value")
        seen = ", ".join(x for x in (USE.get(use), f"{fl} floor{'s' if fl != 1 else ''}" if fl else None) if x)
        views = (rec.get("evidence") or {}).get("views") or []
        name = (a.get("name") or {}).get("value")
        out.append({"cat": "ai", "icon": "scan", "title": "Found in Street View photos" + (f": {seen}" if seen else ""),
                    "who": "Street View analysis", "at": at,
                    "details": [x for x in [{"k": "Analysis", "v": area}, {"k": "Photos", "v": f"{len(views)} view{'s' if len(views) != 1 else ''}"},
                                            {"k": "Sign read", "v": name} if name else None] if x],
                    "link": {"kind": "evidence"}})
        reg = rec.get("register") or {}
        ms = rec.get("match_status")
        diffs = [DIFF.get(d, d.replace("_", " ")) for d in rec.get("discrepancies") or []]
        rs = (reg.get("record_use") or "use not recorded").replace("_", " ")
        rf = f"{reg['record_floors']} floor{'s' if reg['record_floors'] != 1 else ''}" if reg.get("record_floors") is not None else "floors not recorded"
        out.append({"cat": "ai", "icon": "register", "who": "Register check", "at": at,
                    "title": MATCH.get(ms, "Compared with the register") + (f": {', '.join(diffs)}" if diffs else ""),
                    "tone": "no_record" if ms == "no_record" else "discrepancy" if ms == "discrepancy" else None,
                    "details": [x for x in [{"k": "Record", "v": reg.get("property_id")} if reg.get("property_id") else None,
                                            {"k": "Record says", "v": f"{rs} · {rf}"} if reg.get("property_id") else None,
                                            {"k": "Register", "v": REGISTER_NOTE}] if x]})
    elif kind == "asset":
        reg = rec.get("register") or {}
        out.append({"cat": "ai", "icon": "scan", "who": "Street View analysis", "at": at,
                    "title": f"{'Streetlight' if rec.get('type') == 'streetlight' else 'Pole'} found in Street View photos",
                    "details": [{"k": "Analysis", "v": area}, {"k": "Seen by", "v": f"{rec.get('cameras_used') or rec.get('n_detections') or '?'} camera(s)"}],
                    "link": {"kind": "evidence"}})
        out.append({"cat": "ai", "icon": "register", "who": "Register check", "at": at,
                    "title": ASSET_REG.get(reg.get("status"), "Compared with the asset register"),
                    "tone": "no_record" if reg.get("status") == "unrecorded_asset" else None,
                    "details": [x for x in [{"k": "Register entry", "v": reg.get("asset_no")} if reg.get("asset_no") else None,
                                            {"k": "Register", "v": REGISTER_NOTE}] if x]})
    else:
        out.append({"cat": "ai", "icon": "scan", "who": "Street View analysis", "at": at,
                    "title": f"Possible dark stretch: {rec.get('length_m')} m with no streetlight seen",
                    "details": [{"k": "Analysis", "v": area}, {"k": "Poles inside", "v": str(rec.get("poles_inside", "—"))},
                                {"k": "What was seen", "v": (rec.get("gap_type") or "—").replace("detected", "seen")}]})
    q = next((x for x in b.get("review_queue") or [] if x["item_type"] == kind and x.get("ref_id") == rec["id"]), None)
    if q:
        out.append({"cat": "ai", "icon": "inbox", "who": "Street View analysis", "at": at,
                    "title": "Put in the review queue" + (f" (priority {q['priority']})" if q.get("priority") else ""),
                    "details": [{"k": "Why", "v": ", ".join(r.replace("_", " ") for r in q.get("reasons") or []) or "—"}]})
    return out


def _review_events(c, b, rec):
    rows = c.cursor(row_factory=dict_row).execute(
        """select e.id, e.action, e.status, e.reviewer, e.note, e.created_at, e.photo is not null as has_photo, u.role
           from review_events e join areas a on a.id = e.area_id left join users u on u.id = e.reviewer_user_id
           where a.slug = %s and e.ref_id = %s and coalesce(e.reviewer, '') not like 'pytest.%%'
           order by e.id""", (b["slug"], rec["id"])).fetchall()
    out = []
    for r in rows:
        field = r["role"] == "field"
        title, icon = REVIEW.get(r["action"], (r["action"], "check"))
        if field and r["action"] in FIELD_REVIEW:
            title = FIELD_REVIEW[r["action"]]
        out.append({"cat": "field" if field else "office", "icon": "camera" if field else icon, "who": re.sub(r"\s*\(demo\)\s*$", "", r["reviewer"] or "") or "—",
                    "at": r["created_at"], "title": title,
                    "details": [x for x in [{"k": "Note", "v": r["note"]} if r["note"] else None,
                                            {"k": "Photo", "v": "attached"} if r["has_photo"] else None] if x]})
    return out


def _wo_events(c, kind, area, oid, field_user=None):
    from .workorders import EVENT_WORDS, STATUS_LABEL
    q = """select w.id, w.number, w.title, w.status, w.due_date, w.closed_at, w.field_note, w.field_result,
                  w.field_photo is not null as has_photo, w.onsite, w.onsite_m, w.notice_no, w.notice_date, w.objection_due,
                  w.department, w.assigned_to, w.demo_set, w.weak_gps
           from work_orders w where w.area_slug = %s and w.object_type = %s and w.object_id = %s and not w.is_test"""
    args = [area, kind, oid]
    if field_user is not None:
        q += " and w.assigned_to = %s"
        args.append(field_user)
    wos = c.cursor(row_factory=dict_row).execute(q + " order by w.id", args).fetchall()
    out, orders = [], []
    if not wos:
        return out, orders
    ev = c.cursor(row_factory=dict_row).execute(
        """select e.id, e.work_order_id, e.at, e.user_name, e.action, e.from_status, e.to_status, e.details
           from work_order_events e where e.work_order_id = any(%s) order by e.at, e.id""", ([w["id"] for w in wos],)).fetchall()
    ids = {(e["details"] or {}).get("assigned_to_id") for e in ev} - {None}
    names = dict(c.execute("select id, name from users where id = any(%s)", (list(ids),)).fetchall()) if ids else {}
    by_id = {w["id"]: w for w in wos}
    for e in ev:
        w, d = by_id[e["work_order_id"]], e["details"] or {}
        a = e["action"]
        title = f"{EVENT_WORDS.get(a, a.replace('_', ' ').capitalize())} · {w['number']}"
        det = []
        if a == "created":
            title = f"Work order {w['number']} created"
            det = [{"k": "What", "v": w["title"]}] + ([{"k": "Due", "v": f"{d['due_date']}"}] if d.get("due_date") else [])
            if w.get("demo_set"):                              # D84: the scorecard orders; D94: the phone check's samples
                from .workorders import sample_note
                det.append({"k": "Source", "v": sample_note(w["demo_set"])})
        elif a == "sent_to_zone" and d.get("zone"):
            title = f"Sent to {d['zone']} zone · {w['number']}"
        elif a == "assigned" and d.get("assigned_to_id"):
            title = f"Assigned to {names.get(d['assigned_to_id'], 'a field officer')} · {w['number']}"
            if d.get("rule"):
                det = [{"k": "How", "v": f"automatic ({d['rule']})"}]
        elif a == "due_changed":
            title = f"Due date changed · {w['number']}"
            det = [{"k": "From", "v": d.get("from")}, {"k": "To", "v": d.get("due")}] + (
                [{"k": "Note", "v": "sample due date (backfilled)"}] if d.get("backfill") else [])
        elif a == "escalated":
            title = f"{'Reminder' if d.get('step') == 1 else 'Escalated'} to {d.get('to_whom', '—')} · {d.get('days_late')} days late"
            det = [{"k": "Order", "v": w["number"]}, {"k": "Rule", "v": "1+ days late: field officer · 3+: zonal office · 7+: Head office"}]
        elif a == "visited":
            title = f"Field visit: {ANSWER.get(d.get('result') or w['field_result'], 'answered')}"
            det = [x for x in [{"k": "Order", "v": w["number"]},
                               {"k": "Where", "v": ("on site" + (f" ({d['onsite_m']} m)" if d.get("onsite_m") is not None else ""))
                                if d.get("onsite") else "off site" + (f" ({d['onsite_m']} m away)" if d.get("onsite_m") is not None else "")}
                               if "onsite" in d else None,
                               {"k": "Note", "v": w["field_note"]} if w["field_note"] and d.get("has_note", True) else None,
                               # D84: the Field helper's answers and the GPS distance to the building's front
                               {"k": "Floors", "v": str(d["floors"])} if d.get("floors") else None,
                               {"k": "Use", "v": str(d["use"]).capitalize()} if d.get("use") else None,
                               {"k": "GPS", "v": f"{d['front_m']} m from the front" + (" · weak GPS" if d.get("weak_gps") else "")}
                               if d.get("proof") else None] if x]
        elif a == "photo_checked":
            title = f"Photo check: {VERDICT.get(d.get('verdict'), 'done')}"
            det = [x for x in [{"k": "Order", "v": w["number"]}, {"k": "Why", "v": d.get("reason")},
                               {"k": "How", "v": "compared on this computer with the street photo (no cloud AI)"}] if x.get("v")]
        elif a == "photo_approved":
            title = f"Visit approved after a photo check · {w['number']}"
            det = [{"k": "Note", "v": d.get("note")}] if d.get("note") else []
        elif a in ("owner_confirmed", "owner_disputed"):        # D85: the owner's answer through the self-check link
            what = ", ".join(OWNER_WHAT.get(x, x) for x in d.get("what") or [])
            title = "Owner confirmed" if a == "owner_confirmed" else f"Owner disputed: {what or 'something is wrong'}"
            det = [x for x in [{"k": "Link", "v": d.get("ref")}, {"k": "Priority", "v": d.get("priority")},
                               {"k": "Effect", "v": "field visit skipped" if d.get("effect") == "skip_visit" else None},
                               {"k": "Photo", "v": "sent by the owner" if d.get("has_photo") else None}] if x.get("v")]
        elif a in ("owner_link_sent", "owner_opened", "owner_link_revoked"):
            det = [{"k": "Link", "v": d.get("ref")}] if d.get("ref") else []
        elif a == "sent_back":
            title = f"Sent back: visit again · {w['number']}"
            det = [{"k": "Note", "v": d.get("note")}] if d.get("note") else []
        elif a == "notice_drafted" and d.get("notice_no"):
            det = [{"k": "Notice", "v": d["notice_no"]}, {"k": "Objection by", "v": d.get("objection_due")}]
        cat = "field" if a == "visited" else "ai" if a == "photo_checked" else "office"
        if a in ("owner_confirmed", "owner_disputed"):
            cat = "field"                                       # an answer about the site, like a visit
        item = {"cat": cat, "icon": WO_ICON.get(a, "clipboard"), "who": e["user_name"] or "system", "at": e["at"],
                "title": title, "details": [x for x in det if x.get("v")], "link": {"kind": "work_order", "id": w["id"]},
                "tone": "no_record" if a in ("escalated", "owner_disputed") or (a == "photo_checked" and d.get("verdict") in ("unsure", "mismatch"))
                else None}
        if a == "visited" and w["has_photo"]:
            item["photo"] = {"work_order_id": w["id"]}
        out.append(item)
    for w in wos:
        st = due_state(w)
        orders.append({"id": w["id"], "number": w["number"], "status": w["status"], "status_label": STATUS_LABEL.get(w["status"]),
                       "due": st, "due_date": _iso(w["due_date"])})
        if w["notice_no"] and w["objection_due"]:
            future = w["objection_due"] >= today()
            out.append({"cat": "office", "icon": "message", "who": "Owner", "future": future,
                        "at": datetime.combine(w["objection_due"], datetime.min.time(), IST),
                        "title": (f"Owner may object until {w['objection_due']:%d %b %Y}" if future
                                  else "Objection window closed: no owner response recorded"),
                        "details": [{"k": "Notice", "v": w["notice_no"]}], "link": {"kind": "work_order", "id": w["id"]}})
    return out, orders


def _placed_zone(c, area, kind, oid):
    """D94: the zone of one finding's own ward (placements), or None when it was not placed"""
    r = c.execute("select zone_id from placements where area_slug = %s and object_type = %s and object_id = %s",
                  (area, "asset" if kind == "asset" else kind, oid)).fetchone()
    return r[0] if r else None


def _zone_filter(request, p):
    """D94: a zonal office sees only the properties of its own zone. An analysed area can reach into a neighbouring
    zone (e.g. Sanganur Road: 35 buildings in Central, 17 in North), so each finding is checked by its own ward's zone
    (placements); one not placed falls back to its area's zone. Head office: everything of its areas (None)."""
    if p.role != "zonal":
        return None
    from .workorders import _pool
    cache = {}

    def ok(area, kind, oid):
        if area not in cache:
            with _pool(request).connection() as c:
                cache[area] = {(t, i): z for t, i, z in c.execute(
                    "select object_type, object_id, zone_id from placements where area_slug = %s", (area,)).fetchall()}
        z = cache[area].get(("asset" if kind == "asset" else kind, oid))
        return z == p.zone_id if z else auth.can_area(request, p, area)
    return ok


def _access(request, p, kind, area, oid):
    """Head office: its corporation; Zonal office: its zone (D94: the finding's own ward's zone); Field: an object of a
    work order assigned to it"""
    if p.role == "field":
        from .workorders import _pool
        with _pool(request).connection() as c:
            ok = c.execute("""select 1 from work_orders where assigned_to = %s and area_slug = %s and object_type = %s
                              and object_id = %s limit 1""", (p.id, area, kind, oid)).fetchone()
        if not ok:
            raise auth.forbidden("Field staff see the timeline only of the work assigned to them.")
        return
    if p.role not in ("head", "zonal"):
        raise auth.forbidden(auth.outside(p))
    if auth.can_area(request, p, area):
        if p.role != "zonal":
            return
        from .workorders import _pool
        with _pool(request).connection() as c:
            z = _placed_zone(c, area, kind, oid)
        if z is None or z == p.zone_id:
            return
    # D83: an object known only through a work order this user may see (e.g. the scorecard demo orders, which belong
    # to no analysed area): its timeline shows that order's history
    from .workorders import _pool, scope_sql
    where, args = scope_sql(p)
    with _pool(request).connection() as c:
        ok = c.execute(f"""select 1 from work_orders w where {where} and w.area_slug = %(a)s and w.object_type = %(k)s
                           and w.object_id = %(o)s limit 1""", {**args, "a": area, "k": kind, "o": oid}).fetchone()
    if not ok:
        raise auth.forbidden(auth.outside(p))


@router.get("/timeline/{kind}/{area}/{obj_id}")
def timeline(kind: str, area: str, obj_id: str, request: Request):
    """one object's timeline, oldest first (a future step, e.g. the owner's objection window, last)"""
    if kind not in KINDS:
        raise HTTPException(404, "Choose a building, a pole or streetlight, or a dark stretch.")
    p = auth.need_principal(request)
    _access(request, p, kind, area, obj_id)
    b = _bundle(request, area)
    rec = _find(b, kind, obj_id)
    from .workorders import _pool
    field = p.role == "field"
    with _pool(request).connection() as c:
        wo_ev, orders = _wo_events(c, kind, area, obj_id, p.id if field else None)
        rv = [] if field or not rec or kind == "dark_stretch" else _review_events(c, b, rec)
    if rec is None and not orders:
        raise HTTPException(404, "This object was not found. It may be from an analysis that was removed.")
    ai = _ai_events(b, kind, rec) if rec else []
    if field:                                       # minimal: when it was found, then the person's own work orders
        ai = [{**e, "details": [], "link": None} for e in ai[:1]]
        nums = [o["number"] for o in orders]
        for e in wo_ev:                             # D72: the Field app shows no work-order or notice numbers
            for n in nums:
                e["title"] = e["title"].replace(f" · {n}", "").replace(f" {n}", "")
            e["details"] = [d for d in e["details"] if d["k"] not in ("Order", "Notice", "Rule")]
        for o in orders:
            o["number"] = None
    events = ai + rv + wo_ev
    t0 = datetime(1970, 1, 1, tzinfo=timezone.utc)
    events.sort(key=lambda e: (bool(e.get("future")), e["at"] or t0))
    for i, e in enumerate(events):
        e["id"] = i + 1
        e["at"] = _iso(e["at"])
        e.setdefault("details", [])
    wo = orders[-1] if orders else None
    return {"offline": False, "kind": kind, "area": area, "id": obj_id,
            "area_name": (b or {}).get("name"), "title": _title(kind, rec, wo), "street": (rec or {}).get("street"),
            "lat": (rec or {}).get("lat") or ((rec or {}).get("start") or [None])[0],
            "lon": (rec or {}).get("lon") or ((rec or {}).get("start") or [None, None])[1],
            "minimal": field, "orders": orders, "events": events,
            "counts": {c: sum(1 for e in events if e["cat"] == c) for c in ("ai", "office", "field")}}


@router.get("/timeline")
def timeline_search(request: Request, q: Optional[str] = Query(None, max_length=80), limit: int = Query(30, ge=1, le=60)):
    """objects with recent activity (work orders, review decisions), newest first; with q: work-order number, street,
    object id or sign name in the user's areas"""
    p = auth.need_principal(request)
    from .workorders import _pool, scope_sql
    w_sql, args = scope_sql(p)
    args = {**args, "lim": limit}
    term = (q or "").strip()
    with _pool(request).connection() as c:
        sql = f"""select w.area_slug, w.object_type, w.object_id, w.title, w.street, max(w.number) as number,
                         max(greatest(w.updated_at, w.created_at)) as last_at
                  from work_orders w where {w_sql} and not w.is_test"""
        if term:
            sql += " and (w.number ilike %(t)s or w.street ilike %(t)s or w.object_id ilike %(t)s or w.title ilike %(t)s)"
            args["t"] = f"%{term}%"
        sql += " group by 1, 2, 3, 4, 5 order by last_at desc limit %(lim)s"
        rows = c.cursor(row_factory=dict_row).execute(sql, args).fetchall()
        rev = []
        if p.role != "field":
            rev = c.cursor(row_factory=dict_row).execute(
                """select a.slug as area_slug, r.item_type as object_type, r.ref_id as object_id, r.street,
                          max(e.created_at) as last_at
                   from review_events e join review_items r on r.id = e.item_id join areas a on a.id = r.area_id
                   where coalesce(e.reviewer, '') not like 'pytest.%%' group by 1, 2, 3, 4
                   order by last_at desc limit 200""").fetchall()
    seen, out = set(), []

    def add(area, kind, oid, title, street, last_at, number=None):
        key = (area, kind, oid)
        if key in seen or len(out) >= limit:
            return
        seen.add(key)
        out.append({"area": area, "kind": kind, "id": oid, "title": title, "street": street, "number": number,
                    "last_at": _iso(last_at)})

    for r in rows:
        add(r["area_slug"], r["object_type"], r["object_id"], r["title"], r["street"], r["last_at"], r["number"])
    bundles = {}
    zone_ok = _zone_filter(request, p)                           # D94: zonal: only its own zone's properties
    for r in rev:
        if not auth.can_area(request, p, r["area_slug"]):
            continue
        if zone_ok and not zone_ok(r["area_slug"], r["object_type"], r["object_id"]):
            continue
        b = bundles.get(r["area_slug"]) or bundles.setdefault(r["area_slug"], _bundle(request, r["area_slug"]))
        rec = _find(b, r["object_type"], r["object_id"])
        title = _title(r["object_type"], rec)
        if term and term.lower() not in f"{title} {r['street'] or ''} {r['object_id']}".lower():
            continue
        add(r["area_slug"], r["object_type"], r["object_id"], title, r["street"], r["last_at"])
    out.sort(key=lambda x: x["last_at"] or "", reverse=True)
    if term and p.role != "field" and len(out) < limit:          # any building / asset of the user's areas
        D = request.app.state.data
        slugs, _ = D.read(lambda s: s.slugs())
        t = term.lower()
        for slug in auth.visible_slugs(request, p, slugs):
            b = bundles.get(slug) or _bundle(request, slug)
            for kind, recs in (("building", b["buildings"]), ("asset", b["assets"])):
                for rec in recs:
                    name = (((rec.get("attributes") or {}).get("name") or {}).get("value") or "") if kind == "building" else ""
                    if t == rec["id"].lower() or t in (rec.get("street") or "").lower() or (name and t in name.lower()):
                        if zone_ok and not zone_ok(slug, kind, rec["id"]):
                            continue
                        add(slug, kind, rec["id"], _title(kind, rec), rec.get("street"), None)
                    if len(out) >= limit:
                        break
    return {"offline": False, "q": term or None, "items": out}
