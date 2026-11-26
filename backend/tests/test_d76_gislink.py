"""D76 (branch gislink): the GIS link (OGC API – Features, read only) and the personal GIS access keys: who reads what
(Head office its city, a zonal office its zone, Field nothing; revoked / expired / wrong keys), the fields (the Excel
columns + area + source, nothing personal, no photo or Street View URL), paging, the GeoPackage, the audit (once per key
per hour), and the D76 test-isolation fix (the offline app no longer switches map data off for later tests).

Keys are made by pytest.* users only (test rows), removed at the end; nothing else is written."""
import io
import json
import os
import re
import tempfile
import time

import pytest

from app import audit, gis, report

W29 = "ward29"
HEAD, HEAD_T = "pytest.head.ccmc", "pytest.head.tcmc"
ZN, ZS, FN = "pytest.zonal.north", "pytest.zonal.south", "pytest.field.north"
EXCEL = {"buildings": report.BUILDING_COLS, "streetlights": report.ASSET_COLS, "utility_poles": report.ASSET_COLS,
         "dark_stretches": report.STRETCH_COLS, "sign_businesses": report.SHOP_COLS}


def db(online):
    return online.app.state.data.pool.connection()


@pytest.fixture(scope="module")
def keys(online):
    """one key per user (made through the API), all removed at the end"""
    made = {}
    for u in (HEAD, HEAD_T, ZN, ZS):
        r = online.as_user(u).post("/gis/keys", json={"label": "pytest"})
        assert r.status_code == 201, r.text
        made[u] = r.json()
    yield made
    with db(online) as c:
        c.execute("delete from gis_keys where user_id in (select id from users where username like 'pytest.%%')")


def ogc(online, key, path, **params):
    return online.anonymous().get(path, params=params, headers={"X-GIS-Key": key})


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


# ------------------------------------------------------------------------------------------------ keys
def test_key_is_shown_once_stored_hashed_and_for_offices_only(online, keys):
    k = keys[HEAD]
    assert k["key"].startswith("gck_") and len(k["key"]) > 40 and k["prefix"] == k["key"][:10]
    assert k["landing"].endswith("/ogc") and k["qgis_url"].endswith(f"/ogc?key={k['key']}")
    listed = online.as_user(HEAD).get("/gis/keys").json()["keys"]
    assert any(x["id"] == k["id"] and x["active"] for x in listed) and "key" not in json.dumps(listed).replace('"key_', "")
    with db(online) as c:
        h = c.execute("select key_hash from gis_keys where id = %s", (k["id"],)).fetchone()[0]
    assert h == gis.key_hash(k["key"]) and k["key"] not in h
    assert k["expires_at"][:10] > time.strftime("%Y-%m-%d")                     # 30 days ahead
    r = online.as_user(FN).post("/gis/keys", json={})
    assert r.status_code == 403 and "Head office and zonal offices" in r.json()["detail"]
    # a demo session changes nothing: no key
    tok = online.anonymous().post("/auth/demo", json={"role": "head"}).cookies.get("gc_session")
    r = online.anonymous().post("/gis/keys", json={}, headers={"Cookie": f"gc_session={tok}"})
    assert r.status_code == 403


