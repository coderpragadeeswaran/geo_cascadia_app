"""D69: sign-in and roles (Head office / Zonal office / Field) enforced ON THE API.

Ward 29 is in CCMC North. pytest users (conftest.TEST_USERS): pytest.head.ccmc, pytest.zonal.north / .south,
pytest.field.north / .north2 / .south, and a Tiruppur zonal + field pair for decisions on the review test area."""
import json
import os

import pytest

from app import auth
from app.settings import ROOT

W29 = "ward29"
B_IN_W29 = "w1252504337"


def as_(online, u):
    return online.as_user(u)


# ------------------------------------------------------------------------------------------------ the policy table
def test_every_route_has_a_rule(online):
    from fastapi.routing import APIRoute
    missing = [(m, r.path) for r in online.app.routes if isinstance(r, APIRoute) for m in r.methods
               if m not in ("HEAD", "OPTIONS") and (m, r.path) not in auth.POLICY]
    assert missing == []
    worker = [(m, r.path) for r in online.app.routes if isinstance(r, APIRoute) for m in r.methods
              if r.path.startswith("/worker/") and r.path != "/worker/status"]
    assert all(auth.POLICY[k].worker for k in worker)          # the worker keeps its own token, unchanged


# (method, path, json body) -> expected status for head (CCMC), zonal (North), zonal (South), field (North), signed out
MATRIX = [
    ("GET", "/areas/ward29", None, (200, 200, 403, 403, 401)),
    ("GET", "/areas/ward29/geojson?layers=buildings", None, (200, 200, 403, 403, 401)),
    ("GET", "/areas/ward29/hood", None, (200, 403, 403, 403, 401)),          # D72: Under the Hood is Head office only
    ("GET", "/areas/ward29/report.xlsx", None, (200, 200, 403, 403, 401)),
    ("GET", f"/buildings/ward29/{B_IN_W29}", None, (200, 200, 403, 403, 401)),
    ("POST", "/query", {"area": "ward29", "text": "Show possible dark stretches"}, (200, 200, 403, 403, 401)),
    ("GET", "/review?area=ward29", None, (200, 200, 403, 200, 401)),      # Field: only its own items (none here)
    ("GET", "/trust", None, (200, 403, 403, 403, 401)),                      # D72: Trust is Head office only
    ("GET", "/model-card", None, (200, 200, 200, 403, 401)),
    ("GET", "/jobs", None, (200, 403, 403, 403, 401)),
    ("POST", "/jobs/preview", {"lat": 11.0316, "lon": 76.9745}, (None, 403, 403, 403, 401)),  # Head: allowed in its city (D72)
    ("GET", "/worker/status", None, (200, 403, 403, 403, 401)),
    ("GET", "/org", None, (200, 403, 403, 403, 401)),
    ("GET", "/org/users", None, (200, 200, 200, 403, 401)),            # geo-admin: a zonal office: its own Field staff
    ("GET", "/org/assignees?area=ward29", None, (200, 200, 403, 403, 401)),
    ("GET", "/areas/trichy_bharathidasan_salai", None, (403, 403, 403, 403, 401)),   # another corporation
    ("GET", "/areas/sanganur_road_086d14", None, (200, 403, 403, 403, 401)),          # CCMC, zone Unassigned
    ("GET", "/config/public", None, (200, 200, 200, 200, 200)),
    ("GET", "/auth/me", None, (200, 200, 200, 200, 200)),
]
WHO = ("pytest.head.ccmc", "pytest.zonal.north", "pytest.zonal.south", "pytest.field.north", "")


@pytest.mark.parametrize("method,path,body,expect", MATRIX, ids=[f"{m} {p}" for m, p, _, _ in MATRIX])
def test_role_by_endpoint(online, method, path, body, expect):
    for who, want in zip(WHO, expect):
        c = as_(online, who) if who else online.anonymous()
        r = c.request(method, path, json=body)
        if want is None:
            assert r.status_code not in (401, 403), (who, path, r.text)
            continue
        assert r.status_code == want, (who or "signed out", method, path, r.status_code, r.text[:200])
        if want == 403:
            assert r.json()["detail"].startswith("Not allowed: "), r.text        # a plain message
        if want == 401:
            assert r.json()["detail"] == "Sign in to use the app."


