"""D70: the audit log (audit_events). Every logged action writes exactly one row with the right fields; refusals are
"denied"; the table is append-only; the hash chain verifies and finds a tampered row (on a temporary copy, inside a
rolled-back transaction); the log page's role / zone visibility; the CSV export; no secrets or owner names in any row."""
import csv
import io
import json
import os
import re

import pytest

from app import audit, auth
from app.settings import ROOT

W29 = "ward29"
B_IN_W29 = "w1252504337"


def as_(online, u):
    return online.as_user(u)


def flush(online):
    assert online.app.state.audit.flush(20), "audit rows still queued"


def mark(online):
    flush(online)
    with online.app.state.data.pool.connection() as c:
        return c.execute("select coalesce(max(id), 0) from audit_events").fetchone()[0]


def since(online, m):
    """rows written since `m` by the pytest users (or by an unknown user name): the live API and its screenshots may write
    rows of their own into the same table while the tests run"""
    flush(online)
    cols = audit.COLS
    with online.app.state.data.pool.connection() as c:
        rows = c.execute(f"""select {', '.join(cols)} from audit_events where id > %s
                             and (user_name like 'pytest.%%' or (user_name is null and details->>'user_name_known' = 'false'))
                             order by id""", (m,)).fetchall()
    return [dict(zip(cols, r)) for r in rows]


def one(online, m, action=None):
    rows = since(online, m)
    assert len(rows) == 1, [(r["action"], r["result"], r["user_name"]) for r in rows]
    if action:
        assert rows[0]["action"] == action
    return rows[0]


@pytest.fixture(scope="module")
def first_id(online):
    return mark(online)


# ------------------------------------------------------------------------------------------------ sign-in / out / expiry
def test_sign_in_and_out(online, test_passwords, first_id):
    u = "pytest.zonal.north"
    m = mark(online)
    r = online.anonymous().post("/auth/login", json={"username": u, "password": test_passwords[u]})
    online._c.cookies.clear()
    assert r.status_code == 200
    row = one(online, m, "auth.login")
    assert (row["result"], row["user_name"], row["role"], row["corporation_id"], row["zone_id"]) == \
           ("ok", u, "zonal", "ccmc", "ccmc_north")
    assert row["user_id"] == r.json()["user"]["id"] and re.fullmatch(r"[0-9a-f]{16}", row["client_hash"])
    assert audit.sentence({**row, "details": row["details"]}) == f"{u} signed in"

    m = mark(online)
    h = {"Cookie": f"gc_session={r.cookies.get('gc_session')}"}
    assert online.anonymous().post("/auth/logout", headers=h).status_code == 200
    online._c.cookies.clear()
    row = one(online, m, "auth.logout")
    assert (row["result"], row["user_name"]) == ("ok", u)


def test_failed_sign_in_is_traced_to_the_account_never_the_typed_text(online):
    rl = online.app.state.ratelimit
    try:
        m = mark(online)
        assert online.anonymous().post("/auth/login", json={"username": "pytest.zonal.south", "password": "Wr0ng-pass-123"}).status_code == 401
        row = one(online, m, "auth.login")
        assert (row["result"], row["user_name"], row["zone_id"]) == ("failed", "pytest.zonal.south", "ccmc_south")
        assert row["details"]["status"] == 401

        m = mark(online)
        typed = "Secret-typed-in-the-name-box"
        assert online.anonymous().post("/auth/login", json={"username": typed, "password": "x"}).status_code == 401
        row = one(online, m, "auth.login")
        assert row["result"] == "failed" and row["user_id"] is None and row["user_name"] is None
        assert row["details"]["user_name_known"] is False
        assert typed.lower() not in json.dumps(row, default=str).lower()
    finally:
        rl.reset("u:pytest.zonal.south", "u:secret-typed-in-the-name-box", "ip:testclient")


def test_rate_limited_sign_in_is_denied(online, test_passwords):
    u = "pytest.field.south"
    rl = online.app.state.ratelimit
    try:
        for _ in range(auth.FAIL_MAX):
            online.anonymous().post("/auth/login", json={"username": u, "password": "wrong-password"})
        m = mark(online)
        assert online.anonymous().post("/auth/login", json={"username": u, "password": test_passwords[u]}).status_code == 429
        row = one(online, m, "auth.login")
        assert (row["result"], row["user_name"]) == ("denied", u)
    finally:
        rl.reset(f"u:{u}", "ip:testclient")


