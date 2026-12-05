"""GEO-CASCADIA Phase 2 load test: simulated officers (Head office : Zonal office : Field = 1 : 3 : 6), read-heavy,
3-8 s think time. Users share the session of their demo account (setup_sessions.py). No Street View / photo / Google
endpoint is ever requested (BLOCKED below); the only write is "mark notifications read" with an empty id list (an
UPDATE that changes no row).

Step shape: 50 -> 100 -> 200 -> 400 -> 800 users, STEP_S each. Per step, stats are taken over the steady part (after the
ramp). The run stops at the first step with error rate > 2 % or p95 > 3 s, at once if the rolling error rate passes
10 %, or when monitor.py writes STOP (a Supabase connection / limit error in the API log).

    .venv\\Scripts\\locust -f locustfile.py --headless --host http://127.0.0.1:8000 --csv out\\A   (RUN=A env var)
"""
import json
import os
import random
import threading
import time
from collections import defaultdict

import gevent
import psutil
from locust import LoadTestShape, between, events, task
from locust.contrib.fasthttp import FastHttpUser

HERE = os.path.dirname(os.path.abspath(__file__))
RUN = os.environ.get("RUN", "X")
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
S = json.load(open(os.path.join(HERE, "sessions.json")))
MARK = S["marker"]
ACC = defaultdict(list)
for n, v in S["users"].items():
    ACC[v["role"]].append(v["cookie"])
STEPS = [int(x) for x in os.environ.get("STEPS", "50,100,200,400,800").split(",")]
MEAS_S = int(os.environ.get("MEAS_S", "85"))           # steady part of each step that is measured
SPAWN = float(os.environ.get("SPAWN", "4"))             # new officers per second (people open the app over time)
SETTLE_S = 10                                           # after the ramp, before measuring
LAYERS = "buildings,assets,gaps,unmapped,missing,streets"
BLOCKED = ("/photos/", "/imagery", "/evidence/", "/demo/photo", "/story/photo", "/query", "/jobs")

# ------------------------------------------------------------------ per-request log (for per-step stats)
LOG = []          # (t, name, ms, failed, why)
T0 = [None]


@events.request.add_listener
def _req(request_type, name, response_time, response_length, exception, **kw):
    LOG.append((time.time(), name, response_time, exception is not None, str(exception)[:120] if exception else ""))


# ------------------------------------------------------------------ CPU sampler (API processes + Locust itself)
CPU = []          # (t, api_cpu_pct, api_procs, locust_cpu_pct, sys_cpu_pct)


def api_procs():
    ps = []
    for p in psutil.process_iter(["cmdline"]):
        try:
            if "app.main:app" in " ".join(p.info["cmdline"] or []):
                ps.append(p)
                ps += p.children(recursive=True)
        except (psutil.Error, TypeError):
            pass
    return list({p.pid: p for p in ps}.values())


def cpu_loop():
    me = psutil.Process()
    ps = api_procs()
    for p in ps + [me]:
        try:
            p.cpu_percent(None)
        except psutil.Error:
            pass
    psutil.cpu_percent(None)
    while True:
        time.sleep(2)
        tot = 0.0
        for p in ps:
            try:
                tot += p.cpu_percent(None)
            except psutil.Error:
                pass
        CPU.append((time.time(), tot, len(ps), me.cpu_percent(None), psutil.cpu_percent(None)))


threading.Thread(target=cpu_loop, daemon=True).start()


def pct(xs, q):
    if not xs:
        return None
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(q * (len(xs) - 1))))]


