"""D74 (branch landing): the landing page's public numbers, "Try the demo" (read only), the first-sign-in password change
after a Head office reset, Zonal "Request analysis", the ward border rule, zones in Settings.

Every request goes through the API test client (rows it writes are test rows); requests and work orders made here are
removed at the end; a user made here is switched off at the end (like every pytest.* user)."""
import time

import pytest

from app import auth, autoroute, placement, report

W29 = "ward29"
HEAD, ZN, ZS, FN = "pytest.head.ccmc", "pytest.zonal.north", "pytest.zonal.south", "pytest.field.north"
HEAD_T = "pytest.head.tcmc"
IN_NORTH = (11.032297, 76.979093)          # Ganapathy - Avarampalayam Road, Ward 29 (North zone)
OUT_OF_ZONE = (11.0168, 76.9558)           # Coimbatore, not North zone
OUT_OF_CITY = (11.10, 77.35)               # east of the corporation


def as_(online, u):
    return online.as_user(u)


def db(online):
    return online.app.state.data.pool.connection()


def audit_rows(online, since, where="true", args=()):
    online.app.state.audit.flush(20)
    time.sleep(0.3)
    online.app.state.audit.flush(20)
    with db(online) as c:
        return c.execute(f"select user_name, action, result, details from audit_events where id > %s and {where} order by id",
                         (since, *args)).fetchall()


def last_audit_id(online):
    online.app.state.audit.flush(20)
    with db(online) as c:
        return c.execute("select coalesce(max(id), 0) from audit_events").fetchone()[0]


@pytest.fixture(scope="module")
def cleanup(online):
    yield
    with db(online) as c:
        c.execute("delete from analysis_requests where is_test")
        c.execute("delete from work_orders where is_test")
        c.execute("delete from zones where name like 'Pytest%%'")


def demo_session(online, role):
    r = online.anonymous().post("/auth/demo", json={"role": role})
    assert r.status_code == 200, r.text
    tok = r.cookies.get("gc_session")
    assert tok
    return tok, {"Cookie": f"gc_session={tok}"}


# ------------------------------------------------------------------------------------------------ 1. landing page
def test_showcase_is_public_and_equals_the_key_numbers(online):
    r = online.anonymous().get("/public/showcase")
    assert r.status_code == 200, r.text
    d = r.json()
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    k = report.kpis(b)
    nums = {n["key"]: n["value"] for n in d["numbers"]}
    assert nums == {key: k[key] for key in nums}
    # the six key numbers of the brief (the review count follows the review items' current status)
    assert [nums[x] for x in ("buildings_analysed", "unmatched_properties", "buildings_with_discrepancy",
                              "streetlight_gaps", "use_not_classified")] == [373, 22, 54, 11, 168]
    assert d["area"] == "Ward 29, Coimbatore"
    dr = d["drawing"]
    assert len(dr["buildings"]) == 373 and len(dr["dark"]) == 11 and dr["outline"] and dr["streets"]
    text = r.text.lower()
    assert "owner" not in text and "property_id" not in text and "pano" not in text   # no register field, no photo


# ------------------------------------------------------------------------------------------------ 2. demo
@pytest.mark.parametrize("role, user", [("head", "coimbatore.commissioner"), ("zonal", "north.zonal"), ("field", "north.field1")])
def test_demo_session_is_read_only_and_logged_once(online, role, user):
    since = last_audit_id(online)
    tok, h = demo_session(online, role)
    raw = online.anonymous()
    me = raw.get("/auth/me", headers=h).json()
    assert me["demo"] is True and me["user"]["demo"] is True and me["user"]["username"] == user
    # reads work as for the real account
    assert raw.get("/workorders", headers=h).status_code == 200
    # every change is refused with the friendly sentence (no status words in it)
    writes = [("post", "/workorders", {"area": W29, "object_type": "building", "object_id": "w1"}),
              ("post", "/requests", {"lat": IN_NORTH[0], "lon": IN_NORTH[1]}),
              ("patch", "/org/users/1", {"active": False}), ("post", "/auth/password", {"current": "x", "new": "y"}),
              ("post", "/jobs/preview", {"lat": IN_NORTH[0], "lon": IN_NORTH[1]}), ("patch", "/review/1", {"action": "approve"}),
              ("post", "/workorders/1/visit", None), ("post", "/org/zones", {"name": "Pytest demo"})]
    for m, path, body in writes:
        r = getattr(raw, m)(path, headers=h, **({"json": body} if body is not None else {}))
        assert r.status_code == 403 and r.json()["detail"] == auth.DEMO_MESSAGE, (path, r.status_code, r.text)
        assert "403" not in r.json()["detail"]
    # a bulk preview is a read; creating is refused
    if role != "field":
        assert raw.post("/workorders/bulk", headers=h, json={"area": W29, "items": [], "preview": True}).status_code == 200
        r = raw.post("/workorders/bulk", headers=h, json={"area": W29, "items": [], "preview": False})
        assert r.status_code == 403 and r.json()["detail"] == auth.DEMO_MESSAGE
    # no Street View metadata is asked for in a demo session
    assert raw.get("/photos/abc", headers=h).json() == {"pano_id": "abc", "served": None, "current": None, "date": None, "demo": True}
    raw.post("/auth/logout", headers=h)
    rows = audit_rows(online, since, "user_name = %s", (user,))
    assert [r[1] for r in rows] == ["auth.demo"], rows               # one row, nothing else (no refused rows, no sign-out)
    assert rows[0][2] == "ok" and rows[0][3]["view"]


