"""D78 (branch landing-v2): the landing page's live story photo (POST /public/showcase/story/photo) — counted under the
demo photo caps, the live Google URL, nothing stored, no-store answer, a retired panorama never asked for — and the
story answer's new parts for the hero's mini-screens: the zones' outlines and the real work orders (no names)."""
import pytest

from app import demophotos, photos, showcase

PHOTO = "/public/showcase/story/photo"


def addr_rows(online):
    """this test client's rows (the address 'testclient', hashed like the endpoint does)"""
    sh = demophotos.LANDING_PREFIX + online.app.state.audit.address.hash("testclient")
    with online.app.state.data.pool.connection() as c:
        return sh, c.execute("select view_key, day from demo_photos where session_hash = %s order by served_at", (sh,)).fetchall()


@pytest.fixture
def clean(online):
    sh, _ = addr_rows(online)
    yield sh
    with online.app.state.data.pool.connection() as c:
        c.execute("delete from demo_photos where session_hash = %s", (sh,))


def test_story_answer_has_zone_outlines_and_real_orders_without_names(online):
    showcase._cache.pop("story", None)
    r = online.anonymous().get("/public/showcase/story")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["org"]["pilot_zone"] == "North"
    shapes = d["org"]["shapes"]
    assert {s["name"] for s in shapes} == set(d["org"]["zones"])
    assert all(len(ring) >= 4 for s in shapes for ring in s["rings"])
    assert len(r.content) < 60_000                                 # the outlines are simplified
    orders = d["orders"]
    assert 3 <= len(orders) <= 6 and orders[0]["number"] == showcase._first_confirmed(online)     # the hero's, not the story's
    assert orders[0]["result"] == "confirmed" and orders[0]["visited"]
    assert sum(o["demo_field"] for o in orders) >= 3                  # the Field Officer's job list
    with online.app.state.data.pool.connection() as c:
        for o in orders:
            row = c.execute("select kind, street, assigned_to is not null, is_test from work_orders where number = %s and not is_test",
                            (o["number"],)).fetchone()
            assert row and row[0] == o["kind"] and row[1] == o["street"] and row[2] and not row[3]
    for word in ("Collector", "(demo)", "pano_id", "field_photo", "assigned_to", "visited_by", "username"):
        assert word not in r.text, word


def story_id(online):
    return online.anonymous().get("/public/showcase/story").json()["story"]["id"]


def test_photo_is_counted_live_and_never_stored(online, clean):
    sid = story_id(online)
    before = addr_rows(online)[1]
    r = online.anonymous().post(PHOTO, json={"id": sid})
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    d = r.json()
    assert d["capped"] is None and d["attribution"] == "Google"
    assert d["url"].startswith("https://maps.googleapis.com/maps/api/streetview?size=640x640&pano=")
    assert "return_error_code=true" in d["url"]
    v = next(c["view"] for c in showcase.pool(online.app.state.settings) if c["id"] == sid)
    assert v["pano_id"] in d["url"] and f"heading={v['heading']:g}" in d["url"] and "fov=90" in d["url"]
    # every load counts (one Street View image each); the row holds no image and no URL
    online.anonymous().post(PHOTO, json={"id": sid})
    rows = addr_rows(online)[1]
    assert len(rows) == len(before) + 2
    assert all("http" not in k and "key=" not in k for k, _ in rows)
    # the story answer itself still carries no panorama id
    assert v["pano_id"] not in online.anonymous().get("/public/showcase/story").text


def test_photo_caps_per_address_and_per_day(online, clean, monkeypatch):
    sid = story_id(online)
    n = len(addr_rows(online)[1])
    monkeypatch.setattr(demophotos, "DEMO_PHOTOS_PER_SESSION", n + 1)
    assert online.anonymous().post(PHOTO, json={"id": sid}).json()["url"]
    over = online.anonymous().post(PHOTO, json={"id": sid}).json()
    assert over == {"url": None, "capped": "session", "attribution": "Google"}
    monkeypatch.setattr(demophotos, "DEMO_PHOTOS_PER_SESSION", 10_000)
    with online.app.state.data.pool.connection() as c:
        served = c.execute("select count(*) from demo_photos where day = %s", (demophotos.today_ist(),)).fetchone()[0]
    monkeypatch.setattr(demophotos, "DEMO_PHOTOS_PER_DAY", served)          # the day's cap reached
    assert online.anonymous().post(PHOTO, json={"id": sid}).json()["capped"] == "day"
    with online.app.state.data.pool.connection() as c:
        u = demophotos.usage(c, demophotos.today_ist())
    assert u["landing"] >= 1 and u["landing"] <= u["served"]


def test_retired_panorama_is_never_asked_for(online, clean, monkeypatch):
    sid = story_id(online)
    monkeypatch.setattr(photos, "status", lambda *a, **k: {"served": False, "current": None})
    n = len(addr_rows(online)[1])
    assert online.anonymous().post(PHOTO, json={"id": sid}).json() == {"url": None, "capped": None, "attribution": "Google"}
    assert len(addr_rows(online)[1]) == n                                  # not counted either


def test_no_browser_key_no_photo(online, clean, monkeypatch):
    sid = story_id(online)
    monkeypatch.setattr(online.app.state.settings, "maps_browser_key", "")
    assert online.anonymous().post(PHOTO, json={"id": sid}).json()["url"] is None
