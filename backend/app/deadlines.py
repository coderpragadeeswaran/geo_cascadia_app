"""D82: deadlines, the escalation ladder and in-app notifications for work orders.

- **Due dates.** Every work order has one (D71). The default for a NEW order = the corporation's days for its work-order
  type (`wo_due_rules`, Head office edits them in Settings), else the department's `due_days` (departments.json).
- **The chip** (`due_state`): On track / Due soon (0-2 days left) / Overdue ("3 days late"); closed orders: closed on
  time or N days late. Computed from the due date, never stored (as D71's "Overdue").
- **The ladder** (deterministic, no AI), checked when the API starts and then every hour (`start`), idempotent
  (`wo_escalations` has one row per order, step and due date):
    1 day late  -> reminder to the assigned field officer (nobody assigned: the zone's zonal office)
    3 days late -> escalated to the zone's zonal office
    7 days late -> escalated to Head office
  Each step: one `wo_escalations` row, one work-order event ("Escalated"), one audit row (actor "system"), notifications.
- **Notifications** (`notifications`, the bell): assigned to you, due soon, overdue, escalated, visit verified. One per
  user and event (`dedupe_key`), each links to its work order. Test orders (is_test) notify nobody.
"""
import logging
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter(tags=["deadlines"])
log = logging.getLogger("geo_cascadia")
IST = timezone(timedelta(hours=5, minutes=30))
CLOSED = ("closed", "no_issue")
DUE_SOON_DAYS = 2                       # "Due soon" = due today, tomorrow or the day after
LADDER = ((1, 1), (2, 3), (3, 7))       # (step, at least this many days late): the default; D83: Head office edits
                                        # them per corporation in Settings (wo_escalation_rules)
_LADDERS = {}                           # D83: corporation -> ladder, refreshed by every check and every save
STEP_TO = {1: "the field officer", 2: "the zonal office", 3: "Head office"}
STEP_LABEL = {1: "Reminder sent", 2: "Escalated to the zonal office", 3: "Escalated to Head office"}
CHECK_EVERY_S = 3600
KINDS = ("assigned", "due_soon", "overdue", "escalated", "verified")
ANSWER_WORD = {"confirmed": "Yes", "not_found": "No", "unsure": "Not sure", "different": "Different"}


def today():
    return datetime.now(IST).date()


def days(n):
    return f"{n} day" + ("" if n == 1 else "s")


def _date(v):
    return v.astimezone(IST).date() if hasattr(v, "astimezone") else v


# ------------------------------------------------------------------------------------------------ the chip
def due_state(r, on=None):
    """{"state": on_track | due_soon | overdue | closed, "label", "days_left" / "days_late", "step", "step_label"}"""
    due = r.get("due_date")
    if due is None:
        return None
    on = on or today()
    if r["status"] in CLOSED:
        cd = _date(r["closed_at"]) if r.get("closed_at") else None
        if cd is None:
            return {"state": "closed", "label": "Closed", "on_time": None}
        late = (cd - due).days
        return {"state": "closed", "on_time": late <= 0, "days_late": max(late, 0),
                "label": "Closed on time" if late <= 0 else f"Closed {days(late)} late"}
    left = (due - on).days
    if left < 0:
        n = -left
        step = max((s for s, at in ladder_of(r.get("corporation_id")) if n >= at), default=0)
        return {"state": "overdue", "days_late": n, "days_left": left, "label": f"{days(n)} late",
                "step": step, "step_label": STEP_LABEL.get(step)}
    if left <= DUE_SOON_DAYS:
        return {"state": "due_soon", "days_left": left,
                "label": "Due today" if left == 0 else "Due tomorrow" if left == 1 else f"Due in {left} days"}
    return {"state": "on_track", "days_left": left, "label": "On track", "hint": f"due in {days(left)}"}


# ------------------------------------------------------------------------------------------------ D83: the ladder's steps
def ladder_of(corp):
    """the escalation steps of a corporation (cached; the default 1 / 3 / 7 until its row is read)"""
    return _LADDERS.get(corp, LADDER)