def test_demo_refuses_unknown_role_and_flagged_accounts(online):
    assert online.anonymous().post("/auth/demo", json={"role": "boss"}).status_code == 422
    # a demo account is never flagged by a Head office reset (the demo signs in as it)
    with db(online) as c:
        uid, h0 = c.execute("select id, password_hash from users where username = 'north.zonal'").fetchone()
    try:
        r = as_(online, HEAD).patch(f"/org/users/{uid}", json={"password": "Pytest-Demo-Reset-1"})
        assert r.status_code == 200 and r.json()["must_change_password"] is False
        with db(online) as c:
            assert c.execute("select must_change_password from users where id = %s", (uid,)).fetchone()[0] is False
    finally:
        with db(online) as c:                              # its password exactly as before (the demo users' file)
            c.execute("update users set password_hash = %s where id = %s", (h0, uid))
    us = as_(online, HEAD).get("/org/users").json()["users"]
    assert {u["username"] for u in us if u["demo_account"]} >= {"coimbatore.commissioner", "north.zonal", "north.field1"}


# ------------------------------------------------------------------------------------------------ 3. password change
def test_head_office_reset_sets_the_change_flag_and_the_user_must_change_first(online, cleanup):
    name = "pytest.d74.reset"
    with db(online) as c:
        c.execute("delete from sessions where user_id in (select id from users where username = %s)", (name,))
    r = as_(online, HEAD).post("/org/users", json={"username": name, "name": name, "role": "field", "zone_id": "ccmc_north",
                                                   "department": "revenue", "password": "First-Pass-123"})
    assert r.status_code in (201, 409), r.text
    with db(online) as c:
        uid = c.execute("select id from users where username = %s", (name,)).fetchone()[0]
        c.execute("update users set active = true, must_change_password = false where id = %s", (uid,))
    r = as_(online, HEAD).patch(f"/org/users/{uid}", json={"password": "Temp-Reset-456"})
    assert r.status_code == 200 and r.json()["must_change_password"] is True
    raw = online.anonymous()
    lr = raw.post("/auth/login", json={"username": name, "password": "Temp-Reset-456"})
    assert lr.status_code == 200 and lr.json()["user"]["change_required"] is True
    h = {"Cookie": f"gc_session={lr.cookies.get('gc_session')}"}
    r = raw.get("/workorders", headers=h)
    assert r.status_code == 403 and "Choose a new password first" in r.json()["detail"]
    assert raw.post("/auth/password", headers=h, json={"current": "Temp-Reset-456", "new": "weak"}).status_code == 422
    r = raw.post("/auth/password", headers=h, json={"current": "Temp-Reset-456", "new": "Own-Choice-789!"})
    assert r.status_code == 200, r.text
    assert raw.get("/auth/me", headers=h).json()["user"]["change_required"] is False
    assert raw.get("/workorders", headers=h).status_code == 200
    with db(online) as c:
        h_ = c.execute("select password_hash from users where id = %s", (uid,)).fetchone()[0]
    assert h_.startswith("$2b$12$")                                  # bcrypt, cost 12


