"""D87: "Set up a city" — Head office's step-by-step wizard for its own corporation (laptop), and the same wizard for a
new area in a city that is already set up (steps 4–6 only).

1. City: the corporation's outline; "Find it in OpenStreetMap" (geography.osm_corporation) shows the OSM boundary next to
   the stored one (km², overlap), and Head office keeps one. Adding ANOTHER corporation stays the Platform admin's
   "Add a city" (platformapi.py): a Head office account belongs to one corporation.
2. Boundaries: exact ward shapes from the known sources only, in this order — the project's own files
   (data/boundaries/<city>/*.kml, as fetched for docs/studies/ward_boundaries_check.md), OpenCity "<city>-wards-map",
   OpenStreetMap admin_level 10 inside the outline (optional, slower) — or a GeoJSON file Head office uploads. Every set
   is checked by geography.validate (the five checks against TN Gazette No. 594) before it can be used; nothing is
   guessed or repaired.
3. Manual mode: no usable set → the city works without ward shapes (zones by name, areas and officers placed by hand;
   automatic ward detection and auto-routing stay off — placement rule "no ward boundaries"). Using a set later switches
   the city to automatic: ward shapes, zone outlines, the outline = their union, then every analysed area of the city is
   placed again (placement.place_area: point in ward, border cases to the zonal office as before).
4. Coverage check (before any spending): for chosen wards or streets, OpenStreetMap building outlines against
   Microsoft's footprints (the "X of about Y buildings" idea of D68, with Microsoft as Y because Overture's street-ray
   method needs analysed streets), and Street View availability from free metadata calls only (no photo is bought).
5. Staff: zonal and field users by form or CSV; the demo-user pattern (tools/seed_org.py, zone_user_passwords.py): a
   random strong password, stored as a bcrypt hash, written in clear only to the git-ignored
   data/org/demo_users.local.json — never in an answer, on screen or in the audit log.
6. Analyse: photos, time and cost (Google · Amazon Nova · EC2) for the chosen streets from measured rates; Start goes
   through the existing POST /jobs (one street at a time, the cost cap and Head office approval as today).
"""
import glob
import json
import math
import os
import re
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import List, Optional

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from shapely.geometry import LineString, MultiLineString, mapping, shape
from shapely.ops import unary_union

from . import audit, auth, geography as geo, placement, planest

router = APIRouter()
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SECRETS = os.path.join(ROOT, "data", "org", "demo_users.local.json")
DRIVABLE = ("trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
            "trunk_link", "primary_link", "secondary_link", "tertiary_link")
SV_POINTS_MAX = 60                     # free metadata calls per coverage check (an even sample along the streets)
SV_STEP_M = 100
STREET_BUFFER_DEG = 0.00036            # ~40 m: the strip either side of a chosen street (D68 used 40 m too)
UPLOAD_MAX = 15 * 1024 * 1024
OSM_STEP1_S = 90                       # Fix 4 / D93: step 1's OpenStreetMap look-up gives up after this ("Map server busy" + Retry)
_cands, _clock = {}, threading.Lock()  # candidate ward sets waiting for "Use these boundaries" (in memory, 30 min)
_POOL = ThreadPoolExecutor(max_workers=8, thread_name_prefix="svmeta")
_secret_lock = threading.Lock()


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, detail="The database is not reachable right now. Try again in a minute.")
    return D.pool


def _cid(request, p):
    """D88: the corporation a setup call is about — Head office: its own; the Platform admin: the one in ?corp= (it sets
    up any corporation, for "Add a new corporation")"""
    if p.role == "platform":
        cid = (request.query_params.get("corp") or "").strip()
        if not cid:
            raise HTTPException(422, "Choose the corporation first.")
        return cid
    return p.corporation_id


def _corp(c, corp_id):
    r = c.execute("""select id, name, city, outline_kind, outline_note, wards_source, gazette,
                            round((ST_Area(outline::geography) / 1e6)::numeric, 1), ST_AsGeoJSON(ST_SimplifyPreserveTopology(outline, 0.0003), 5)
                     from corporations where id = %s""", (corp_id,)).fetchone()
    if not r:
        raise HTTPException(404, "Your corporation was not found.")
    return {"id": r[0], "name": r[1], "city": r[2], "outline_kind": r[3], "outline_note": r[4], "wards_source": r[5],
            "gazette": r[6], "km2": float(r[7]) if r[7] is not None else None,
            "outline": json.loads(r[8]) if r[8] else None}


def _setup_row(c, corp_id):
    try:
        r = c.execute("select data, updated_at from city_setup where corporation_id = %s", (corp_id,)).fetchone()
    except Exception:                                          # noqa: BLE001 - before migration 029
        c.rollback()
        return {}
    return dict(r[0] or {}, updated_at=r[1].isoformat()) if r else {}


def _save_setup(c, corp_id, uid, **parts):
    c.execute("""insert into city_setup (corporation_id, data, updated_by) values (%s, %s, %s)
                 on conflict (corporation_id) do update set data = city_setup.data || excluded.data, updated_at = now(),
                   updated_by = excluded.updated_by""", (corp_id, json.dumps(parts), uid))


def _gz(corp):
    return geo.gazette_corp(corp["city"]) or geo.gazette_corp(corp["name"].replace(" City Municipal Corporation", ""))


def _features(rows):
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"number": n, "zone": z}, "geometry": json.loads(g)} for n, z, g in rows if g]}


