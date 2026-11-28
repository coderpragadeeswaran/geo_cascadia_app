"""D76: the GIS link — a read-only OGC API – Features service (/ogc) for QGIS, ArcGIS Pro and GDAL, a GeoPackage download,
and the personal GIS access keys that open them.

Collections (GeoJSON, CRS84 = WGS84 longitude / latitude):
  buildings, streetlights, utility_poles, dark_stretches, sign_businesses — one feature per row of the Excel report's
      sheets, with EXACTLY the Excel columns (gisexport.features; report.content). The buildings layer lists every
      analysed building (the Excel sheet only those with a finding; the columns are the same). Plus two fields: `area`
      (the analysed area, a filter) and `source` (where the feature comes from: Street View-derived / OSM / Microsoft).
      Never: owner names (the synthetic register's owner is never read), photos, Street View URLs or panorama ids.
  wards, zones, city_outline — the ward / zone / corporation outlines (OpenCity, OpenStreetMap, the TN Gazette).

Who sees what (the app's own rules, auth.visible_slugs): Head office its city, a zonal office its zone (no
city_outline), Field nothing. A request is opened by a personal GIS access key (header X-GIS-Key, "Authorization:
Bearer …", or ?key= for QGIS) or by the app's sign-in. A key is shown once, stored as its SHA-256, expires after
KEY_DAYS, can be revoked, and stops at once when its user is switched off. Reads are logged once per key (or sign-in)
per hour, not per request; key changes and GeoPackage downloads are logged each time.
"""
import hashlib
import io
import os
import re
import secrets
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter(tags=["gis"])
KEY_PREFIX = "gck_"
KEY_DAYS = 30
MAX_KEYS = 5                       # active keys per user
LIMIT_DEFAULT, LIMIT_MAX = 100, 1000
CACHE_S = 1800                     # computed layers are kept 30 minutes (and redone when the area's export changes)
CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84"
GEOJSON = "application/geo+json"
CONFORMS = ["http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core",
            "http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/geojson"]
SV = "Google Street View-derived (detected in Street View photos by GEO-CASCADIA; imagery not reproduced)"
FOOTPRINT = {"osm": "outline © OpenStreetMap contributors (ODbL)",
             "microsoft": "outline © Microsoft Global ML Building Footprints (ODbL)",
             "overture": "outline © Overture Maps Foundation"}
COLLECTIONS = {   # id: (title, description, the gisexport layer it comes from)
    "buildings": ("Buildings", "Every analysed building, with the Excel report's columns. Register: sample data (no real register provided)", "buildings"),
    "streetlights": ("Streetlights", "Streetlights seen in Street View, with the Excel report's columns", "poles_streetlights"),
    "utility_poles": ("Utility poles", "Poles with no lamp seen, with the Excel report's columns", "poles_streetlights"),
    "dark_stretches": ("Possible dark stretches", "Road stretches with no streetlight seen, by priority (Excel columns)", "dark_stretches"),
    "sign_businesses": ("Businesses read from signs", "Businesses our camera read from shop signs, and their OpenStreetMap match (Excel columns)", "businesses_vs_osm"),
    "wards": ("Wards", "Ward outlines with their zone", None),
    "zones": ("Zones", "Zone outlines (the union of their wards) with their Gazette committee", None),
    "city_outline": ("City outline", "The corporation's outline", None),
}
FINDINGS = ("buildings", "streetlights", "utility_poles", "dark_stretches", "sign_businesses")


# ------------------------------------------------------------------------------------------------ keys
import logging
import re as _re

KEY_IN_TEXT = _re.compile(r"((?:[?&]|)key=)[^&\s\"']+|gck_[A-Za-z0-9_-]{8,}")


def redact(text):
    """'…/ogc?key=gck_abc…' -> '…/ogc?key=[hidden]' (any GIS key anywhere in a log line)"""
    return KEY_IN_TEXT.sub(lambda m: (m.group(1) + "[hidden]") if m.group(1) else "gck_[hidden]", text)


class _Redact(logging.Filter):
    def filter(self, record):
        if record.args:
            record.args = tuple(redact(a) if isinstance(a, str) else a for a in record.args)
        if isinstance(record.msg, str):
            record.msg = redact(record.msg)
        return True


