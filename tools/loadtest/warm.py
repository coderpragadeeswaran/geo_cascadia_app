"""Warm the API's DB pool before a run: a few rounds of N parallel reads, then wait until /health says online.
    .venv\\Scripts\\python warm.py <parallel>"""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(HERE, "sessions.json")))
B = "http://127.0.0.1:8000"
n = int(sys.argv[1]) if len(sys.argv) > 1 else 4
cookies = [v["cookie"] for v in S["users"].values()]
H = lambda i: {"Cookie": f"gc_session={cookies[i % len(cookies)]}", "X-GC-Test-Run": S["marker"]}


def one(i):
    t = time.time()
    try:
        r = requests.get(B + "/notifications?limit=40", headers=H(i), timeout=40)
        off = r.status_code != 200 or r.json().get("offline")
    except Exception:
        off = True
    return round(time.time() - t, 2), off


for rnd in range(6):
    with ThreadPoolExecutor(n) as ex:
        res = list(ex.map(one, range(n)))
    print("round", rnd, res, flush=True)
    if any(o for _, o in res):
        time.sleep(32)          # the API serves its offline copy for 30 s after a DB failure
    elif rnd >= 2:
        break
for _ in range(20):
    h = requests.get(B + "/health", timeout=30).json()
    if not h.get("offline"):
        print("health online", flush=True)
        break
    time.sleep(5)