def test_area_lists_by_zone(online):
    head = {a["slug"] for a in as_(online, "pytest.head.ccmc").get("/areas").json()["areas"]}
    north = {a["slug"] for a in as_(online, "pytest.zonal.north").get("/areas").json()["areas"]}
    south = {a["slug"] for a in as_(online, "pytest.zonal.south").get("/areas").json()["areas"]}
    assert W29 in head and "sanganur_road_086d14" in head and "trichy_bharathidasan_salai" not in head
    assert W29 in north and "sanganur_road_086d14" not in north
    assert W29 not in south                                                   # the other zone can't see Ward 29
    rows = as_(online, "pytest.zonal.south").get("/review?page_size=500").json()["rows"]
    assert all(r["area"] != W29 for r in rows)
    assert as_(online, "pytest.zonal.south").get(f"/areas/{W29}/evidence/building/{B_IN_W29}").status_code == 403


def test_field_sees_only_assigned_items_and_no_owner_names(online):
    zonal, field, field2 = (as_(online, u) for u in ("pytest.zonal.north", "pytest.field.north", "pytest.field.north2"))
    rows = zonal.get(f"/review?area={W29}&page_size=500").json()["rows"]
    item = next(r for r in rows if r["item_type"] == "building" and r["id"] and not r.get("assigned_to"))
    other = next(r for r in rows if r["item_type"] == "building" and r["id"] and r["ref_id"] != item["ref_id"])
    me = field.get("/auth/me").json()["user"]
    try:
        a = zonal.post(f"/review/{item['id']}/assign", json={"user_id": me["id"]})
        assert a.status_code == 200 and a.json()["assigned_to"]["id"] == me["id"]
        mine = field.get("/review?page_size=500").json()["rows"]
        assert [r["id"] for r in mine] == [item["id"]]
        assert field2.get("/review?page_size=500").json()["rows"] == []        # another Field user: nothing
        assert [a["slug"] for a in field.get("/areas").json()["areas"]] == [W29]
        assert set(field.get("/areas").json()["areas"][0]) == {"slug", "name"}  # names only
        assert field.get(f"/buildings/{W29}/{item['ref_id']}").status_code == 200
        assert field.get(f"/areas/{W29}/evidence/building/{item['ref_id']}").status_code == 200
        assert field.get(f"/buildings/{W29}/{other['ref_id']}").status_code == 403
        assert field.get(f"/review/{other['id']}").status_code == 403
        assert field.get(f"/review/{item['id']}").status_code == 200
        for path in (f"/areas/{W29}", f"/areas/{W29}/hood", "/trust", "/jobs", f"/areas/{W29}/report.pdf"):
            assert field.get(path).status_code == 403, path
        # the synthetic register's owner names never reach a Field user
        for path in ("/review?page_size=500", f"/buildings/{W29}/{item['ref_id']}", f"/review/{item['id']}",
                     f"/areas/{W29}/evidence/building/{item['ref_id']}", "/areas", "/auth/me"):
            t = field.get(path).text
            assert "owner_name" not in t and "Owner 0" not in t, path
        # assigning to a Field user of another zone is refused; the South zonal can't assign Ward 29 items
        south_field = as_(online, "pytest.field.south").get("/auth/me").json()["user"]["id"]
        r = zonal.post(f"/review/{item['id']}/assign", json={"user_id": south_field})
        assert r.status_code == 403 and "another zone" in r.json()["detail"]
        assert as_(online, "pytest.zonal.south").post(f"/review/{item['id']}/assign", json={"user_id": None}).status_code == 403
        assert field.post(f"/review/{item['id']}/assign", json={"user_id": None}).status_code == 403
        assignees = zonal.get(f"/org/assignees?area={W29}").json()["users"]
        assert me["id"] in [u["id"] for u in assignees] and south_field not in [u["id"] for u in assignees]
    finally:
        zonal.post(f"/review/{item['id']}/assign", json={"user_id": None})
    assert field.get("/review?page_size=500").json()["rows"] == []


