"""Watch the database and the API log during a load run (project backend venv; reads nothing secret into the output).

Every 5 s: connections to the test database (pg_stat_activity, by state), the round-trip time of `select 1` from a
separate connection (DB/pooler latency under load), and new lines in the API log. A Supabase connection / limit error
or the API switching to its offline copy writes out/STOP_<RUN>, which ends the Locust run at once.

    python monitor.py <RUN> <api log file> [<more log files>]
"""
import json
import os
import sys
import time

APP = r"C:\full project\projects - Copy\geo-cascadia-app"
sys.path.insert(0, os.path.join(APP, "backend"))
os.chdir(APP)
from app.db import connect  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
RUN, LOGS = sys.argv[1], sys.argv[2:]
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
BAD = ("database unavailable", "pooler connection limit", "max client", "remaining connection slots", "too many clients", "too many connections")
NOTE = ("reconnecting and retrying", "server error on")
pos = {p: (os.path.getsize(p) if os.path.exists(p) else 0) for p in LOGS}   # only lines written after the start
conn = None
rows = []
seen_bad = []
t_end = time.time() + 15 * 60
while time.time() < t_end:
    rec = {"t": time.time()}
    try:
        if conn is None or conn.closed:
            conn = connect(autocommit=True)
        t = time.perf_counter()
        conn.execute("select 1").fetchone()
        rec["select1_ms"] = round((time.perf_counter() - t) * 1000, 1)
        st = conn.execute("""select coalesce(state, '?'), count(*) from pg_stat_activity
                             where datname = current_database() and backend_type = 'client backend' group by 1""").fetchall()
        rec["conns"] = {k: v for k, v in st}
        rec["conns_total"] = sum(v for _, v in st)
        rec["max_conn"] = int(conn.execute("show max_connections").fetchone()[0])
    except Exception as e:
        rec["monitor_db_error"] = type(e).__name__
        try:
            conn.close()
        except Exception:
            pass
        conn = None
    for p in LOGS:
        try:
            with open(p, encoding="utf-8", errors="replace") as f:
                f.seek(pos[p])
                new = f.read()
                pos[p] = f.tell()
        except OSError:
            continue
        for line in new.splitlines():
            low = line.lower()
            if any(b in low for b in BAD):
                seen_bad.append(line[:300])
                rec.setdefault("log_errors", []).append(line[:300])
            elif any(b in low for b in NOTE):
                rec.setdefault("log_notes", []).append(line[:300])
    if rec.get("log_errors") and not os.path.exists(os.path.join(OUT, f"STOP_{RUN}")):
        with open(os.path.join(OUT, f"STOP_{RUN}"), "w") as f:
            f.write(rec["log_errors"][0])
    rows.append(rec)
    with open(os.path.join(OUT, f"monitor_{RUN}.json"), "w") as f:
        json.dump(rows, f)
    if os.path.exists(os.path.join(OUT, f"END_{RUN}")):
        break
    time.sleep(5)
