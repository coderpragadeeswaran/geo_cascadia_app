"""D72 (branch polish1): each corporation sees only itself; the Head office -> zone -> Field chain for work orders with
department matching; page access per role with plain messages; the rename of the Coimbatore Head office demo user; the
Field visit's "Different" details.

Work orders made here are test orders (is_test, removed at the end with their photos); the test job and its area are
removed too, and data/org/zones.json is put back as it was."""
import glob
import io
import json
import os

import pytest

pytestmark = pytest.mark.usefixtures("manual_routing")      # geo-admin: these tests check the chain by hand

from app import audit, storage
from app.settings import ROOT

W29 = "ward29"
HEAD, HEAD_T, HEAD_P = "pytest.head.ccmc", "pytest.head.tcmc", "pytest.head.tpcmc"
ZN, ZS = "pytest.zonal.north", "pytest.zonal.south"
FN, FN2, FE, FS = "pytest.field.north", "pytest.field.north2", "pytest.field.north.elec", "pytest.field.south"
TIRUPPUR_PT = (11.1086, 77.3432)              # on Uthukuli Road, Tiruppur
COIMBATORE_PT = (11.0316, 76.9745)
TIRUPPUR_POLY = {"type": "Polygon", "coordinates": [[[77.3425, 11.1080], [77.3440, 11.1080], [77.3440, 11.1092], [77.3425, 11.1080]]]}
REPLAY = os.path.join(ROOT, "data", "areas", "tiruppur_uthukuli_road")
ZONES_FILE = os.path.join(ROOT, "data", "org", "zones.json")


def as_(online, u):
    return online.as_user(u)


def uid(online, username):
    with online.app.state.data.pool.connection() as c:
        return c.execute("select id from users where username = %s", (username,)).fetchone()[0]


def jpeg():
    from PIL import Image
    b = io.BytesIO()
    Image.new("RGB", (48, 32), (40, 60, 90)).save(b, "JPEG")
    return b.getvalue()


def flush(online):
    assert online.app.state.audit.flush(20)


def mark(online):
    flush(online)
    with online.app.state.data.pool.connection() as c:
        return c.execute("select coalesce(max(id), 0) from audit_events").fetchone()[0]


def rows_since(online, m):
    flush(online)
    with online.app.state.data.pool.connection() as c:
        rows = c.execute(f"select {', '.join(audit.COLS)} from audit_events where id > %s and user_name like 'pytest.%%' "
                         "order by id", (m,)).fetchall()
    return [dict(zip(audit.COLS, r)) for r in rows]


@pytest.fixture(scope="module")
def free(online):
    """Ward 29 objects with no open order; every test order (and its photo) removed afterwards"""
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    with online.app.state.data.pool.connection() as c:
        busy = {(t, i) for t, i in c.execute("select object_type, object_id from work_orders where area_slug = %s "
                                             "and status not in ('closed', 'no_issue')", (W29,)).fetchall()}
    pools = {"building": [x["id"] for x in b["buildings"] if x["match_status"] == "no_record" and ("building", x["id"]) not in busy],
             "dark_stretch": [g["id"] for g in b["streetlight_gaps"] if ("dark_stretch", g["id"]) not in busy]}
    yield pools
    with online.app.state.data.pool.connection() as c:
        photos = [r[0] for r in c.execute("select field_photo from work_orders where is_test and field_photo is not null")]
        c.execute("delete from work_orders where is_test")
    for p in photos:
        storage.delete_object(online.app.state.settings, p)


def new_order(online, free, user=HEAD, kind="building", **kw):
    r = as_(online, user).post("/workorders", json={"area": W29, "object_type": kind, "object_id": free[kind].pop(0), **kw})
    return r


# ------------------------------------------------------------------------------------------------ item 1: isolation
def test_each_head_office_gets_only_its_own_corporation(online):
    org = online.app.state.org
    org.ensure(online.app.state.data.pool)
    for user, corp, city in ((HEAD, "ccmc", "coimbatore"), (HEAD_T, "tcmc", "trichy"), (HEAD_P, "tpcmc", "tiruppur")):
        areas = as_(online, user).get("/areas").json()["areas"]
        assert areas and all(org.corp_of(org.zone_of(a["slug"]) or "") == corp for a in areas if org.zone_of(a["slug"])), user
        assert [c["city"] for c in as_(online, user).get("/mapdata").json()["cities"]] == [city]
    slugs = [a["slug"] for a in as_(online, HEAD).get("/areas").json()["areas"]]
    assert "ward29" in slugs and not {"trichy_bharathidasan_salai", "tiruppur_uthukuli_road", "vadakku_masi_veethi_f17937"} & set(slugs)


