"""geo-admin (branch geo-admin): exact city / zone / ward geography and what it drives.

- password rules for every new or reset password (bcrypt hashes; demo passwords untouched);
- the Zonal frame from the zone's real outline; a second sign-in in the same browser gets the new user's frame;
- point-in-ward placement on known Ward 29 / Ward 30 points; the area -> zone rule (inside a rolled-back transaction);
- routing by ward + department: exactly one person -> "auto: Ward 29 · <dept>"; nobody / several -> "Needs a person";
  the zonal office reassigns ("chosen by …"); Head office re-routes to another zone (the rule runs again there);
- the corporation outline: a point inside the old rectangle but outside the real outline is refused;
- the Platform admin sees only its page; "Add a city" (network lookups replaced by fixed answers for a made-up check, so
  the test is exact and offline-safe; the real Salem run is checked from what it stored);
- the reports carry the counts by zone and ward.
Work orders made here are test orders (is_test, removed at the end); test users' wards are removed at the end."""
import io
import json

import pytest
from shapely.geometry import Point, box

from app import auth, geography, placement

W29 = "ward29"
HEAD, ZN, ZS = "pytest.head.ccmc", "pytest.zonal.north", "pytest.zonal.south"
FN, FN2, FE, FTP = "pytest.field.north", "pytest.field.north2", "pytest.field.north.elec", "pytest.field.north.tp"
PLAT = "pytest.platform"
W29_POINT = (11.0336, 76.9740)            # inside Ward 29 (8th Street, Ganapathy side)
W30_POINT = (11.034174, 76.978457)      # a pole on Sathy Main Road, east of the Ward 29 border: Ward 30


def as_(online, u):
    return online.as_user(u)


def uid(online, username):
    with online.app.state.data.pool.connection() as c:
        return c.execute("select id from users where username = %s", (username,)).fetchone()[0]


def db(online):
    return online.app.state.data.pool.connection()


@pytest.fixture(scope="module")
def cleanup(online):
    yield
    with db(online) as c:
        c.execute("delete from work_orders where is_test")
        c.execute("delete from user_wards where user_id in (select id from users where username like 'pytest.%%')")


# ------------------------------------------------------------------------------------------------ fix 3: passwords
@pytest.mark.parametrize("pw, says", [
    ("Short1!", "at least 10 characters"), ("alllowercase1!", "an uppercase letter"), ("ALLUPPERCASE1!", "a lowercase letter"),
    ("NoDigitsHere!", "a digit"), ("NoSpecial123", "a special character"), ("Pytest.newuser1!", "user name"),
])
def test_weak_passwords_are_refused_in_plain_words(online, pw, says):
    r = as_(online, HEAD).post("/org/users", json={"username": "pytest.newuser", "name": "pytest new", "role": "field",
                                                   "zone_id": "ccmc_north", "department": "revenue", "password": pw})
    assert r.status_code == 422 and says in r.json()["detail"], r.text


def test_strong_password_accepted_hashed_with_bcrypt_and_reset_rule(online):
    with db(online) as c:
        c.execute("delete from users where username = 'pytest.newuser'")
    r = as_(online, HEAD).post("/org/users", json={"username": "pytest.newuser", "name": "pytest new", "role": "field",
                                                   "zone_id": "ccmc_north", "department": "revenue",
                                                   "password": "Strong#Pass2026", "wards": ["ccmc_w029"]})
    assert r.status_code == 201, r.text
    with db(online) as c:
        h, ws = c.execute("""select u.password_hash, array_agg(uw.ward_id) from users u left join user_wards uw on uw.user_id = u.id
                             where u.username = 'pytest.newuser' group by 1""").fetchone()
    assert h.startswith("$2b$12$") and ws == ["ccmc_w029"]                 # bcrypt, cost 12; never the password itself
    new_id = r.json()["id"]
    bad = as_(online, HEAD).patch(f"/org/users/{new_id}", json={"password": "weakpassword"})
    assert bad.status_code == 422 and "uppercase" in bad.json()["detail"]
    ok = as_(online, HEAD).patch(f"/org/users/{new_id}", json={"password": "An0ther#Strong1"})
    assert ok.status_code == 200
    with db(online) as c:
        c.execute("delete from user_wards where user_id = %s", (new_id,))
        c.execute("update users set active = false where id = %s", (new_id,))
    assert auth.password_problem(auth.temporary_password()) is None


