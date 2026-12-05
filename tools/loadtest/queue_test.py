"""Part 2: the analysis queue under 100 requests (test DB only; no Google, no Nova: drawn-area jobs + worker/fake_worker.py).

Run with the PROJECT's backend venv (needs app.db for the read-only checks and the one documented flip below):
    python queue_test.py prep | rules | approval | submit | probe <label> | watch <seconds> <label> | verify | cleanup

Why the flip: POST /jobs refuses a 2nd real job while one is active (P6 "one street at a time"), and /worker/next never
claims a test job (only by explicit id). So the 100 are created through the API as test jobs (is_test, not blocked by P6),
then is_test is set to false on exactly those ids in the TEST database so the unchanged fake worker claims them through the
normal path (oldest first, FOR UPDATE SKIP LOCKED). The fake worker marks each claimed job as a test job again, and
cleanup removes every one of them by id (POST /jobs/clear-test).
"""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

APP = r"C:\full project\projects - Copy\geo-cascadia-app"
sys.path.insert(0, os.path.join(APP, "backend"))
os.chdir(APP)
import httpx  # noqa: E402
from app.db import connect  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
S = json.load(open(os.path.join(HERE, "sessions.json")))
MARK = S["marker"]
B = "http://127.0.0.1:8000"
STATE = os.path.join(OUT, "queue_state.json")


def cookie(name):
    return S["users"][name]["cookie"]


class Retry(httpx.Client):
    """the API answers 503 / offline for 30 s after a failed DB connect (the laptop's Wi-Fi): wait it out, ask again"""
    RETRIES = []

    def request(self, method, url, **kw):
        for i in range(4):
            r = super().request(method, url, **kw)
            off = r.status_code in (500, 503)
            if not off and r.headers.get("content-type", "").startswith("application/json"):
                try:
                    off = bool((r.json() or {}).get("offline")) if isinstance(r.json(), dict) else False
                except ValueError:
                    pass
            if not off or i == 3:
                return r
            Retry.RETRIES.append((method, str(url)[:60], r.status_code))
            time.sleep(32)
        return r


def client(name):
    return Retry(base_url=B, timeout=60, headers={"Cookie": f"gc_session={cookie(name)}", "X-GC-Test-Run": MARK})


HEAD, ZONAL = client("coimbatore.commissioner"), client("north.zonal")


def load():
    return json.load(open(STATE)) if os.path.exists(STATE) else {}


def save(st):
    json.dump(st, open(STATE, "w"), indent=1)


def square(lat, lon, half_m=75):
    d_lat, d_lon = half_m / 111320, half_m / (111320 * 0.982)
    ring = [[lon - d_lon, lat - d_lat], [lon + d_lon, lat - d_lat], [lon + d_lon, lat + d_lat], [lon - d_lon, lat + d_lat],
            [lon - d_lon, lat - d_lat]]
    return {"type": "Polygon", "coordinates": [ring]}


def db():
    for i in range(5):            # the laptop's Wi-Fi drops many new connections to the pooler: retry
        try:
            return connect(autocommit=True)
        except RuntimeError:
            if i == 4:
                raise
            time.sleep(2)


def snapshot(c):
    return {"jobs": c.execute("select count(*) from jobs").fetchone()[0],
            "jobs_test": c.execute("select count(*) from jobs where is_test").fetchone()[0],
            "jobs_active": c.execute("select count(*) from jobs where status in ('queued','running','expired_token','needs_approval')").fetchone()[0],
            "areas": c.execute("select count(*) from areas").fetchone()[0],
            "buildings": c.execute("select count(*) from buildings").fetchone()[0]}


def timed(fn):
    t = time.perf_counter()
    r = fn()
    return r, round((time.perf_counter() - t) * 1000)


cmd = sys.argv[1]
st = load()