def install_log_redaction():
    """uvicorn's access log prints each request's path with its query: a key given as ?key= would be written there"""
    for name in ("uvicorn.access", "uvicorn.error", "geo_cascadia"):
        lg = logging.getLogger(name)
        if not any(isinstance(f, _Redact) for f in lg.filters):
            lg.addFilter(_Redact())
def key_hash(key):
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def key_from(request):
    """the GIS key a request carries: header X-GIS-Key, Authorization: Bearer gck_…, or ?key= (QGIS, GDAL)"""
    k = request.headers.get("x-gis-key")
    if not k:
        a = request.headers.get("authorization") or ""
        if a.lower().startswith("bearer ") and a[7:].strip().startswith(KEY_PREFIX):
            k = a[7:].strip()
    return (k or request.query_params.get("key") or "").strip() or None


def principal(request: Request):
    """who reads the GIS link: the key's user, else the app's sign-in (None: neither). A key that is not valid is refused
    (401) even when a sign-in is present: a GIS client must know its key is wrong."""
    if hasattr(request.state, "principal"):
        return request.state.principal
    k = key_from(request)
    if not k:
        return auth.current(request)
    D = request.app.state.data
    if not D.db_online:
        p = auth.OFFLINE
    else:
        org = request.app.state.org
        org.ensure(D.pool)
        with D.pool.connection() as c:
            row = c.execute("""select u.id, u.username, u.name, u.title, u.role, u.corporation_id, u.zone_id,
                                      extract(epoch from g.expires_at), u.department, u.must_change_password, false, g.id, g.prefix
                               from gis_keys g join users u on u.id = g.user_id
                               where g.key_hash = %s and g.revoked_at is null and g.expires_at > now() and u.active""",
                            (key_hash(k),)).fetchone()
            if row:
                c.execute("update gis_keys set last_used_at = now() where id = %s and (last_used_at is null or "
                          "last_used_at < now() - interval '1 minute')", (row[11],))
        if not row:
            raise HTTPException(401, detail="This GIS access key isn't valid: it was revoked, it expired, or it is "
                                            "mistyped. Make a new one in the app (Settings → Connect GIS software).")
        p = auth.principal_from(row[:11], org)
        p.gis_key = row[11]
        p.gis_prefix = row[12]
    request.state.principal = p
    return p


def guard(request: Request):
    """called by auth.guard for the /ogc routes: Head office or a zonal office, by key or sign-in"""
    p = principal(request)
    if p is None:
        raise HTTPException(401, detail="Use a GIS access key (in the app: Settings → Connect GIS software) or sign in.")
    if p.role == "offline":
        from .store import OfflineError
        raise OfflineError("The database is not reachable: the GIS link comes back with it.")
    if p.must_change:
        raise auth.forbidden("Choose a new password first: you signed in with a temporary one.")
    if p.role not in ("head", "zonal"):
        raise auth.forbidden("GIS access is for Head office and zonal offices." if p.role == "field"
                             else "The GIS link is for a city's offices.")


class KeyIn(BaseModel):
    label: Optional[str] = Field(None, max_length=60, description="a name to recognise it, e.g. 'QGIS office PC'")


def _key_public(r):
    iso = lambda v: v.isoformat() if v else None
    now = datetime.now(timezone.utc)
    return {"id": r[0], "prefix": r[1], "label": r[2], "created_at": iso(r[3]), "expires_at": iso(r[4]),
            "revoked_at": iso(r[5]), "last_used_at": iso(r[6]), "active": r[5] is None and r[4] > now}


@router.get("/gis/keys")
def keys_list(request: Request):
    """the signed-in user's own GIS access keys (never the keys themselves)"""
    p = auth.need_principal(request)
    with request.app.state.data.pool.connection() as c:
        rows = c.execute("""select id, prefix, label, created_at, expires_at, revoked_at, last_used_at from gis_keys
                            where user_id = %s order by created_at desc""", (p.id,)).fetchall()
    return {"offline": False, "keys": [_key_public(r) for r in rows], "days": KEY_DAYS, "max_active": MAX_KEYS}


