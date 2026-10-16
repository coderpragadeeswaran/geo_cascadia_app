"""D75 (branch fieldapp): the on-site rule, the field photo (limits, metadata, who may see it), the answer resent by the
phone (no double visit), the demo photo caps (per session, per day, the reset at midnight IST, one audit row), the
version stamp, and "Confirm ward (N)" with the same ward for several orders.

Every request goes through the API test client (its rows are test rows); work orders made here are test orders, removed
at the end with their photos; demo photo counts made here are removed at the end."""
import io
import json
import os
import re
import subprocess
import time
from datetime import date, timedelta

import pytest

from app import audit, demophotos, fieldphoto, storage, version, workorders
from app.settings import ROOT

pytestmark = pytest.mark.usefixtures("manual_routing")      # orders are assigned by hand here

W29 = "ward29"
HEAD, HEAD_T = "pytest.head.ccmc", "pytest.head.tcmc"
ZN, ZS = "pytest.zonal.north", "pytest.zonal.south"
FN, FN2, FE = "pytest.field.north", "pytest.field.north2", "pytest.field.north.elec"


def as_(online, u):
    return online.as_user(u)


def db(online):
    return online.app.state.data.pool.connection()


def uid(online, username):
    with db(online) as c:
        return c.execute("select id from users where username = %s", (username,)).fetchone()[0]


def last_audit_id(online):
    online.app.state.audit.flush(20)
    with db(online) as c:
        return c.execute("select coalesce(max(id), 0) from audit_events").fetchone()[0]


def audit_rows(online, since, where="true", args=()):
    online.app.state.audit.flush(20)
    time.sleep(0.3)
    online.app.state.audit.flush(20)
    with db(online) as c:
        rows = c.execute(f"select {', '.join(audit.COLS)} from audit_events where id > %s and {where} order by id",
                         (since, *args)).fetchall()
    return [dict(zip(audit.COLS, r)) for r in rows]


def jpeg(size=(64, 48), exif_time=None, gps=False, quality=85, noise=False):
    from PIL import Image
    im = Image.new("RGB", size, (40, 60, 90))
    if noise:                                                  # incompressible: a large file
        im = Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3))
    ex = Image.Exif()
    ex[0x010f] = "PytestCam"                                   # a camera make that must not survive
    if exif_time:
        ex.get_ifd(0x8769)[0x9003] = exif_time
    if gps:
        ex.get_ifd(0x8825)[1] = "N"
        ex.get_ifd(0x8825)[2] = (11.0, 2.0, 3.0)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=quality, exif=ex.tobytes())
    return b.getvalue()


@pytest.fixture(scope="module")
def free(online):
    """Ward 29 objects with no open order (buildings with a finding, poles, dark stretches); every test order (and its
    photo) removed afterwards"""
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    with db(online) as c:
        busy = {(t, i) for t, i in c.execute("select object_type, object_id from work_orders where area_slug = %s "
                                             "and status not in ('closed', 'no_issue')", (W29,)).fetchall()}
        border = {i for i, in c.execute("select object_id from placements where area_slug = %s and object_type = 'building' "
                                        "and border_ward_id is not null", (W29,))}
    pools = {"building": [x["id"] for x in b["buildings"] if x["match_status"] == "no_record" and ("building", x["id"]) not in busy
                          and x["id"] not in border],
             "border": [x["id"] for x in b["buildings"] if x["id"] in border and ("building", x["id"]) not in busy
                        and x["match_status"] in ("no_record", "discrepancy")],
             "dark_stretch": [g["id"] for g in b["streetlight_gaps"] if ("dark_stretch", g["id"]) not in busy]}
    pools["_b"] = {x["id"]: x for x in b["buildings"]}
    yield pools
    with db(online) as c:
        photos = [r[0] for r in c.execute("select field_photo from work_orders where is_test and field_photo is not null")]
        c.execute("delete from work_orders where is_test")
    for p in photos:
        storage.delete_object(online.app.state.settings, p)