def test_frame_head_office_and_zones(online):
    f = as_(online, HEAD).get("/org/frame").json()
    assert f["kind"] == "corporation" and f["city_name"] == "Coimbatore" and f["outside_label"] == "Outside Coimbatore Corporation"
    assert f["box"] == f["city_box"] and len(f["box"]) == 4 and f["box"][0] < 76.97 < f["box"][2]
    t = as_(online, HEAD_P).get("/org/frame").json()
    assert t["city_name"] == "Tiruppur" and t["box"][0] < TIRUPPUR_PT[1] < t["box"][2] and not t["empty"]
    n = as_(online, ZN).get("/org/frame").json()
    w29 = next(a for a in as_(online, HEAD).get("/areas").json()["areas"] if a["slug"] == W29)
    assert n["kind"] == "zone" and n["zone_name"] == "North" and n["areas"] >= 1 and not n["empty"]
    assert n["box"][0] <= w29["bbox"][0] and n["box"][2] >= w29["bbox"][2]          # framed on the zone's areas
    s = as_(online, ZS).get("/org/frame").json()
    # geo-admin: an empty zone is framed on its real outline (no longer "no box")
    assert s["kind"] == "zone" and s["zone_name"] == "South" and s["empty"] is True and s["box"] is not None and s["zone_outline"]
    assert s["city_name"] == "Coimbatore"                                        # still dims outside the corporation
    r = as_(online, FN).get("/org/frame")
    assert r.status_code == 403 and "403" not in r.json()["detail"]


def test_analyse_is_refused_outside_the_corporation(online):
    for path, body in (("/jobs/preview", {"lat": TIRUPPUR_PT[0], "lon": TIRUPPUR_PT[1]}),
                       ("/jobs/plan-estimate", {"lat": TIRUPPUR_PT[0], "lon": TIRUPPUR_PT[1]}),
                       ("/jobs", {"lat": TIRUPPUR_PT[0], "lon": TIRUPPUR_PT[1], "test": True}),
                       ("/jobs", {"polygon": TIRUPPUR_POLY, "name": "pytest d72 outside", "test": True})):
        r = as_(online, HEAD).post(path, json=body)
        assert r.status_code == 403 and r.json()["detail"] == "Not allowed: This street is outside Coimbatore Corporation.", path
    r = as_(online, HEAD_P).post("/jobs/preview", json={"lat": COIMBATORE_PT[0], "lon": COIMBATORE_PT[1]})
    assert r.status_code == 403 and "outside Tiruppur Corporation" in r.json()["detail"]
    # inside: not refused for being outside (the answer is the street picker's)
    assert as_(online, HEAD).post("/jobs/preview", json={"lat": COIMBATORE_PT[0], "lon": COIMBATORE_PT[1]}).status_code != 403


def test_jobs_and_new_areas_belong_to_the_corporation(online):
    tok = online.app.state.settings.worker_token
    if not tok:
        pytest.skip("WORKER_TOKEN not configured")
    W = {"X-Worker-Token": tok}
    zones_before = open(ZONES_FILE, encoding="utf-8").read()
    r = as_(online, HEAD_P).post("/jobs", json={"polygon": TIRUPPUR_POLY, "name": "pytest d72 tag", "test": True})
    assert r.status_code == 201, r.text
    j = r.json()["job"]
    slug = j["input"]["slug"]
    try:
        assert j["input"]["corporation_id"] == "tpcmc" and j["input"]["started_by"] == HEAD_P
        # the other corporations never see it
        assert j["id"] in [x["id"] for x in as_(online, HEAD_P).get("/jobs").json()["jobs"]]
        assert j["id"] not in [x["id"] for x in as_(online, HEAD).get("/jobs").json()["jobs"]]
        assert as_(online, HEAD).get(f"/jobs/{j['id']}").status_code == 404
        assert as_(online, HEAD).post(f"/jobs/{j['id']}/cancel").status_code == 404
        # deliver it: the new area is tagged to Tiruppur's corporation, zone Unassigned
        assert online.post("/worker/next", headers=W, json={"worker_id": "pytest-d72", "device": "cpu", "job": j["id"]}).status_code == 200
        names = [p for p in glob.glob(os.path.join(REPLAY, "*.json"))
                 if os.path.basename(p) not in ("run_report.json", "live_run.json", "worker_run.json")]
        files = [("files", (os.path.basename(p), open(p, "rb").read(), "application/json")) for p in names]
        r = online.post("/worker/result", headers=W, data={"job": j["id"], "worker_id": "pytest-d72"}, files=files)
        assert r.status_code == 200, r.text
        with online.app.state.data.pool.connection() as c:
            assert c.execute("select zone_id from area_zones where area_slug = %s", (slug,)).fetchone()[0] == "tpcmc_unassigned"
        assert slug not in json.load(open(ZONES_FILE, encoding="utf-8"))["areas"]      # a test area: database only, never the file
        assert slug in [a["slug"] for a in as_(online, HEAD_P).get("/areas").json()["areas"]]
        assert slug not in [a["slug"] for a in as_(online, HEAD).get("/areas").json()["areas"]]
    finally:
        with online.app.state.data.pool.connection() as c:
            c.execute("delete from areas where slug = %s", (slug,))
            c.execute("delete from area_zones where area_slug = %s", (slug,))
            c.execute("delete from jobs where id = %s::uuid", (j["id"],))
        import shutil
        shutil.rmtree(os.path.join(ROOT, "data", "areas", slug), ignore_errors=True)
        with open(ZONES_FILE, "w", encoding="utf-8") as f:
            f.write(zones_before)
        online.app.state.org.load(online.app.state.data.pool)
        online.app.state.org.fallback.pop(slug, None)
        online.app.state.data.db.invalidate()