def load_ladder(c, corp):
    """read the corporation's steps (wo_escalation_rules) into the cache and return them"""
    try:
        with c.transaction():
            row = c.execute("select step1_days, step2_days, step3_days from wo_escalation_rules where corporation_id = %s",
                            (corp,)).fetchone()
    except Exception:                                          # noqa: BLE001 - before migration 023: the default
        row = None
    lad = tuple(zip((1, 2, 3), row)) if row else LADDER
    if corp:
        _LADDERS[corp] = lad
    return lad


def ladder_problem(a, b, c):
    """plain-words check of three steps (None = fine)"""
    if any(not isinstance(x, int) for x in (a, b, c)):
        return "Use whole days."
    if a < 1:
        return "The reminder needs at least 1 day late."
    if not a < b < c:
        return "Each step must come later than the one before: reminder, then zonal office, then Head office."
    if c > 60:
        return "Head office should hear about late work within 60 days."
    return None


# ------------------------------------------------------------------------------------------------ due days per type
def rule_days(c, corp, kind, dept):
    """the days a new order of this type gets: the corporation's rule, else the department's due_days"""
    try:
        with c.transaction():
            row = c.execute("select days from wo_due_rules where corporation_id = %s and kind = %s", (corp, kind)).fetchone()
    except Exception:                                          # noqa: BLE001 - before migration 022: the department's
        row = None
    return int(row[0]) if row else int(dept.get("due_days") or 7)


def _kinds(request):
    from .workorders import KIND_LABEL, depts
    D = depts(request)
    out = []
    for kind, label in KIND_LABEL.items():
        dept = D.default_for(kind) or {}
        out.append({"kind": kind, "label": label, "department": dept.get("id"), "department_name": dept.get("name"),
                    "default_days": int(dept.get("due_days") or 7)})
    return out


def _pool(request):
    from .workorders import _pool as p
    return p(request)