def test_a_decision_records_the_signed_in_user(online, review_area):
    zonal, field = as_(online, "pytest.zonal.tpcmc"), as_(online, "pytest.field.tpcmc")
    item = next(r for r in zonal.get(f"/review?area={review_area}&status=pending&page_size=500").json()["rows"] if r["id"])
    me = field.get("/auth/me").json()["user"]
    assert zonal.post(f"/review/{item['id']}/assign", json={"user_id": me["id"]}).status_code == 200
    try:
        r = field.patch(f"/review/{item['id']}", data={"action": "appeal", "note": "Not sure", "reviewer": "typed name"})
        assert r.status_code == 200, r.text
        assert r.json()["reviewer"] == me["name"]                              # the signed-in user, not the typed name
        D = online.app.state.data
        with D.pool.connection() as c:
            ev = c.execute("select reviewer, reviewer_user_id from review_events where id = %s", (r.json()["event_id"],)).fetchone()
            it = c.execute("select reviewer_user_id from review_items where id = %s", (item["id"],)).fetchone()
        assert ev == (me["name"], me["id"]) and it[0] == me["id"]
        u = field.post(f"/review/{item['id']}/undo", json={"item_id": item["id"], "event_id": r.json()["event_id"]})
        assert u.status_code == 200
        with D.pool.connection() as c:                                         # undo also restores who decided
            assert c.execute("select reviewer_user_id from review_items where id = %s", (item["id"],)).fetchone()[0] is None
    finally:
        zonal.post(f"/review/{item['id']}/assign", json={"user_id": None})


# ------------------------------------------------------------------------------------------------ sessions, sign-in
def test_cookie_is_httponly_lax_8h(online, test_passwords):
    r = online.anonymous().post("/auth/login", json={"username": "pytest.field.north", "password": test_passwords["pytest.field.north"]})
    online._c.cookies.clear()
    sc = r.headers["set-cookie"].lower()
    assert r.status_code == 200 and "httponly" in sc and "samesite=lax" in sc and "max-age=28800" in sc and "gc_session=" in sc
    assert r.json()["user"]["role"] == "field" and "password" not in r.text and "password_hash" not in r.text


def test_expired_session_is_rejected(online, test_passwords):
    r = online.anonymous().post("/auth/login", json={"username": "pytest.zonal.north", "password": test_passwords["pytest.zonal.north"]})
    online._c.cookies.clear()
    tok = r.cookies.get("gc_session")
    h = {"Cookie": f"gc_session={tok}"}
    assert online.anonymous().get("/areas", headers=h).status_code == 200
    D = online.app.state.data
    with D.pool.connection() as c:
        c.execute("update sessions set expires_at = now() - interval '1 minute' where token_hash = %s", (auth.token_hash(tok),))
    online.app.state.sessions.forget(auth.token_hash(tok))                   # as after the 1-minute cache
    r = online.anonymous().get("/areas", headers=h)
    assert r.status_code == 401 and r.json()["detail"] == "Sign in to use the app."
    assert online.anonymous().get("/auth/me", headers=h).json()["signed_in"] is False


def test_sign_out_ends_the_session(online, test_passwords):
    r = online.anonymous().post("/auth/login", json={"username": "pytest.zonal.south", "password": test_passwords["pytest.zonal.south"]})
    online._c.cookies.clear()
    h = {"Cookie": f"gc_session={r.cookies.get('gc_session')}"}
    assert online.anonymous().post("/auth/logout", headers=h).status_code == 200
    online._c.cookies.clear()
    assert online.anonymous().get("/areas", headers=h).status_code == 401