# ------------------------------------------------------------------------------------------------ items 2 + 5: the chain
def test_head_office_sends_to_a_zone_and_the_zone_assigns(online, free):
    fn, fn2, fe = uid(online, FN), uid(online, FN2), uid(online, FE)
    # Head office never names a person
    r = new_order(online, free, assigned_to=fn)
    assert r.status_code == 403 and "zonal office assigns" in r.json()["detail"]
    r = new_order(online, free)
    assert r.status_code == 200, r.text
    w = r.json()
    assert (w["status"], w["status_label"], w["zone_name"], w["assigned_to"]) == ("zone", "With zone office", "North", None)
    assert w["zone_assigned_by"] == "test" and w["question"] == "Is this building here?"
    wid = w["id"]
    assert as_(online, HEAD).post(f"/workorders/{wid}/assign", json={"user_id": fn}).status_code == 403
    # the zone office assigns only its own Field staff of the order's department
    r = as_(online, ZN).post(f"/workorders/{wid}/assign", json={"user_id": fe})
    assert r.status_code == 422 and "works in Engineering – Electrical" in r.json()["detail"] and "Revenue" in r.json()["detail"]
    m = mark(online)
    r = as_(online, ZN).post(f"/workorders/{wid}/assign", json={"user_id": fn})
    assert r.status_code == 200 and r.json()["status"] == "assigned" and r.json()["assigned_by"] == ZN
    # Head office sees who it went to
    assert as_(online, HEAD).get(f"/workorders/{wid}").json()["assigned_to"]["name"] == FN
    # re-assigning is logged (event + audit row)
    r = as_(online, ZN).post(f"/workorders/{wid}/assign", json={"user_id": fn2})
    assert r.status_code == 200 and r.json()["assigned_to"]["id"] == fn2
    rows = rows_since(online, m)
    assert [x["action"] for x in rows] == ["workorder.assign", "workorder.assign"]
    assert audit.sentence(rows[1]).startswith(f"{ZN} re-assigned from {FN} to {FN2}")
    tl = as_(online, HEAD).get(f"/workorders/{wid}").json()["timeline"]
    assert [e["action"] for e in tl] == ["created", "sent_to_zone", "assigned", "assigned"]
    assert tl[-1]["details"]["reassigned_from_id"] == fn
    # Head office re-routes to another zone: the assignee is cleared; North loses it, South gets it
    m = mark(online)
    assert as_(online, HEAD).post(f"/workorders/{wid}/zone", json={"zone_id": "ccmc_unassigned"}).status_code == 422
    assert as_(online, HEAD_T).post(f"/workorders/{wid}/zone", json={"zone_id": "ccmc_south"}).status_code == 403
    assert as_(online, ZN).post(f"/workorders/{wid}/zone", json={"zone_id": "ccmc_south"}).status_code == 403
    r = as_(online, HEAD).post(f"/workorders/{wid}/zone", json={"zone_id": "ccmc_south"})
    assert r.status_code == 200 and (r.json()["status"], r.json()["zone_name"], r.json()["assigned_to"]) == ("zone", "South", None)
    ok = [x for x in rows_since(online, m) if x["result"] == "ok"]
    assert [x["action"] for x in ok] == ["workorder.route"] and "sent to South zone (was North zone)" in audit.sentence(ok[0])
    assert as_(online, ZN).get(f"/workorders/{wid}").status_code == 403
    assert as_(online, ZS).get(f"/workorders/{wid}").status_code == 200
    assert as_(online, ZS).post(f"/workorders/{wid}/assign", json={"user_id": fn}).status_code == 403   # a North user
    assert as_(online, ZS).post(f"/workorders/{wid}/assign", json={"user_id": uid(online, FS)}).status_code == 200