@router.get("/org/due-days")
def due_days_get(request: Request):
    """the default due days per work-order type for the user's corporation (Head office edits them in Settings)"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        rows = dict(c.execute("select kind, days from wo_due_rules where corporation_id = %s", (p.corporation_id,)).fetchall())
        lad = load_ladder(c, p.corporation_id)
    kinds = [{**k, "days": rows.get(k["kind"], k["default_days"]), "custom": k["kind"] in rows} for k in _kinds(request)]
    return {"offline": False, "corporation_id": p.corporation_id, "kinds": kinds, "due_soon_days": DUE_SOON_DAYS,
            "ladder": [{"step": s, "days_late": at, "to": STEP_TO[s], "default": dict(LADDER)[s]} for s, at in lad]}


class LadderIn(BaseModel):
    step1: int = Field(description="days late for the reminder to the field officer (default 1)")
    step2: int = Field(description="days late for the zonal office (default 3)")
    step3: int = Field(description="days late for Head office (default 7, at most 60)")


@router.put("/org/escalation")
def escalation_put(body: LadderIn, request: Request):
    """D83, Head office: when late work moves up (days late per step) for its corporation; the hourly check reads them"""
    p = auth.need_principal(request)
    bad = ladder_problem(body.step1, body.step2, body.step3)
    if bad:
        raise HTTPException(422, bad)
    new = (body.step1, body.step2, body.step3)
    with _pool(request).connection() as c:
        before = tuple(at for _, at in load_ladder(c, p.corporation_id))
        if new == tuple(at for _, at in LADDER):
            c.execute("delete from wo_escalation_rules where corporation_id = %s", (p.corporation_id,))
        else:
            c.execute("""insert into wo_escalation_rules (corporation_id, step1_days, step2_days, step3_days, updated_by)
                         values (%s, %s, %s, %s, %s) on conflict (corporation_id) do update set step1_days = excluded.step1_days,
                         step2_days = excluded.step2_days, step3_days = excluded.step3_days, updated_by = excluded.updated_by,
                         updated_at = now()""", (p.corporation_id, *new, p.id))
        load_ladder(c, p.corporation_id)
    if before == new:
        audit.skip(request)
    else:
        audit.note(request, changed={"steps": f"{'/'.join(map(str, before))} → {'/'.join(map(str, new))}"},
                   object_corporation=p.corporation_id)
    return due_days_get(request)


class DueDaysIn(BaseModel):
    days: Dict[str, int] = Field(description="work-order type -> days (1-90); a type set to its department's default "
                                             "drops back to the default")


@router.put("/org/due-days")
def due_days_put(body: DueDaysIn, request: Request):
    """Head office: set the default due days per work-order type for its corporation (orders created afterwards)"""
    p = auth.need_principal(request)
    known = {k["kind"]: k for k in _kinds(request)}
    bad = [k for k in body.days if k not in known]
    if bad:
        raise HTTPException(422, f"Unknown work-order type: {', '.join(bad)}.")
    if any(not 1 <= v <= 90 for v in body.days.values()):
        raise HTTPException(422, "Choose between 1 and 90 days.")
    changed = {}
    with _pool(request).connection() as c:
        cur = dict(c.execute("select kind, days from wo_due_rules where corporation_id = %s", (p.corporation_id,)).fetchall())
        for kind, v in body.days.items():
            before = cur.get(kind, known[kind]["default_days"])
            if v == known[kind]["default_days"]:
                c.execute("delete from wo_due_rules where corporation_id = %s and kind = %s", (p.corporation_id, kind))
            else:
                c.execute("""insert into wo_due_rules (corporation_id, kind, days, updated_by) values (%s, %s, %s, %s)
                             on conflict (corporation_id, kind) do update set days = excluded.days,
                             updated_by = excluded.updated_by, updated_at = now()""", (p.corporation_id, kind, v, p.id))
            if before != v:
                changed[kind] = f"{before} → {v}"
    audit.note(request, changed=changed or None, object_corporation=p.corporation_id)
    if not changed:
        audit.skip(request)
    return {**due_days_get(request), "changed": changed}


# ------------------------------------------------------------------------------------------------ notifications
def _people(c, role, zone=None, corp=None):
    q = "select id from users where active and role = %s and username not like 'pytest.%%'"
    args = [role]
    if zone:
        q += " and zone_id = %s"
        args.append(zone)
    if corp:
        q += " and corporation_id = %s"
        args.append(corp)
    return [r[0] for r in c.execute(q, args).fetchall()]


def notify(c, user_ids, kind, wid, title, body, key):
    """one notification per user (idempotent by key); never fails the caller's action"""
    n = 0
    for uid in {u for u in user_ids if u}:
        try:
            with c.transaction():
                n += c.execute("""insert into notifications (user_id, kind, work_order_id, title, body, dedupe_key)
                                  values (%s, %s, %s, %s, %s, %s) on conflict (user_id, dedupe_key) do nothing""",
                               (uid, kind, wid, title, body, key)).rowcount
        except Exception as e:                                 # noqa: BLE001 - e.g. before migration 022
            log.warning("notification not written (%s)", type(e).__name__)
            return n
    return n


def _wo(c, wid):
    return c.cursor(row_factory=dict_row).execute(
        """select w.id, w.number, w.title, w.street, w.status, w.zone_id, w.corporation_id, w.assigned_to, w.created_by,
                  w.due_date, w.is_test, w.field_result, w.area_slug, w.object_type, w.object_id, uv.name as visited_name,
                  uc.role as created_role
           from work_orders w left join users uv on uv.id = w.visited_by left join users uc on uc.id = w.created_by
           where w.id = %s""", (wid,)).fetchone()


def on_event(c, wid, event_id, action, details):
    """called by workorders.event for every work-order event: 'assigned' -> the person; 'visited' -> the zonal office
    (and Head office when it created the order). Inside the caller's transaction, in a savepoint."""
    if action not in ("assigned", "visited"):
        return
    try:
        with c.transaction():
            r = _wo(c, wid)
            if not r or r["is_test"]:
                return
            what = f"{r['number']} · {r['title']}"
            if action == "assigned" and details.get("assigned_to_id"):
                notify(c, [details["assigned_to_id"]], "assigned", wid, "Assigned to you",
                       f"{r['title']}{' · ' + r['street'] if r['street'] else ''} · due {r['due_date']:%d %b}",
                       f"assigned:{wid}:{event_id}")
            elif action == "visited":
                to = _people(c, "zonal", zone=r["zone_id"])
                if r["created_role"] == "head":
                    to.append(r["created_by"])
                word = ANSWER_WORD.get(details.get("result") or r["field_result"], "answered")
                notify(c, to, "verified", wid, "Field visit done",
                       f"{r['visited_name'] or 'The field officer'} answered “{word}” · {what}", f"verified:{wid}:{event_id}")
    except Exception as e:                                     # noqa: BLE001 - a notification never fails the action
        log.warning("notification for %s not written (%s)", action, type(e).__name__)


