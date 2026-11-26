"""D79 (branch landing-v2): the landing story's candidate pool (data/landing/story_pool.json, tools/build_story_pool.py).
Every candidate's boxes are the detector's own boxes of the very view the photo is loaded at (so they line up); the
story is a random APPROVED candidate, never the one the browser saw last; steps 5-6 are real or flagged as an example;
an unapproved candidate's photo is never served; the review endpoints answer only this laptop."""
import json
import os
import shutil

import pytest

from app import evidence, showcase

STORY, PHOTO, REVIEW = "/public/showcase/story", "/public/showcase/story/photo", "/local/story-pool"


@pytest.fixture(scope="module")
def pool(online):
    return showcase.pool(online.app.state.settings)


def test_pool_is_curated_and_every_box_is_the_detectors_own_in_that_view(online, pool):
    assert 10 <= len(pool) <= 20
    assert sum(c["approved"] for c in pool) >= 3
    idx = evidence.Detections(online.app.state.settings.areas_dir).index("ward29")
    for c in pool:
        roles = [b["role"] for b in c["boxes"]]
        assert roles[0] == "building" and len(roles) >= 2 and len(set(roles)) == len(roles), c["id"]
        v = c["view"]
        assert v["size"] == "640x640" and v["fov"] == 90
        dets = idx["views"][evidence.view_key(v["pano_id"], v["heading"], v["pitch"], v["fov"])]    # a planned view
        for b in c["boxes"]:
            assert any(d["cls"] == b["cls"] and all(abs(float(d[k]) - x) < 0.06 for k, x in zip(("x1", "y1", "x2", "y2"), b["box"]))
                       for d in dets), (c["id"], b)                                             # the detector's own box
            assert b["conf"] >= (0.6 if b["cls"] == "building" else 0.5)
            assert 0 <= b["box"][0] < b["box"][2] <= 640 and 0 <= b["box"][1] < b["box"][3] <= 640
        assert not any("http" in json.dumps(x) for x in c.values())                               # no image, no URL


def test_story_is_a_random_approved_candidate_never_the_last_one(online, pool):
    approved = {c["id"] for c in pool if c["approved"]}
    seen = set()
    for _ in range(12):
        r = online.anonymous().get(STORY, params={"not": "w1252505120-75"})
        assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
        s = r.json()["story"]
        assert s["id"] in approved and s["id"] != "w1252505120-75"
        seen.add(s["id"])
        for word in ("pano_id", "property_id", "Collector", "assigned_to", "visited_by", "field_photo"):
            assert word not in r.text, word
    assert len(seen) >= 2                                                                         # it does change


def test_steps_5_6_are_real_or_flagged_as_an_example(online, pool):
    with online.app.state.data.pool.connection() as c:
        real = dict(c.execute("""select object_id, min(number) from work_orders where area_slug = 'ward29'
                                 and object_type = 'building' and not is_test group by object_id""").fetchall())
        placed = {r[0]: (r[1], r[2]) for r in c.execute(
            """select p.object_id, z.name, w.number from placements p left join zones z on z.id = p.zone_id
               left join wards w on w.id = p.ward_id where p.area_slug = 'ward29' and p.object_type = 'building'""")}
    bundle = online.app.state.data.read(lambda s: s.bundle("ward29"))[0]
    for cand in pool:
        s = showcase._public_story(_Req(online), bundle, cand)
        if cand["building"] in real:
            assert s["order"]["number"] == real[cand["building"]]
        else:
            assert s["order"] is None and s["example"] is True
            assert (s["route"]["zone"], s["route"]["ward"]) == placed.get(cand["building"], (None, None))
        assert "missing_record" not in s["register"]["differs"]


class _Req:
    """the bits of a request _public_story reads"""
    def __init__(self, online):
        self.app = online.app


def test_unapproved_or_unknown_candidate_gets_no_photo_and_is_not_counted(online, pool):
    from app import demophotos
    addr = demophotos.LANDING_PREFIX + online.app.state.audit.address.hash("testclient")
    with online.app.state.data.pool.connection() as c:
        n = c.execute("select count(*) from demo_photos where session_hash = %s", (addr,)).fetchone()[0]
    off = next((c["id"] for c in pool if not c["approved"]), None)
    for body in ({"id": "nope"}, {"id": off} if off else {"id": "nope2"}, None):
        r = online.anonymous().post(PHOTO, json=body) if body else online.anonymous().post(PHOTO)
        assert r.status_code == 200 and r.json()["url"] is None
    with online.app.state.data.pool.connection() as c:
        assert c.execute("select count(*) from demo_photos where session_hash = %s", (addr,)).fetchone()[0] == n


def test_review_is_only_for_this_laptop_and_saves_only_the_flag(online, pool, tmp_path, monkeypatch):
    assert online.anonymous().get(REVIEW).status_code == 403                                     # "testclient" is not loopback
    monkeypatch.setattr(showcase, "LOOPBACK", showcase.LOOPBACK | {"testclient"})
    assert online.anonymous().get(REVIEW, headers={"cf-connecting-ip": "1.2.3.4"}).status_code == 403   # via a tunnel
    src = os.path.join(online.app.state.settings.data_dir, *showcase.POOL_FILE)
    tmp = tmp_path / "story_pool.json"
    shutil.copy(src, tmp)
    monkeypatch.setattr(showcase, "POOL_FILE", (str(tmp),))
    showcase._cache.pop("pool", None)
    r = online.anonymous().get(REVIEW)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    d = r.json()
    assert len(d["candidates"]) == len(pool) and all(c["url"] is None or c["url"].startswith("https://maps.googleapis.com/") for c in d["candidates"])
    cid = d["candidates"][0]["id"]
    before = json.loads(tmp.read_text(encoding="utf-8"))
    flip = not d["candidates"][0]["approved"]
    assert online.anonymous().put(f"{REVIEW}/{cid}", json={"approved": flip}).json()["approved"] is flip
    after = json.loads(tmp.read_text(encoding="utf-8"))
    changed = [(a["id"], k) for a, b in zip(before["candidates"], after["candidates"]) for k in a if a[k] != b[k]]
    assert changed == [(cid, "approved")]                                                         # nothing else written
    assert online.anonymous().put(f"{REVIEW}/missing", json={"approved": True}).status_code == 404
    showcase._cache.pop("pool", None)