@router.post("/gis/keys", status_code=201)
def keys_create(body: KeyIn, request: Request):
    """a new personal read-only GIS access key: shown ONCE in this answer, stored only as its hash"""
    p = auth.need_principal(request)
    if p.role not in ("head", "zonal"):
        raise auth.forbidden("GIS access is for Head office and zonal offices.")
    key = KEY_PREFIX + secrets.token_urlsafe(32)
    prefix = key[:len(KEY_PREFIX) + 6]
    label = (body.label or "").strip() or None
    with request.app.state.data.pool.connection() as c:
        n = c.execute("select count(*) from gis_keys where user_id = %s and revoked_at is null and expires_at > now()",
                      (p.id,)).fetchone()[0]
        if n >= MAX_KEYS:
            raise HTTPException(409, f"You already have {MAX_KEYS} active GIS keys. Revoke one first.")
        r = c.execute("""insert into gis_keys (user_id, key_hash, prefix, label, expires_at, is_test)
                         values (%s, %s, %s, %s, now() + make_interval(days => %s), %s)
                         returning id, prefix, label, created_at, expires_at, revoked_at, last_used_at""",
                      (p.id, key_hash(key), prefix, label, KEY_DAYS, audit.is_test_request(request.scope, p))).fetchone()
    out = _key_public(r)
    audit.note(request, object_type="gis_key", object_id=str(r[0]), key_prefix=prefix, expires=out["expires_at"][:10])
    base = _base(request)
    return {"offline": False, **out, "key": key, "landing": f"{base}/ogc", "qgis_url": f"{base}/ogc?key={key}"}


@router.delete("/gis/keys/{kid}")
def keys_revoke(kid: int, request: Request):
    p = auth.need_principal(request)
    with request.app.state.data.pool.connection() as c:
        r = c.execute("""update gis_keys set revoked_at = coalesce(revoked_at, now()) where id = %s and user_id = %s
                         returning id, prefix, label, created_at, expires_at, revoked_at, last_used_at""", (kid, p.id)).fetchone()
    if not r:
        raise HTTPException(404, "That GIS key is not yours, or it doesn't exist.")
    audit.note(request, key_prefix=r[1])
    return {"offline": False, **_key_public(r)}