def test_key_ways_in_and_refusals(online, keys):
    k = keys[HEAD]["key"]
    a = online.anonymous()
    assert a.get("/ogc", headers={"X-GIS-Key": k}).status_code == 200
    assert a.get("/ogc", headers={"Authorization": f"Bearer {k}"}).status_code == 200
    assert a.get("/ogc", params={"key": k}).status_code == 200                       # QGIS / GDAL
    assert online.as_user(HEAD).get("/ogc").status_code == 200                       # the app's sign-in
    r = a.get("/ogc")
    assert r.status_code == 401 and "GIS access key" in r.json()["detail"]
    r = a.get("/ogc", headers={"X-GIS-Key": "gck_not-a-real-key"})
    assert r.status_code == 401 and "isn't valid" in r.json()["detail"]
    r = online.as_user(FN).get("/ogc/collections")
    assert r.status_code == 403 and "Head office and zonal offices" in r.json()["detail"]
    # revoked and expired keys stop at once
    extra = online.as_user(HEAD).post("/gis/keys", json={"label": "pytest revoke"}).json()
    assert ogc(online, extra["key"], "/ogc").status_code == 200
    assert online.as_user(HEAD).delete(f"/gis/keys/{extra['id']}").json()["active"] is False
    assert ogc(online, extra["key"], "/ogc").status_code == 401
    assert online.as_user(ZN).delete(f"/gis/keys/{keys[HEAD]['id']}").status_code == 404   # not yours
    old = online.as_user(HEAD).post("/gis/keys", json={"label": "pytest expire"}).json()
    with db(online) as c:
        c.execute("update gis_keys set expires_at = now() - interval '1 minute' where id = %s", (old["id"],))
    assert ogc(online, old["key"], "/ogc").status_code == 401
    # at most 5 active keys
    for i in range(5):
        online.as_user(ZS).post("/gis/keys", json={"label": f"pytest {i}"})
    r = online.as_user(ZS).post("/gis/keys", json={"label": "pytest too many"})
    assert r.status_code == 409 and "Revoke one first" in r.json()["detail"]


# ------------------------------------------------------------------------------------------------ scope
def test_scope_follows_the_role(online, keys):
    k = lambda u: keys[u]["key"]
    cols = [c["id"] for c in ogc(online, k(HEAD), "/ogc/collections").json()["collections"]]
    assert cols == ["buildings", "streetlights", "utility_poles", "dark_stretches", "sign_businesses", "wards", "zones", "city_outline"]
    zcols = [c["id"] for c in ogc(online, k(ZN), "/ogc/collections").json()["collections"]]
    assert "city_outline" not in zcols and ogc(online, k(ZN), "/ogc/collections/city_outline/items").status_code == 403
    # Head office: Ward 29 (373 buildings); North zone: the same; South zone: Ward 29 is outside its zone; Trichy: not its city
    assert ogc(online, k(HEAD), "/ogc/collections/buildings/items", area=W29).json()["numberMatched"] == 373
    assert ogc(online, k(ZN), "/ogc/collections/buildings/items", area=W29).json()["numberMatched"] == 373
    assert ogc(online, k(ZS), "/ogc/collections/buildings/items", area=W29).status_code == 403
    assert ogc(online, k(HEAD_T), "/ogc/collections/buildings/items", area=W29).status_code == 403
    south = ogc(online, k(ZS), "/ogc/collections/buildings/items", limit=1000).json()
    assert not any(f["properties"]["area"] == W29 for f in south["features"])
    trichy = ogc(online, k(HEAD_T), "/ogc/collections/buildings/items", limit=1000).json()
    assert trichy["numberMatched"] > 0 and not any(f["properties"]["area"] == W29 for f in trichy["features"])
    # wards / zones: Head office its corporation's, a zonal office its zone's
    hw = ogc(online, k(HEAD), "/ogc/collections/wards/items", limit=1000).json()
    zw = ogc(online, k(ZN), "/ogc/collections/wards/items", limit=1000).json()
    assert hw["numberMatched"] == 100 and 0 < zw["numberMatched"] < 100
    assert {f["properties"]["zone_id"] for f in zw["features"]} == {"ccmc_north"}
    assert [f["id"] for f in ogc(online, k(ZN), "/ogc/collections/zones/items").json()["features"]] == ["ccmc_north"]
    assert ogc(online, k(HEAD_T), "/ogc/collections/wards/items", limit=1000).json()["numberMatched"] == 65   # Trichy
    # one feature, and one outside the scope
    fid = ogc(online, k(HEAD), "/ogc/collections/buildings/items", area=W29, limit=1).json()["features"][0]["id"]
    assert ogc(online, k(HEAD), f"/ogc/collections/buildings/items/{fid}").json()["id"] == fid
    assert ogc(online, k(HEAD_T), f"/ogc/collections/buildings/items/{fid}").status_code == 404