def test_own_password_change_and_temporary_password_gate(online, test_passwords):
    u = FN2
    with db(online) as c:
        c.execute("update users set must_change_password = true where username = %s", (u,))
    online.app.state.sessions.forget(user_id=uid(online, u))
    r = as_(online, u).get("/workorders")
    assert r.status_code == 403 and "Choose a new password first" in r.json()["detail"]
    weak = as_(online, u).post("/auth/password", json={"current": test_passwords[u], "new": "weak"})
    assert weak.status_code == 422
    new = "Brand#New2026pw"
    ok = as_(online, u).post("/auth/password", json={"current": test_passwords[u], "new": new})
    assert ok.status_code == 200
    assert as_(online, u).get("/workorders").status_code == 200              # the gate is gone; this session kept
    with db(online) as c:
        assert c.execute("select must_change_password from users where username = %s", (u,)).fetchone()[0] is False
        c.execute("update users set password_hash = %s where username = %s", (auth.hash_password(test_passwords[u]), u))


# ------------------------------------------------------------------------------------------------ fix 2: frames
def test_zonal_frame_is_its_real_zone_outline_and_follows_the_signed_in_user(online):
    n = as_(online, ZN).get("/org/frame").json()
    assert n["kind"] == "zone" and n["zone_outline"] and n["outside_label"] == "Outside North zone" and not n["empty"]
    zone = geography.from_geojson(n["zone_outline"])
    assert zone.covers(Point(W29_POINT[1], W29_POINT[0]))                    # Ward 29 is in North
    w, s, e, nn = n["box"]
    assert (w, s, e, nn) == pytest.approx(zone.bounds, abs=1e-6)
    s_ = as_(online, ZS).get("/org/frame").json()                            # South: no area, still framed on its outline
    assert s_["empty"] is True and s_["zone_outline"] and s_["box"] is not None
    # the same browser, two sign-ins one after the other: each gets its own frame (no state kept on the server)
    c = online.app.state                                                   # noqa: F841
    h = as_(online, HEAD).get("/org/frame").json()
    assert h["kind"] == "corporation" and h["outline_kind"] == "wards" and h["outline"]["type"] == "MultiPolygon"
    assert as_(online, ZN).get("/org/frame").json()["box"] == n["box"]


# ------------------------------------------------------------------------------------------------ placement
def test_point_in_ward_on_known_points(online):
    with db(online) as c:
        def ward_at(lat, lon):
            return c.execute("""select number, zone_id from wards where corporation_id = 'ccmc' and geom is not null
                                and ST_Covers(geom, ST_SetSRID(ST_Point(%s, %s), 4326)) order by number limit 1""", (lon, lat)).fetchone()
        assert ward_at(*W29_POINT) == (29, "ccmc_north")
        assert ward_at(*W30_POINT) == (30, "ccmc_north")
        # every Ward 29 building lies in Ward 29 / North (the placement table, written by tools/place_findings.py)
        n, inw = c.execute("""select count(*), count(*) filter (where w.number = 29 and p.zone_id = 'ccmc_north')
                              from placements p left join wards w on w.id = p.ward_id
                              where p.area_slug = %s and p.object_type = 'building'""", (W29,)).fetchone()
        assert n == 373 and inw == 373
        # the others lie in Ward 30 (east of Sathy Main Road), still North; none outside every ward
        other = c.execute("""select distinct w.number, p.zone_id from placements p left join wards w on w.id = p.ward_id
                             where p.area_slug = %s and w.number is distinct from 29""", (W29,)).fetchall()
        assert other == [(30, "ccmc_north")]
    r = as_(online, HEAD).get(f"/areas/{W29}/wards").json()
    assert r["area_zone"]["rule"] == "automatic from ward boundaries" and r["area_zone"]["zone_name"] == "North"
    assert [w["name"] for w in r["by_ward"]] == ["Ward 29", "Ward 30"] and r["by_ward"][0]["buildings"] == 373
    assert r["by_zone"][0]["name"] == "North" and r["by_zone"][0]["buildings"] == 373