# ------------------------------------------------------------------------------------------------ the data
class Layers:
    """per area: the finding collections' features (computed from the report's rows, kept CACHE_S); per corporation:
    wards / zones / city outline"""

    def __init__(self):
        self._lock = threading.Lock()
        self._areas = {}
        self._geo = {}

    def area(self, app, slug):
        D = app.state.data
        path = os.path.join(app.state.settings.areas_dir, slug, "export.json")
        stamp = os.path.getmtime(path) if os.path.isfile(path) else 0
        with self._lock:
            hit = self._areas.get(slug)
        if hit and hit[0] == stamp and time.monotonic() - hit[1] < CACHE_S:
            return hit[2]
        from . import gisexport, report

        def fn(s):
            b = s.bundle(slug)
            if not b:
                return None
            c = report.content(s, b, app.state.runfiles.get(slug), app.state.model_card.get(), app.state.settings.areas_dir,
                               all_buildings=True)
            return b, c, gisexport.features(c, b)
        res, _ = D.read(fn)
        out = {k: [] for k in FINDINGS}
        if res:
            b, c, feats = res
            B = {x["id"]: x for x in b["buildings"]}
            seen = set()
            for layer, geom, props in feats:
                if layer == "buildings":
                    cid, oid = "buildings", props["Building ID"]
                    src = (((B.get(oid) or {}).get("footprint") or {}).get("source") or "").lower()
                    source = SV + ("; " + FOOTPRINT[src] if src in FOOTPRINT else "")
                elif layer == "poles_streetlights":
                    cid = "streetlights" if props.get("What") == "Streetlight" else "utility_poles"
                    oid, source = props["Asset ID"], SV
                elif layer == "dark_stretches":
                    cid, oid = "dark_stretches", props["Stretch ID"]
                    source = SV + "; road © OpenStreetMap contributors (ODbL)"
                elif layer == "businesses_vs_osm":
                    oid = props.get("Our business (ID)")
                    if not oid or oid == "—":
                        continue                                   # an OpenStreetMap point our camera didn't see
                    cid = "sign_businesses"
                    source = SV + " (sign text)" + ("; match: OpenStreetMap contributors (ODbL)" if props.get("OpenStreetMap point") not in (None, "", "—") else "")
                else:
                    continue                                       # review items: not a GIS collection
                fid = f"{slug}:{oid}"
                k = 2
                while fid in seen:
                    fid, k = f"{slug}:{oid}#{k}", k + 1
                seen.add(fid)
                out[cid].append(_feature(fid, geom, {"area": slug, **props, "source": source}))
        with self._lock:
            self._areas[slug] = (stamp, time.monotonic(), out)
        return out

    def geography(self, app, corp):
        with self._lock:
            hit = self._geo.get(corp)
        if hit and time.monotonic() - hit[0] < CACHE_S:
            return hit[1]
        import json as _json
        with app.state.data.pool.connection() as c:
            wards = c.execute("""select w.id, w.number, w.name, w.zone_id, z.name, w.source, w.source_url, w.source_date,
                                        w.licence_note, ST_AsGeoJSON(w.geom, 6) from wards w left join zones z on z.id = w.zone_id
                                 where w.corporation_id = %s and w.geom is not null order by w.number""", (corp,)).fetchall()
            zones = c.execute("""select z.id, z.name, z.gazette_committee, ST_AsGeoJSON(z.outline, 6), co.wards_source
                                 from zones z join corporations co on co.id = z.corporation_id
                                 where z.corporation_id = %s and z.outline is not null order by z.name""", (corp,)).fetchall()
            city = c.execute("""select id, name, outline_kind, outline_note, wards_source, ST_AsGeoJSON(outline, 6)
                                from corporations where id = %s and outline is not null""", (corp,)).fetchone()
        out = {"wards": [], "zones": [], "city_outline": []}
        for w in wards:
            out["wards"].append(_feature(w[0], _json.loads(w[9]), {
                "Ward": w[1], "Name": w[2] or f"Ward {w[1]}", "Zone": w[4], "zone_id": w[3],
                "Source date": w[7].isoformat() if w[7] else None, "Licence": w[8], "Source URL": w[6],
                "source": w[5] or "not recorded"}))
        for z in zones:
            out["zones"].append(_feature(z[0], _json.loads(z[3]), {
                "Zone": z[1], "zone_id": z[0], "Gazette committee": z[2],
                "source": f"union of its wards ({z[4]}); zone lists: TN Government Gazette No. 594 (2021)" if z[4]
                          else "TN Government Gazette No. 594 (2021)"}))
        if city:
            out["city_outline"].append(_feature(city[0], _json.loads(city[5]), {
                "Corporation": city[1], "Outline": city[2], "Note": city[3],
                "source": {"wards": f"union of the wards ({city[4]})", "osm": "OpenStreetMap contributors (ODbL)",
                           "approximate": "approximate square around the city (no boundary found)"}.get(city[2], city[2])}))
        with self._lock:
            self._geo[corp] = (time.monotonic(), out)
        return out


def _feature(fid, geom, props):
    from shapely.geometry import shape
    bounds = shape(geom).bounds if geom else None
    return {"type": "Feature", "id": fid, "geometry": geom, "properties": props, "_bbox": bounds}


def scope(request, p):
    """the areas, zones and collections this user may read"""
    store_slugs = request.app.state.data.read(lambda s: s.slugs())[0]
    areas = auth.visible_slugs(request, p, store_slugs)
    cols = [c for c in COLLECTIONS if not (c == "city_outline" and p.role != "head")]
    return areas, cols