# ------------------------------------------------------------------------------------------------ overview
@router.get("/setup/city", tags=["setup"])
def overview(request: Request):
    """the city's setup card: outline, boundaries (automatic / manual, wards mapped of the Gazette's total), zones with
    their wards and staff, analysed areas, the map data for speed, and what the wizard has done so far"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        gz = _gz(corp)
        wards_total = c.execute("select count(*), count(geom) from wards where corporation_id = %s", (corp["id"],)).fetchone()
        zones = c.execute("""select z.id, z.name, z.outline is not null,
                                    (select count(*) from wards w where w.zone_id = z.id),
                                    (select count(*) from wards w where w.zone_id = z.id and w.geom is not null),
                                    (select count(*) from users u where u.zone_id = z.id and u.role = 'zonal' and u.active and u.username not like 'pytest.%%'),
                                    (select count(*) from users u where u.zone_id = z.id and u.role = 'field' and u.active and u.username not like 'pytest.%%'),
                                    (select count(*) from area_zones az where az.zone_id = z.id)
                             from zones z where z.corporation_id = %s order by z.ord, z.name""", (corp["id"],)).fetchall()
        mc = c.execute("select name, counts from map_cities where city = %s", (corp["city"],)).fetchone()
        wards_geo = c.execute("""select w.number, z.name, ST_AsGeoJSON(ST_SimplifyPreserveTopology(w.geom, 0.0002), 5)
                                 from wards w left join zones z on z.id = w.zone_id
                                 where w.corporation_id = %s and w.geom is not null order by w.number""", (corp["id"],)).fetchall()
        st = _setup_row(c, corp["id"])
        heads = c.execute("""select count(*) from users where corporation_id = %s and role = 'head' and active
                             and username not like 'pytest.%%'""", (corp["id"],)).fetchone()[0]
    total = (gz or {}).get("wards_total") or wards_total[0]
    mapped = wards_total[1]
    mode = "automatic" if mapped and mapped >= (total or 0) else "manual"
    return {"offline": False, "corporation": {k: v for k, v in corp.items() if k != "gazette"},
            "gazette": {"name": geo.GAZETTE_NAME, "notification": gz["notification"], "zones": len(gz["committees"]),
                        "wards": gz["wards_total"]} if gz else None,
            "boundaries": {"mode": mode, "wards_total": total, "wards_mapped": mapped, "source": corp["wards_source"],
                           "repairs": (st.get("boundaries") or {}).get("repairs")},
            "viewer": "platform" if p.role == "platform" else "head", "head_users": heads,
            "zones": [{"id": z[0], "name": z[1], "has_outline": z[2], "wards": z[3], "wards_mapped": z[4], "zonal": z[5],
                       "field": z[6], "areas": z[7]} for z in zones],
            "map_data": {"name": mc[0], "counts": mc[1]} if mc else None,
            "wards_geojson": _features(wards_geo) if wards_geo else None, "setup": st}


# ------------------------------------------------------------------------------------------------ 1 · the outline
@router.post("/setup/outline/find", tags=["setup"])
def outline_find(request: Request):
    """the corporation's boundary in OpenStreetMap (admin_level 8 named after the city), next to the stored outline"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        cur = c.execute("select ST_AsGeoJSON(outline) from corporations where id = %s", (corp["id"],)).fetchone()[0]
    city = corp["name"].replace(" City Municipal Corporation", "")
    try:
        osm = geo.osm_corporation(city, budget_s=OSM_STEP1_S)
    except geo.OsmBusy:
        audit.note(request, city=city, found=None, busy=True)
        raise HTTPException(503, "Map server busy - try again. None of the public OpenStreetMap servers answered within 90 seconds.") from None
    except RuntimeError as e:
        osm = {"found": False, "why": str(e)}
    audit.note(request, city=city, found=bool(osm.get("found")))
    if not osm.get("found"):
        return {"offline": False, "found": False, "why": osm.get("why") or "no boundary found"}
    g = osm["geom"]
    overlap = None
    if cur:
        s = shape(json.loads(cur))
        inter = geo.area_m2(g.intersection(s), g)
        union = geo.area_m2(g.union(s), g)
        overlap = round(inter / union, 3) if union else None
    key = secrets.token_urlsafe(9)
    with _clock:
        _cands[key] = {"at": time.time(), "corp": corp["id"], "kind": "outline", "geom": g,
                       "note": f"OpenStreetMap relation {osm['relation']}" + (" (flagged: check it)" if osm["flags"] else "")}
    return {"offline": False, "found": True, "key": key, "relation": osm["relation"], "name": osm["name"],
            "admin_level": osm["admin_level"], "km2": round(osm["km2"], 1), "edited": str(osm.get("timestamp"))[:10],
            "flags": osm["flags"], "overlap_with_current": overlap, "current_km2": corp["km2"],
            "current_kind": corp["outline_kind"], "geojson": mapping(g.simplify(0.0003))}


class KeyIn(BaseModel):
    key: str = Field(max_length=40)


@router.post("/setup/outline/use", tags=["setup"])
def outline_use(body: KeyIn, request: Request):
    """keep the OpenStreetMap outline found above (only when the city has no exact ward boundaries: then the outline is
    their union)"""
    p = auth.need_principal(request)
    cand = _take(body.key, _cid(request, p), "outline")
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        if corp["outline_kind"] == "wards":
            raise HTTPException(409, "This city's outline is the union of its exact wards; it stays.")
        with c.transaction():
            c.execute("""update corporations set outline = ST_Multi(ST_GeomFromGeoJSON(%s)), outline_kind = 'osm', outline_note = %s
                         where id = %s""", (geo.geojson(geo.as_multi(cand["geom"])), cand["note"], corp["id"]))
            _save_setup(c, corp["id"], p.id, outline={"kind": "osm", "note": cand["note"], "at": geo.today()})
    request.app.state.org.load(_pool(request))
    audit.note(request, outline="osm", note=cand["note"])
    return {"offline": False, "ok": True}


# ------------------------------------------------------------------------------------------------ 2 · boundaries
def _stash(corp_id, source, url, date, licence, wards, v):
    key = secrets.token_urlsafe(9)
    with _clock:
        for k in [k for k, x in _cands.items() if time.time() - x["at"] > 1800]:
            _cands.pop(k, None)
        _cands[key] = {"at": time.time(), "corp": corp_id, "kind": "wards", "source": source, "url": url, "date": date,
                       "licence": licence, "wards": wards, "v": v, "repairs": v.get("repair_line")}
    return key