def test_area_to_zone_rule_and_no_ward_boundaries(online):
    with db(online) as c:
        with c.transaction(force_rollback=True):
            r = placement.place_area(c, W29)
            assert r["zone"] == "ccmc_north" and r["rule"] == placement.RULE_AREA and r["share"] == pytest.approx(1.0)
            t = placement.place_area(c, "trichy_bharathidasan_salai")
            assert t["zone"] == "tcmc_zone_iv" and t["has_wards"]
            m = placement.place_area(c, "vadakku_masi_veethi_f17937")              # Madurai: wards not used (an overlap)
            assert not m["has_wards"] and set(m["rules"]) == {"no ward boundaries"} and m.get("zone") is None


# ------------------------------------------------------------------------------------------------ routing
def _free(online, kind, ward_no, pred, border=False):
    """D74: findings on a ward border (or with an approximate position) are never routed automatically, so the routing
    tests pick findings away from the border; border=True picks only border ones"""
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    with db(online) as c:
        busy = {(t, i) for t, i in c.execute("select object_type, object_id from work_orders where area_slug = %s "
                                             "and status not in ('closed', 'no_issue')", (W29,)).fetchall()}
        placed = {i for i, in c.execute("""select p.object_id from placements p join wards w on w.id = p.ward_id
                                          where p.area_slug = %s and p.object_type = %s and w.number = %s
                                            and ((p.border_ward_id is not null or p.approximate) = %s)""",
                                        (W29, kind, ward_no, border))}
    coll = {"building": b["buildings"], "asset": b["assets"]}[kind]
    return [x["id"] for x in coll if x["id"] in placed and (kind, x["id"]) not in busy and pred(x)]


def _set_wards(online, user, wards):
    r = as_(online, HEAD).put(f"/org/users/{uid(online, user)}/wards", json={"wards": wards})
    assert r.status_code == 200, r.text


def test_routing_one_person_auto_assigned(online, cleanup):
    _set_wards(online, FTP, ["ccmc_w029"])                     # the only Town Planning person covering Ward 29
    cand = _free(online, "building", 29, lambda x: x["match_status"] == "discrepancy" and set(x.get("discrepancies") or []) & {"extra_floor", "use_change"})
    r = as_(online, ZN).post("/workorders", json={"area": W29, "object_type": "building", "object_id": cand[0], "department": "town_planning"})
    assert r.status_code == 200, r.text
    w = r.json()
    assert w["status"] == "assigned" and w["assigned_to"]["name"] == FTP and w["route_rule"] == "auto: Ward 29 · Town Planning"
    assert w["auto"] and w["ward_name"] == "Ward 29" and w["needs_person"] is None and w["zone_name"] == "North"
    d = as_(online, ZN).get(f"/workorders/{w['id']}").json()
    assert any(e["action"] == "assigned" and e["who"].startswith("automatic") for e in d["timeline"])
    import time
    row = None
    for _ in range(40):                              # the row is queued after the answer has gone out (audit writer)
        online.app.state.audit.flush(20)
        with db(online) as c:
            row = c.execute("""select details from audit_events where action = 'workorder.create' and object_id = %s""", (str(w["id"]),)).fetchone()
        if row:
            break
        time.sleep(0.25)
    assert row and row[0]["route_rule"] == "auto: Ward 29 · Town Planning" and "covers the finding's ward" in row[0]["rule"]