def test_department_match_for_dark_stretches_and_lists(online, free):
    fn, fe = uid(online, FN), uid(online, FE)
    r = new_order(online, free, kind="dark_stretch")
    assert r.status_code == 200 and r.json()["department"] == "electrical" and r.json()["status"] == "zone"
    wid = r.json()["id"]
    r = as_(online, ZN).post(f"/workorders/{wid}/assign", json={"user_id": fn})
    assert r.status_code == 422 and "works in Revenue" in r.json()["detail"]
    assert as_(online, ZN).post(f"/workorders/{wid}/assign", json={"user_id": fe}).json()["assigned_to"]["id"] == fe
    # "Assign to" offers only the department's staff
    us = as_(online, ZN).get("/org/assignees", params={"zone": "ccmc_north", "department": "electrical"}).json()["users"]
    assert us and {u["department"] for u in us} == {"electrical"} and fe in [u["id"] for u in us] and fn not in [u["id"] for u in us]
    assert as_(online, ZS).get("/org/assignees", params={"zone": "ccmc_north"}).status_code == 403
    # bulk "assign all to" a person of another department is refused
    items = [{"object_type": "dark_stretch", "object_id": free["dark_stretch"][0]}]
    r = as_(online, ZN).post("/workorders/bulk", json={"area": W29, "items": items, "assigned_to": fn, "preview": True})
    assert r.status_code == 422 and "works in Revenue" in r.json()["detail"]
    r = as_(online, HEAD).post("/workorders/bulk", json={"area": W29, "items": items, "assigned_to": fe, "preview": True})
    assert r.status_code == 403                                                # Head office: zones only


# ------------------------------------------------------------------------------------------------ item 6: the visit
def test_field_submit_validation(online, free):
    w = new_order(online, free).json()
    assert as_(online, ZN).post(f"/workorders/{w['id']}/assign", json={"user_id": uid(online, FN)}).status_code == 200
    photo = lambda: {"photo": ("v.jpg", jpeg(), "image/jpeg")}
    post = lambda data, files=True: as_(online, FN).post(f"/workorders/{w['id']}/visit", data=data, files=photo() if files else None)
    for data, words in (({"result": "different"}, "Say what is different"),
                        ({"result": "different", "details": "{}"}, "Say what is different"),
                        ({"result": "different", "details": "not json"}, "Say what is different"),
                        ({"result": "different", "details": '{"floors": 0}'}, "Say what is different"),
                        ({"result": "different", "details": '{"floors": 99}'}, "between 1 and 60"),
                        ({"result": "different", "details": '{"shop_to_house": true, "house_to_shop": true}'}, "Choose one"),
                        ({"result": "different", "details": '{"other": "  "}'}, "short note"),
                        ({"result": "maybe"}, "Choose an answer")):
        r = post(data)
        assert r.status_code == 422 and words in r.json()["detail"], (data, r.text)
    r = post({"result": "different", "details": '{"floors": 3}'}, files=False)
    assert r.status_code == 422 and "photo is required" in r.json()["detail"]
    assert as_(online, HEAD).get(f"/workorders/{w['id']}").json()["status"] == "assigned"      # nothing recorded
    m = mark(online)
    r = post({"result": "different", "note": "private words", "details": '{"floors": 3, "house_to_shop": true, "other": "new gate"}'})
    assert r.status_code == 200, r.text
    v = r.json()
    assert v["status"] == "visited" and v["field_details"] == {"floors": 3, "house_to_shop": True, "other": "new gate"}
    assert v["field_details_text"] == "3 floors seen; now a shop (was a house); other: new gate"
    row = [x for x in rows_since(online, m) if x["action"] == "workorder.visit"][0]
    assert row["details"]["different"] == ["floors", "house_to_shop", "other"] and "private words" not in json.dumps(row["details"])
    # "Not there" needs only the photo
    w2 = new_order(online, free).json()
    as_(online, ZN).post(f"/workorders/{w2['id']}/assign", json={"user_id": uid(online, FN)})
    r = as_(online, FN).post(f"/workorders/{w2['id']}/visit", data={"result": "not_found"}, files=photo())
    assert r.status_code == 200 and r.json()["field_details"] is None