def assigned_order(online, free, kind="building"):
    oid = free[kind].pop(0)
    r = as_(online, ZN).post("/workorders", json={"area": W29, "object_type": kind, "object_id": oid})
    assert r.status_code in (200, 201), r.text
    w = r.json()
    if w["status"] != "assigned":                            # a dark stretch is Electrical work
        who = FE if kind == "dark_stretch" else FN
        r = as_(online, ZN).post(f"/workorders/{w['id']}/assign", json={"user_id": uid(online, who)})
        assert r.status_code == 200, r.text
    return w["id"], oid


def visit(online, wid, data, photo=None, user=FN):
    files = {"photo": ("visit.jpg", photo, "image/jpeg")} if photo is not None else None
    return as_(online, user).post(f"/workorders/{wid}/visit", data=data, files=files)


def offset(lat, lon, north_m):
    """a point `north_m` metres north of (lat, lon)"""
    return lat + north_m / 111_195.0, lon


# ------------------------------------------------------------------------------------------------ 1. the on-site rule
def test_onsite_distance_is_one_constant():
    assert workorders.ONSITE_M == 50.0
    hits = []
    for dp, _, fs in os.walk(os.path.join(ROOT, "backend", "app")):
        for f in fs:
            if f.endswith(".py"):
                text = open(os.path.join(dp, f), encoding="utf-8").read()
                hits += [f for _ in re.finditer(r"ONSITE_M\s*=", text)]
    assert hits == ["workorders.py"], hits
    web = open(os.path.join(ROOT, "web", "src", "pages", "WorkOrders.tsx"), encoding="utf-8").read()
    assert "onsite_rule_m" in web and not re.search(r"within 50\b", web)     # the web shows the server's number
    # the verdict itself: within ONSITE_M on site; farther or no location off site
    assert workorders.onsite_verdict(0) and workorders.onsite_verdict(49.9) and workorders.onsite_verdict(50.0)
    assert not workorders.onsite_verdict(50.1) and not workorders.onsite_verdict(None)


def test_answer_on_site_off_site_and_without_location(online, free):
    since = last_audit_id(online)
    b = free["_b"]
    # at the building itself -> on site (0 m: inside its outline)
    wid, oid = assigned_order(online, free)
    lat, lon = b[oid]["lat"], b[oid]["lon"]
    r = visit(online, wid, {"result": "confirmed", "gps_lat": lat, "gps_lon": lon, "gps_accuracy_m": 6})
    assert r.status_code == 200, r.text
    v = r.json()
    assert v["onsite"] is True and v["onsite_m"] <= 5 and v["onsite_label"] == "Answered on site" and v["onsite_rule_m"] == 50
    assert v["field_result_label"] == "Confirmed" and v["has_photo"] is False          # D75: the photo is optional
    # ~300 m north -> off site, still saved
    wid2, oid2 = assigned_order(online, free)
    plat, plon = offset(b[oid2]["lat"], b[oid2]["lon"], 300)
    v2 = visit(online, wid2, {"result": "unsure", "gps_lat": plat, "gps_lon": plon}).json()
    assert v2["status"] == "visited" and v2["onsite"] is False and 250 <= v2["onsite_m"] <= 300
    assert v2["field_result"] == "unsure" and v2["field_result_label"] == "Not sure"
    # no location (refused / plain http) -> off site, still saved
    wid3, _ = assigned_order(online, free)
    v3 = visit(online, wid3, {"result": "not_found"}).json()
    assert v3["status"] == "visited" and v3["onsite"] is False and v3["onsite_m"] is None and v3["gps"] is None
    # the verdict at the rule's edge: the distance to the OUTLINE decides (a point 40 m beyond the outline's north edge
    # is ~40 m away: on site; 70 m beyond it: off site)
    with db(online) as c:
        n_lat = c.execute("""select ST_YMax(footprint) from buildings b join areas a on a.id = b.area_id
                             where a.slug = %s and b.id = %s""", (W29, oid)).fetchone()[0]
        r_ = {"object_type": "building", "object_id": oid, "area_slug": W29, "lat": lat, "lon": lon}
        near = workorders.onsite_distance(c, r_, *offset(n_lat, lon, 40))
        far = workorders.onsite_distance(c, r_, *offset(n_lat, lon, 70))
    assert 38 <= near <= 42 and workorders.onsite_verdict(near)
    assert 68 <= far <= 72 and not workorders.onsite_verdict(far)
    # Review (Orders) and the audit log show it
    one = as_(online, ZN).get(f"/workorders/{wid}").json()
    assert one["onsite_label"] == "Answered on site"
    ev = [e for e in one["timeline"] if e["action"] == "visited"][0]
    assert ev["details"]["onsite"] is True
    rows = [r for r in audit_rows(online, since, "action = 'workorder.visit'") if r["result"] == "ok"]
    assert len(rows) == 3
    words = [audit.sentence(r) for r in rows]
    assert "answered on site" in words[0] and "(yes)" in words[0]
    assert "answered off site (" in words[1] and "m away)" in words[1] and "(not sure)" in words[1]
    assert words[2].endswith("answered off site (no location)") and "(no)" in words[2]