def test_routing_needs_a_person_when_nobody_or_several(online, cleanup):
    # several: two test Revenue people (and possibly the demo one) cover Ward 29
    _set_wards(online, FN, ["ccmc_w029"])
    _set_wards(online, FN2, ["ccmc_w029"])
    cand = _free(online, "building", 29, lambda x: x["match_status"] == "no_record")
    r = as_(online, ZN).post("/workorders", json={"area": W29, "object_type": "building", "object_id": cand[0]})
    w = r.json()
    assert w["status"] == "zone" and w["assigned_to"] is None and "people cover Ward 29 for Revenue" in w["needs_person"]
    lst = as_(online, ZN).get("/workorders", params={"needs_person": "true"}).json()
    assert any(x["id"] == w["id"] for x in lst["rows"]) and lst["counts"]["needs_person"] >= 1
    # the zonal office chooses: "chosen by …", off the list
    a = as_(online, ZN).post(f"/workorders/{w['id']}/assign", json={"user_id": uid(online, FN)}).json()
    assert a["status"] == "assigned" and a["route_rule"] == f"chosen by {ZN}" and a["needs_person"] is None
    # nobody: an Electrical finding in Ward 30 (no Electrical person covers Ward 30). D74: every Ward 30 finding of Ward
    # 29's area lies on the Ward 29 / 30 border (Sathy Main Road), so the zonal office confirms the ward first
    _set_wards(online, FE, ["ccmc_w029"])
    assets = _free(online, "asset", 30, lambda x: (x.get("register") or {}).get("status") in ("unrecorded_asset", "discrepancy"), border=True)
    if assets:                                              # (WO-N-0011 already holds the one "not in the register" pole)
        r2 = as_(online, ZN).post("/workorders", json={"area": W29, "object_type": "asset", "object_id": assets[0]}).json()
        assert r2["status"] == "zone" and r2["ward_name"] == "Ward 30" and r2["confirm_ward"]["kind"] == "border"
        r3 = as_(online, ZN).post(f"/workorders/{r2['id']}/ward", json={"ward_id": "ccmc_w030"}).json()
        assert r3["status"] == "zone" and r3["ward_confirmed_by"] == ZN and r3["confirm_ward"] is None
        assert r3["needs_person"].startswith("Nobody in North zone covers Ward 30 for Engineering – Electrical")


def test_head_office_reroute_runs_the_rule_in_the_new_zone(online, cleanup):
    _set_wards(online, FTP, ["ccmc_w029"])
    cand = _free(online, "building", 29, lambda x: x["match_status"] == "discrepancy" and set(x.get("discrepancies") or []) & {"extra_floor", "use_change"})
    w = as_(online, HEAD).post("/workorders", json={"area": W29, "object_type": "building", "object_id": cand[-1], "department": "town_planning"}).json()
    assert w["route_rule"] == "auto: Ward 29 · Town Planning" and w["assigned_to"]["name"] == FTP     # Head office: automatic too
    s = as_(online, HEAD).post(f"/workorders/{w['id']}/zone", json={"zone_id": "ccmc_south"}).json()
    assert s["zone_name"] == "South" and s["assigned_to"] is None and "Nobody in South zone covers Ward 29" in s["needs_person"]


def test_wards_of_another_zone_refused_and_zonal_limits(online, cleanup):
    r = as_(online, HEAD).put(f"/org/users/{uid(online, FN)}/wards", json={"wards": ["ccmc_w076"]})     # 76 is South
    assert r.status_code == 422 and "another zone" in r.json()["detail"]
    ok = as_(online, ZN).put(f"/org/users/{uid(online, FN)}/wards", json={"wards": ["ccmc_w029", "ccmc_w030"]})
    assert ok.status_code == 200
    no = as_(online, ZS).put(f"/org/users/{uid(online, FN)}/wards", json={"wards": ["ccmc_w029"]})
    assert no.status_code == 403
    pw = as_(online, ZN).patch(f"/org/users/{uid(online, FN)}", json={"password": "Strong#Pass2026"})
    assert pw.status_code == 403
    users = as_(online, ZN).get("/org/users").json()["users"]
    assert users and all(u["role"] == "field" and u["zone_id"] == "ccmc_north" for u in users)