def test_session_expiry_is_logged_once(online, test_passwords):
    u = "pytest.field.north2"
    r = online.anonymous().post("/auth/login", json={"username": u, "password": test_passwords[u]})
    online._c.cookies.clear()
    tok = r.cookies.get("gc_session")
    D = online.app.state.data
    with D.pool.connection() as c:
        c.execute("update sessions set expires_at = now() - interval '1 minute' where token_hash = %s", (auth.token_hash(tok),))
    online.app.state.sessions.forget(auth.token_hash(tok))
    m = mark(online)
    h = {"Cookie": f"gc_session={tok}"}
    assert online.anonymous().get("/auth/me", headers=h).json()["signed_in"] is False
    row = one(online, m, "auth.session_expired")
    assert (row["result"], row["user_name"], row["role"]) == ("ok", u, "field") and row["details"]["expired_at"]
    m = mark(online)
    assert online.anonymous().get("/auth/me", headers=h).json()["signed_in"] is False
    assert since(online, m) == []                                     # once only: the expired session is gone


# ------------------------------------------------------------------------------------------------ opening objects
def test_open_a_building_drawer(online):
    m = mark(online)
    r = as_(online, "pytest.head.ccmc").post("/audit/open", json={"kind": "building", "area": W29, "id": B_IN_W29})
    assert r.status_code == 200
    row = one(online, m, "object.open")
    assert (row["result"], row["object_type"], row["object_id"], row["area"], row["user_name"]) == \
           ("ok", "building", B_IN_W29, W29, "pytest.head.ccmc")
    assert (row["area_corporation_id"], row["area_zone_id"]) == ("ccmc", "ccmc_north")
    assert row["details"]["label"].startswith("Building on ") and row["details"]["area_name"] == "Ward 29, Coimbatore"
    assert audit.sentence(row).startswith("pytest.head.ccmc opened: Building on ")


def test_open_an_evidence_photo_and_a_pole(online, ward29):
    pole = next(a for a in ward29["assets"] if a["type"] == "pole")
    m = mark(online)
    assert as_(online, "pytest.zonal.north").post("/audit/open", json={"kind": "evidence_photo", "area": W29, "id": pole["id"],
                                                                      "of": "asset", "photo": "live 360°"}).status_code == 200
    row = one(online, m, "object.open")
    assert row["object_type"] == "evidence_photo" and row["details"]["of"] == "asset"
    assert row["details"]["label"].startswith("Evidence photo of pole on ")


def test_open_outside_the_zone_is_denied(online):
    m = mark(online)
    r = as_(online, "pytest.zonal.south").post("/audit/open", json={"kind": "building", "area": W29, "id": B_IN_W29})
    assert r.status_code == 403
    row = one(online, m, "object.open")
    assert (row["result"], row["user_name"], row["zone_id"], row["area_zone_id"]) == \
           ("denied", "pytest.zonal.south", "ccmc_south", "ccmc_north")
    assert audit.sentence(row).endswith("— refused")


# ------------------------------------------------------------------------------------------------ review
def test_review_decision_undo_and_assignment_link_to_review_events(online, review_area):
    zonal = as_(online, "pytest.zonal.tpcmc")
    item = zonal.get(f"/review?area={review_area}&status=pending&page_size=1").json()["rows"][0]
    iid = item["id"]
    field_id = as_(online, "pytest.zonal.tpcmc").get(f"/org/assignees?area={review_area}").json()["users"]
    field_id = next(u["id"] for u in field_id if u["username"] == "pytest.field.tpcmc")
    D = online.app.state.data
    try:
        m = mark(online)
        r = zonal.post(f"/review/{iid}/assign", json={"user_id": field_id})
        assert r.status_code == 200
        row = one(online, m, "review.assign")
        assert (row["object_type"], row["object_id"], row["area"], row["details"]["assigned_to"]) == \
               ("review_item", str(iid), review_area, "pytest.field.tpcmc")

        m = mark(online)
        r = zonal.patch(f"/review/{iid}", data={"action": "approve"})
        assert r.status_code == 200, r.text
        ev = r.json()["event_id"]
        row = one(online, m, "review.decide")
        assert (row["result"], row["review_event_id"], row["details"]["decision"], row["object_id"]) == ("ok", ev, "approve", str(iid))
        with D.pool.connection() as c:
            assert c.execute("select action, reviewer_user_id from review_events where id = %s", (ev,)).fetchone() == \
                   ("approve", row["user_id"])
        assert "approved: " in audit.sentence(row) and " on " in row["details"]["label"]

        m = mark(online)
        r = zonal.post(f"/review/{iid}/undo", json={"item_id": iid, "event_id": ev})
        assert r.status_code == 200
        row = one(online, m, "review.undo")
        assert row["review_event_id"] == r.json()["event_id"] and row["details"]["undoes"] == ev

        # the Field user opens it (allowed: assigned) and opens one not assigned to it (denied)
        m = mark(online)
        assert as_(online, "pytest.field.tpcmc").post("/audit/open", json={"kind": "review_item", "id": str(iid)}).status_code == 200
        assert one(online, m, "object.open")["result"] == "ok"
        other = zonal.get(f"/review?area={review_area}&status=pending&page_size=5").json()["rows"]
        other = next(x["id"] for x in other if x["id"] != iid)
        m = mark(online)
        assert as_(online, "pytest.field.tpcmc").post("/audit/open", json={"kind": "review_item", "id": str(other)}).status_code == 403
        row = one(online, m, "object.open")
        assert (row["result"], row["object_id"], row["area"]) == ("denied", str(other), review_area)
    finally:
        zonal.post(f"/review/{iid}/assign", json={"user_id": None})