if cmd == "prep":
    c = db()
    ws = HEAD.get("/worker/status").json()
    dry = HEAD.post("/jobs/clear-test", json={"dry_run": True}).json()
    wards = c.execute("""select zone_id, number, st_y(st_pointonsurface(geom)), st_x(st_pointonsurface(geom))
                         from wards where corporation_id = 'ccmc' order by zone_id, number""").fetchall()
    st = {"before": snapshot(c), "worker_status": ws, "test_jobs_before": [j["id"] for j in dry["jobs"]],
          "wards": [list(w) for w in wards]}
    save(st)
    print(json.dumps({k: st[k] for k in ("before", "worker_status")}), "test jobs before:", len(st["test_jobs_before"]),
          "wards:", len(wards), sorted({w[0] for w in wards}))

elif cmd == "rules":
    w = st["wards"]
    res = {}
    r = ZONAL.post("/jobs", json={"polygon": square(w[0][2], w[0][3]), "name": "LOADTEST zonal", "test": True})
    res["zonal_submit"] = (r.status_code, r.json().get("detail"))
    big = square(w[0][2], w[0][3], half_m=700)            # 1.4 km x 1.4 km = 1.96 km2 > 1.5
    r = HEAD.post("/jobs", json={"polygon": big, "name": "LOADTEST too big", "test": True})
    res["too_big"] = (r.status_code, r.json().get("detail"))
    r = HEAD.post("/jobs", json={"polygon": square(10.8050, 78.6856), "name": "LOADTEST Trichy", "test": True})
    res["other_city"] = (r.status_code, r.json().get("detail"))
    r1 = HEAD.post("/jobs", json={"polygon": square(w[1][2], w[1][3]), "name": "LOADTEST real 1"})
    r2 = HEAD.post("/jobs", json={"polygon": square(w[2][2], w[2][3]), "name": "LOADTEST real 2"})
    res["real_1"] = r1.status_code
    res["real_2_while_1_active"] = (r2.status_code, r2.json().get("detail"))
    st["rule_jobs"] = []
    if r1.status_code == 201:
        jid = r1.json()["job"]["id"]
        st["rule_jobs"].append(jid)
        res["real_1_cost_cap_usd"] = r1.json()["job"]["input"].get("cost_cap_usd")
        rc = HEAD.post(f"/jobs/{jid}/cancel")
        res["real_1_cancel"] = (rc.status_code, rc.json()["job"]["display_status"])
    st["rules"] = res
    save(st)
    print(json.dumps(res, indent=1, ensure_ascii=False))