def features(request, p, cid, area=None):
    """every feature of one collection this user may read (optionally one area)"""
    app = request.app
    if getattr(app.state, "gis_layers", None) is None:
        app.state.gis_layers = Layers()
    L = app.state.gis_layers
    areas, cols = scope(request, p)
    if cid not in COLLECTIONS:
        raise HTTPException(404, f"No collection {cid!r}. The collections are: {', '.join(cols)}.")
    if cid not in cols:
        raise auth.forbidden("The city outline is for Head office; a zonal office reads its zone (collection 'zones').")
    if area is not None and area not in areas:
        raise auth.forbidden(auth.outside(p))
    if cid in FINDINGS:
        out = []
        for slug in ([area] if area else areas):
            out += L.area(app, slug)[cid]
        return out
    geo = L.geography(app, p.corporation_id)[cid]
    if p.role == "zonal":
        geo = [f for f in geo if f["properties"].get("zone_id") == p.zone_id]
    if area is not None and cid in ("wards", "zones"):
        keep = _area_wards(request, area)
        geo = [f for f in geo if (f["id"] in keep["wards"] if cid == "wards" else f["id"] in keep["zones"])]
    return geo


def _area_wards(request, slug):
    with request.app.state.data.pool.connection() as c:
        rows = c.execute("""select distinct p.ward_id, w.zone_id from placements p join wards w on w.id = p.ward_id
                            where p.area_slug = %s""", (slug,)).fetchall()
    return {"wards": {r[0] for r in rows}, "zones": {r[1] for r in rows if r[1]}}


def _out(f):
    return {k: v for k, v in f.items() if k != "_bbox"}


def _extent(feats):
    bs = [f["_bbox"] for f in feats if f.get("_bbox")]
    if not bs:
        return None
    return [min(b[0] for b in bs), min(b[1] for b in bs), max(b[2] for b in bs), max(b[3] for b in bs)]


# ------------------------------------------------------------------------------------------------ links and logging
_PREFIX = re.compile(r"^(/[A-Za-z0-9._~-]+)+$")


def _base(request):
    """D93: the PUBLIC base the caller used. Behind the web app's /api proxy (vite) the API sees /ogc, so the proxy sends
    X-Forwarded-Prefix: /api and every self / data / items link keeps it (before: https://localhost:5173/ogc/... opened
    the app, not data, and QGIS failed following them). Scheme and host come from X-Forwarded-Proto / Host (uvicorn)."""
    base = str(request.base_url).rstrip("/")
    pre = (request.headers.get("x-forwarded-prefix") or "").strip().rstrip("/")
    if pre and _PREFIX.match(pre) and not base.endswith(pre):
        base += pre
    return base


def _href(request, path, **params):
    """an absolute link that keeps the caller's ?key= (QGIS / GDAL follow links with it)"""
    q = {k: v for k, v in params.items() if v is not None}
    if request.query_params.get("key"):
        q = {"key": request.query_params["key"], **q}
    return f"{_base(request)}{path}" + (f"?{urlencode(q)}" if q else "")