def _take(key, corp_id, kind):
    with _clock:
        x = _cands.get(key)
    if not x or x["corp"] != corp_id or x["kind"] != kind or time.time() - x["at"] > 1800:
        raise HTTPException(410, "This result has expired. Search again.")
    return x


def _cand_out(key, source, url, date, licence, wards, v, gz):
    wz = geo.ward_zone_map(gz) if gz else {}
    zones = sorted({(geo.zone_label(wz[w["number"]]) if w["number"] in wz else None) or w.get("zone_text") or "" for w in wards} - {""})
    feats = [{"type": "Feature", "properties": {"number": w["number"]}, "geometry": mapping(w["geom"].simplify(0.0002))}
             for w in wards if w["geom"] is not None and not w["geom"].is_empty]
    return {"key": key if v["ok"] else None, "source": source, "url": url, "date": date, "licence": licence,
            "wards": len(wards), "zones": len(zones), "ok": v["ok"], "checks": v["checks"],
            "summary": geo.checklist_line(v), "repairs": v.get("repair_line"),
            "geojson": {"type": "FeatureCollection", "features": feats}}


def _pseudo_gz(wards):
    """a city not in the Gazette: the uploaded set is checked against itself (numbers 1..N, shapes, overlaps, gaps)"""
    n = max([w["number"] or 0 for w in wards] or [0])
    return {"wards_total": n, "committees": [], "notification": None}


class SearchIn(BaseModel):
    osm: bool = Field(False, description="also look in OpenStreetMap (admin_level 10 inside the outline; slower)")


@router.post("/setup/boundaries/search", tags=["setup"])
def boundaries_search(body: SearchIn, request: Request):
    """every known source of exact ward shapes for the city, each checked against the Gazette; a passing set gets a key
    for "Use these boundaries"."""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        outline = c.execute("select ST_AsGeoJSON(outline) from corporations where id = %s", (corp["id"],)).fetchone()[0]
    gz = _gz(corp)
    found, tried = [], []
    if not gz:
        tried.append(f"{corp['name']} is not in {geo.GAZETTE_NAME}: no official ward list to check a ward set against; "
                     "upload a file (it is checked against itself)")
    else:
        # (a) the project's own files
        files = sorted(glob.glob(os.path.join(ROOT, "data", "boundaries", corp["city"], "*.kml")))
        for f in files:
            try:
                with open(f, "rb") as fh:
                    wards = geo.parse_opencity_kml(fh.read())
                meta = {}
                mp = os.path.join(os.path.dirname(f), "opencity_dataset.json")
                if os.path.exists(mp):
                    with open(mp, encoding="utf-8") as fh:
                        meta = json.load(fh)
                v = geo.validate(wards, gz)
                title = meta.get("title") or os.path.basename(f)
                src = f"OpenCity “{title}” (copy kept in the project)"
                url = f"{geo.OPENCITY}/dataset/{meta['name']}" if meta.get("name") else None
                date = str(meta.get("metadata_modified") or meta.get("date") or "")[:10] or None
                key = _stash(corp["id"], src, url, date, geo.OPENCITY_LICENCE, wards, v) if v["ok"] else None
                found.append(_cand_out(key, src, url, date, geo.OPENCITY_LICENCE, wards, v, gz))
            except Exception as e:                             # noqa: BLE001 - reported, not used
                tried.append(f"{os.path.basename(f)}: could not be read ({type(e).__name__})")
        # (b) OpenCity online, when the project has no copy
        if not files:
            meta, res = geo.opencity_find(corp["city"])
            if res:
                try:
                    wards = geo.parse_opencity_kml(geo._get(res["url"], timeout=120))
                    v = geo.validate(wards, gz)
                    src, url = f"OpenCity “{meta.get('title')}”", f"{geo.OPENCITY}/dataset/{meta.get('name')}"
                    date = str(res.get("created"))[:10]
                    key = _stash(corp["id"], src, url, date, geo.OPENCITY_LICENCE, wards, v) if v["ok"] else None
                    found.append(_cand_out(key, src, url, date, geo.OPENCITY_LICENCE, wards, v, gz))
                except Exception as e:                         # noqa: BLE001
                    tried.append(f"OpenCity: could not read the file ({type(e).__name__})")
            else:
                tried.append(f"OpenCity: no “{corp['city']}-wards-map” dataset")
        # (c) OpenStreetMap, on request
        if body.osm and outline:
            try:
                ow, oz = geo.osm_wards_in(shape(json.loads(outline)))
                if ow:
                    v = geo.validate(ow, gz, osm_zones=oz)
                    date = max((w.get("timestamp") or "") for w in ow)[:10] or None
                    key = _stash(corp["id"], "OpenStreetMap", "https://www.openstreetmap.org", date, geo.OSM_LICENCE, ow, v) if v["ok"] else None
                    found.append(_cand_out(key, "OpenStreetMap", "https://www.openstreetmap.org", date, geo.OSM_LICENCE, ow, v, gz))
                else:
                    tried.append("OpenStreetMap: no ward boundaries (admin_level 10) inside the outline")
            except RuntimeError as e:
                tried.append(f"OpenStreetMap: {e}")
        elif not body.osm:
            tried.append("OpenStreetMap: not searched yet (slower: “Also search OpenStreetMap”)")
    audit.note(request, found=len(found), usable=sum(1 for f in found if f["ok"]))
    return {"offline": False, "gazette": {"wards": gz["wards_total"], "zones": len(gz["committees"]),
                                          "notification": gz["notification"]} if gz else None,
            "found": found, "tried": tried, "usable": any(f["ok"] for f in found)}