# ------------------------------------------------------------------------------------------------ reports
def test_report_download_with_area_and_street(online, ward29):
    street = ward29["buildings"][0]["street"]
    m = mark(online)
    r = as_(online, "pytest.head.ccmc").get(f"/areas/{W29}/report.geojson", params={"street": street})
    assert r.status_code == 200
    row = one(online, m, "report.download")
    assert (row["area"], row["details"]["format"], row["details"]["street"], row["object_type"]) == (W29, "GeoJSON", street, "report")
    assert f"downloaded the GeoJSON report of: {street}, Ward 29" in audit.sentence(row)


# ------------------------------------------------------------------------------------------------ analyse
POLY = {"type": "Polygon", "coordinates": [[[76.9600, 11.0300], [76.9605, 11.0300], [76.9605, 11.0305], [76.9600, 11.0305], [76.9600, 11.0300]]]}


def test_analyse_start_cancel_retry_approve_remove(online):
    head = as_(online, "pytest.head.ccmc")
    m = mark(online)
    r = head.post("/jobs", json={"polygon": POLY, "name": "pytest audit polygon", "test": True})
    assert r.status_code == 201, r.text
    jid = r.json()["job"]["id"]
    try:
        row = one(online, m, "analyse.start")
        assert (row["result"], row["object_type"], row["object_id"], row["details"]["street"]) == \
               ("ok", "job", jid, "pytest audit polygon")
        for path, action, want, result in ((f"/jobs/{jid}/cancel", "analyse.cancel", 200, "ok"),
                                           (f"/jobs/{jid}/retry", "analyse.retry", 409, "failed"),     # cancelled: not retryable
                                           (f"/jobs/{jid}/approve", "analyse.approve", 409, "failed")):
            m = mark(online)
            assert head.post(path).status_code == want
            row = one(online, m, action)
            assert (row["result"], row["object_id"]) == (result, jid)
        m = mark(online)
        assert head.post("/jobs/clear-test", json={"dry_run": True}).status_code == 200
        assert since(online, m) == []                                  # a dry run is not an action
    finally:
        m = mark(online)
        assert head.delete(f"/jobs/{jid}").status_code == 200
        assert one(online, m, "analyse.remove")["result"] == "ok"


def test_analyse_refused_for_zonal_and_area_delete_refused(online):
    m = mark(online)
    assert as_(online, "pytest.zonal.north").post("/jobs/preview", json={"lat": 11.03, "lon": 76.96}).status_code == 403
    row = one(online, m, "analyse.preview")
    assert (row["result"], row["role"]) == ("denied", "zonal")
    m = mark(online)
    assert as_(online, "pytest.head.ccmc").delete(f"/areas/{W29}?confirm={W29}").status_code == 403   # an original area
    row = one(online, m, "area.delete")
    assert (row["result"], row["area"], row["object_type"]) == ("denied", W29, "area")


