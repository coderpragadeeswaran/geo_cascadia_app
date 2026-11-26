"""D82: the zone scorecard, computed from the work orders (never stored, test orders left out).

Per zone: % closed on time (closed orders whose closing day is on or before their due date), overdue now, average days
to close, field visits recorded in the last 7 days, and a 4-week trend (orders overdue at the end of each of the last
five weekly marks: 28, 21, 14, 7 days ago and today). Head office: every zone of its corporation, ranked. Zonal office:
its own zone and the city average (the mean over the zones that have work orders). Field: no access (auth.POLICY).
Ranking: % closed on time (highest first; a zone with nothing closed yet after those that have), then fewest overdue,
then fewest days to close. Zones with no work order at all come last, unranked.
"""
from datetime import timedelta

from fastapi import APIRouter, Request

from . import auth
from .deadlines import load_ladder, today

router = APIRouter(tags=["scorecard"])
WEEKS = 4

ZONE_SQL = """
select w.zone_id,
       count(*)                                                                         as total,
       count(*) filter (where w.status not in ('closed', 'no_issue'))                   as open,
       count(*) filter (where w.status not in ('closed', 'no_issue') and w.due_date < %(today)s) as overdue,
       count(*) filter (where w.status not in ('closed', 'no_issue') and w.due_date between %(today)s and %(soon)s) as due_soon,
       count(*) filter (where w.status not in ('closed', 'no_issue') and w.due_date <= %(esc_by)s) as escalated,
       count(*) filter (where w.status in ('closed', 'no_issue'))                       as closed,
       count(*) filter (where w.status in ('closed', 'no_issue')
                        and (w.closed_at at time zone 'Asia/Kolkata')::date <= w.due_date) as closed_on_time,
       sum(extract(epoch from (w.closed_at - w.created_at)) / 86400.0)
           filter (where w.status in ('closed', 'no_issue') and w.closed_at is not null) as close_days_sum,
       count(*) filter (where w.status in ('closed', 'no_issue') and w.closed_at is not null) as close_n,
       count(*) filter (where w.visited_at >= now() - interval '7 days')                as verified_week
from work_orders w
where w.corporation_id = %(corp)s and not w.is_test
group by w.zone_id
"""

# orders overdue at the end of a past day t: created by then, not closed by then, due before t
TREND_SQL = """
select w.zone_id, d.t, count(w.id) as n
from (select generate_series(%(start)s::date, %(today)s::date, interval '7 days')::date as t) as d
join work_orders w on w.corporation_id = %(corp)s and not w.is_test
     and (w.created_at at time zone 'Asia/Kolkata')::date <= d.t
     and (w.closed_at is null or (w.closed_at at time zone 'Asia/Kolkata')::date > d.t)
     and w.due_date < d.t
group by w.zone_id, d.t
"""


def _metrics(r):
    closed, on_time = r["closed"], r["closed_on_time"]
    return {"total": r["total"], "open": r["open"], "overdue": r["overdue"], "due_soon": r["due_soon"],
            "escalated": r["escalated"], "closed": closed, "closed_on_time": on_time,
            "pct_on_time": round(100.0 * on_time / closed) if closed else None,
            "avg_days_to_close": round(float(r["close_days_sum"]) / r["close_n"], 1) if r["close_n"] else None,
            "verified_week": r["verified_week"]}


def _rank_key(z):
    m = z["metrics"]
    return (m["pct_on_time"] is None, -(m["pct_on_time"] or 0), m["overdue"], m["avg_days_to_close"] or 1e9)


@router.get("/scorecard")
def scorecard(request: Request):
    p = auth.need_principal(request)
    from .workorders import _pool
    org = request.app.state.org
    org.ensure(request.app.state.data.pool)
    on = today()
    start = on - timedelta(days=7 * WEEKS)
    marks = [start + timedelta(days=7 * i) for i in range(WEEKS + 1)]
    args = {"corp": p.corporation_id, "today": on, "soon": on + timedelta(days=2), "start": start}
    from psycopg.rows import dict_row
    with _pool(request).connection() as c:
        # D83: "escalated" = at least the corporation's step-2 days late (reached the zonal office; default 3)
        args["esc_by"] = on - timedelta(days=dict(load_ladder(c, p.corporation_id))[2])
        rows = {r["zone_id"]: r for r in c.cursor(row_factory=dict_row).execute(ZONE_SQL, args).fetchall()}
        trend = {}
        for z, t, n in c.execute(TREND_SQL, args).fetchall():
            trend[(z, t)] = n
    zones = sorted((z for z in org.zones.values() if z["corporation_id"] == p.corporation_id
                    and (z["name"] != "Unassigned" or z["id"] in rows)), key=lambda z: (z.get("ord") or 0, z["name"]))
    cards = []
    for z in zones:
        r = rows.get(z["id"])
        cards.append({"id": z["id"], "name": z["name"], "has_orders": bool(r),
                      "metrics": _metrics(r) if r else None,
                      "trend": [{"on": t.isoformat(), "overdue": trend.get((z["id"], t), 0)} for t in marks] if r else []})
    ranked = sorted((x for x in cards if x["has_orders"]), key=_rank_key)
    for i, x in enumerate(ranked):
        x["rank"] = i + 1
    cards = ranked + [x for x in cards if not x["has_orders"]]
    with_orders = [x for x in ranked]
    avg = None
    if with_orders:
        tot = lambda k: sum(x["metrics"][k] for x in with_orders)              # noqa: E731
        closed, on_time = tot("closed"), tot("closed_on_time")
        days_sum = sum(float(rows[x["id"]]["close_days_sum"] or 0) for x in with_orders)
        close_n = sum(rows[x["id"]]["close_n"] for x in with_orders)
        n = len(with_orders)
        avg = {"zones": n, "pct_on_time": round(100.0 * on_time / closed) if closed else None,
               "overdue": round(tot("overdue") / n, 1), "avg_days_to_close": round(days_sum / close_n, 1) if close_n else None,
               "verified_week": round(tot("verified_week") / n, 1), "total": tot("total"),
               "trend": [{"on": t.isoformat(), "overdue": round(sum(trend.get((x["id"], t), 0) for x in with_orders) / n, 1)}
                         for t in marks]}
    if p.role == "zonal":
        cards = [x for x in cards if x["id"] == p.zone_id]
    return {"offline": False, "role": p.role, "today": on.isoformat(), "zone_id": p.zone_id,
            "corporation_name": (org.corps.get(p.corporation_id) or {}).get("name"),
            "zones": cards, "city_average": avg, "ranked_by": "% closed on time, then fewest overdue, then fewest days to close",
            "trend_marks": [t.isoformat() for t in marks], "zones_total": len(ranked)}