def _num(props):
    for k in ("ward", "ward_no", "ward_number", "wardno", "number", "WARD_NO", "Ward_No", "ward_lgd_name", "name", "Name"):
        v = props.get(k)
        if v is not None and re.search(r"\d+", str(v)):
            return int(re.search(r"\d+", str(v)).group())
    return None


@router.post("/setup/boundaries/upload", tags=["setup"])
async def boundaries_upload(request: Request, file: UploadFile = File(...)):
    """a GeoJSON FeatureCollection of ward polygons (a ward number in a property: ward / ward_no / number / name …;
    optional zone). Checked like every other source; nothing is stored until "Use these boundaries"."""
    p = auth.need_principal(request)
    raw = await file.read(UPLOAD_MAX + 1)
    if len(raw) > UPLOAD_MAX:
        raise HTTPException(413, "The file is larger than 15 MB.")
    try:
        doc = json.loads(raw.decode("utf-8-sig"))
        feats = doc["features"] if doc.get("type") == "FeatureCollection" else [doc]
        wards = []
        for f in feats:
            g = shape(f["geometry"])
            if g.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            pr = f.get("properties") or {}
            wards.append({"number": _num(pr), "zone_text": pr.get("zone") or pr.get("Zone") or pr.get("zone_name"), "geom": g})
    except Exception:                                          # noqa: BLE001
        raise HTTPException(422, "This is not a GeoJSON file of ward shapes. Export the wards as GeoJSON (polygons, "
                                 "one feature per ward, with its ward number) and try again.") from None
    if not wards:
        raise HTTPException(422, "The file has no ward polygons.")
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
    gz = _gz(corp) or _pseudo_gz(wards)
    v = geo.validate(wards, gz)
    src = f"Uploaded file “{(file.filename or 'wards.geojson')[:80]}”"
    key = _stash(corp["id"], src, None, geo.today(), "uploaded by Head office", wards, v) if v["ok"] else None
    audit.note(request, file=(file.filename or "")[:80], wards=len(wards), ok=v["ok"])
    return {"offline": False, "candidate": _cand_out(key, src, None, geo.today(), "uploaded by Head office", wards, v,
                                                    _gz(corp))}


@router.post("/setup/boundaries/use", tags=["setup"])
def boundaries_use(body: KeyIn, request: Request):
    """switch the city to automatic: the ward shapes, the zones' outlines, the outline = their union; then every
    analysed area of the city is placed again (point in ward; border cases to the zonal office as before)"""
    p = auth.need_principal(request)
    cand = _take(body.key, _cid(request, p), "wards")
    pool = _pool(request)
    with pool.connection() as c:
        corp = _corp(c, _cid(request, p))
        with c.transaction():
            placed = apply_wards(c, corp, cand, p.id)
    request.app.state.org.load(pool)
    audit.note(request, source=cand["source"], wards=len(cand["wards"]), areas=len(placed), repairs=cand.get("repairs"),
               object_corporation=corp["id"])
    return {"offline": False, "mode": "automatic", "wards": len(cand["wards"]), "areas": placed, "repairs": cand.get("repairs")}


def apply_wards(c, corp, cand, uid):
    """write a checked ward set and switch the city to automatic (the caller holds the transaction): ward shapes (each
    ward keeps its Gazette zone), zone outlines = union of their wards, the corporation outline = union of all, then
    every analysed area of the city placed again (placement.place_area). Returns [{slug, placed, of, zone}]."""
    gz = _gz(corp)
    wz = geo.ward_zone_map(gz) if gz else {}
    zones = {r[1].lower(): r[0] for r in c.execute("select id, name from zones where corporation_id = %s", (corp["id"],))}
    unassigned = zones.get("unassigned")
    for w in cand["wards"]:
        n = w["number"]
        zid = c.execute("select zone_id from wards where corporation_id = %s and number = %s", (corp["id"], n)).fetchone()
        zid = zid[0] if zid else (zones.get(geo.zone_label(wz[n]).lower()) if n in wz else None)             or zones.get((w.get("zone_text") or "").lower().replace(" zone", "").strip()) or unassigned
        c.execute("""insert into wards (id, corporation_id, number, name, zone_id, geom, source, source_url, source_date, licence_note)
                     values (%s, %s, %s, %s, %s, ST_Multi(ST_GeomFromGeoJSON(%s)), %s, %s, %s, %s)
                     on conflict (id) do update set geom = excluded.geom, source = excluded.source,
                       source_url = excluded.source_url, source_date = excluded.source_date, licence_note = excluded.licence_note""",
                  (f"{corp['id']}_w{n:03d}", corp["id"], n, f"Ward {n}", zid, geo.geojson(geo.as_multi(w["geom"])),
                   cand["source"], cand["url"], cand["date"], cand["licence"]))
    c.execute("""update zones z set outline = (select ST_Multi(ST_Union(w.geom)) from wards w where w.zone_id = z.id and w.geom is not null)
                 where z.corporation_id = %s and z.name <> 'Unassigned'""", (corp["id"],))
    c.execute("""update corporations set outline = (select ST_Multi(ST_Union(geom)) from wards where corporation_id = %s and geom is not null),
                        outline_kind = 'wards', outline_note = %s, wards_source = %s where id = %s""",
              (corp["id"], f"the union of its {len(cand['wards'])} wards ({cand['source']}"
               + (f"; {cand['repairs']}" if cand.get("repairs") else "") + ")", cand["source"], corp["id"]))
    slugs = [r[0] for r in c.execute("""select az.area_slug from area_zones az join zones z on z.id = az.zone_id
                                        where z.corporation_id = %s""", (corp["id"],))]
    placed = []
    for sl in slugs:
        r = placement.place_area(c, sl, by=uid)
        placed.append({"slug": sl, "placed": sum(k for _, k in r.get("by_type", {}).values()),
                       "of": sum(n for n, _ in r.get("by_type", {}).values()), "zone": r.get("zone_name")})
    # open work orders made in manual mode get their finding's ward (the same placement; nobody is moved or reassigned
    # here); a border or approximate finding gets "confirm ward" for the zonal office, as for every new order (D74)
    from . import autoroute
    orders = 0
    for wid, slug, ot, oid in c.execute("""select id, area_slug, object_type, object_id from work_orders
                                           where corporation_id = %s and ward_id is null and ward_confirmed_at is null
                                             and status in ('open', 'zone', 'assigned')""", (corp["id"],)).fetchall():
        ward_id, _zone, _num, _rule, conf = autoroute.finding_ward(c, slug, ot, oid)
        if ward_id:
            c.execute("""update work_orders set ward_id = %s, confirm_kind = %s, confirm_wards = %s, updated_at = now()
                         where id = %s""", (ward_id, (conf or {}).get("kind"), (conf or {}).get("wards"), wid))
            orders += 1
    _save_setup(c, corp["id"], uid, boundaries={"mode": "automatic", "source": cand["source"], "at": geo.today(),
                                                "wards": len(cand["wards"]), "areas_placed": len(slugs), "orders_placed": orders,
                                                "repairs": cand.get("repairs")})
    return placed + [{"slug": "work orders", "placed": orders, "of": orders, "zone": None}] if orders else placed


class ZoneIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)


@router.post("/setup/zones", tags=["setup"], status_code=201)
def zone_add(body: ZoneIn, request: Request):
    """D88: a zone by name for the corporation being set up (manual mode; the same rule as POST /org/zones)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    cid = _cid(request, p)
    name = re.sub(r"\s+", " ", body.name.strip())
    name = re.sub(r"(?i)\s+zone$", "", name)
    with pool.connection() as c:
        _corp(c, cid)
        if c.execute("select 1 from zones where corporation_id = %s and lower(name) = lower(%s)", (cid, name)).fetchone():
            raise HTTPException(409, f"There is already a zone called {name}.")
        base = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_") or "zone"
        zid, k = f"{cid}_{base}", 2
        while c.execute("select 1 from zones where id = %s", (zid,)).fetchone():
            zid, k = f"{cid}_{base}_{k}", k + 1
        ordv = c.execute("select coalesce(max(ord), 0) + 1 from zones where corporation_id = %s and name <> 'Unassigned'", (cid,)).fetchone()[0]
        c.execute("insert into zones (id, corporation_id, name, ord) values (%s, %s, %s, %s)", (zid, cid, name, ordv))
    request.app.state.org.load(pool)
    audit.note(request, object_id=zid, zone_name=name, object_corporation=cid)
    return {"offline": False, "id": zid, "name": name}


class ManualIn(BaseModel):
    note: Optional[str] = Field(None, max_length=300)


@router.post("/setup/boundaries/manual", tags=["setup"])
def boundaries_manual(body: ManualIn, request: Request):
    """Head office chooses manual mode for now (no usable ward set): recorded on the city's setup card"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        with c.transaction():
            _save_setup(c, _cid(request, p), p.id, boundaries={"mode": "manual", "at": geo.today(), "note": body.note})
    audit.note(request, mode="manual")
    return {"offline": False, "mode": "manual"}


# ------------------------------------------------------------------------------------------------ 4 · coverage
@router.get("/setup/streets", tags=["setup"])
def streets(request: Request, q: str = ""):
    """named streets of the city's map data (OpenStreetMap), for choosing what to check / analyse"""
    p = auth.need_principal(request)
    q = q.strip()[:60]
    if len(q) < 2:
        return {"offline": False, "streets": []}
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        rows = c.execute("""select r.name, round(sum(ST_Length(r.geom::geography))), count(*)
                            from osm_roads r, corporations co
                            where co.id = %s and r.city = %s and r.name ilike %s and r.highway = any(%s)
                              and ST_Intersects(r.geom, co.outline)
                            group by r.name order by 2 desc limit 12""",
                         (corp["id"], corp["city"], f"%{q}%", list(DRIVABLE))).fetchall()
    audit.skip(request)
    return {"offline": False, "streets": [{"name": r[0], "length_m": float(r[1]), "pieces": r[2]} for r in rows]}


class AreaIn(BaseModel):
    wards: List[int] = Field(default_factory=list, max_length=100, description="ward numbers (needs ward shapes)")
    streets: List[str] = Field(default_factory=list, max_length=30, description="street names from GET /setup/streets")
    lines: Optional[dict] = Field(None, description="Fix 1: the street picked on the map (GeoJSON LineString / "
                                  "MultiLineString, lon/lat: the preview's lines, trimmed or with the rest of the name)")
    name: Optional[str] = Field(None, max_length=120, description="with lines: the street's name for the label")


def _zone_check(c, request, p, body):
    """Fix 1: a zonal office checks only its own zone: its wards, or a picked street inside its zone outline"""
    if p.role != "zonal":
        return
    if body.wards:
        mine = {r[0] for r in c.execute("select number from wards where corporation_id = %s and zone_id = %s and number = any(%s)",
                                         (p.corporation_id, p.zone_id, body.wards)).fetchall()}
        other = sorted(set(body.wards) - mine)
        if other:
            raise HTTPException(403, f"Not allowed: ward{'s' if len(other) > 1 else ''} {', '.join(map(str, other))} "
                                     f"{'are' if len(other) > 1 else 'is'} not in {p.zone_name} zone.")
    elif body.lines:
        from .analysisreq import where_problem
        pts = _line_parts(body.lines)
        mid = pts[0].interpolate(0.5, normalized=True) if pts else None
        bad = where_problem(request, p, mid.y, mid.x) if mid is not None else None
        if bad:
            raise HTTPException(403, f"Not allowed: {bad}")
    else:
        raise HTTPException(422, "Pick a street on the map or type ward numbers first.")