# ------------------------------------------------------------------------------------------------ isolation
def test_point_in_old_rectangle_but_outside_the_real_outline_is_refused(online):
    org = online.app.state.org
    org.ensure(online.app.state.data.pool)
    outline = org.outlines["ccmc"][0]
    s, w, n, e = next((b[1], b[2], b[3], b[4]) for b in org.cities if b[0] == "coimbatore")
    rect = box(w, s, e, n)
    # a grid point of the old rectangle that the real outline does not hold
    pt = next((la, lo) for la in [s + i * (n - s) / 40 for i in range(1, 40)] for lo in [w + j * (e - w) / 40 for j in range(1, 40)]
              if rect.covers(Point(lo, la)) and not outline.buffer(0.002).covers(Point(lo, la)))
    r = as_(online, HEAD).post("/jobs/preview", json={"lat": pt[0], "lon": pt[1]})
    assert r.status_code == 403 and r.json()["detail"] == "Not allowed: This street is outside Coimbatore Corporation.", (pt, r.text)
    p = auth.Principal(role="head", corporation_id="ccmc")

    class R:
        class app:
            class state:
                pass
    R.app.state.org = org
    assert auth.in_city(R, p, *W29_POINT) and not auth.in_city(R, p, *pt)


# ------------------------------------------------------------------------------------------------ Platform admin
def test_platform_admin_sees_only_its_page(online):
    for path in ("/areas", "/areas/ward29", "/review", "/workorders", "/org/frame", "/audit", "/jobs", "/org/users", "/model-card"):
        r = as_(online, PLAT).get(path)
        assert r.status_code == 403, (path, r.status_code)
    me = as_(online, PLAT).get("/auth/me").json()
    assert me["user"]["role"] == "platform" and me["can"]["platform"] and not me["can"].get("explore")
    lst = as_(online, PLAT).get("/platform/corporations").json()
    assert {"ccmc", "tcmc", "tpcmc", "mcmc"} <= {c["id"] for c in lst["corporations"]}
    ccmc = next(c for c in lst["corporations"] if c["id"] == "ccmc")
    assert ccmc["outline_kind"] == "wards" and ccmc["wards"] == 100 and ccmc["wards_with_shape"] == 100 and ccmc["zones"] == 5
    assert "findings" not in json.dumps(lst).lower()
    for u in (HEAD, ZN, FN):
        assert as_(online, u).get("/platform/corporations").status_code == 403
        assert as_(online, u).post("/platform/cities", json={"city": "Erode", "commissioner_name": "x y"}).status_code == 403