def test_failed_logins_are_rate_limited(online, test_passwords):
    u = "pytest.field.south"
    rl = online.app.state.ratelimit
    try:
        for _ in range(auth.FAIL_MAX):
            assert online.anonymous().post("/auth/login", json={"username": u, "password": "wrong-password"}).status_code == 401
        r = online.anonymous().post("/auth/login", json={"username": u, "password": test_passwords[u]})   # even the right one
        assert r.status_code == 429 and "Too many failed sign-ins" in r.json()["detail"]
        # another user name from the same address still gets in (the address limit is higher: an office shares one)
        ok = online.anonymous().post("/auth/login", json={"username": "pytest.field.north", "password": test_passwords["pytest.field.north"]})
        assert ok.status_code == 200
        for i in range(auth.FAIL_MAX_IP - auth.FAIL_MAX):                    # then the address limit
            online.anonymous().post("/auth/login", json={"username": f"no.such.user{i}", "password": "x"})
        assert online.anonymous().post("/auth/login", json={"username": "pytest.head.ccmc", "password": "x"}).status_code == 429
    finally:
        rl.reset(f"u:{u}", "ip:testclient", *[f"u:no.such.user{i}" for i in range(auth.FAIL_MAX_IP)])
    online._c.cookies.clear()


def test_wrong_password_and_unknown_user_say_the_same(online):
    a = online.anonymous().post("/auth/login", json={"username": "pytest.head.ccmc", "password": "nope"})
    b = online.anonymous().post("/auth/login", json={"username": "nobody.here", "password": "nope"})
    online.app.state.ratelimit.reset("u:pytest.head.ccmc", "u:nobody.here", "ip:testclient")
    assert a.status_code == b.status_code == 401 and a.json() == b.json()


# ------------------------------------------------------------------------------------------------ settings (Head office)
def test_head_moves_an_area_to_a_zone_and_back(online):
    head = as_(online, "pytest.head.ccmc")
    path = os.path.join(ROOT, "data", "org", "zones.json")
    before = open(path, encoding="utf-8").read()
    slug = "sanganur_road_086d14"
    from conftest import restore_area_zone
    _, back = restore_area_zone(online, slug, path)          # geo-admin: its zone is automatic now: put it back exactly
    try:
        assert head.put(f"/org/areas/{slug}", json={"zone_id": "ccmc_east"}).json()["zone_name"] == "East"
        assert json.load(open(path, encoding="utf-8"))["areas"][slug] == "ccmc_east"
        assert head.put(f"/org/areas/{slug}", json={"zone_id": "tcmc_unassigned"}).status_code == 403   # not its corporation
        assert head.put("/org/areas/trichy_bharathidasan_salai", json={"zone_id": "ccmc_east"}).status_code == 403
        assert as_(online, "pytest.zonal.north").put(f"/org/areas/{slug}", json={"zone_id": "ccmc_north"}).status_code == 403
    finally:
        back()
    assert open(path, encoding="utf-8").read() == before


# ------------------------------------------------------------------------------------------------ offline
def test_offline_has_areas_only(offline):
    assert offline.get("/auth/me").json()["offline"] is True
    r = offline.post("/auth/login", json={"username": "coimbatore.commissioner", "password": "x"})
    assert r.status_code == 503 and "nobody can sign in" in r.json()["detail"]
    assert offline.get("/areas").status_code == 200 and offline.get(f"/areas/{W29}").json()["offline"] is True
    for method, path in (("GET", "/review"), ("GET", "/jobs"), ("GET", "/org"), ("GET", "/org/users"),
                         ("POST", "/jobs/preview"), ("PATCH", "/review/1")):
        r = offline.request(method, path, json={"lat": 11.0, "lon": 77.0} if method == "POST" else None)
        assert r.status_code == 503 and r.json()["offline"] is True, path