def _line_parts(gj):
    try:
        s = shape(gj)
    except Exception:                                          # noqa: BLE001
        raise HTTPException(422, "The picked street could not be read. Pick it again on the map.") from None
    parts = [g for g in (s.geoms if hasattr(s, "geoms") else [s]) if isinstance(g, LineString) and not g.is_empty]
    if not parts:
        raise HTTPException(422, "The picked street could not be read. Pick it again on the map.")
    return parts


def _area(c, corp, body):
    """(geometry of the chosen wards / a 40 m strip along the chosen streets, the road lines inside it, label)"""
    if body.wards:
        g = c.execute("""select ST_AsGeoJSON(ST_Union(geom)) from wards where corporation_id = %s and number = any(%s)
                         and geom is not null""", (corp["id"], body.wards)).fetchone()[0]
        if not g:
            raise HTTPException(422, "These wards have no shapes yet (manual mode): choose streets instead.")
        area = shape(json.loads(g))
        roads = c.execute("""select ST_AsGeoJSON(ST_Intersection(r.geom, ST_GeomFromGeoJSON(%s))), r.name from osm_roads r
                             where r.city = %s and r.highway = any(%s) and ST_Intersects(r.geom, ST_GeomFromGeoJSON(%s))""",
                          (g, corp["city"], list(DRIVABLE), g)).fetchall()
        label = "Ward" + ("s " if len(body.wards) > 1 else " ") + ", ".join(str(n) for n in sorted(body.wards))
    elif body.lines:
        parts = _line_parts(body.lines)
        if sum(_metres(ln) for ln in parts) > 25000:
            raise HTTPException(422, "That is more than 25 km of street: pick a shorter stretch.")
        name = (body.name or "").strip() or "the picked street"
        roads = [(json.dumps(mapping(ln)), name) for ln in parts]
        area = unary_union(parts).buffer(STREET_BUFFER_DEG)
        label = name
    elif body.streets:
        roads = c.execute("""select ST_AsGeoJSON(ST_Intersection(r.geom, co.outline)), r.name from osm_roads r, corporations co
                             where co.id = %s and r.city = %s and r.name = any(%s) and r.highway = any(%s)
                               and ST_Intersects(r.geom, co.outline)""",
                          (corp["id"], corp["city"], body.streets, list(DRIVABLE))).fetchall()
        if not roads:
            raise HTTPException(422, "None of these streets is in the city's map data.")
        area = unary_union([shape(json.loads(r[0])) for r in roads if r[0]]).buffer(STREET_BUFFER_DEG)
        label = ", ".join(body.streets[:3]) + (f" and {len(body.streets) - 3} more" if len(body.streets) > 3 else "")
    else:
        raise HTTPException(422, "Choose wards or streets first.")
    lines = []
    for gj, name in roads:
        if not gj:
            continue
        s = shape(json.loads(gj))
        for part in (s.geoms if hasattr(s, "geoms") else [s]):
            if isinstance(part, (LineString, MultiLineString)) and not part.is_empty:
                lines.append((part, name))
    return area, lines, label


def _metres(line):
    lat = line.centroid.y if not line.is_empty else 11.0
    kx, ky = 111320 * math.cos(math.radians(lat)), 110540
    cs = list(line.coords)
    return sum(math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky) for a, b in zip(cs, cs[1:]))


def _sample(lines, total_m):
    """an even sample of points along the street lines: every SV_STEP_M, at most SV_POINTS_MAX"""
    step = max(SV_STEP_M, total_m / SV_POINTS_MAX) if total_m else SV_STEP_M
    pts, carry = [], step / 2
    for ln, _ in lines:
        m = _metres(ln)
        d = carry
        while d < m and len(pts) < SV_POINTS_MAX:
            p = ln.interpolate(d / m, normalized=True)
            pts.append((p.y, p.x))
            d += step
        carry = max(0.0, d - m)
    return pts


_session = None


def _http():
    """one shared HTTPS connection pool for the free metadata calls: on this laptop the first TLS connection to Google
    can take 10-40 s, a reused one ~0.2 s (measured 27 Nov: 60 calls 95 s one by one, 5 calls 1.1 s on one session)"""
    global _session
    if _session is None:
        import requests
        from requests.adapters import HTTPAdapter
        _session = requests.Session()
        _session.mount("https://", HTTPAdapter(pool_connections=1, pool_maxsize=8))
    return _session


def _sv_meta(pt, key, tries=2):
    """one free Street View metadata call. A 3 s connect timeout: a Google address that does not answer is skipped for
    the next one quickly instead of after the whole read timeout (measured: 10-40 s per new connection with 10 s)."""
    for _ in range(tries):
        try:
            r = _http().get(planest.SV_META_URL, params={"location": f"{pt[0]:.6f},{pt[1]:.6f}", "radius": 25,
                                                          "source": "outdoor", "key": key}, timeout=(3, 10))
            j = r.json() or {}
            return j.get("status"), j.get("date")
        except Exception:                                      # noqa: BLE001 - network: try once more, then "not answered"
            continue
    return None, None