def test_dark_stretch_distance_is_to_its_line(online, free):
    wid, gid = assigned_order(online, free, "dark_stretch")
    with db(online) as c:
        lat, lon = c.execute("""select ST_Y(ST_PointN(g.geom, 1)), ST_X(ST_PointN(g.geom, 1)) from streetlight_gaps g
                                join areas a on a.id = g.area_id where a.slug = %s and g.id = %s""", (W29, gid)).fetchone()
    v = visit(online, wid, {"result": "confirmed", "gps_lat": lat, "gps_lon": lon}, user=FE).json()   # at one end of the stretch
    assert v["onsite"] is True and v["onsite_m"] <= 1


# ------------------------------------------------------------------------------------------------ 2. the field photo
def test_photo_limits_metadata_and_access(online, free):
    wid, _ = assigned_order(online, free)
    # refused: not a JPEG, too many pixels, too large
    png = io.BytesIO()
    from PIL import Image
    Image.new("RGB", (10, 10)).save(png, "PNG")
    r = as_(online, FN).post(f"/workorders/{wid}/visit", data={"result": "confirmed"},
                             files={"photo": ("v.png", png.getvalue(), "image/png")})
    assert r.status_code == 415 and "JPEG" in r.json()["detail"]
    r = visit(online, wid, {"result": "confirmed"}, jpeg((1600, 900)))
    assert r.status_code == 422 and "1280" in r.json()["detail"]
    big = jpeg((1280, 960), noise=True, quality=95)
    assert len(big) > fieldphoto.PHOTO_MAX_BYTES
    r = visit(online, wid, {"result": "confirmed"}, big)
    assert r.status_code == 422 and "400 KB" in r.json()["detail"]
    assert as_(online, ZN).get(f"/workorders/{wid}").json()["status"] == "assigned"          # nothing recorded
    # accepted: within the limits; GPS / camera make removed, the time kept
    taken = (date.today() - timedelta(days=1)).strftime("%Y:%m:%d") + " 10:15:00"
    ok = jpeg((1280, 960), exif_time=taken, gps=True)
    assert len(ok) <= fieldphoto.PHOTO_MAX_BYTES
    r = visit(online, wid, {"result": "confirmed"}, ok)
    assert r.status_code == 200, r.text
    v = r.json()
    from datetime import datetime
    got = datetime.fromisoformat(v["photo_taken_at"]).astimezone(fieldphoto.IST)       # the photo's own time, India time
    assert v["has_photo"] and got.strftime("%Y:%m:%d %H:%M:%S") == taken
    # who may see it: the order's zone office and its Head office; nobody else
    url = as_(online, ZN).get(f"/workorders/{wid}/photo").json()["url"]
    assert "/storage/v1/object/sign/" in url and as_(online, HEAD).get(f"/workorders/{wid}/photo").status_code == 200
    assert as_(online, FN).get(f"/workorders/{wid}/photo").status_code == 200                 # the person who took it
    for u in (HEAD_T, ZS, FN2):
        assert as_(online, u).get(f"/workorders/{wid}/photo").status_code == 403, u
    assert online.anonymous().get(f"/workorders/{wid}/photo").status_code == 401
    # the stored file: private (no public URL answers), and its only metadata is the time
    import httpx
    s = online.app.state.settings
    with db(online) as c:
        path = c.execute("select field_photo from work_orders where id = %s", (wid,)).fetchone()[0]
    assert httpx.get(f"{s.supabase_url}/storage/v1/object/public/{s.supabase_bucket}/{path}", timeout=20).status_code >= 400
    stored = httpx.get(url, timeout=30).content
    im = Image.open(io.BytesIO(stored))
    ex = im.getexif()
    assert im.size == (1280, 960) and len(stored) <= fieldphoto.PHOTO_MAX_BYTES
    assert dict(ex.get_ifd(0x8825)) == {} and 0x010f not in ex and b"PytestCam" not in stored
    assert ex.get_ifd(0x8769).get(0x9003) == taken


