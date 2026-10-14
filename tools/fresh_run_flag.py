r"""fresh_run_flag.py — D68 step 1: set areas.fresh_run for every loaded area from the one rule (backend/app/freshrun.py:
a job id OR live_run.json / worker_run.json in its folder). Writes that column only, and only where it differs; no other
row or file changes. Re-running changes nothing.

    backend\.venv\Scripts\python tools\fresh_run_flag.py [--dry-run]
"""
import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "backend")]

from app.db import connect  # noqa: E402
from app.freshrun import is_fresh_run  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    areas = os.path.join(ROOT, "data", "areas")
    changed = 0
    with connect() as c:
        rows = c.execute("select id, slug, source_job_id, fresh_run from areas order by slug").fetchall()
        for aid, slug, job, cur in rows:
            want = is_fresh_run(os.path.join(areas, slug), job)
            mark = "" if want == cur else "  <- set" if not a.dry_run else "  <- would set"
            print(f"{slug:50} job={'yes' if job else 'no ':3} fresh_run {cur} -> {want}{mark}")
            if want != cur:
                changed += 1
                if not a.dry_run:
                    c.execute("update areas set fresh_run = %s, updated_at = now() where id = %s", (want, aid))
    print(f"{changed} area(s) {'would change' if a.dry_run else 'changed'}")


if __name__ == "__main__":
    main()