# ------------------------------------------------------------------------------------------------ fields
def test_fields_are_the_excel_columns_and_nothing_personal(online, keys):
    k = keys[HEAD]["key"]
    seen = {}
    for cid, cols in EXCEL.items():
        feats = ogc(online, k, f"/ogc/collections/{cid}/items", area=W29, limit=1000).json()["features"]
        assert feats, cid
        for f in feats:
            assert list(f["properties"]) == ["area", *cols, "source"], (cid, list(f["properties"]))
            assert f["properties"]["source"].startswith("Google Street View-derived")
        seen[cid] = len(feats)
    assert seen["buildings"] == 373 and seen["streetlights"] + seen["utility_poles"] == 262 and seen["dark_stretches"] == 11
    text = json.dumps([ogc(online, k, f"/ogc/collections/{c}/items", area=W29, limit=1000).json() for c in EXCEL], ensure_ascii=False)
    for bad in ("owner", "Owner", "pano", "streetview", "photo", "evidence", "heading", "appeal", "assessment_no"):
        assert bad not in text, bad
    urls = set(re.findall(r'https?://[^"\s]+', text))
    assert urls and all(u.startswith("https://www.google.com/maps/search/?api=1&query=") or "/ogc/" in u for u in urls), \
        [u for u in urls if "maps/search" not in u and "/ogc/" not in u][:3]
    # the geography layers say where their outlines come from
    for cid in ("wards", "zones", "city_outline"):
        f = ogc(online, k, f"/ogc/collections/{cid}/items", limit=1).json()["features"][0]
        assert f["properties"]["source"], cid
    assert "OpenCity" in ogc(online, k, "/ogc/collections/wards/items", limit=1).json()["features"][0]["properties"]["source"]


# ------------------------------------------------------------------------------------------------ paging, bbox
def test_paging_and_bbox(online, keys):
    k = keys[HEAD]["key"]
    a = online.anonymous()
    p1 = a.get("/ogc/collections/buildings/items", params={"key": k, "area": W29, "limit": 150}).json()
    assert p1["numberMatched"] == 373 and p1["numberReturned"] == 150
    nxt = next(l["href"] for l in p1["links"] if l["rel"] == "next")
    assert "offset=150" in nxt and f"key={k}" in nxt                     # the key travels with the links (QGIS)
    ids = [f["id"] for f in p1["features"]]
    p3 = a.get("/ogc/collections/buildings/items", params={"key": k, "area": W29, "limit": 150, "offset": 300}).json()
    assert p3["numberReturned"] == 73 and not any(l["rel"] == "next" for l in p3["links"]) and any(l["rel"] == "prev" for l in p3["links"])
    p2 = a.get("/ogc/collections/buildings/items", params={"key": k, "area": W29, "limit": 150, "offset": 150}).json()
    allids = ids + [f["id"] for f in p2["features"]] + [f["id"] for f in p3["features"]]
    assert len(allids) == len(set(allids)) == 373
    assert a.get("/ogc/collections/buildings/items", params={"key": k, "limit": 5000}).json()["numberReturned"] <= gis.LIMIT_MAX
    small = a.get("/ogc/collections/buildings/items", params={"key": k, "area": W29, "bbox": "76.9740,11.0310,76.9750,11.0320"}).json()
    assert 0 < small["numberMatched"] < 373
    assert a.get("/ogc/collections/buildings/items", params={"key": k, "bbox": "1,2,3"}).status_code == 400
    doc = a.get("/ogc/collections/buildings", params={"key": k}).json()
    assert doc["crs"] == [gis.CRS84] and len(doc["extent"]["spatial"]["bbox"][0]) == 4
    r = a.get("/ogc/collections/buildings/items", params={"key": k, "area": W29, "limit": 1})
    assert r.headers["content-type"].startswith("application/geo+json")
    assert a.get("/ogc/conformance", params={"key": k}).json()["conformsTo"] == gis.CONFORMS