def step_stats(users, t_from, t_to):
    rows = [r for r in LOG if t_from <= r[0] < t_to]
    ms = [r[2] for r in rows]
    fails = [r for r in rows if r[3]]
    by = defaultdict(list)
    for r in rows:
        by[r[1]].append(r[2])
    slow = sorted(((pct(v, 0.95), k, len(v)) for k, v in by.items()), reverse=True)
    cpu = [c for c in CPU if t_from <= c[0] < t_to]
    why = defaultdict(int)
    for r in fails:
        why[f"{r[1]}: {r[4]}"] += 1
    return {"run": RUN, "users": users, "secs": round(t_to - t_from), "requests": len(rows),
            "rps": round(len(rows) / max(1, t_to - t_from), 1),
            "p50_ms": pct(ms, 0.5), "p95_ms": pct(ms, 0.95), "p99_ms": pct(ms, 0.99), "max_ms": max(ms) if ms else None,
            "errors": len(fails), "error_pct": round(100 * len(fails) / max(1, len(rows)), 2),
            "slowest": [{"name": k, "p95_ms": p, "n": n} for p, k, n in slow[:5]],
            "api_cpu_pct": round(sum(c[1] for c in cpu) / len(cpu)) if cpu else None,
            "api_cpu_max": round(max(c[1] for c in cpu)) if cpu else None,
            "api_procs": cpu[-1][2] if cpu else None,
            "locust_cpu_pct": round(sum(c[3] for c in cpu) / len(cpu)) if cpu else None,
            "laptop_cpu_pct": round(sum(c[4] for c in cpu) / len(cpu)) if cpu else None,
            "fail_reasons": dict(sorted(why.items(), key=lambda x: -x[1])[:6])}


# ------------------------------------------------------------------ the users
class Officer(FastHttpUser):
    abstract = True
    wait_time = between(3, 8)
    network_timeout = 30.0
    connection_timeout = 10.0
    role = None

    def on_start(self):
        gevent.sleep(random.uniform(0, 3))
        self.cookie = random.choice(ACC[self.role])
        self.h = {"Cookie": f"gc_session={self.cookie}", "X-GC-Test-Run": MARK}
        self.areas, self.wo = [], []
        self.get("/auth/me", "/auth/me")
        a = self.get("/areas", "/areas")
        self.areas = [x["slug"] for x in (a or {}).get("areas", [])] if a else []
        self.load_wo()

    def get(self, path, name):
        assert not any(b in path for b in BLOCKED), path
        with self.client.get(path, headers=self.h, name=name, catch_response=True) as r:
            return self._check(r)

    def post(self, path, name, body):
        assert not any(b in path for b in BLOCKED), path
        with self.client.post(path, json=body, headers=self.h, name=name, catch_response=True) as r:
            return self._check(r)

    @staticmethod
    def _check(r):
        if r.status_code != 200:
            r.failure(f"HTTP {r.status_code}")
            return None
        try:
            j = r.json()
        except Exception:
            r.failure("not JSON")
            return None
        if isinstance(j, dict) and j.get("offline"):
            r.failure("offline JSON copy (API lost the database)")
            return None
        r.success()
        return j

    def load_wo(self):
        w = self.get("/workorders?page_size=50", "/workorders (list)")
        if w:
            self.wo = [(x["id"], x.get("object_type"), x.get("area"), x.get("object_id")) for x in w.get("rows", [])]

    @task(2)
    def work_orders(self):
        self.load_wo()
        if self.wo:
            self.get(f"/workorders/{random.choice(self.wo)[0]}", "/workorders/{id}")

    @task(2)
    def timeline(self):
        tl = [w for w in self.wo if w[1] in ("building", "asset") and w[2] and w[3]]
        if tl:
            _, k, a, o = random.choice(tl)
            self.get(f"/timeline/{k}/{a}/{o}", "/timeline/{kind}/{area}/{id}")

    @task(2)
    def notifications(self):
        self.get("/notifications?limit=40", "/notifications")
        if random.random() < 0.3:
            self.post("/notifications/read", "/notifications/read (write)", {"ids": []})


BUILDINGS = {}         # slug -> building ids (from the first map load)