# D98 (P8): a notification about a work order that is no longer this person's open work counts as read: the order is
# closed / no issue found (or cancelled), or it was reassigned away (a field officer: no longer assigned to them; a zonal
# office: moved to another zone). Worked out when read, so it also clears notifications written before D98.
GONE_STATUSES = ("closed", "no_issue", "cancelled")


def _cleared_sql(p):
    """(SQL true when notification n is about work no longer the user's, its arguments); needs `left join work_orders w`"""
    parts, args = ["w.status = any(%s)"], [list(GONE_STATUSES)]
    if p.role == "field":
        parts.append("w.assigned_to is distinct from %s")
        args.append(p.id)
    elif p.role == "zonal" and p.zone_id:
        parts.append("w.zone_id is distinct from %s")
        args.append(p.zone_id)
    return f"(w.id is not null and ({' or '.join(parts)}))", args


def _unread(c, p):
    cleared, args = _cleared_sql(p)
    return c.execute(f"""select count(*) from notifications n left join work_orders w on w.id = n.work_order_id
                         where n.user_id = %s and n.read_at is null and not {cleared}""", (p.id, *args)).fetchone()[0]


@router.get("/notifications")
def notifications_get(request: Request, limit: int = Query(30, ge=1, le=100)):
    """the signed-in user's notifications, newest first, and the unread count (D98: only about their current open work;
    the others show as read)"""
    p = auth.need_principal(request)
    cleared, args = _cleared_sql(p)
    with _pool(request).connection() as c:
        rows = c.cursor(row_factory=dict_row).execute(
            f"""select n.id, n.kind, n.title, n.body, n.at, n.read_at, n.work_order_id, w.number, w.status, w.due_date,
                      w.closed_at, w.object_type, w.object_id, w.area_slug, coalesce(w.practice, false) as practice,
                      {cleared} as cleared
               from notifications n left join work_orders w on w.id = n.work_order_id
               where n.user_id = %s order by n.at desc, n.id desc limit %s""", (*args, p.id, limit)).fetchall()
        unread = _unread(c, p)
    # D98 (P9): a Practice visit has no due date, so its notification has no due chip
    items = [{"id": r["id"], "kind": r["kind"], "title": r["title"], "body": r["body"], "at": r["at"].isoformat(),
              "read": r["read_at"] is not None or bool(r["cleared"]), "work_order_id": r["work_order_id"], "number": r["number"],
              "due": due_state(r) if r["status"] and not r["practice"] else None} for r in rows]
    return {"offline": False, "unread": unread, "items": items}


class ReadIn(BaseModel):
    ids: Optional[List[int]] = Field(None, max_length=200)
    all: bool = False