elif cmd == "approval":
    # one job, made claimable, sent through the fake worker's cost-cap pause; zonal may not approve, Head office may
    w = st["wards"]
    r = HEAD.post("/jobs", json={"polygon": square(w[3][2], w[3][3]), "name": "LOADTEST cost cap", "test": True})
    jid = r.json()["job"]["id"]
    st.setdefault("rule_jobs", []).append(jid)
    db().execute("update jobs set is_test = false where id = %s and is_test", (jid,))
    save(st)
    import subprocess
    out = subprocess.run([os.path.join(APP, "backend", ".venv", "Scripts", "python"), "worker/fake_worker.py", "--backend", B,
                          "--simulate", "needs-approval", "--wait", "10"], capture_output=True, text=True, encoding="utf-8",
                         errors="replace")
    out = out.stdout + out.stderr
    print("fake worker:", out[-1500:], flush=True)
    for _ in range(20):
        j = HEAD.get(f"/jobs/{jid}").json()["job"]
        if j["status"] != "running":
            break
        time.sleep(3)
    res = {"fake_worker": out.strip().splitlines()[-3:], "status_after_worker": j["status"],
           "estimate": j.get("plan_estimate")}
    # a second fake worker must not claim it while it waits for approval
    out2 = subprocess.run([os.path.join(APP, "backend", ".venv", "Scripts", "python"), "worker/fake_worker.py", "--backend", B,
                           "--wait", "4"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    res["second_worker_while_waiting"] = (out2.stdout + out2.stderr).strip().splitlines()[-1:]
    rz = ZONAL.post(f"/jobs/{jid}/approve")
    res["zonal_approve"] = (rz.status_code, rz.json().get("detail"))
    rh = HEAD.post(f"/jobs/{jid}/approve")
    res["head_approve"] = (rh.status_code, rh.json()["job"]["status"], rh.json()["job"]["approved"])
    res["api_retries_after_offline"] = len(Retry.RETRIES)
    st["approval"] = res
    st["approved_job"] = jid
    save(st)
    print(json.dumps(res, indent=1, ensure_ascii=False))

elif cmd == "submit":
    w = st["wards"]
    by_zone = {}
    for z, n, la, lo in w:
        by_zone.setdefault(z, []).append((n, la, lo))
    picks = []
    zones = sorted(by_zone)
    k = 0
    while len(picks) < 100:
        z = zones[k % len(zones)]
        lst = by_zone[z]
        n, la, lo = lst[(k // len(zones)) % len(lst)]
        picks.append((k, z, n, la, lo))
        k += 1

    def one(p):
        k, z, n, la, lo = p
        t = time.perf_counter()
        r = HEAD.post("/jobs", json={"polygon": square(la, lo), "name": f"LOADTEST q{k:03d} {z} ward {n}", "test": True})
        ms = round((time.perf_counter() - t) * 1000)
        return {"k": k, "zone": z, "ward": n, "status": r.status_code, "ms": ms,
                "id": r.json()["job"]["id"] if r.status_code == 201 else None,
                "cap": r.json()["job"]["input"].get("cost_cap_usd") if r.status_code == 201 else None,
                "detail": None if r.status_code == 201 else r.text[:200]}
    t0 = time.time()
    with ThreadPoolExecutor(20) as ex:
        sub = list(ex.map(one, picks))
    wall = round(time.time() - t0, 1)
    ids = [s["id"] for s in sub if s["id"]]
    c = db()
    n = c.execute("update jobs set is_test = false where id = any(%s::uuid[]) and is_test and status = 'queued'", (ids,)).rowcount
    st["queue_jobs"] = ids
    st["submit"] = {"sent": len(sub), "created": len(ids), "wall_s": wall,
                    "ms_p50": sorted(s["ms"] for s in sub)[len(sub) // 2], "ms_max": max(s["ms"] for s in sub),
                    "errors": [s for s in sub if not s["id"]][:5], "caps": sorted({s["cap"] for s in sub if s["cap"]}),
                    "zones": {z: sum(1 for s in sub if s["zone"] == z and s["id"]) for z in zones}, "made_claimable": n}
    save(st)
    print(json.dumps(st["submit"], indent=1))

elif cmd == "probe":
    # an officer's screens while the queue is full: 3 rounds of the read mix, timed (Head office Jobs page included)
    label = sys.argv[2]
    F = client("north.field1")
    paths = [(HEAD, "/jobs?limit=200"), (HEAD, "/workorders?page_size=50"), (ZONAL, "/notifications?limit=40"),
             (ZONAL, "/areas"), (F, "/workorders?page_size=50"), (F, "/field/start"), (HEAD, "/scorecard")]
    rows = []
    for _ in range(3):
        for cl, p in paths:
            r, ms = timed(lambda: cl.get(p))
            off = r.status_code != 200 or (r.json() or {}).get("offline")
            rows.append({"path": p, "ms": ms, "ok": not off})
    ms = sorted(r["ms"] for r in rows)
    res = {"n": len(rows), "p50_ms": ms[len(ms) // 2], "max_ms": ms[-1], "failed": sum(not r["ok"] for r in rows),
           "jobs_page_ms": [r["ms"] for r in rows if r["path"].startswith("/jobs")]}
    st.setdefault("probe", {})[label] = res
    save(st)
    print(label, json.dumps(res))

elif cmd == "watch":
    # poll the Jobs list: each job's status / stage / progress / worker over time (progress order, duplicate claims)
    secs, label = float(sys.argv[2]), sys.argv[3]
    mine = set(st["queue_jobs"]) | {st.get("approved_job")}
    hist = []
    t_end = time.time() + secs
    while time.time() < t_end:
        try:
            js = HEAD.get("/jobs?limit=200").json()["jobs"]
            now = time.time()
            for j in js:
                if j["id"] in mine:
                    hist.append([now, j["id"], j["status"], j["stage"], j["done"], j["total"], j["progress"], j["worker_id"],
                                 j["area_slug"]])
        except Exception as e:
            hist.append([time.time(), "ERR", type(e).__name__])
        time.sleep(float(os.environ.get("WATCH_S", "3")))
    json.dump(hist, open(os.path.join(OUT, f"watch_{label}.json"), "w"))
    print("watch rows", len(hist))

elif cmd == "verify":
    c = db()
    mine = list(st["queue_jobs"]) + [st["approved_job"]]
    rows = c.execute("""select id::text, status, worker_id, created_at, started_at, finished_at, area_id, is_test,
                               coalesce(input->>'name','')
                        from jobs where id = any(%s::uuid[]) order by created_at""", (mine,)).fetchall()
    done = [r for r in rows if r[1] == "done"]
    res = {"jobs": len(rows), "by_status": {}, "done": len(done)}
    for r in rows:
        res["by_status"][r[1]] = res["by_status"].get(r[1], 0) + 1
    # claim order = creation order? (start times of the claimed jobs, by creation)
    started = [r for r in rows if r[4]]
    by_start = sorted(started, key=lambda r: r[4])
    res["claimed_in_creation_order"] = [r[0] for r in by_start] == [r[0] for r in sorted(started, key=lambda r: r[3])]
    res["areas_made"] = len({r[6] for r in done if r[6]})
    res["workers"] = {}
    for r in done:
        res["workers"][r[2]] = res["workers"].get(r[2], 0) + 1
    # duplicates: a job seen with two different worker ids while running, or two jobs pointing at one area
    dup = {}
    for f in os.listdir(OUT):
        if f.startswith("watch_"):
            for h in json.load(open(os.path.join(OUT, f))):
                if len(h) > 7 and h[2] == "running" and h[7]:
                    dup.setdefault(h[1], set()).add(h[7])
    res["jobs_run_by_2_workers"] = [k for k, v in dup.items() if len(v) > 1]
    res["areas_per_job_ok"] = len({r[6] for r in done if r[6]}) == len([r for r in done if r[6]])
    # throughput per phase (from finish times)
    st["verify"] = res
    st["finish_times"] = [[r[0], r[2], r[4].timestamp() if r[4] else None, r[5].timestamp() if r[5] else None] for r in rows]
    save(st)
    print(json.dumps(res, indent=1, default=str))

elif cmd == "cleanup":
    mine = set(st.get("queue_jobs", [])) | set(st.get("rule_jobs", [])) | ({st["approved_job"]} if st.get("approved_job") else set())
    c = db()
    left = [r[0] for r in c.execute("""select id::text from jobs where id = any(%s::uuid[])
                                       and status in ('queued','needs_approval','expired_token')""", (list(mine),))]
    for jid in left:
        HEAD.post(f"/jobs/{jid}/cancel")
    dry = HEAD.post("/jobs/clear-test", json={"dry_run": True}).json()
    ids = [j["id"] for j in dry["jobs"] if j["id"] in mine]
    not_listed = sorted(mine - set(ids))
    r = HEAD.post("/jobs/clear-test", json={"dry_run": False, "ids": ids}).json()
    after = snapshot(c)
    st["cleanup"] = {"cancelled_unclaimed": len(left), "removed": len(r["removed"]), "areas_removed": len(r["areas"]),
                     "mine_not_removable": not_listed, "after": after, "before": st["before"]}
    save(st)
    print(json.dumps(st["cleanup"], indent=1))