def test_strip_keeps_the_image_and_only_the_time():
    raw = jpeg((640, 480), exif_time="2026:10:01 08:00:00", gps=True)
    out, t = fieldphoto.prepare(raw)
    from PIL import Image
    a, b = Image.open(io.BytesIO(raw)), Image.open(io.BytesIO(out))
    assert a.tobytes() == b.tobytes()                       # lossless: the same pixels
    assert t is not None and t.strftime("%Y:%m:%d %H:%M:%S") == "2026:10:01 08:00:00"
    assert dict(b.getexif().get_ifd(0x8825)) == {} and b"PytestCam" not in out


# ------------------------------------------------------------------------------------------------ 3. the resend
def test_resent_answer_is_not_a_second_visit(online, free):
    wid, _ = assigned_order(online, free)
    since = last_audit_id(online)
    data = {"result": "confirmed", "client_id": "pytest-resend-1"}
    first = visit(online, wid, data)
    assert first.status_code == 200 and not first.json().get("already")
    again = visit(online, wid, data)                          # the phone never got the reply and sends it again
    assert again.status_code == 200 and again.json()["already"] is True and again.json()["status"] == "visited"
    other = visit(online, wid, {**data, "client_id": "pytest-resend-2"})
    assert other.status_code == 409                           # a different answer is still refused
    other_user = visit(online, wid, data, user=FN2)
    assert other_user.status_code == 403
    rows = [r for r in audit_rows(online, since, "action = 'workorder.visit'") if r["result"] == "ok"]
    assert len(rows) == 1                                     # one visit recorded, once
    with db(online) as c:
        n = c.execute("select count(*) from work_order_events where work_order_id = %s and action = 'visited'", (wid,)).fetchone()[0]
    assert n == 1


# ------------------------------------------------------------------------------------------------ 4. demo photo caps
def demo_session(online, role="head"):
    r = online.anonymous().post("/auth/demo", json={"role": role})
    assert r.status_code == 200, r.text
    tok = r.cookies.get("gc_session")
    return tok, {"Cookie": f"gc_session={tok}"}


@pytest.fixture
def demo_counts(online):
    """the demo photo rows made by this test are removed afterwards (by session)"""
    made = []
    yield made
    from app import auth
    with db(online) as c:
        for tok in made:
            c.execute("delete from demo_photos where session_hash = %s", (auth.token_hash(tok),))
            c.execute("delete from demo_photo_capped where session_hash = %s", (auth.token_hash(tok),))


def ask(online, h, i, size="640x640"):
    return online.anonymous().post("/demo/photo", headers=h, json={"pano_id": f"PYTEST_PANO_{i}", "heading": 90, "size": size})


def test_demo_photos_counted_per_session(online, demo_counts):
    tok, h = demo_session(online)
    demo_counts.append(tok)
    since = last_audit_id(online)
    first = ask(online, h, 0).json()
    assert first["capped"] is None and first["url"].startswith("https://maps.googleapis.com/maps/api/streetview?size=640x640&pano=PYTEST_PANO_0")
    assert ask(online, h, 0).json()["url"]                    # the same view again: not counted twice
    for i in range(1, demophotos.DEMO_PHOTOS_PER_SESSION):
        assert ask(online, h, i).json()["capped"] is None, i
    over = ask(online, h, 999).json()
    assert over == {"url": None, "capped": "session", "text": "Demo photo limit reached — sign in for full access."}
    assert ask(online, h, 1000).json()["capped"] == "session"
    assert ask(online, h, 5).json()["url"]                    # one already served is still shown
    with db(online) as c:
        from app import auth
        n = c.execute("select count(*) from demo_photos where session_hash = %s", (auth.token_hash(tok),)).fetchone()[0]
    assert n == demophotos.DEMO_PHOTOS_PER_SESSION
    rows = audit_rows(online, since, "action = 'demo.photo_cap'")
    assert len(rows) == 1 and rows[0]["details"]["cap"] == "session"                  # once, not per photo
    assert "reached the demo photo limit for one session" in audit.sentence(rows[0])
    # not for a signed-in user; Head office sees today's count; a zonal office doesn't
    assert as_(online, HEAD).post("/demo/photo", json={"pano_id": "x", "heading": 0}).status_code == 403
    refused = audit_rows(online, since, "action = 'demo.photo' and user_name = %s", (HEAD,))
    assert [r["result"] for r in refused] == ["denied"] and audit.sentence(refused[0]).startswith(f"{HEAD} tried to ask for a demo photo")
    today = as_(online, HEAD).get("/demo/photos/today").json()
    assert today["served"] >= demophotos.DEMO_PHOTOS_PER_SESSION and today["per_day"] == 300 and today["per_session"] == 40
    assert as_(online, ZN).get("/demo/photos/today").status_code == 403