@router.post("/notifications/read")
def notifications_read(body: ReadIn, request: Request):
    """mark some (ids) or all of the user's own notifications read"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        if body.all:
            n = c.execute("update notifications set read_at = now() where user_id = %s and read_at is null", (p.id,)).rowcount
        else:
            n = c.execute("update notifications set read_at = now() where user_id = %s and read_at is null and id = any(%s)",
                          (p.id, body.ids or [])).rowcount
        unread = _unread(c, p)
    return {"offline": False, "marked": n, "unread": unread}


# ------------------------------------------------------------------------------------------------ the ladder
SYSTEM = SimpleNamespace(id=None, username="system", name="system (deadline check)", role="system",
                         corporation_id=None, zone_id=None)


def run_check(app, on=None):
    """one pass: due-soon notices and the escalation steps reached. Idempotent: run it as often as you like."""
    from .workorders import event, label_of
    D = app.state.data
    if D.pool is None or not D.db_online:
        return {"skipped": "database offline"}
    on = on or today()
    out = {"due_soon": 0, "steps": 0, "notified": 0}
    org = app.state.org
    with D.pool.connection() as c:
        rows = c.cursor(row_factory=dict_row).execute(
            """select w.*, ua.name as assigned_name from work_orders w left join users ua on ua.id = w.assigned_to
               where not w.is_test and w.status not in ('closed', 'no_issue') and w.due_date <= %s
               order by w.id""", (on + timedelta(days=DUE_SOON_DAYS),)).fetchall()
        ladders = {}
        for r in rows:
            if r["corporation_id"] not in ladders:                 # D83: this corporation's steps
                ladders[r["corporation_id"]] = load_ladder(c, r["corporation_id"])
            wid, left = r["id"], (r["due_date"] - on).days
            zonal = lambda: _people(c, "zonal", zone=r["zone_id"])            # noqa: E731
            what = f"{r['number']} · {r['title']}"
            mine = r["title"] + (f" · {r['street']}" if r["street"] else "")   # D72: no numbers for the Field app
            if left >= 0:
                n = notify(c, [r["assigned_to"]] if r["assigned_to"] else zonal(), "due_soon", wid,
                           "Due today" if left == 0 else "Due tomorrow" if left == 1 else f"Due in {left} days",
                           mine if r["assigned_to"] else f"{what}{' · ' + r['street'] if r['street'] else ''}",
                           f"due_soon:{wid}:{r['due_date']}")
                out["due_soon"] += 1 if n else 0
                out["notified"] += n
                continue
            late = -left
            for step, at in ladders[r["corporation_id"]]:
                if late < at:
                    break
                new = c.execute("""insert into wo_escalations (work_order_id, level, due_date, days_late) values (%s, %s, %s, %s)
                                   on conflict (work_order_id, level, due_date) do nothing returning id""",
                                (wid, step, r["due_date"], late)).fetchone()
                if not new:
                    continue
                out["steps"] += 1
                key = f"step{step}:{wid}:{r['due_date']}"
                if step == 1:
                    to = [r["assigned_to"]] if r["assigned_to"] else zonal()
                    out["notified"] += notify(c, to, "overdue", wid, f"Overdue · {days(late)} late",
                                              f"{mine if r['assigned_to'] else what} was due {r['due_date']:%d %b}. "
                                              + ("Please visit it soon." if r["assigned_to"] else "Nobody is assigned yet."), key)
                elif step == 2:
                    out["notified"] += notify(c, zonal(), "escalated", wid, f"Escalated to you · {days(late)} late",
                                              f"{what}{' · with ' + r['assigned_name'] if r['assigned_name'] else ' · nobody assigned'}", key)
                else:
                    out["notified"] += notify(c, _people(c, "head", corp=r["corporation_id"]), "escalated", wid,
                                              f"Escalated to Head office · {days(late)} late",
                                              f"{what} · {(org.zones.get(r['zone_id']) or {}).get('name', '')} zone", key)
                whom = STEP_TO[step] if step > 1 or r["assigned_to"] else "the zonal office (nobody assigned)"
                event(c, wid, SYSTEM, "escalated", r["status"], r["status"], step=step, days_late=late, to_whom=whom,
                      due=r["due_date"].isoformat())
                try:
                    app.state.audit.record({"action": "workorder.escalate", "who": SYSTEM, "object_type": "work_order",
                                            "object_id": wid, "area": r["area_slug"],
                                            "object_corporation": r["corporation_id"],
                                            "details": {"label": label_of(r), "step": step, "to": whom,
                                                        "days_late": late, "due": r["due_date"].isoformat(),
                                                        "rule": f"{at}+ days late"}})
                except Exception:                              # noqa: BLE001
                    log.exception("audit: escalation not recorded")
    return out


def start(app):
    """the background check: once shortly after start, then every CHECK_EVERY_S. Off with DEADLINE_CHECK=0 (tests)."""
    if os.environ.get("DEADLINE_CHECK", "1") == "0" or getattr(app.state, "deadline_thread", None):
        return

    def loop():
        time.sleep(8)
        while True:
            try:
                res = run_check(app)
                if res.get("steps") or res.get("notified"):
                    log.info("deadline check: %s", res)
            except Exception as e:                             # noqa: BLE001 - try again next hour
                log.warning("deadline check failed (%s)", type(e).__name__)
            time.sleep(CHECK_EVERY_S)

    app.state.deadline_thread = threading.Thread(target=loop, name="deadline-check", daemon=True)
    app.state.deadline_thread.start()