def test_every_403_is_logged_as_the_attempt(online):
    m = mark(online)
    assert as_(online, "pytest.zonal.north").get("/jobs").status_code == 403
    row = one(online, m, "access")
    assert (row["result"], row["details"]["attempt"], row["details"]["route"]) == ("denied", "open Jobs", "GET /jobs")
    assert audit.sentence(row) == "pytest.zonal.north tried to open Jobs — refused"
    m = mark(online)
    assert as_(online, "pytest.field.north").get("/audit").status_code == 403          # Field: no Audit page
    assert one(online, m, "access")["details"]["attempt"] == "open the Audit log"


# ------------------------------------------------------------------------------------------------ settings
def test_area_zone_change_and_users(online, test_passwords):
    head = as_(online, "pytest.head.ccmc")
    path = os.path.join(ROOT, "data", "org", "zones.json")
    before = open(path, encoding="utf-8").read()
    slug = "sanganur_road_086d14"
    from conftest import restore_area_zone
    zrow, back = restore_area_zone(online, slug, path)       # geo-admin: its zone is automatic now: put it back exactly
    was = online.app.state.org.zones[zrow[0]]["name"]
    try:
        m = mark(online)
        assert head.put(f"/org/areas/{slug}", json={"zone_id": "ccmc_east"}).status_code == 200
        row = one(online, m, "settings.area_zone")
        assert (row["area"], row["details"]["zone_name"], row["details"]["from_zone"]) == (slug, "East", was)
    finally:
        back()
    assert open(path, encoding="utf-8").read() == before

    pw = "pytest-Audit-pw-9" + test_passwords["pytest.head.ccmc"][:6]   # geo-admin: always meets the password rule
    D = online.app.state.data
    with D.pool.connection() as c:
        old = c.execute("select id from users where username = 'pytest.audit.tmp'").fetchone()
    if old:
        uid = old[0]
        head.patch(f"/org/users/{uid}", json={"active": True})
    else:
        m = mark(online)
        r = head.post("/org/users", json={"username": "pytest.audit.tmp", "name": "pytest audit tmp", "role": "field",
                                          "zone_id": "ccmc_north", "password": pw})
        assert r.status_code == 201, r.text
        uid = r.json()["id"]
        row = one(online, m, "settings.user_create")
        assert (row["object_id"], row["details"]["target_user"], row["details"]["new_role"]) == (str(uid), "pytest.audit.tmp", "field")
        assert pw not in json.dumps(row, default=str)
    m = mark(online)
    assert head.patch(f"/org/users/{uid}", json={"active": False, "password": pw + "x"}).status_code == 200
    row = one(online, m, "settings.user_change")
    # D74: a password Head office sets for someone else is temporary (the change is said in the row)
    assert row["details"]["changed"] == ["switched off", "new password (to change at the next sign-in)"] and pw not in json.dumps(row, default=str)


# ------------------------------------------------------------------------------------------------ append-only, chain
def test_trigger_refuses_update_delete_truncate(online):
    import psycopg
    D = online.app.state.data
    for sql in ("update audit_events set result = 'ok' where id = (select max(id) from audit_events)",
                "delete from audit_events where id = (select max(id) from audit_events)",
                "truncate audit_events"):
        with D.pool.connection() as c:
            with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
                with c.transaction():
                    c.execute(sql)
            c.rollback()