def test_demo_photos_day_cap_and_midnight_reset(online, demo_counts, monkeypatch):
    with db(online) as c:
        served_today = c.execute("select count(*) from demo_photos where day = %s", (demophotos.today_ist(),)).fetchone()[0]
    monkeypatch.setattr(demophotos, "DEMO_PHOTOS_PER_DAY", served_today + 3)      # the day's cap three photos away
    since = last_audit_id(online)
    tok1, h1 = demo_session(online)
    tok2, h2 = demo_session(online)
    demo_counts += [tok1, tok2]
    assert all(ask(online, h1, i).json()["capped"] is None for i in range(2))
    assert ask(online, h2, 10).json()["capped"] is None                          # the third: all sessions together
    assert ask(online, h2, 11).json()["capped"] == "day"
    assert ask(online, h1, 12).json()["capped"] == "day"
    rows = audit_rows(online, since, "action = 'demo.photo_cap'")
    assert len(rows) == 2 and {r["details"]["cap"] for r in rows} == {"day"}     # one per session that met it
    # midnight India time: a new day, a new count
    tomorrow = demophotos.today_ist() + timedelta(days=1)
    monkeypatch.setattr(demophotos, "today_ist", lambda: tomorrow)
    monkeypatch.setattr(demophotos, "DEMO_PHOTOS_PER_DAY", 300)
    tok3, h3 = demo_session(online)
    demo_counts.append(tok3)
    assert ask(online, h3, 20).json()["url"]
    with db(online) as c:
        assert c.execute("select day from demo_photos where view_key like 'PYTEST_PANO_20|%%'").fetchone()[0] == tomorrow
    assert demophotos.IST.utcoffset(None) == timedelta(hours=5, minutes=30)


# ------------------------------------------------------------------------------------------------ 5. version stamp
def test_version_endpoint(online):
    git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    v = online.anonymous().get("/version").json()
    pkg = json.load(open(os.path.join(ROOT, "web", "package.json"), encoding="utf-8"))["version"]
    assert v["version"] == pkg and v["hash"] == git("rev-parse", "--short=7", "HEAD") and v["branch"] == git("branch", "--show-current")
    assert v["built_at"] and v["data_snapshot"] is None                           # signed out: no area date
    w = as_(online, HEAD).get("/version", params={"area": W29}).json()
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    assert w["data_snapshot"] == str(b["meta"]["generated"])[:10] and w["area"] == W29
    assert as_(online, HEAD_T).get("/version", params={"area": W29}).json()["data_snapshot"] is None   # another city
    assert as_(online, ZS).get("/version", params={"area": W29}).json()["data_snapshot"] is None       # another zone


def test_version_fails_loudly_without_a_commit(tmp_path, monkeypatch):
    os.makedirs(tmp_path / "web")
    (tmp_path / "web" / "package.json").write_text('{"version": "9.9.9"}', encoding="utf-8")
    monkeypatch.setattr(version, "ROOT", str(tmp_path))
    with pytest.raises(version.VersionError):
        version.read()                                        # no .git, no BUNDLE_INFO.json
    (tmp_path / "BUNDLE_INFO.json").write_text('{"commit": "abcdef1234"}', encoding="utf-8")
    with pytest.raises(version.VersionError):
        version.read()                                        # no branch / build time
    (tmp_path / "BUNDLE_INFO.json").write_text('{"commit": "abcdef1234", "branch": "fieldapp", "built_at": "2026-10-16T08:00:00+00:00"}',
                                               encoding="utf-8")
    v = version.read()
    assert v["hash"] == "abcdef1" and v["branch"] == "fieldapp" and v["source"] == "deploy bundle"


