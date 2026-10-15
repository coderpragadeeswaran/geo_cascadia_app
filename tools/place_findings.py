r"""place_findings.py — geo-admin: re-place every analysed area once with the exact ward boundaries.

    backend\.venv\Scripts\python tools\place_findings.py            (dry run: places inside a transaction, reports, rolls back)
    backend\.venv\Scripts\python tools\place_findings.py --apply

Every finding gets its ward from its exact position (backend/app/placement.py: point in ward; a dark stretch: the ward
holding most of its length) and its zone from its ward. Every area's zone becomes the zone holding most of its analysed
street length ("automatic from ward boundaries"); where the corporation has no ward boundaries (Madurai, Tiruppur) the
area keeps its zone (manual). data/org/zones.json follows (test areas are never written to the file). One system note
row in the audit log records the run. Ward 29 check: every Ward 29 finding must land in Ward 29 / North; any that does
not is listed (with its position) — none is moved by hand.

Refuses unless backend/.env points at the test project vasrdiqjlhksciwavbjw (and not the live one).
"""
import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from app import audit, placement  # noqa: E402
from app.auth import Org  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"
WARD29_AREAS = ("ward29", "ward29_v1")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url) or TEST_REF not in (s.database_url or ""):
        sys.exit("refused: backend/.env does not point at the test project")
    with connect() as c:
        slugs = [r[0] for r in c.execute("select slug from areas order by slug")]
        stale = [r[0] for r in c.execute("select area_slug from area_zones where area_slug not in (select slug from areas)")]
        results = []
        for slug in slugs:
            r = placement.place_area(c, slug)
            results.append(r)
            print(placement.summary_line(r) + (f"  (was {r['zone_before']})" if r.get("zone") and r["zone"] != r["zone_before"] else ""))
        tot = c.execute("""select count(distinct area_slug), count(*), count(ward_id), count(zone_id) from placements""").fetchone()
        areas_zoned = sum(1 for r in results if r.get("rule") == placement.RULE_AREA)
        print(f"\nareas: {len(slugs)}; with a zone from the ward boundaries: {areas_zoned}; findings placed: {tot[1]}, "
              f"with a ward: {tot[2]}, with a zone: {tot[3]}")
        for rule, n in c.execute("select rule, count(*) from placements group by rule order by 2 desc"):
            print(f"  {rule}: {n}")
        # Ward 29: every finding in Ward 29 / North?
        w29 = c.execute("select id, zone_id from wards where corporation_id = 'ccmc' and number = 29").fetchone()
        for slug in WARD29_AREAS:
            if slug not in slugs:
                continue
            n, inw = c.execute("select count(*), count(*) filter (where ward_id = %s and zone_id = %s) from placements "
                               "where area_slug = %s", (w29[0], w29[1], slug)).fetchone()
            print(f"\n{slug}: {inw} of {n} findings in Ward 29 / North")
            for t, oid, ward, rule, share in c.execute(
                    """select p.object_type, p.object_id, w.number, p.rule, p.share from placements p left join wards w on w.id = p.ward_id
                       where p.area_slug = %s and (p.ward_id is distinct from %s) order by 1, 2""", (slug, w29[0])):
                pos = c.execute({"building": "select ST_Y(geom), ST_X(geom), street from buildings where area_id = (select id from areas where slug = %s) and id = %s",
                                 "asset": "select ST_Y(geom), ST_X(geom), street from assets where area_id = (select id from areas where slug = %s) and id = %s",
                                 "business": "select ST_Y(geom), ST_X(geom), street from unmapped_businesses where area_id = (select id from areas where slug = %s) and id = %s",
                                 "dark_stretch": "select ST_Y(ST_StartPoint(geom)), ST_X(ST_StartPoint(geom)), street from streetlight_gaps where area_id = (select id from areas where slug = %s) and id = %s"}[t],
                                (slug, oid)).fetchone()
                print(f"   outside Ward 29: {t} {oid} on {pos[2]} at {pos[0]:.6f}, {pos[1]:.6f} -> "
                      f"{'Ward ' + str(ward) if ward else 'no ward'} ({rule}{f', {share:.0%} of its length' if share else ''})")
        if stale:
            c.execute("delete from area_zones where area_slug = any(%s)", (stale,))
            print(f"\nremoved zone tags of areas that no longer exist: {stale}")
        if not a.apply:
            c.rollback()
            print("\ndry run: nothing written (use --apply)")
            return
        # data/org/zones.json follows the database (real areas only: test areas are never written to the file)
        test_slugs = {r[0] for r in c.execute("select a.slug from areas a join jobs j on j.id = a.source_job_id where j.is_test")}
        org = Org(s.data_dir)
        org.areas = {k: v for k, v in c.execute("select area_slug, zone_id from area_zones") if k not in test_slugs}
        changed = [(r["slug"], r["zone_before"], r["zone"]) for r in results if r.get("zone") and r["zone"] != r["zone_before"]]
        row = {"at": audit.now(), "user_id": None, "user_name": "system", "role": "system", "corporation_id": None,
               "zone_id": None, "action": "system.note", "object_type": None, "object_id": None, "area": None,
               "area_corporation_id": None, "area_zone_id": None, "result": "ok",
               "details": audit.clean({"text": f"placed every finding of {len(slugs)} areas in its ward by its exact position "
                                               f"({tot[2]} of {tot[1]} findings got a ward) and set {areas_zoned} areas' zones "
                                               "automatically from the ward boundaries",
                                       "areas_moved": [f"{s_}: {b} -> {z}" for s_, b, z in changed][:20]}),
               "client_hash": None, "review_event_id": None}
        rid = audit.append(c, row)
        c.commit()
        org.write_file()
        print(f"\napplied; audit row {rid}: {audit.sentence(row)}")
        print("data/org/zones.json written")


if __name__ == "__main__":
    main()