# ------------------------------------------------------------------------------------------------ 4. requests
def test_request_check_and_refusals(online):
    zn = as_(online, ZN)
    ok = zn.get("/requests/check", params={"lat": IN_NORTH[0], "lon": IN_NORTH[1]}).json()
    assert ok["ok"] and ok["street"] == "Ganapathy - Avarampalayam Road" and ok["ward_name"] == "Ward 29" and ok["zone_name"] == "North"
    nz = zn.get("/requests/check", params={"lat": OUT_OF_ZONE[0], "lon": OUT_OF_ZONE[1]}).json()
    assert not nz["ok"] and nz["message"].startswith("This street is outside North zone.")
    nc = zn.get("/requests/check", params={"lat": OUT_OF_CITY[0], "lon": OUT_OF_CITY[1]}).json()
    assert nc == {"offline": False, "ok": False, "message": "This street is outside Coimbatore Corporation."}
    r = zn.post("/requests", json={"lat": OUT_OF_ZONE[0], "lon": OUT_OF_ZONE[1], "note": "x"})
    assert r.status_code == 422 and r.json()["detail"].startswith("This street is outside North zone.")
    r = zn.post("/requests", json={"lat": OUT_OF_CITY[0], "lon": OUT_OF_CITY[1]})
    assert r.status_code == 422 and r.json()["detail"] == "This street is outside Coimbatore Corporation."
    # roles: only a zonal office asks; Head office decides; Field sees nothing
    assert as_(online, HEAD).post("/requests", json={"lat": IN_NORTH[0], "lon": IN_NORTH[1]}).status_code == 403
    assert as_(online, FN).get("/requests").status_code == 403


def test_request_flow_requested_approved_done_and_logged(online, cleanup):
    since = last_audit_id(online)
    zn, head = as_(online, ZN), as_(online, HEAD)
    r = zn.post("/requests", json={"lat": IN_NORTH[0], "lon": IN_NORTH[1], "note": "  new   shops here "})
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["status"] == "requested" and q["street"] == "Ganapathy - Avarampalayam Road" and q["ward_name"] == "Ward 29"
    assert q["note"] == "new shops here" and q["requested_by"] == ZN and q["number"] == f"AR-{q['id']:04d}"
    lst = head.get("/requests").json()
    assert any(x["id"] == q["id"] for x in lst["rows"]) and lst["waiting"] >= 1
    # another zone and another corporation don't see it, and can't decide it
    assert not any(x["id"] == q["id"] for x in as_(online, ZS).get("/requests").json()["rows"])
    assert not any(x["id"] == q["id"] for x in as_(online, HEAD_T).get("/requests").json()["rows"])
    assert as_(online, HEAD_T).post(f"/requests/{q['id']}/decide", json={"decision": "approve"}).status_code == 403
    assert zn.post(f"/requests/{q['id']}/decide", json={"decision": "approve"}).status_code == 403
    assert head.post(f"/requests/{q['id']}/done").status_code == 409            # not approved yet
    with db(online) as c:
        jobs_before = c.execute("select count(*) from jobs").fetchone()[0]
    a = head.post(f"/requests/{q['id']}/decide", json={"decision": "approve", "note": "ok"}).json()
    assert a["status"] == "approved" and a["decided_by"] == "test" and a["decision_note"] == "ok"
    with db(online) as c:                                                        # approving starts nothing
        assert c.execute("select count(*) from jobs").fetchone()[0] == jobs_before
    assert head.post(f"/requests/{q['id']}/decide", json={"decision": "decline"}).status_code == 409
    d = head.post(f"/requests/{q['id']}/done").json()
    assert d["status"] == "done" and d["done_by"] == "test"
    acts = [(r[1], r[2]) for r in audit_rows(online, since, "action like 'request.%%'")]
    assert ("request.create", "ok") in acts and ("request.decide", "ok") in acts and ("request.done", "ok") in acts
    assert ("request.create", "failed") not in acts


# ------------------------------------------------------------------------------------------------ 5. border rule
def test_border_distance_is_one_constant(online):
    import inspect
    import re
    from app import orgapi, workorders
    assert placement.BORDER_M == 15.0
    for mod in (autoroute, orgapi, workorders):                 # no second copy of the distance ("15 minutes" is fine)
        assert not re.search(r"\b15(\.0)?\s?m\b", inspect.getsource(mod)), mod.__name__


def test_border_and_approximate_findings_are_flagged(online):
    with db(online) as c:
        # WO-N-0011's pole on Sathy Main Road (Ward 30) is on the Ward 29 / Ward 30 border
        w = autoroute.finding_ward(c, W29, "asset", "asset-0165")
        assert w[2] == 30 and w[4]["kind"] == "border" and w[4]["wards"] == ["ccmc_w029", "ccmc_w030"]
        assert w[4]["text"] == "On the Ward 29 / Ward 30 border — confirm ward"
        biz = c.execute("select object_id from placements where area_slug = %s and object_type = 'business' limit 1", (W29,)).fetchone()[0]
        assert autoroute.finding_ward(c, W29, "business", biz)[4]["kind"] == "approximate"
        inner = c.execute("""select object_id from placements where area_slug = %s and object_type = 'building'
                             and border_ward_id is null limit 1""", (W29,)).fetchone()[0]
        assert autoroute.finding_ward(c, W29, "building", inner)[4] is None
        # the counts did not change: every finding keeps its placed ward
        n = dict(c.execute("""select w.number, count(*) from placements p join wards w on w.id = p.ward_id
                              where p.area_slug = %s and p.object_type = 'building' group by 1""", (W29,)).fetchall())
        assert n == {29: 373}
    wc = as_(online, HEAD).get(f"/areas/{W29}/wards").json()
    assert wc["confirm_ward"]["border"] == 58 and wc["confirm_ward"]["approximate"] == 23
    assert wc["objects"]["asset:asset-0165"]["confirm"] == "On the Ward 29 / Ward 30 border — confirm ward"


