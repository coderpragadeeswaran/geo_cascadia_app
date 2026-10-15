r"""D71 (Part 1.2): the audit log records its own change. The D70 follow-up paused the append-only trigger to mark old
test rows (tools/audit_mark_tests.py, one UPDATE: 36 rows from the API test client + 52 rows of the regression run of
15 Oct 08:08:00-08:09:17 India time by the four Head office users = 88 rows). This adds ONE audit row that records it:
actor "system", action "audit rows marked as test" (audit.mark_test), details = the row count, the time window used and
"trigger paused for one statement" (and, for completeness, migration 015's own marking statement: 486 rows by pytest.*
user names). The row joins the hash chain like any other (audit.append); the chain is verified before and after.

Runs once (refuses when the row already exists) and refuses to run against the live project. Prints, writes with --apply.

    backend\.venv\Scripts\python tools\audit_record_marking.py [--apply]
"""
import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))
from app import audit  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

WINDOW = ("2026-10-15 08:08:00+05:30", "2026-10-15 08:09:17+05:30")
USERS = ["commissioner", "trichy.commissioner", "tiruppur.commissioner", "madurai.commissioner"]
DETAILS = {
    "rows_marked": 88,
    "rows_test_client": 36,
    "rows_in_window": 52,
    "time_window": f"{WINDOW[0]} to {WINDOW[1]} (India time; the regression run of 15 Oct, from its log)",
    "window_users": USERS,
    "trigger": "trigger paused for one statement",
    "statement": "tools/audit_mark_tests.py: one UPDATE of is_test only, inside one transaction",
    "column": "is_test (a label outside the hash chain; no hashed content changed)",
    "migration_015": "486 rows by pytest.* user names, marked by migration 015 in its own statement (trigger paused for "
                     "that statement only)",
    "when": "15 Oct 2026, D70 follow-up (recorded afterwards, D71)",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url):
        sys.exit("refused: backend/.env points at the live project")
    with connect() as c:
        if c.execute("select count(*) from audit_events where action = 'audit.mark_test'").fetchone()[0]:
            sys.exit("already recorded: an 'audit rows marked as test' row exists")
        # the counts in DETAILS, checked against the log itself
        tc = audit.AddressKey(s.data_dir).hash("testclient")
        n_tc = c.execute("""select count(*) from audit_events where is_test and client_hash = %s
                            and (user_name is null or user_name not like 'pytest.%%')
                            and at < '2026-10-15 02:46:12+00'""", (tc,)).fetchone()[0]
        n_win = c.execute("select count(*) from audit_events where is_test and at between %s and %s and user_name = any(%s)",
                          (*WINDOW, USERS)).fetchone()[0]
        print(f"check: test-client rows {n_tc} (expected 36), rows in the window {n_win} (expected 52)")
        if (n_tc, n_win) != (36, 52):
            sys.exit("the counts don't match the D70 entry: nothing written")
        v = audit.verify(c)
        print(f"before: chain {'intact' if v['intact'] else 'BROKEN'}, {v['checked']} entries")
        if not v["intact"]:
            sys.exit("the chain is broken: nothing written")
        row = {"at": audit.now(), "user_id": None, "user_name": "system", "role": "system", "corporation_id": None,
               "zone_id": None, "action": "audit.mark_test", "object_type": "audit", "object_id": None, "area": None,
               "area_corporation_id": None, "area_zone_id": None, "result": "ok", "details": audit.clean(DETAILS),
               "client_hash": None, "review_event_id": None}
        print("row:", audit.sentence(row))
        if not a.apply:
            print("dry run (add --apply to write)")
            return
        with c.transaction():
            rid = audit.append(c, row)
        v = audit.verify(c)
        print(f"written: id {rid}; after: chain {'intact' if v['intact'] else 'BROKEN'}, {v['checked']} entries")


if __name__ == "__main__":
    main()