def test_reports_carry_the_version_stamp(online):
    from openpyxl import load_workbook
    v = online.app.state.version
    r = as_(online, HEAD).get(f"/areas/{W29}/report.xlsx")
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.content))
    about = {row[0].value: row[1].value for row in wb["About"].iter_rows() if row[0].value}
    assert about["Build"].startswith(f"build {v['version']} · {v['hash']} ({v['branch']}") and " · data " in about["Build"]
    assert v["hash"] in wb["About"].oddFooter.left.text
    pdf = as_(online, HEAD).get(f"/areas/{W29}/report.pdf")
    assert pdf.status_code == 200
    import pypdfium2
    doc = pypdfium2.PdfDocument(pdf.content)
    for i in (0, len(doc) - 1):                               # every page's footer: the first and the last
        text = " ".join(doc[i].get_textpage().get_text_range().split())
        assert f"build {v['version']} · {v['hash']}" in text, text[-300:]


# ------------------------------------------------------------------------------------------------ 6. Confirm ward (N)
def test_confirm_ward_list_and_bulk(online, free):
    zn = as_(online, ZN)
    made = []
    for oid in free["border"][:2]:
        w = zn.post("/workorders", json={"area": W29, "object_type": "building", "object_id": oid}).json()
        assert w["confirm_ward"], w
        made.append(w)
    assert len(made) == 2, "not enough free border buildings"
    lst = zn.get("/workorders", params={"confirm": "true", "page_size": 200}).json()
    ids = {x["id"] for x in lst["rows"]}
    assert {w["id"] for w in made} <= ids and all(x["confirm_ward"] for x in lst["rows"])
    assert lst["counts"]["confirm_ward"] >= 2
    # a ward neither offered nor of the zone: all or nothing, nothing changes
    since = last_audit_id(online)
    r = zn.post("/workorders/ward-bulk", json={"ids": [w["id"] for w in made], "ward_id": "ccmc_w076"})
    assert r.status_code == 422 and made[0]["number"] in r.json()["detail"]
    assert all(zn.get(f"/workorders/{w['id']}").json()["confirm_ward"] for w in made)
    # Field and the demo can't; another zone can't see them
    assert as_(online, FN).post("/workorders/ward-bulk", json={"ids": [made[0]["id"]], "ward_id": "ccmc_w029"}).status_code == 403
    assert as_(online, ZS).post("/workorders/ward-bulk", json={"ids": [made[0]["id"]], "ward_id": "ccmc_w029"}).status_code == 404
    # the same ward for two of them: each confirmed, one audit row per order (and none for the request itself)
    common = [x["id"] for x in made[0]["confirm_ward"]["wards"] if all(x["id"] in [y["id"] for y in w["confirm_ward"]["wards"]] for w in made[:2])]
    assert common
    r = zn.post("/workorders/ward-bulk", json={"ids": [made[0]["id"], made[1]["id"]], "ward_id": common[0]})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["count"] == 2 and all(x["ward_id"] == common[0] and x["ward_confirmed_by"] == ZN and x["confirm_ward"] is None for x in out["rows"])
    rows = audit_rows(online, since, "action = 'workorder.ward' and result = 'ok'")
    assert sorted(r["object_id"] for r in rows) == sorted(str(w["id"]) for w in made[:2])
    assert all(r["user_name"] == ZN and r["details"]["bulk"] == 2 and r["details"]["ward"].startswith("Ward ") for r in rows)
    assert "one of 2 confirmed together" in audit.sentence(rows[0])
    for w in made[:2]:
        assert any(e["action"] == "ward_confirmed" for e in zn.get(f"/workorders/{w['id']}").json()["timeline"])
    # again: they no longer wait
    r = zn.post("/workorders/ward-bulk", json={"ids": [made[0]["id"]], "ward_id": common[0]})
    assert r.status_code == 422