# ------------------------------------------------------------------------------------------------ item 3: pages per role
def test_page_access_per_role_with_plain_messages(online):
    want = {  # what the app shows (/auth/me can): Head all, Zonal Explore / Review / Orders / Audit, Field its own app
        HEAD: {"explore": True, "review": True, "workorders": True, "hood": True, "trust": True, "jobs": True, "settings": True, "audit": True},
        # geo-admin: a zonal office opens Settings for its own Field staff (wards, department)
        ZN: {"explore": True, "review": True, "workorders": True, "hood": False, "trust": False, "jobs": False, "settings": True, "audit": True},
        FN: {"explore": False, "hood": False, "trust": False, "jobs": False, "settings": False, "audit": False, "field_list": True},
    }
    for u, exp in want.items():
        can = as_(online, u).get("/auth/me").json()["can"]
        assert {k: bool(can.get(k)) for k in exp} == exp, u
    for path, msg in ((f"/areas/{W29}/hood", "Under the Hood is for Head office."), ("/trust", "Trust is for Head office."),
                      ("/trust/register", "Trust is for Head office."), ("/jobs", "Only Head office can see and start analyses (Jobs)."),
                      ("/org", "Only Head office can change settings.")):
        r = as_(online, ZN).get(path)
        assert r.status_code == 403 and r.json()["detail"] == f"Not allowed: {msg}", path
    assert as_(online, HEAD).get(f"/areas/{W29}/hood").status_code == 200 and as_(online, HEAD).get("/trust").status_code == 200
    me = as_(online, FE).get("/auth/me").json()["user"]
    assert me["department"] == "electrical" and me["department_name"] == "Engineering – Electrical"
    assert as_(online, HEAD).get("/auth/me").json()["user"]["city_name"] == "Coimbatore"


def test_settings_department(online):
    head = as_(online, HEAD)
    body = {"username": "pytest.d72.new", "name": "pytest.d72.new", "role": "field", "zone_id": "ccmc_north", "password": "Strong#Pass2026"}   # geo-admin: the rule
    with online.app.state.data.pool.connection() as c:
        c.execute("delete from users where username = 'pytest.d72.new'")
    r = head.post("/org/users", json=body)
    assert r.status_code == 422 and "needs a department" in r.json()["detail"]
    r = head.post("/org/users", json={**body, "department": "town_planning", "title": "Building Inspector"})
    assert r.status_code == 201, r.text
    nid = r.json()["id"]
    users = head.get("/org/users").json()
    me = next(x for x in users["users"] if x["id"] == nid)
    assert me["department"] == "town_planning" and me["department_name"] == "Town Planning"
    assert users["field_titles"]["town_planning"][0] == "Building Inspector"
    assert head.patch(f"/org/users/{nid}", json={"department": "electrical"}).status_code == 200
    assert next(x for x in head.get("/org/users").json()["users"] if x["id"] == nid)["department"] == "electrical"
    assert head.patch(f"/org/users/{uid(online, ZN)}", json={"department": "electrical"}).status_code == 422
    assert head.patch(f"/org/users/{nid}", json={"active": False}).status_code == 200


# ------------------------------------------------------------------------------------------------ item 9: the rename
def test_coimbatore_head_office_renamed(online):
    with online.app.state.data.pool.connection() as c:
        users = dict(c.execute("select username, name from users").fetchall())
        old_rows = c.execute("select count(*) from audit_events where user_name = 'commissioner'").fetchone()[0]
        note = c.execute("select details from audit_events where action = 'system.note' and details->>'new_username' = "
                         "'coimbatore.commissioner'").fetchall()
        v = audit.verify(c)
    assert users.get("coimbatore.commissioner") == "Coimbatore Commissioner (demo)" and "commissioner" not in users
    assert old_rows > 0 and len(note) == 1 and note[0][0]["old_username"] == "commissioner"   # old rows keep the old name
    assert v["intact"]
    import importlib.util
    spec = importlib.util.spec_from_file_location("seed_org", os.path.join(ROOT, "tools", "seed_org.py"))
    src = open(spec.origin, encoding="utf-8").read()
    assert '("coimbatore.commissioner", "Coimbatore Commissioner (demo)"' in src and '("commissioner",' not in src
    assert "coimbatore.commissioner" in open(os.path.join(ROOT, "tools", "regression.py"), encoding="utf-8").read()
    h = as_(online, HEAD).get("/audit", params={"action": "system.note"}).json()
    assert any("renamed the demo user commissioner to coimbatore.commissioner" in r["what"] for r in h["rows"])