def _log_read(request, p, what):
    """one audit row per key (or sign-in) per hour; every other read is not logged"""
    app = request.app
    seen = getattr(app.state, "gis_seen", None)
    if seen is None:
        seen = app.state.gis_seen = {}
    who = f"key:{p.gis_key}" if getattr(p, "gis_key", None) else f"user:{p.id}"
    hour = int(time.time() // 3600)
    if seen.get(who) == hour:
        audit.skip(request)
        return
    seen[who] = hour
    audit.note(request, via="GIS key" if getattr(p, "gis_key", None) else "sign-in",
               key_prefix=getattr(p, "gis_prefix", None), first=what)


def _json(doc, media="application/json"):
    return JSONResponse(doc, media_type=media)


# ------------------------------------------------------------------------------------------------ OGC API – Features
@router.get("/ogc")
def ogc_landing(request: Request):
    """OGC API – Features landing page"""
    p = principal(request)
    _log_read(request, p, "landing")
    return _json({"title": "GEO-CASCADIA — findings for city corporations (read only)",
                  "description": f"Street View-derived findings, wards and zones for {p.corporation_name}"
                                 + (f", {p.zone_name} zone" if p.role == "zonal" else "") + ". Register: sample data (no real register provided).",
                  "links": [{"href": _href(request, "/ogc"), "rel": "self", "type": "application/json", "title": "this document"},
                            {"href": _href(request, "/ogc/conformance"), "rel": "conformance", "type": "application/json", "title": "conformance"},
                            {"href": _href(request, "/ogc/collections"), "rel": "data", "type": "application/json", "title": "collections"},
                            {"href": f"{_base(request)}/openapi.json", "rel": "service-desc", "type": "application/vnd.oai.openapi+json;version=3.0", "title": "the API definition"}]})


@router.get("/ogc/conformance")
def ogc_conformance(request: Request):
    _log_read(request, principal(request), "conformance")
    return _json({"conformsTo": CONFORMS})


def _quick_extent(request, p, cid):
    """a collection's extent without building its features: the analysed areas' stored points (findings) or the
    outlines (wards / zones / city)"""
    if cid not in FINDINGS:
        return _extent(features(request, p, cid))
    areas, _ = scope(request, p)
    bs = []
    for slug in areas:
        b, _ = request.app.state.data.read(lambda s: s.bundle(slug))
        pts = [(x["lon"], x["lat"]) for k in ("buildings", "assets", "unmapped_businesses") for x in (b or {}).get(k) or []
               if x.get("lon") is not None and x.get("lat") is not None]
        if pts:
            bs.append((min(x for x, _ in pts), min(y for _, y in pts), max(x for x, _ in pts), max(y for _, y in pts)))
    return _extent([{"_bbox": b} for b in bs])


def _collection_doc(request, p, cid):
    title, desc, _ = COLLECTIONS[cid]
    ext = _quick_extent(request, p, cid)
    return {"id": cid, "title": title, "description": desc, "itemType": "feature", "crs": [CRS84], "storageCrs": CRS84,
            **({"extent": {"spatial": {"bbox": [ext], "crs": CRS84}}} if ext else {}),
            "links": [{"href": _href(request, f"/ogc/collections/{cid}"), "rel": "self", "type": "application/json"},
                      {"href": _href(request, f"/ogc/collections/{cid}/items"), "rel": "items", "type": GEOJSON,
                       "title": f"{title} (GeoJSON)"}]}


@router.get("/ogc/collections")
def ogc_collections(request: Request):
    p = principal(request)
    _log_read(request, p, "collections")
    _, cols = scope(request, p)
    return _json({"links": [{"href": _href(request, "/ogc/collections"), "rel": "self", "type": "application/json"}],
                  "collections": [_collection_doc(request, p, c) for c in cols]})


@router.get("/ogc/collections/{cid}")
def ogc_collection(cid: str, request: Request):
    p = principal(request)
    _log_read(request, p, cid)
    if cid not in scope(request, p)[1]:
        features(request, p, cid)                                  # the plain 404 / 403
    return _json(_collection_doc(request, p, cid))


def _bbox(text):
    try:
        v = [float(x) for x in text.split(",")]
    except ValueError:
        v = []
    if len(v) == 6:
        v = [v[0], v[1], v[3], v[4]]
    if len(v) != 4 or v[0] > v[2] or v[1] > v[3]:
        raise HTTPException(400, "bbox must be minLon,minLat,maxLon,maxLat (WGS84).")
    return v


@router.get("/ogc/collections/{cid}/items")
def ogc_items(cid: str, request: Request, bbox: Optional[str] = Query(None, description="minLon,minLat,maxLon,maxLat"),
              limit: int = Query(LIMIT_DEFAULT, ge=1), offset: int = Query(0, ge=0),
              area: Optional[str] = Query(None, description="one analysed area (e.g. ward29)")):
    """features as GeoJSON (CRS84), paged with limit / offset and next / prev links"""
    p = principal(request)
    _log_read(request, p, cid)
    limit = min(limit, LIMIT_MAX)
    feats = features(request, p, cid, area)
    if bbox:
        x0, y0, x1, y1 = _bbox(bbox)
        feats = [f for f in feats if f["_bbox"] and not (f["_bbox"][2] < x0 or f["_bbox"][0] > x1
                                                         or f["_bbox"][3] < y0 or f["_bbox"][1] > y1)]
    page = feats[offset:offset + limit]
    q = {"bbox": bbox, "area": area, "limit": limit}
    links = [{"href": _href(request, f"/ogc/collections/{cid}/items", **q, offset=offset or None), "rel": "self", "type": GEOJSON},
             {"href": _href(request, f"/ogc/collections/{cid}"), "rel": "collection", "type": "application/json"}]
    if offset + limit < len(feats):
        links.append({"href": _href(request, f"/ogc/collections/{cid}/items", **q, offset=offset + limit), "rel": "next", "type": GEOJSON})
    if offset > 0:
        links.append({"href": _href(request, f"/ogc/collections/{cid}/items", **q, offset=max(0, offset - limit) or None),
                      "rel": "prev", "type": GEOJSON})
    return _json({"type": "FeatureCollection", "features": [_out(f) for f in page], "numberMatched": len(feats),
                  "numberReturned": len(page), "timeStamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  "links": links}, GEOJSON)


@router.get("/ogc/collections/{cid}/items/{fid}")
def ogc_item(cid: str, fid: str, request: Request):
    p = principal(request)
    _log_read(request, p, cid)
    f = next((x for x in features(request, p, cid) if str(x["id"]) == fid), None)
    if not f:
        raise HTTPException(404, f"No feature {fid!r} in {cid} (or it is outside your {'city' if p.role == 'head' else 'zone'}).")
    return _json({**_out(f), "links": [{"href": _href(request, f"/ogc/collections/{cid}/items/{fid}"), "rel": "self", "type": GEOJSON},
                                      {"href": _href(request, f"/ogc/collections/{cid}"), "rel": "collection", "type": "application/json"}]},
                 GEOJSON)


# ------------------------------------------------------------------------------------------------ GeoPackage
def geopackage(request, p, slug):
    """one area's collections (+ its wards and zones) as a GeoPackage: the same features and fields"""
    import numpy as np
    from pyogrio.raw import write as write_raw
    from shapely import to_wkb
    from shapely.geometry import shape
    tmp = tempfile.mkdtemp(prefix="gc_gpkg_")
    path = os.path.join(tmp, f"{slug}.gpkg")
    counts = {}
    try:
        for cid in [c for c in COLLECTIONS if c != "city_outline"]:
            feats = features(request, p, cid, slug)
            counts[cid] = len(feats)
            if not feats:
                continue
            names = ["feature_id"] + list(dict.fromkeys(k for f in feats for k in f["properties"]))
            cols = []
            for n in names:
                vals = [str(f["id"]) if n == "feature_id" else f["properties"].get(n) for f in feats]
                num = [v for v in vals if v is not None]
                if num and all(isinstance(v, int) and not isinstance(v, bool) for v in num) and len(num) == len(vals):
                    cols.append(np.array(vals, dtype=np.int64))
                elif num and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in num):
                    cols.append(np.array([np.nan if v is None else float(v) for v in vals], dtype=np.float64))
                else:
                    cols.append(np.array([None if v is None else str(v) for v in vals], dtype=object))
            geoms = np.array([to_wkb(shape(f["geometry"])) for f in feats], dtype=object)
            write_raw(path, geoms, cols, names, layer=cid, driver="GPKG", geometry_type="Unknown", crs="EPSG:4326",
                      append=os.path.exists(path),
                      layer_options={"IDENTIFIER": COLLECTIONS[cid][0], "DESCRIPTION": COLLECTIONS[cid][1]})
        with open(path, "rb") as fh:
            return fh.read(), counts
    finally:
        try:
            for f in os.listdir(tmp):
                os.remove(os.path.join(tmp, f))
            os.rmdir(tmp)
        except OSError:
            pass


@router.get("/ogc/geopackage")
def ogc_geopackage(request: Request, area: str = Query(..., description="the analysed area, e.g. ward29")):
    """the area's GIS layers as one GeoPackage file (same fields, same access rules as the OGC collections)"""
    p = principal(request)
    areas, _ = scope(request, p)
    if area not in areas:
        raise auth.forbidden(auth.outside(p))
    body, counts = geopackage(request, p, area)
    audit.note(request, area=area, format="GeoPackage", via="GIS key" if getattr(p, "gis_key", None) else "sign-in",
               layers={k: v for k, v in counts.items() if v})
    return Response(body, media_type="application/geopackage+sqlite3", headers={
        "Content-Disposition": f'attachment; filename="geo-cascadia_{area}.gpkg"', "Cache-Control": "no-store"})
