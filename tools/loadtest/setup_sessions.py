"""Sign in each Coimbatore demo account ONCE and save its session cookie (sessions.json, deleted after the test).

Simulated officers share their account's session (a real officer stays signed in for 8 h, so sign-in is not part of the
steady-state load). Every request carries the X-GC-Test-Run marker, so the few sign-in audit rows are labelled as tests.
Run with the PROJECT's backend venv (it needs app.audit / app.settings); nothing in the project is changed.

    "C:\\full project\\projects - Copy\\geo-cascadia-app\\backend\\.venv\\Scripts\\python" setup_sessions.py
"""
import json
import os
import sys
import time

APP = r"C:\full project\projects - Copy\geo-cascadia-app"
sys.path.insert(0, os.path.join(APP, "backend"))
os.chdir(APP)
from app.audit import AddressKey  # noqa: E402
from app.settings import Settings  # noqa: E402
import httpx  # noqa: E402

marker = AddressKey(Settings().data_dir).test_marker()
U = json.load(open(os.path.join(APP, "data", "org", "demo_users.local.json"), encoding="utf-8"))
ROLE = {"Head office": "head", "Zonal office": "zonal", "Field": "field"}
out = {"marker": marker, "users": {}}
for name, u in U.items():
    if u.get("corporation") != "ccmc" or u.get("role") not in ROLE:
        continue
    c = httpx.Client(base_url="http://127.0.0.1:8000", timeout=60, headers={"X-GC-Test-Run": marker})
    t = time.time()
    r = c.post("/auth/login", json={"username": name, "password": u["password"]})
    print(f"{name:24s} {r.status_code} {time.time() - t:.2f}s")
    if r.status_code == 200 and c.cookies.get("gc_session"):
        out["users"][name] = {"role": ROLE[u["role"]], "cookie": c.cookies.get("gc_session")}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sessions.json"), "w"))
print({r: sum(1 for v in out["users"].values() if v["role"] == r) for r in ROLE.values()})
