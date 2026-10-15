r"""D70: mark existing audit rows written by automated tests (is_test = true) that the test-user-name rule of migration 015
can't see: (1) rows from the API test client (pytest's TestClient, e.g. failed sign-ins with an unknown user name) —
found by their client-address hash; (2) optionally a time window of named users, e.g. a regression run (its log gives the
window). Only the is_test label changes (outside the hash chain); the append-only trigger is off for that one statement,
inside one transaction. Prints what it would mark; --apply writes. Refuses to run against the live project.

    backend\.venv\Scripts\python tools\audit_mark_tests.py [--window "2026-10-15 08:08:00+05:30" "2026-10-15 08:09:17+05:30"
                                                            --users commissioner trichy.commissioner ...] [--apply]
"""
import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))
from app import audit  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--window", nargs=2, metavar=("FROM", "TO"))
    ap.add_argument("--users", nargs="*", default=[])
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url):
        sys.exit("refused: backend/.env points at the live project")
    tc = audit.AddressKey(s.data_dir).hash("testclient")
    where = ["(client_hash = %(tc)s)"]
    args = {"tc": tc}
    if a.window:
        if not a.users:
            sys.exit("--window needs --users")
        where.append("(at between %(f)s and %(t)s and user_name = any(%(u)s))")
        args.update(f=a.window[0], t=a.window[1], u=a.users)
    cond = f"not is_test and ({' or '.join(where)})"
    with connect() as c:
        n = c.execute(f"select count(*) from audit_events where {cond}", args).fetchone()[0]
        by = c.execute(f"select coalesce(user_name, '(unknown user name)'), count(*) from audit_events where {cond} "
                       "group by 1 order by 2 desc", args).fetchall()
        print(f"would mark {n} rows:", ", ".join(f"{u} {k}" for u, k in by) or "none")
        if a.apply and n:
            with c.transaction():
                c.execute("alter table audit_events disable trigger audit_events_no_change")
                c.execute(f"update audit_events set is_test = true where {cond}", args)
                c.execute("alter table audit_events enable trigger audit_events_no_change")
            print(f"marked {n} rows")
        v = audit.verify(c)
        print(f"chain: {'intact' if v['intact'] else 'BROKEN'}, {v['checked']} entries checked")


if __name__ == "__main__":
    main()