class OfficeUser(Officer):
    abstract = True

    @task(3)
    def open_map(self):
        if not self.areas:
            self.get("/areas", "/areas")
            self.get("/org/frame", "/org/frame")
            return
        s = random.choice(self.areas)
        g = self.get(f"/areas/{s}/geojson?layers={LAYERS}", "/areas/{slug}/geojson (map)")
        if g and s not in BUILDINGS:
            BUILDINGS[s] = [f["properties"]["id"] for f in g.get("features", [])
                            if (f.get("properties") or {}).get("kind") == "building"]

    @task(4)
    def building_drawer(self):
        cand = [s for s in self.areas if BUILDINGS.get(s)]
        if not cand:
            return self.open_map()
        s = random.choice(cand)
        b = random.choice(BUILDINGS[s])
        self.get(f"/buildings/{s}/{b}", "/buildings/{area}/{id} (drawer)")
        self.get(f"/workorders?area={s}&object_type=building&object_id={b}&page_size=5", "/workorders (drawer)")

    @task(1)
    def scorecard(self):
        self.get("/scorecard", "/scorecard")

    @task(1)
    def briefing(self):
        self.get("/briefing", "/briefing (Today)")


class HeadOffice(OfficeUser):
    weight = 1
    role = "head"


class ZonalOffice(OfficeUser):
    weight = 3
    role = "zonal"


class FieldStaff(Officer):
    weight = 6
    role = "field"

    @task(2)
    def my_day(self):
        self.get("/field/start", "/field/start (My jobs)")

    @task(1)
    def review(self):
        self.get("/review?page_size=50", "/review")


# ------------------------------------------------------------------ the step shape with stop rules
STOP_FILE = os.path.join(OUT, f"STOP_{RUN}")


class Steps(LoadTestShape):
    def __init__(self):
        super().__init__()
        self.i, self.t_step, self.done = 0, None, False
        self.warm = (STEPS[0] / SPAWN) + SETTLE_S
        if os.path.exists(STOP_FILE):
            os.remove(STOP_FILE)

    def finish(self, why, users, partial=False):
        now = time.time()
        st = step_stats(users, self.t_step + (self.warm if now - self.t_step > self.warm + 20 else 0), now)
        st["ramp_s"] = round(self.warm - SETTLE_S)
        st["partial"], st["stopped_because"] = partial, why
        with open(os.path.join(OUT, f"steps_{RUN}.jsonl"), "a") as f:
            f.write(json.dumps(st) + "\n")
        print(f"[step] {json.dumps({k: st[k] for k in ('users', 'rps', 'p50_ms', 'p95_ms', 'error_pct', 'api_cpu_pct', 'stopped_because')})}",
              flush=True)
        return st

    def tick(self):
        if self.done:
            return None
        now = time.time()
        if self.t_step is None:
            self.t_step = now
        users = STEPS[self.i]
        if os.path.exists(STOP_FILE):
            self.done = True
            self.finish("Supabase/DB error in the API log: " + open(STOP_FILE).read()[:200], users, partial=True)
            return None
        recent = [r for r in LOG if r[0] > now - 30]
        if len(recent) > 30 and sum(r[3] for r in recent) / len(recent) > 0.10:
            self.done = True
            self.finish("rolling error rate > 10 %", users, partial=True)
            return None
        if now - self.t_step >= self.warm + MEAS_S:
            st = self.finish(None, users)
            breach = []
            if st["error_pct"] > 2:
                breach.append(f"error {st['error_pct']} % > 2 %")
            if (st["p95_ms"] or 0) > 3000:
                breach.append(f"p95 {st['p95_ms']:.0f} ms > 3 s")
            if breach or self.i + 1 >= len(STEPS):
                with open(os.path.join(OUT, f"steps_{RUN}.jsonl"), "a") as f:
                    f.write(json.dumps({"run": RUN, "end": True, "breaking_step": users if breach else None,
                                        "why": breach}) + "\n")
                self.done = True
                return None
            self.i += 1
            self.t_step = now
            users = STEPS[self.i]
            self.warm = (users - STEPS[self.i - 1]) / SPAWN + SETTLE_S
        return users, SPAWN


@events.quitting.add_listener
def _save(environment, **kw):
    with open(os.path.join(OUT, f"cpu_{RUN}.json"), "w") as f:
        json.dump(CPU, f)
