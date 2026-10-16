r"""border_rule_data.py — D74: apply the ward border rule to the findings already placed, and to waiting work orders.

    backend\.venv\Scripts\python tools\border_rule_data.py            (dry run: computes inside a transaction, reports, rolls back)
    backend\.venv\Scripts\python tools\border_rule_data.py --apply

For every area with ward boundaries: each finding's nearest OTHER ward within placement.BORDER_M (exact polygons,
geodesic metres) and whether its position is approximate (a business read from a sign) — placement.mark_borders. The
placed ward, zone and rule stay as they are, so no count changes. Then every work order still waiting for a person
(with the zone office, nobody assigned, ward not confirmed) whose finding is now "confirm ward" gets that reason. Orders
already assigned keep their person. One system note row in the audit log records the run.

Refuses unless backend/.env points at the test project vasrdiqjlhksciwavbjw (and not the live one).
"""
import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from app import audit, autoroute, placement  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url) or TEST_REF not in (s.database_url or ""):
        sys.exit("refused: backend/.env does not point at the test project")
    print(f"border distance: {placement.BORDER_M:g} m (placement.BORDER_M)")
    with connect() as c:
        slugs = [r[0] for r in c.execute("""select distinct area_slug from placements where ward_id is not null
                                            order by 1""")]
        tot = {"border": 0, "approximate": 0}
        for slug in slugs:
            r = placement.mark_borders(c, slug)
            tot = {k: tot[k] + r[k] for k in tot}
            print(f"{slug}: on a ward border {r['border']}, approximate position {r['approximate']}")
        print(f"all areas: on a ward border {tot['border']}, approximate position {tot['approximate']}")
        for slug in ("ward29",):
            print(f"\n{slug}: findings whose ward must now be confirmed (by type and placed ward)")
            for t, num, kind, n in c.execute(
                    """select p.object_type, w.number, case when p.approximate then 'approximate' else 'border' end, count(*)
                       from placements p join wards w on w.id = p.ward_id
                       where p.area_slug = %s and (p.approximate or p.border_ward_id is not null)
                       group by 1, 2, 3 order by 2, 1, 3""", (slug,)):
                print(f"   Ward {num} · {t} · {kind}: {n}")
            for t, oid, num, bnum, d in c.execute(
                    """select p.object_type, p.object_id, w.number, bw.number, p.border_m from placements p
                       join wards w on w.id = p.ward_id join wards bw on bw.id = p.border_ward_id
                       where p.area_slug = %s and p.object_type in ('dark_stretch') order by 2""", (slug,)):
                print(f"   {t} {oid}: Ward {num}, {d:.1f} m from Ward {bnum}")
        # work orders still waiting for a person
        changed = []
        for wid, number, area, otype, oid, rule, needs in c.execute(
                """select id, number, area_slug, object_type, object_id, route_rule, needs_person from work_orders
                   where status in ('open', 'zone') and assigned_to is null and ward_confirmed_at is null
                   order by number""").fetchall():
            w = autoroute.finding_ward(c, area, otype, oid)
            conf = w[4]
            if not conf:
                print(f"\n{number}: unchanged ({rule or 'no rule'})")
                continue
            sentence = autoroute.confirm_sentence(conf)
            c.execute("""update work_orders set route_rule = 'needs a person: confirm ward', needs_person = %s,
                         confirm_kind = %s, confirm_wards = %s, updated_at = now() where id = %s""",
                      (sentence, conf["kind"], conf["wards"], wid))
            changed.append(number)
            print(f"\n{number} ({otype} {oid}): was “{needs}”\n   now “{sentence}”")
        for number, otype, oid, st, who in c.execute(
                """select w.number, w.object_type, w.object_id, w.status, u.name from work_orders w
                   left join users u on u.id = w.assigned_to
                   join placements p on p.area_slug = w.area_slug and p.object_type = w.object_type and p.object_id = w.object_id
                   where (p.border_ward_id is not null or p.approximate) and not w.is_test
                     and not (w.status in ('open', 'zone') and w.assigned_to is null) order by 1"""):
            print(f"{number} ({otype} {oid}): on a border but {st}{', ' + who if who else ''}: kept as it is")
        if not a.apply:
            c.rollback()
            print("\ndry run: nothing written (use --apply)")
            return
        row = {"at": audit.now(), "user_id": None, "user_name": "system", "role": "system", "corporation_id": None,
               "zone_id": None, "action": "system.note", "object_type": None, "object_id": None, "area": None,
               "area_corporation_id": None, "area_zone_id": None, "result": "ok",
               "details": audit.clean({"text": f"applied the ward border rule ({placement.BORDER_M:g} m): {tot['border']} findings "
                                               f"on a ward border and {tot['approximate']} with an approximate position now need "
                                               f"a person to confirm their ward; {len(changed)} waiting work order(s) updated",
                                       "orders": changed}),
               "client_hash": None, "review_event_id": None}
        rid = audit.append(c, row)
        c.commit()
        print(f"\napplied; audit row {rid}: {audit.sentence(row)}")


if __name__ == "__main__":
    main()
