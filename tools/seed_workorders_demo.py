r"""D71: the demo work orders for Ward 29 (CCMC North), made through the running API as the demo users, so every step is
an ordinary action with its audit row: north.zonal creates the Revenue orders, coimbatore.commissioner (Head office)
the Electrical ones, which go to North zone; north.zonal assigns them to its Field staff of the order's department
(D72: Revenue -> north.field1, Electrical -> north.electrical1), they record the visits (a generated photo that says
"DEMO"), north.zonal moves them on. (The 15 Oct demo set was made before D72 and re-routed by tools/polish1_data.py.) Then the orders are flagged demo = true (NOT is_test). One order's dates are moved 10 days back (created, assigned,
due 3 days ago) so the app can show "Overdue"; the audit log keeps the real time of every step.

    backend\.venv\Scripts\python tools\seed_workorders_demo.py [--api http://127.0.0.1:8001] [--apply]

Refuses against the live project, and when demo work orders already exist. Passwords come from the git-ignored
data/org/demo_users.local.json and are never printed.
"""
import argparse
import io
import json
import os
import sys
from datetime import timedelta

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))   # geo_cascadia (import only)
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402
from app.store import Data  # noqa: E402
from app.workorders import today  # noqa: E402

AREA = "ward29"
FIRST = "w1252504670"          # 8th Street, Ganapathy: not in the register (review item 188, priority 1)


def photo(label):
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (640, 480), (52, 58, 70))
    d = ImageDraw.Draw(im)
    for i, line in enumerate(["DEMO field photo", label, "generated, not taken on site", "GEO-CASCADIA (synthetic demo)"]):
        d.text((40, 60 + i * 44), line, fill=(240, 200, 150) if i == 0 else (230, 232, 236))
    b = io.BytesIO()
    im.save(b, "JPEG", quality=80)
    return b.getvalue()


def login(api, user):
    pw = json.load(open(os.path.join(ROOT, "data", "org", "demo_users.local.json"), encoding="utf-8"))[user]
    pw = pw if isinstance(pw, str) else pw["password"]
    s = requests.Session()
    r = s.post(f"{api}/auth/login", json={"username": user, "password": pw}, timeout=60)
    r.raise_for_status()
    return s


def ok(r):
    if r.status_code >= 300:
        sys.exit(f"API answered {r.status_code}: {r.text[:300]}")
    return r.json()


def pick(b, lighting_rows):
    """the objects of the demo set, the same every time (the first of each kind, in the area's own order)"""
    blds = b["buildings"]
    q = {x["ref_id"]: x["priority"] for x in b["review_queue"] if x["item_type"] == "building"}
    ds = lambda x: set(x.get("discrepancies") or [])
    no_rec = sorted((x for x in blds if x["match_status"] == "no_record" and x["id"] != FIRST),
                    key=lambda x: (q.get(x["id"], 9), x["id"]))
    only = lambda d, without=(): next(x["id"] for x in blds if d in ds(x) and not ds(x) & set(without))
    gaps = sorted(b["streetlight_gaps"], key=lambda g: (-(lighting_rows.get(g["id"]) or {}).get("score", 0), g["id"]))
    lamp = next(x["id"] for x in b["assets"] if x["type"] == "streetlight" and (x.get("register") or {}).get("status") == "unrecorded_asset")
    return [
        # (label, object type, object id, creator, steps)
        ("Revenue · not in the register · Assigned", "building", FIRST, "north.zonal", []),
        ("Revenue · not in the register · Visited (confirmed)", "building", no_rec[0]["id"], "north.zonal", [("visit", "confirmed")]),
        ("Revenue · extra floor · Visited (confirmed)", "building", only("extra_floor"), "north.zonal", [("visit", "confirmed")]),
        ("Revenue · use change · Notice drafted", "building", only("use_change", ("extra_floor",)), "north.zonal",
         [("visit", "confirmed"), ("status", "notice_drafted")]),
        ("Revenue · bigger area · No issue found", "building", only("area_understated", ("extra_floor", "use_change")), "north.zonal",
         [("visit", "not_found"), ("status", "no_issue")]),
        ("Revenue · wrong pin · Assigned, overdue", "building", only("location_shift", ("extra_floor", "use_change", "area_understated")),
         "north.zonal", [("overdue", None)]),
        ("Electrical · dark stretch · Assigned", "dark_stretch", gaps[0]["id"], "coimbatore.commissioner", []),
        ("Electrical · dark stretch · Fixed", "dark_stretch", gaps[1]["id"], "coimbatore.commissioner", [("visit", "confirmed"), ("status", "fixed")]),
        ("Electrical · streetlight not in the register · Closed", "asset", lamp, "coimbatore.commissioner",
         [("visit", "confirmed"), ("status", "fixed"), ("status", "closed")]),
    ]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://127.0.0.1:8001")
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    st = Settings()
    if points_at_live(st.database_url, st.supabase_url):
        sys.exit("refused: backend/.env points at the live project")
    with connect() as c:
        if c.execute("select count(*) from work_orders where demo").fetchone()[0]:
            sys.exit("demo work orders already exist: nothing done")
    D = Data(st)
    from app import lighting
    b, _ = D.read(lambda s: s.bundle(AREA))
    pr, _ = D.read(lambda s: lighting.for_area(s, b))
    plan = pick(b, pr.get("rows") or {})
    for label, t, oid, who, steps in plan:
        print(f"  {label}: {t} {oid} (by {who}; then {', '.join(s for s, _ in steps) or 'nothing'})")
    if not a.apply:
        print("dry run (add --apply to create them through the API)")
        return
    S = {u: login(a.api, u) for u in ("north.zonal", "coimbatore.commissioner", "north.field1", "north.electrical1")}
    staff = {"revenue": "north.field1", "electrical": "north.electrical1"}
    ids = {d: ok(S[u].get(f"{a.api}/auth/me"))["user"]["id"] for d, u in staff.items()}
    made = []
    for label, t, oid, who, steps in plan:
        w = ok(S[who].post(f"{a.api}/workorders", json={"area": AREA, "object_type": t, "object_id": oid}))
        w = ok(S["north.zonal"].post(f"{a.api}/workorders/{w['id']}/assign", json={"user_id": ids[w["department"]]}))
        made.append(w["id"])
        for step, arg in steps:
            if step == "visit":
                ok(S[staff[w["department"]]].post(f"{a.api}/workorders/{w['id']}/visit",
                                          data={"result": arg, "note": "Demo visit (generated)."},
                                          files={"photo": ("demo.jpg", photo(w["number"]), "image/jpeg")}))
            elif step == "status":
                ok(S["north.zonal"].post(f"{a.api}/workorders/{w['id']}/status", json={"to": arg}))
        print(f"  {w['number']}: {label}")
        if ("overdue", None) in steps:
            with connect() as c:                         # dates moved back so "Overdue" can be seen (demo only)
                c.execute("""update work_orders set created_at = created_at - interval '10 days',
                             assigned_at = assigned_at - interval '10 days', due_date = %s where id = %s""",
                          (today() - timedelta(days=3), w["id"]))
                c.execute("update work_order_events set at = at - interval '10 days' where work_order_id = %s", (w["id"],))
    with connect() as c:
        c.execute("update work_orders set demo = true where id = any(%s)", (made,))
        rows = c.execute("""select number, department, status, due_date, field_result, notice_no from work_orders
                            where id = any(%s) order by id""", (made,)).fetchall()
    for r in rows:
        print("  ", r)
    for s in S.values():
        s.post(f"{a.api}/auth/logout")


if __name__ == "__main__":
    main()