def test_add_a_city_with_no_sources_found(online, monkeypatch):
    """the checklist and what is stored, with the lookups answered by fixed rules (no network): Hosur, no outline, no
    wards -> zones from the Gazette, manual; a temporary password that follows the rule; the audit row has no password"""
    monkeypatch.setattr(geography, "osm_corporation", lambda city, expected_rel=None: {"found": False, "why": "test: not looked up"})
    monkeypatch.setattr(geography, "opencity_find", lambda city: (None, None))
    with db(online) as c:
        assert not c.execute("select 1 from corporations where city = 'hosur'").fetchone(), "a Hosur corporation exists already"
    try:
        r = as_(online, PLAT).post("/platform/cities", json={"city": "Hosur", "commissioner_name": "Pytest Commissioner"})
        assert r.status_code == 201, r.text
        b = r.json()
        assert b["summary"] == "Outline ✗ (not found) · Zones ✓ (Gazette) · Wards ✗ (none found) → zones are manual"
        assert [c["key"] for c in b["checks"]] == ["outline", "zones", "wards", "head"]
        assert b["head_user"]["username"] == "hosur.commissioner" and auth.password_problem(b["head_user"]["temporary_password"]) is None
        assert "import_osm_local.py --cities hosur" in b["map_data"]["command"] and b["map_data"]["db_limit_mb"] == 325
        with db(online) as c:
            z = c.execute("select count(*) from zones where corporation_id = 'hosur_cmc' and name <> 'Unassigned'").fetchone()[0]
            w = c.execute("select count(*), count(geom) from wards where corporation_id = 'hosur_cmc'").fetchone()
            must = c.execute("select must_change_password from users where username = 'hosur.commissioner'").fetchone()[0]
        assert z == 4 and w == (45, 0) and must is True
        again = as_(online, PLAT).post("/platform/cities", json={"city": "Hosur", "commissioner_name": "x y"})
        assert again.status_code == 409
        import time
        row = None
        for _ in range(40):                          # the row is queued after the answer has gone out (audit writer)
            online.app.state.audit.flush(20)
            with db(online) as c:
                row = c.execute("""select details, area_corporation_id from audit_events where action = 'platform.add_city'
                                   and object_id = 'hosur_cmc' and result = 'ok' order by id desc limit 1""").fetchone()
            if row:
                break
            time.sleep(0.25)
        assert row[1] == "hosur_cmc" and b["head_user"]["temporary_password"] not in json.dumps(row[0])
    finally:
        with db(online) as c:                         # nothing of the test city stays (the audit row keeps its text)
            c.execute("delete from users where corporation_id = 'hosur_cmc'")
            c.execute("delete from wards where corporation_id = 'hosur_cmc'")
            c.execute("delete from zones where corporation_id = 'hosur_cmc'")
            c.execute("delete from corporations where id = 'hosur_cmc'")
        online.app.state.org.load(online.app.state.data.pool)


def test_salem_as_added_by_the_platform_admin(online):
    """the real "Add a city" run for Salem (made by platform.admin from the screen): what it stored"""
    with db(online) as c:
        row = c.execute("select id, outline_kind, wards_source, gazette from corporations where city = 'salem'").fetchone()
        if not row:
            pytest.skip("Salem has not been added yet")
        zones = [r[0] for r in c.execute("select name from zones where corporation_id = %s and name <> 'Unassigned' order by ord", (row[0],))]
        w = c.execute("select count(*), count(geom) from wards where corporation_id = %s", (row[0],)).fetchone()
        head = c.execute("select username, must_change_password from users where corporation_id = %s and role = 'head'", (row[0],)).fetchall()
    assert zones == ["Suramangalam", "Asthampatti", "Ammapettai", "Kondalampatti"]
    assert w == (60, 0) and row[2] is None and row[3]["wards_total"] == 60
    assert [h[0] for h in head] == ["salem.commissioner"]


def test_reports_have_counts_by_zone_and_ward(online):
    from openpyxl import load_workbook
    r = as_(online, HEAD).get(f"/areas/{W29}/report.xlsx")
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.content))
    sh = wb["By zone and ward"]
    rows = [[c.value for c in row] for row in sh.iter_rows()]
    assert rows[0][:3] == ["Zone", "Ward", "Buildings checked"]
    assert ["North", "all wards", 373] == rows[1][:3] and ["North", "Ward 29", 373] == rows[2][:3]
    pdf = as_(online, HEAD).get(f"/areas/{W29}/report.pdf")
    assert pdf.status_code == 200
    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(pdf.content)
    text = " ".join(doc[i].get_textpage().get_text_range() for i in range(len(doc)))
    assert "By zone and ward" in text and "automatic from the ward boundaries" in text
