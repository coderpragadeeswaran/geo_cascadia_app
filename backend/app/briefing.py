"""D83: the morning briefing ("Today" card) and the per-user preferences behind it and the first-login welcome.

- **Since your last visit.** `GET /briefing` remembers each user's visits in `user_prefs`: the first call of a new day
  (IST) moves the last visit into `prev_visit_at`; every count is "since prev_visit_at" (a first-ever visit: the last
  24 hours). So the numbers stay the same all day and start again tomorrow.
- **Five lines at most**, each with the exact list it opens (the app turns `link` into a filtered page):
    1 field visits recorded since then                      -> Work orders, visited since then
    2 work orders overdue now, and how many are escalated    -> Work orders, overdue (Head office: by zone)
      (at least the corporation's step-2 days late)
    3 visits flagged since then (answered off site, or "Not sure" / "Different")  -> Work orders, flagged
    4 new mismatches: buildings not in the register or different from it, in areas analysed since then -> the map
    5 analysis requests waiting (Head office: to decide; zonal office: its own, waiting for Head office) -> Requests
  Head office counts its corporation, a zonal office its zone; test orders never count. Field staff get their own,
  simpler card in the Field app, counted on the phone from their job list.
- **Preferences** (`GET` / `PUT /me/prefs`): the briefing on / off, and "welcome done" (the first-login welcome shows
  once per user, on any device). A demo session (D74) saves nothing: the app keeps those choices in the browser.
No AI: plain counts from the work orders, areas, buildings and requests tables.
"""
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from . import audit, auth
from .deadlines import IST, ladder_of, today

router = APIRouter(tags=["briefing"])


def _pool(request):
    from .workorders import _pool as p
    return p(request)


def _prefs(c, uid):
    r = c.execute("""select briefing_on, briefing_dismissed, visit_day, last_visit_at, prev_visit_at, welcome_done_at, copilot,
                            welcome_phone_done_at
                     from user_prefs where user_id = %s""", (uid,)).fetchone()
    keys = ("briefing_on", "briefing_dismissed", "visit_day", "last_visit_at", "prev_visit_at", "welcome_done_at", "copilot",
            "welcome_phone_done_at")
    return dict(zip(keys, r)) if r else {"briefing_on": True, "briefing_dismissed": None, "visit_day": None,
                                          "last_visit_at": None, "prev_visit_at": None, "welcome_done_at": None, "copilot": {},
                                          "welcome_phone_done_at": None}


def _public(p, pr):
    cp = pr.get("copilot") or {}
    return {"offline": False, "briefing_on": bool(pr["briefing_on"]), "welcome_done": pr["welcome_done_at"] is not None,
            # D94: the phone's own welcome (its screens differ from the laptop's), saved apart from the laptop's
            "welcome_phone_done": pr.get("welcome_phone_done_at") is not None,
            "demo": bool(getattr(p, "demo", False)),
            # D90: the assistant's voice switches, off by default
            "copilot_voice": bool(cp.get("voice")), "copilot_speak": bool(cp.get("speak"))}