def _coverage(c, corp, body, key):
    area, lines, label = _area(c, corp, body)
    gj = geo.geojson(area)
    b = c.execute("""select (select count(*) from osm_buildings o where o.city = %s and ST_Intersects(o.geom, g)
                              and ST_Covers(g, ST_PointOnSurface(o.geom))),
                            (select count(*) from ms_buildings m where m.city = %s and ST_Intersects(m.geom, g)
                              and ST_Covers(g, ST_PointOnSurface(m.geom)))
                     from (select ST_GeomFromGeoJSON(%s) g) x""", (corp["city"], corp["city"], gj)).fetchone()
    osm_n, ms_n = int(b[0]), int(b[1])
    total_m = sum(_metres(ln) for ln, _ in lines)
    pts = _sample(lines, total_m)
    sv = {"checked": 0, "with": 0, "km_total": round(total_m / 1000, 2), "km_with": None, "newest": None, "oldest": None,
          "why": None}
    if not key:
        sv["why"] = "Street View can't be checked: the server has no Google key."
    elif pts:
        res = [_sv_meta(pts[0], key)]                       # warms the connection, then the rest in parallel on it
        res += list(_POOL.map(lambda pt: _sv_meta(pt, key), pts[1:]))
        answered = [r for r in res if r[0] in ("OK", "ZERO_RESULTS", "NOT_FOUND")]
        if not answered:
            sv["why"] = "Google Street View could not be reached right now. Try again in a minute."
        else:
            ok = [r for r in answered if r[0] == "OK"]
            dates = sorted(d for _, d in ok if d)
            sv.update(checked=len(answered), **{"with": len(ok)}, km_with=round(total_m / 1000 * len(ok) / len(answered), 2),
                      newest=dates[-1] if dates else None, oldest=dates[0] if dates else None)
    share = (osm_n / ms_n) if ms_n else None
    return {"label": label, "km2": round(geo.area_m2(area, area) / 1e6, 2), "osm_buildings": osm_n, "ms_buildings": ms_n,
            "osm_share": round(min(share, 1.0), 3) if share is not None else None, "street_view": sv,
            "streets": sorted({n for _, n in lines if n})[:40],
            "first_street": _first_point(lines, body.streets[0] if body.streets else (body.name if body.lines else None))}


def _first_point(lines, name):
    """a point in the middle of the first chosen street (Start sends it to POST /jobs, which picks the street there)"""
    cand = [ln for ln, n in lines if (n == name if name else True)]
    if not cand:
        return None
    ln = max(cand, key=_metres)
    p = ln.interpolate(0.5, normalized=True)
    return {"lat": round(p.y, 6), "lon": round(p.x, 6), "name": name or next((n for l2, n in lines if l2 is ln), None)}