def test_chain_verifies_and_a_tampered_copy_is_caught(online):
    flush(online)
    r = as_(online, "pytest.head.ccmc").post("/audit/verify")
    assert r.status_code == 200 and r.json()["intact"] is True and r.json()["checked"] > 0
    D = online.app.state.data
    with D.pool.connection() as c:
        with c.transaction(force_rollback=True):
            # a TEST-ONLY copy (temporary table, gone at rollback); the real table is never touched
            c.execute("create temp table audit_copy on commit drop as select * from audit_events")
            ids = [x[0] for x in c.execute("select id from audit_copy order by id").fetchall()]
            assert audit.verify(c, "audit_copy")["intact"] is True
            mid = ids[len(ids) // 2]
            c.execute("update audit_copy set result = 'ok', details = details || '{\"x\": 1}' where id = %s", (mid,))
            bad = audit.verify(c, "audit_copy")
            assert bad["intact"] is False and bad["first_broken"]["id"] == mid and "content was changed" in bad["first_broken"]["why"]
            c.execute("update audit_copy set details = details - 'x' where id = %s", (mid,))
            # a removed row: the next one no longer links
            c.execute("delete from audit_copy where id = %s", (mid,))
            bad = audit.verify(c, "audit_copy")
            nxt = next(i for i in ids if i > mid)
            assert bad["first_broken"]["id"] == nxt and "removed or changed" in bad["first_broken"]["why"]
    m = mark(online)
    as_(online, "pytest.zonal.north").post("/audit/verify")
    row = one(online, m, "audit.verify")
    assert row["details"]["intact"] is True


# ------------------------------------------------------------------------------------------------ the log page
def _scoped(online, username, test=True):
    """the rows the log page's rule gives this reader, test rows included (Zonal office can't ask the API for them)"""
    from app import auditapi
    p = online.app.state.sessions.lookup(online.app.state.data.pool, online.app.state.org, online._tok[username])
    where, args = auditapi.filters_sql(p, None, None, None, None, None, None, None, test=p.role == "head" and test)
    if p.role != "head" and test:
        where = where.replace(" and not is_test", "")
    flush(online)
    with online.app.state.data.pool.connection() as c:
        cols = audit.COLS + ("is_test",)
        return [dict(zip(cols, r)) for r in c.execute(f"select {', '.join(cols)} from audit_events where {where} "
                                                      "order by id desc limit 400", args).fetchall()]


def test_visibility_by_role_and_zone(online):
    flush(online)
    head = as_(online, "pytest.head.ccmc").get("/audit?page_size=200&test=true").json()
    north = as_(online, "pytest.zonal.north").get("/audit?page_size=200").json()
    tcmc = as_(online, "pytest.head.tcmc").get("/audit?page_size=200&test=true").json()
    assert head["scope"] == "corporation" and north["scope"] == "zone"
    assert all(r["corporation_id"] == "ccmc" or r["area_corporation_id"] == "ccmc"
               or (r["corporation_id"] is None and r["area_corporation_id"] is None) for r in head["rows"])
    assert all("ccmc_north" in (r["zone_id"], r["area_zone_id"]) for r in north["rows"])
    # Tiruchirappalli sees only rows where its corporation is the person's or the area's (a CCMC user refused on a
    # Trichy area is seen by both corporations, by design)
    assert all("tcmc" in (r["corporation_id"], r["area_corporation_id"])
               or (r["corporation_id"] is None and r["area_corporation_id"] is None) for r in tcmc["rows"])
    # the zone rule itself, on the test rows (the same SQL the page uses): south's refused attempt on a Ward 29 building
    # is seen by South (who) and North (where), not by Tiruchirappalli; Head office's open is seen by North, not South
    n_rows, s_rows = _scoped(online, "pytest.zonal.north"), _scoped(online, "pytest.zonal.south")
    assert all("ccmc_north" in (r["zone_id"], r["area_zone_id"]) for r in n_rows)
    assert all("ccmc_south" in (r["zone_id"], r["area_zone_id"]) for r in s_rows)
    find = lambda rows: [r for r in rows if r["action"] == "object.open" and r["result"] == "denied" and r["user_name"] == "pytest.zonal.south"]
    assert find(s_rows) and find(n_rows) and not find(tcmc["rows"])
    hrows = lambda rows: [r for r in rows if r["action"] == "object.open" and r["user_name"] == "pytest.head.ccmc"]
    assert hrows(n_rows) and not hrows(s_rows)
    assert as_(online, "pytest.field.north").get("/audit").status_code == 403
    assert online.anonymous().get("/audit").status_code == 401


def test_test_activity_is_marked_and_hidden_by_default(online):
    flush(online)
    head = as_(online, "pytest.head.ccmc")
    real = head.get("/audit?page_size=200").json()
    assert not any(r["is_test"] for r in real["rows"]) and real["test_hidden"] > 0 and real["test_shown"] is False
    with_test = head.get("/audit?page_size=1&test=true").json()
    assert with_test["total"] == real["total"] + real["test_hidden"] and with_test["test_hidden"] is None
    assert not any((r["user_name"] or "").startswith("pytest.") for r in real["rows"])
    assert not any(p["user_name"].startswith("pytest.") for p in head.get("/audit/options").json()["people"])
    # every row this test session wrote is marked (pytest users and the test client)
    with online.app.state.data.pool.connection() as c:
        assert c.execute("select count(*) from audit_events where user_name like 'pytest.%%' and not is_test").fetchone()[0] == 0
    # only Head office may show test activity (refused, and that refusal is logged)
    m = mark(online)
    assert as_(online, "pytest.zonal.north").get("/audit?test=true").status_code == 403
    assert as_(online, "pytest.zonal.north").get("/audit/export.csv?test=true").status_code == 403
    rows = since(online, m)
    assert [r["result"] for r in rows] == ["denied", "denied"]
    # the CSV hides them by default too
    csv_rows = list(csv.DictReader(io.StringIO(head.get("/audit/export.csv").content.decode("utf-8-sig"))))
    assert not any(x["test activity"] for x in csv_rows) and not any(x["user"].startswith("pytest.") for x in csv_rows)


def test_test_run_marker(online):
    """the regression's X-GC-Test-Run header marks a row as test activity; a wrong value, or none, does not"""
    app = online.app
    good = app.state.audit.address.test_marker()
    base = {"app": app, "client": ("10.0.0.5", 5000)}
    p = auth.Principal(role="head", username="coimbatore.commissioner")
    assert audit.is_test_request({**base, "headers": [(b"x-gc-test-run", good.encode())]}, p) is True
    assert audit.is_test_request({**base, "headers": [(b"x-gc-test-run", b"0" * 64)]}, p) is False
    assert audit.is_test_request({**base, "headers": []}, p) is False
    assert audit.is_test_request({**base, "headers": []}, auth.Principal(role="field", username="pytest.x")) is True
    assert audit.is_test_request({"app": app, "client": ("testclient", 50000), "headers": []}, p) is True


def test_filters_and_pagination(online):
    head = as_(online, "pytest.head.ccmc")
    flt = {"action": "object.open", "user": "pytest.head.ccmc"}            # rows only the tests write
    flt["test"] = "true"
    a = head.get("/audit", params={**flt, "page_size": 2}).json()
    assert a["page_size"] == 2 and len(a["rows"]) <= 2 and all(r["action"] == "object.open" for r in a["rows"])
    ids = [r["id"] for r in a["rows"]]
    assert ids == sorted(ids, reverse=True)                                     # newest first
    if a["total"] > 2:
        b = head.get("/audit", params={**flt, "page_size": 2, "page": 2}).json()
        assert b["rows"][0]["id"] < ids[-1]
    d = head.get("/audit", params={"result": "denied", "user": "pytest.zonal.south", "test": "true"}).json()
    assert d["total"] >= 1 and all(r["result"] == "denied" and r["user_name"] == "pytest.zonal.south" for r in d["rows"])
    assert head.get("/audit", params={"from": "2099-01-01"}).json()["total"] == 0
    assert head.get("/audit", params={"from": "nope"}).status_code == 422
    o = head.get("/audit/options", params={"test": "true"}).json()
    assert {"ok", "denied", "failed"} == set(o["results"]) and any(x["id"] == "object.open" for x in o["actions"])


def test_csv_export_matches_the_filter_and_is_logged(online):
    head = as_(online, "pytest.head.ccmc")
    flush(online)
    flt = {"action": "object.open", "user": "pytest.head.ccmc", "test": "true"}   # rows only the tests write
    total = head.get("/audit", params=flt).json()["total"]
    m = mark(online)
    r = head.get("/audit/export.csv", params=flt)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert len(rows) == total and all(x["action"] == "object.open" and x["user"] == "pytest.head.ccmc"
                                      and x["test activity"] == "yes" for x in rows)
    row = one(online, m, "audit.export")
    assert row["details"]["rows"] == total and row["details"]["f_action"] == "object.open"


# ------------------------------------------------------------------------------------------------ nothing secret
def test_no_password_token_key_or_owner_name_in_any_row(online, test_passwords, first_id):
    flush(online)
    with online.app.state.data.pool.connection() as c:
        rows = c.execute("select row_to_json(a)::text from audit_events a where id > %s", (first_id,)).fetchall()
    text = "\n".join(r[0] for r in rows)
    assert rows
    for pw in test_passwords.values():
        assert pw not in text
    for tok in online._tok.values():
        assert tok not in text and auth.token_hash(tok) not in text
    assert not re.search(r"Owner \d{4}", text)                                 # the synthetic register's owner names
    owners = set()
    for slug in ("ward29", "tiruppur_uthukuli_road"):
        p = os.path.join(ROOT, "data", "areas", slug, "register_synthetic.json")
        if os.path.exists(p):
            owners |= {x["owner_name"] for x in json.load(open(p, encoding="utf-8")) if x.get("owner_name")}
    assert owners and not any(o in text for o in owners)
    assert '"password' not in text.lower() and "testclient" not in text           # no raw client address
    from app.settings import Settings
    s = Settings()
    for k in (s.google_server_key, s.maps_browser_key):
        if k:
            assert k not in text