@router.get("/me/prefs")
def prefs_get(request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        return _public(p, _prefs(c, p.id))


class PrefsIn(BaseModel):
    briefing_on: Optional[bool] = None
    welcome_done: Optional[bool] = None
    welcome_phone_done: Optional[bool] = None                  # D94: the phone's welcome
    copilot_voice: Optional[bool] = None                       # D90: the assistant's mic button
    copilot_speak: Optional[bool] = None                       # D90: read answers aloud


@router.put("/me/prefs")
def prefs_put(body: PrefsIn, request: Request):
    """the user's own preferences (never anyone else's)"""
    p = auth.need_principal(request)
    audit.skip(request)                                        # a personal preference, not an action on the city's data
    with _pool(request).connection() as c:
        if not p.demo:
            c.execute("insert into user_prefs (user_id) values (%s) on conflict do nothing", (p.id,))
            if body.briefing_on is not None:
                c.execute("update user_prefs set briefing_on = %s, updated_at = now() where user_id = %s", (body.briefing_on, p.id))
            if body.welcome_done is not None:
                c.execute("update user_prefs set welcome_done_at = case when %s then coalesce(welcome_done_at, now()) end, "
                          "updated_at = now() where user_id = %s", (body.welcome_done, p.id))
            if body.welcome_phone_done is not None:
                c.execute("update user_prefs set welcome_phone_done_at = case when %s then coalesce(welcome_phone_done_at, now()) end, "
                          "updated_at = now() where user_id = %s", (body.welcome_phone_done, p.id))
            for k, v in (("voice", body.copilot_voice), ("speak", body.copilot_speak)):
                if v is not None:
                    c.execute("update user_prefs set copilot = coalesce(copilot, '{}'::jsonb) || jsonb_build_object(%s::text, %s::boolean), "
                              "updated_at = now() where user_id = %s", (k, v, p.id))
        return _public(p, _prefs(c, p.id))


@router.post("/briefing/dismiss")
def briefing_dismiss(request: Request):
    """close today's card (it comes back tomorrow, or with the Today button)"""
    p = auth.need_principal(request)
    audit.skip(request)
    if not p.demo:
        with _pool(request).connection() as c:
            c.execute("""insert into user_prefs (user_id, briefing_dismissed) values (%s, %s) on conflict (user_id)
                         do update set briefing_dismissed = excluded.briefing_dismissed, updated_at = now()""", (p.id, today()))
    return {"offline": False, "dismissed": today().isoformat()}


def _visit(c, p):
    """remember this visit; return (since, prefs). The first visit of a new IST day moves the last one into prev."""
    pr = _prefs(c, p.id)
    now, day = datetime.now(IST), today()
    if p.demo:                                                 # D74: a demo session writes nothing
        return pr["prev_visit_at"] or now - timedelta(days=1), pr
    if pr["visit_day"] != day:
        prev = pr["last_visit_at"]
        c.execute("""insert into user_prefs (user_id, visit_day, last_visit_at, prev_visit_at) values (%s, %s, %s, %s)
                     on conflict (user_id) do update set visit_day = excluded.visit_day, last_visit_at = excluded.last_visit_at,
                     prev_visit_at = excluded.prev_visit_at, updated_at = now()""", (p.id, day, now, prev))
        pr = {**pr, "visit_day": day, "last_visit_at": now, "prev_visit_at": prev}
    else:
        c.execute("update user_prefs set last_visit_at = %s where user_id = %s", (now, p.id))
    return pr["prev_visit_at"] or now - timedelta(days=1), pr


def _wo_scope(p):
    if p.role == "head":
        return "w.corporation_id = %(corp)s", {"corp": p.corporation_id}
    return "w.zone_id = %(zone)s", {"zone": p.zone_id}


@router.get("/briefing")
def briefing(request: Request):
    """the "Today" card of Head office / a zonal office: up to five lines, counted since the last visit before today"""
    p = auth.need_principal(request)
    audit.skip(request)
    from .workorders import FLAGGED_SQL
    org = request.app.state.org
    org.ensure(request.app.state.data.pool)
    where, args = _wo_scope(p)
    on = today()
    step2 = dict(ladder_of(p.corporation_id))[2]
    with _pool(request).connection() as c:
        since, pr = _visit(c, p)
        a = {**args, "since": since, "today": on, "esc_by": on - timedelta(days=step2)}
        visits, flagged = c.execute(f"""select count(*) filter (where w.visited_at >= %(since)s),
                                              count(*) filter (where w.visited_at >= %(since)s and {FLAGGED_SQL})
                                       from work_orders w where {where} and not w.is_test""", a).fetchone()
        late = c.execute(f"""select w.zone_id, count(*) as n, count(*) filter (where w.due_date <= %(esc_by)s) as esc
                             from work_orders w where {where} and not w.is_test
                             and w.status not in ('closed', 'no_issue') and w.due_date < %(today)s
                             group by 1 order by 2 desc""", a).fetchall()
        # Fix 2: the line's number is exactly the list its tap opens: the newest analysed area's "not in register" key
        # number (no_record), not a sum over several areas and both kinds of mismatch
        new_areas = c.execute("""select a.slug, a.name, a.created_at,
                                        (select count(*) from buildings b where b.area_id = a.id
                                         and b.match_status = 'no_record') as n
                                 from areas a where a.created_at >= %(since)s order by a.created_at desc""", a).fetchall()
        if p.role == "head":
            req = c.execute("""select count(*) from analysis_requests where corporation_id = %s and status = 'requested'
                               and not is_test""", (p.corporation_id,)).fetchone()[0]
        else:
            req = c.execute("""select count(*) from analysis_requests where zone_id = %s and status = 'requested'
                               and not is_test""", (p.zone_id,)).fetchone()[0]
    seen = [r for r in new_areas if auth.can_area(request, p, r[0])]
    mismatches = seen[0][3] if seen else 0               # the newest area's: what "Show" opens
    overdue, escalated = sum(r[1] for r in late), sum(r[2] for r in late)
    zname = lambda z: (org.zones.get(z) or {}).get("name", z)          # noqa: E731
    by_zone = [{"zone_id": z, "zone": zname(z), "overdue": n, "escalated": e} for z, n, e in late]

    def s(n, one, many):
        return f"{n} {one if n == 1 else many}"
    lines = [
        {"key": "visits", "n": visits, "text": s(visits, "field visit done", "field visits done"),
         "sub": "answers recorded by field staff", "link": {"page": "workorders", "filters": {"visited_since": since.isoformat()}}},
        {"key": "overdue", "n": overdue, "text": s(overdue, "work order overdue", "work orders overdue")
         + (f" · {escalated} escalated" if escalated else ""),
         "sub": (" · ".join(f"{z['zone']} {z['overdue']}" for z in by_zone[:4]) if p.role == "head" and by_zone else
                 f"escalated = {step2}+ days late" if escalated else "past the due date and not closed"),
         "by_zone": by_zone if p.role == "head" else None,
         "link": {"page": "workorders", "filters": {"overdue": True}}},
        {"key": "flagged", "n": flagged, "text": s(flagged, "visit flagged", "visits flagged"),
         "sub": "answered off site, or “Not sure”", "link": {"page": "workorders", "filters": {"visited_since": since.isoformat(), "flagged": True}}},
        {"key": "mismatches", "n": mismatches, "text": s(mismatches, "new building not in the register", "new buildings not in the register"),
         "sub": ((f"in {seen[0][1].replace('Unseen street: ', '')}" + (f" · {s(len(seen) - 1, 'more new area', 'more new areas')} in the area list" if len(seen) > 1 else ""))
                 if seen else "no new area analysed"),
         "link": {"page": "explore", "area": seen[0][0], "match": "no_record"} if seen else None},
        {"key": "requests", "n": req, "text": s(req, "analysis request waiting", "analysis requests waiting"),
         "sub": "for you to decide" if p.role == "head" else "waiting for Head office", "link": {"page": "requests"}},
    ]
    return {"offline": False, "role": p.role, "since": since.isoformat(), "first_visit": pr["prev_visit_at"] is None,
            "enabled": bool(pr["briefing_on"]), "dismissed_today": pr["briefing_dismissed"] == on,
            "show": bool(pr["briefing_on"]) and pr["briefing_dismissed"] != on, "today": on.isoformat(),
            "scope": f"{p.zone_name} zone" if p.role == "zonal" else p.corporation_name, "lines": lines}