@router.post("/setup/coverage", tags=["setup"])
def coverage(body: AreaIn, request: Request):
    """before spending: how much of the chosen wards / streets OpenStreetMap has mapped (buildings), and how much has
    Street View (free metadata calls only, at most 60 points)"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        _zone_check(c, request, p, body)
        out = _coverage(c, corp, body, request.app.state.settings.google_server_key)
        if p.role != "zonal":                                  # City setup's "last coverage check" is Head office's
            with c.transaction():
                _save_setup(c, corp["id"], p.id, coverage={"label": out["label"], "osm_share": out["osm_share"],
                                                           "km_total": out["street_view"]["km_total"],
                                                           "km_with": out["street_view"]["km_with"], "at": geo.today()})
    audit.note(request, label=out["label"], metadata_calls=out["street_view"]["checked"])
    return {"offline": False, **out}


@router.post("/setup/estimate", tags=["setup"])
def estimate(body: AreaIn, request: Request):
    """photos, time and cost for the chosen wards / streets: km with Street View x the photos per km of the Ward 29 full
    run, priced with the measured rates (planest.measured_rates). Google · Amazon Nova · EC2 separately."""
    p = auth.need_principal(request)
    st = request.app.state.settings
    with _pool(request).connection() as c:
        corp = _corp(c, _cid(request, p))
        _zone_check(c, request, p, body)
        cov = _coverage(c, corp, body, st.google_server_key)
        w29 = c.execute("""select sum(ST_Length(s.geom::geography)) from streets s join areas a on a.id = s.area_id
                           where a.slug = 'ward29'""").fetchone()[0]
    rates = planest.measured_rates(st.areas_dir, request.app.state.model_card.get())
    ward = planest.photos_of_run(os.path.join(st.areas_dir, "ward29")) or {}
    photos29 = ward.get("photos")
    km = cov["street_view"]["km_with"] if cov["street_view"]["km_with"] is not None else cov["street_view"]["km_total"]
    per_km = (photos29 / (w29 / 1000)) if photos29 and w29 else None
    images = round(km * per_km) if per_km is not None else None
    g = rates.get("gpu") or {}
    minutes = round(((g.get("startup_s") or 0) + images * g["sec_per_image"]) / 60) if images is not None and g.get("sec_per_image") else None
    sv_usd = round(images * rates["sv_price"], 2) if images is not None and rates.get("sv_price") is not None else None
    nova = round(images * rates["cloud_usd_per_image"], 3) if images is not None and rates.get("cloud_usd_per_image") is not None else None
    audit.note(request, label=cov["label"], images=images)
    return {"offline": False, "coverage": cov, "km": km, "images": images, "minutes_gpu": minutes,
            "google_usd": sv_usd, "nova_usd": nova, "ec2_usd": 0.0,
            "basis": {"per_km": round(per_km, 1) if per_km else None,
                      "text": (f"About {per_km:.0f} Street View photos per km of street (the Ward 29 full run: {photos29:,} photos on "
                               f"{w29 / 1000:.1f} km), times the {km:.1f} km that have Street View here. Google's price "
                               f"${rates.get('sv_price')} per photo; Amazon Nova as measured on earlier analyses; time on the "
                               "Colab GPU worker. EC2 only serves the website: an analysis adds nothing there. Before each "
                               "street starts, the real camera plan prices it again (the confirm sheet), and the cost cap "
                               "stops it for Head office's approval.") if per_km else "No measured run to estimate from."},
            "cap_usd": st.job_cost_cap_usd, "start": cov["first_street"]}


# ------------------------------------------------------------------------------------------------ 5 · staff
class StaffRow(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    role: str = Field(description="zonal | field (head: the Platform admin, for a new corporation's Head office)")
    zone_id: Optional[str] = Field(None, max_length=80)
    department: Optional[str] = Field(None, description="field: revenue | electrical | town_planning")
    title: Optional[str] = Field(None, max_length=80)


class StaffIn(BaseModel):
    rows: List[StaffRow] = Field(min_length=1, max_length=200)


TITLE = {"zonal": "Assistant Commissioner", "revenue": "Bill Collector", "electrical": "Electrical staff",
         "town_planning": "Building Inspector"}
DEPT_WORD = {"revenue": "field", "electrical": "electrical", "town_planning": "planning"}


def _head_name(c, corp):
    """the Head office user of a corporation: <city>.commissioner (as "Add a city" makes it), else <city>.commissioner2…"""
    base = f"{re.sub(r'[^a-z]+', '', corp['city'])}.commissioner"
    for u in [base] + [f"{base}{i}" for i in range(2, 20)]:
        if not c.execute("select 1 from users where username = %s", (u,)).fetchone():
            return u
    raise HTTPException(409, "No free Head office user name.")


def _username(c, corp, zone_name, role, dept):
    city = re.sub(r"[^a-z]+", "", corp["city"])
    z = re.sub(r"[^a-z0-9]+", "", zone_name.lower()) or "zone"
    base = f"{z}.zonal" if role == "zonal" else f"{z}.{DEPT_WORD.get(dept, 'field')}"
    base = base if corp["id"] == "ccmc" else f"{city}.{base}"
    if role == "zonal":
        cand = [base] + [f"{base}{i}" for i in range(2, 50)]
    else:
        cand = [f"{base}{i}" for i in range(1, 200)]
    for u in cand:
        if not c.execute("select 1 from users where username = %s", (u,)).fetchone():
            return u
    raise HTTPException(409, "No free user name for this zone.")


@router.post("/setup/staff", tags=["setup"], status_code=201)
def staff(body: StaffIn, request: Request):
    """zonal and field users for the city's zones (form or CSV, parsed in the browser). Each gets a random strong
    password, stored only as a hash here and in clear only in the git-ignored data/org/demo_users.local.json on this
    laptop (the demo-user pattern): never in this answer, on screen or in the audit log."""
    p = auth.need_principal(request)
    from .orgapi import DEPARTMENTS
    pool = _pool(request)
    made = []
    with pool.connection() as c:
        corp = _corp(c, _cid(request, p))
        zones = {r[0]: r[1] for r in c.execute("select id, name from zones where corporation_id = %s", (corp["id"],))}
        for i, r in enumerate(body.rows):
            roles = ("zonal", "field", "head") if p.role == "platform" else ("zonal", "field")
            if r.role not in roles:
                raise HTTPException(422, f"Row {i + 1}: the role is " + ("“head”, " if p.role == "platform" else "") + "“zonal” or “field”.")
            if r.role == "head":
                have = c.execute("""select username from users where corporation_id = %s and role = 'head' and active
                                    and username not like 'pytest.%%' limit 1""", (corp["id"],)).fetchone()
                if have:
                    raise HTTPException(409, f"Row {i + 1}: {corp['name']} already has a Head office account ({have[0]}).")
                if sum(1 for x in body.rows if x.role == "head") > 1:
                    raise HTTPException(422, "One Head office account per corporation.")
                continue
            if r.zone_id not in zones:
                raise HTTPException(422, f"Row {i + 1}: choose one of your zones.")
            if r.role == "field" and r.department not in DEPARTMENTS:
                raise HTTPException(422, f"Row {i + 1}: a field user needs a department (Revenue, Electrical or Town Planning).")
        rows = []
        with c.transaction():
            for r in body.rows:
                dept = r.department if r.role == "field" else None
                zone = None if r.role == "head" else r.zone_id
                uname = _head_name(c, corp) if r.role == "head" else _username(c, corp, zones[zone], r.role, dept)
                pw = auth.temporary_password()
                title = r.title or ("Commissioner" if r.role == "head" else TITLE.get(dept or "zonal"))
                uid = c.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash, department)
                                   values (%s, %s, %s, %s, %s, %s, %s, %s) returning id""",
                                (uname, r.name.strip(), title, r.role, corp["id"], zone, auth.hash_password(pw), dept)).fetchone()[0]
                rows.append((uname, pw, r.role, zone, dept))
                made.append({"id": uid, "username": uname, "name": r.name.strip(), "role": r.role,
                             "zone": zones.get(zone) if zone else "Whole corporation", "department": dept})
            _save_setup(c, corp["id"], p.id, staff={"added": len(made), "at": geo.today()})
    with _secret_lock:
        try:
            with open(SECRETS, encoding="utf-8") as f:
                known = json.load(f)
        except (OSError, ValueError):
            known = {}
        for uname, pw, role, zone, dept in rows:
            known[uname] = {"password": pw, "role": auth.ROLE_LABEL[role], "corporation": corp["id"], "zone": zone,
                            **({"department": dept} if dept else {})}
        os.makedirs(os.path.dirname(SECRETS), exist_ok=True)
        with open(SECRETS, "w", encoding="utf-8") as f:
            json.dump(known, f, indent=2)
    audit.note(request, users=[m["username"] for m in made], count=len(made))         # never a password
    return {"offline": False, "users": made,
            "passwords": "Kept in the office's password file on the server laptop (not shown here)."}


# ------------------------------------------------------------------------------------------------ the field app's language
class LangIn(BaseModel):
    lang: str = Field(description="en | ta")


@router.get("/me/lang", tags=["auth"])
def lang_get(request: Request):
    """D87: the signed-in user's language for the field app (Tamil by default for field staff)"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        try:
            r = c.execute("select ui_lang from users where id = %s", (p.id,)).fetchone()
        except Exception:                                      # noqa: BLE001 - before migration 029
            r = None
    audit.skip(request)
    return {"offline": False, "lang": (r[0] if r and r[0] else ("ta" if p.role == "field" else "en"))}


@router.put("/me/lang", tags=["auth"])
def lang_put(body: LangIn, request: Request):
    p = auth.need_principal(request)
    if body.lang not in ("en", "ta"):
        raise HTTPException(422, "Choose English or தமிழ்.")
    with _pool(request).connection() as c:
        c.execute("update users set ui_lang = %s where id = %s", (body.lang, p.id))
    audit.note(request, lang=body.lang)
    return {"offline": False, "lang": body.lang}