def test_border_work_order_waits_and_the_officer_picks_the_ward(online, cleanup, manual_routing):
    since = last_audit_id(online)
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    with db(online) as c:
        busy = {i for i, in c.execute("select object_id from work_orders where area_slug = %s and status not in ('closed', 'no_issue')", (W29,))}
        border = [i for i, in c.execute("""select object_id from placements where area_slug = %s and object_type = 'building'
                                          and border_ward_id is not null order by object_id""", (W29,))]
    cand = [x["id"] for x in b["buildings"] if x["id"] in border and x["id"] not in busy and x["match_status"] in ("no_record", "discrepancy")]
    assert cand, "no free border building with a finding"
    zn = as_(online, ZN)
    w = zn.post("/workorders", json={"area": W29, "object_type": "building", "object_id": cand[0]}).json()
    assert w["status"] == "zone" and w["assigned_to"] is None and w["route_rule"] == "needs a person: confirm ward"
    assert w["confirm_ward"]["kind"] == "border" and "confirm ward" in w["needs_person"] and len(w["confirm_ward"]["wards"]) == 2
    d = zn.get(f"/workorders/{w['id']}").json()
    assert "confirm_ward" in d["next"]
    assert as_(online, FN).post(f"/workorders/{w['id']}/ward", json={"ward_id": "ccmc_w029"}).status_code == 403
    assert zn.post(f"/workorders/{w['id']}/ward", json={"ward_id": "ccmc_w076"}).status_code == 422   # not offered, other zone
    pick = w["confirm_ward"]["wards"][0]["id"]
    r = zn.post(f"/workorders/{w['id']}/ward", json={"ward_id": pick}).json()
    assert r["ward_id"] == pick and r["ward_confirmed_by"] == ZN and r["confirm_ward"] is None
    assert zn.post(f"/workorders/{w['id']}/ward", json={"ward_id": pick}).status_code == 409          # once only
    d = zn.get(f"/workorders/{w['id']}").json()
    assert any(e["action"] == "ward_confirmed" for e in d["timeline"])
    rows = audit_rows(online, since, "action = 'workorder.ward'")
    ok = [r for r in rows if r[2] == "ok"]
    assert len(ok) == 1 and ok[0][0] == ZN and ok[0][3]["ward"].startswith("Ward ") and ok[0][3]["offered"]
    assert [r[2] for r in rows].count("denied") == 1 and [r[2] for r in rows].count("failed") >= 2   # Field; other zone, twice


# ------------------------------------------------------------------------------------------------ 6. zones
def test_head_office_adds_and_renames_zones(online, cleanup):
    head = as_(online, HEAD)
    r = head.post("/org/zones", json={"name": "Pytest East zone"})
    assert r.status_code == 201, r.text
    z = r.json()
    assert z["name"] == "Pytest East" and z["id"].startswith("ccmc_")
    assert head.post("/org/zones", json={"name": "pytest east"}).status_code == 409
    assert head.patch(f"/org/zones/{z['id']}", json={"name": "Pytest West-2"}).json()["name"] == "Pytest West-2"
    assert any(x["id"] == z["id"] and x["name"] == "Pytest West-2" for x in head.get("/org").json()["zones"])
    r = head.patch("/org/zones/ccmc_unassigned", json={"name": "Pytest Other"})
    assert r.status_code == 422 and "Unassigned" in r.json()["detail"]
    assert head.post("/org/zones", json={"name": "Unassigned"}).status_code == 422
    assert as_(online, ZN).post("/org/zones", json={"name": "Pytest Z"}).status_code == 403
    assert as_(online, HEAD_T).patch(f"/org/zones/{z['id']}", json={"name": "Pytest X"}).status_code == 404
    with db(online) as c:
        c.execute("delete from zones where id = %s", (z["id"],))
    online.app.state.org.load(online.app.state.data.pool)