# ------------------------------------------------------------------------------------------------ GeoPackage
def test_geopackage(online, keys):
    import pyogrio
    r = online.anonymous().get("/ogc/geopackage", params={"area": W29}, headers={"X-GIS-Key": keys[ZN]["key"]})
    assert r.status_code == 200 and r.headers["content-type"] == "application/geopackage+sqlite3"
    with tempfile.TemporaryDirectory() as t:
        p = os.path.join(t, "w29.gpkg")
        open(p, "wb").write(r.content)
        layers = {l[0]: pyogrio.read_info(p, layer=l[0])["features"] for l in pyogrio.list_layers(p)}
        assert layers["buildings"] == 373 and layers["streetlights"] + layers["utility_poles"] == 262
        assert layers["dark_stretches"] == 11 and layers["wards"] >= 1 and layers["zones"] == 1 and "city_outline" not in layers
        info = pyogrio.read_info(p, layer="buildings")
        assert list(info["fields"]) == ["feature_id", "area", *report.BUILDING_COLS, "source"]
    assert online.anonymous().get("/ogc/geopackage", params={"area": W29}, headers={"X-GIS-Key": keys[ZS]["key"]}).status_code == 403
    assert online.as_user(FN).get("/ogc/geopackage", params={"area": W29}).status_code == 403
    assert online.as_user(HEAD).get("/ogc/geopackage", params={"area": W29}).status_code == 200        # the app's button


# ------------------------------------------------------------------------------------------------ audit
def test_reads_are_logged_once_per_key_per_hour(online, keys):
    online.app.state.gis_seen = {}
    since = last_audit_id(online)
    k = keys[ZN]["key"]
    for _ in range(3):
        ogc(online, k, "/ogc/collections/buildings/items", area=W29, limit=5)
    ogc(online, k, "/ogc/collections")
    ogc(online, keys[HEAD]["key"], "/ogc")
    online.as_user(ZN).get("/ogc")                                           # the sign-in: its own hour row
    online.anonymous().get("/ogc/geopackage", params={"area": W29}, headers={"X-GIS-Key": k})
    online.anonymous().get("/ogc/geopackage", params={"area": W29}, headers={"X-GIS-Key": k})
    reads = audit_rows(online, since, "action = 'gis.read'")
    assert [(r["user_name"], r["details"].get("via")) for r in reads] == [(ZN, "GIS key"), (HEAD, "GIS key"), (ZN, "sign-in")]
    assert "with the GIS key gck_" in audit.sentence(reads[0]) and keys[ZN]["key"] not in json.dumps(reads, default=str)
    downs = audit_rows(online, since, "action = 'gis.download'")
    assert len(downs) == 2 and downs[0]["area"] == W29
    made = audit_rows(online, 0, "action = 'gis.key_create' and object_id = %s", (str(keys[ZN]["id"]),))
    assert len(made) == 1 and keys[ZN]["key"] not in json.dumps(made, default=str)


# ------------------------------------------------------------------------------------------------ test isolation (item 3)
def test_offline_app_leaves_map_data_on(online, offline):
    """using the offline app inside a test no longer switches map data off for the tests after it"""
    assert offline.get("/auth/me").json()["offline"] is True
    from app import mapdata
    assert mapdata._POOL is not online.app.state.data.pool      # inside the offline test: the offline app's own state


def test_map_data_is_back_after_the_offline_test(online):
    from app import mapdata
    assert mapdata._POOL is online.app.state.data.pool
    assert online.as_user(HEAD).get("/mapdata").json()["cities"]


def test_keys_never_reach_the_logs(online):
    """a key given as ?key= (QGIS) is hidden in the access log and every app log line"""
    import logging
    assert gis.redact('127.0.0.1 - "GET /ogc/collections?area=ward29&key=gck_AbCdEf0123456789xyz HTTP/1.1" 200') \
        == '127.0.0.1 - "GET /ogc/collections?area=ward29&key=[hidden] HTTP/1.1" 200'
    assert gis.redact("Bearer gck_AbCdEf0123456789xyz") == "Bearer gck_[hidden]"
    rec = logging.LogRecord("uvicorn.access", logging.INFO, __file__, 1, '%s - "%s %s HTTP/%s" %d',
                            ("127.0.0.1:5", "GET", "/ogc?key=gck_secretsecretsecret", "1.1", 200), None)
    for f in logging.getLogger("uvicorn.access").filters:
        f.filter(rec)
    assert "gck_secret" not in rec.getMessage() and "key=[hidden]" in rec.getMessage()
