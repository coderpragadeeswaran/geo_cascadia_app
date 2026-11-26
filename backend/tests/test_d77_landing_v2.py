"""D77 (branch landing-v2): the landing page's public story building and the pilot corporation's zones / wards
(GET /public/showcase/story), the asset count on /public/showcase, and "Try as <role>": a read-only demo for each of the
three roles, every change refused by the API (not only hidden in the UI)."""
import pytest

from app import showcase


def test_story_is_public_real_and_carries_no_names(online):
    showcase._cache.pop("story", None)
    r = online.anonymous().get("/public/showcase/story")
    assert r.status_code == 200, r.text
    d = r.json()
    s = d["story"]
    assert s is not None                                            # D79: a random approved candidate of the pool
    assert s["match_status"] in ("no_record", "discrepancy", "matched") and s["register"]["status"] == s["match_status"]
    assert any(x["target"] for x in s["boxes"]) and all(len(x["box"]) == 4 for x in s["boxes"])
    assert len(s["footprint"]) >= 3
    # public: no person, no photo path, no panorama id, no register record
    text = r.text
    for word in ("Collector", "(demo)", "pano_id", "field_photo", "property_id", "assigned_to", "visited_by"):
        assert word not in text, word
    if s["order"]:                                                  # a real order is the building's own
        with online.app.state.data.pool.connection() as c:
            row = c.execute("select object_id from work_orders where number = %s and not is_test", (s["order"]["number"],)).fetchone()
        assert row[0] == s["building"]
    assert d["org"]["zones"] and "Unassigned" not in d["org"]["zones"]
    assert d["org"]["wards"] == online.app.state.org.corps["ccmc"]["wards_with_shape"]


def test_showcase_has_the_asset_count(online):
    a = online.anonymous().get("/public/showcase").json()
    st = online.anonymous().get("/public/showcase/story").json()
    assert a["assets"] == st["assets"] > 0


def _demo(online, role):
    r = online.anonymous().post("/auth/demo", json={"role": role})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["role"] == role and r.json()["user"]["demo"] is True
    return {"Cookie": f"gc_session={r.cookies.get('gc_session')}"}


@pytest.mark.parametrize("role", ["head", "zonal", "field"])
def test_try_as_role_is_read_only_on_the_api(online, role):
    h = _demo(online, role)
    c = online.anonymous()
    assert c.get("/auth/me", headers=h).json()["user"]["role"] == role
    writes = [("post", "/org/zones", {"name": "Pytest demo zone"}),
              ("post", "/requests", {"lat": 11.032297, "lon": 76.979093}),
              ("patch", "/review/1", {"status": "approved"}),
              ("post", "/workorders/323/visit", {"result": "confirmed"}),
              ("post", "/workorders/323/assign", {"assignee": 3})]
    for m, path, body in writes:
        r = getattr(c, m)(path, json=body, headers=h)
        assert r.status_code == 403 and "Demo mode" in r.json()["detail"], (role, path, r.status_code, r.text)
