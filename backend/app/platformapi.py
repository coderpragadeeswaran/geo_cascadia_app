"""geo-admin: the Platform admin (the state / vendor team that runs the platform). It can only list the corporations, add
a city and create that city's first Head office user. It sees no findings, reviews or work orders (auth.POLICY: every
other route refuses the role).

"Add a city": the admin types the city name and the commissioner's name; the server then, by fixed rules only:
1. outline: the corporation's boundary in OpenStreetMap (admin_level 8 named after the city, in Tamil Nadu), flagged when
   missing or suspicious (not closed, several matches, area outside the platform's sanity bounds);
2. zones: the wards committees and their ward lists from the stored Gazette No. 594 data;
3. wards: shapes only from the known sources (OpenCity "<city>-wards-map", then OpenStreetMap admin_level 10 inside the
   outline), each validated against the Gazette (geography.validate); the first that passes is used, else none;
4. the Head office user "<city>.commissioner" with a temporary strong password, shown once, to be changed at first
   sign-in.
The answer is a checklist ("Outline ✓ · Zones ✓ (Gazette) · Wards ✗ (none found) → zones are manual"). Map data for
speed is NOT imported from the screen: it says "Map data: public servers (slower first time)", gives the command and the
database-size check. Every action is one audit row (never the password).
"""
import json
import re

from fastapi import APIRouter, HTTPException, Request
from typing import Optional

from pydantic import BaseModel, Field
from shapely.ops import unary_union

from . import audit, auth, geography as geo

router = APIRouter()
OSM_STEP1_S = 90                       # Fix 4 / D93: step 1 gives OpenStreetMap / OpenCity this long ("Map server busy" + Retry)
DB_LIMIT_MB = 325          # tools/import_osm_local.py --max-db-mb (65 % of Supabase's free 500 MB)


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, detail="The database is not reachable right now.")
    return D.pool


def city_key(name):
    return re.sub(r"[^a-z]+", "_", name.strip().lower()).strip("_")


def _names(name):
    """D93: the normalised names one city goes by: as typed, its common spelling (ALIASES: trichy -> tiruchirappalli)
    and its Gazette entry, with any "City Municipal Corporation" ending dropped"""
    short = re.sub(r"\s*(city\s+)?municipal\s+corporation$", "", (name or "").strip(), flags=re.I)
    out = set()
    for n in (name, short):
        k = geo.norm_city(n)
        if k:
            out |= {k, geo.ALIASES.get(k, k)}
        g = geo.gazette_corp(n)
        if g:
            out.add(geo.norm_city(g["corporation"]))
    return out


def on_platform(c):
    """D93: normalised name -> the corporation already on the platform (stored key "trichy" and the Gazette's
    "Tiruchirappalli" both point at Tiruchirappalli City Municipal Corporation)"""
    have = {}
    for city, name in c.execute("select city, name from corporations"):
        for k in _names(city) | _names(name):
            have.setdefault(k, name)
    return have


def existing(c, name):
    """the name of the corporation already on the platform for this city, or None"""
    have = on_platform(c)
    return next((have[k] for k in _names(name) if k in have), None)


@router.get("/platform/corporations", tags=["platform"])
def corporations(request: Request):
    """every corporation: its outline (kind, km²), zones, wards (with a shape / total), Head office users. No findings."""
    auth.need_principal(request)
    with _pool(request).connection() as c:
        rows = c.execute("""select c.id, c.name, c.city, c.outline_kind, c.outline_note, c.wards_source,
                                   round((ST_Area(c.outline::geography) / 1e6)::numeric, 1),
                                   (select count(*) from zones z where z.corporation_id = c.id and z.name <> 'Unassigned'),
                                   (select count(*) from wards w where w.corporation_id = c.id),
                                   (select count(*) from wards w where w.corporation_id = c.id and w.geom is not null),
                                   (select count(*) from users u where u.corporation_id = c.id and u.role = 'head' and u.active
                                      and u.username not like 'pytest.%%'),
                                   c.created_at, (select username from users u where u.id = c.created_by), c.gazette
                            from corporations c order by c.created_at, c.name""").fetchall()
        size = c.execute("select pg_database_size(current_database())").fetchone()[0]
    return {"offline": False, "db_mb": round(size / 1e6, 1), "db_limit_mb": DB_LIMIT_MB,
            "corporations": [{"id": r[0], "name": r[1], "city": r[2], "outline_kind": r[3], "outline_note": r[4],
                              "wards_source": r[5], "km2": float(r[6]) if r[6] is not None else None, "zones": r[7],
                              "wards": r[8], "wards_with_shape": r[9], "head_users": r[10],
                              "created_at": r[11].isoformat() if r[11] else None, "created_by": r[12],
                              "gazette": r[13]} for r in rows]}


class CityIn(BaseModel):
    city: str = Field(min_length=2, max_length=60)
    commissioner_name: Optional[str] = Field(None, max_length=120)
    head: bool = Field(True, description="D88: false = no Head office user here (the wizard's Staff step adds it)")


def _item(key, ok, label, detail, state=None):
    return {"key": key, "ok": ok, "state": state or ("ok" if ok else "missing"), "label": label, "detail": detail}


@router.post("/platform/cities", tags=["platform"], status_code=201)
def add_city(body: CityIn, request: Request):
    p = auth.need_principal(request)
    pool = _pool(request)
    name = re.sub(r"\s+", " ", body.city.strip())
    if not re.fullmatch(r"[A-Za-z][A-Za-z .'-]{1,59}", name):
        raise HTTPException(422, "Type the city's name in letters (for example: Salem).")
    key = city_key(name)
    gz = geo.gazette_corp(name)
    disp = gz["corporation"] if gz else name.title()
    audit.note(request, city=disp)
    with pool.connection() as c:
        dup = existing(c, name) or existing(c, disp)
    if dup:                                          # D93: same Gazette entry or normalised name, not only the same key
        raise HTTPException(409, f"{dup} is already on the platform. Open it from the list instead of adding it again.")
    checks = []
    # 1. outline (OpenStreetMap)
    try:
        osm = geo.osm_corporation(disp, budget_s=OSM_STEP1_S)
    except geo.OsmBusy:
        # Fix 4: OpenStreetMap busy is not "no outline": nothing is added, the wizard says so and offers Retry
        raise HTTPException(503, "Map server busy - try again. None of the public OpenStreetMap servers answered within "
                                 "90 seconds; nothing was added.") from None
    except RuntimeError as e:
        osm = {"found": False, "why": str(e)}
    if osm["found"]:
        checks.append(_item("outline", True, "Outline", f"OpenStreetMap relation {osm['relation']} “{osm['name']}”, admin_level "
                            f"{osm['admin_level']}, {osm['km2']:.1f} km², last edited {str(osm.get('timestamp'))[:10]}"
                            + (f". Check it: {'; '.join(osm['flags'])}." if osm["flags"] else ""),
                            "flag" if osm["flags"] else "ok"))
    else:
        checks.append(_item("outline", False, "Outline", f"Not found: {osm['why']}. Analyse stays off for this city until an "
                            "outline exists."))
    # 2. zones (Gazette)
    if gz:
        checks.append(_item("zones", True, "Zones", f"{len(gz['committees'])} zones and their {gz['wards_total']} wards from "
                            f"{geo.GAZETTE_NAME}, notification {gz['notification']}: "
                            + ", ".join(f"{geo.zone_label(z)} ({len(z['wards'])})" for z in gz["committees"])))
    else:
        checks.append(_item("zones", False, "Zones", f"{disp} is not in {geo.GAZETTE_NAME}: one zone “Unassigned”; Head office "
                            "adds areas to zones by hand."))
    # 3. wards: the known sources only, each validated against the Gazette
    tried, chosen = [], None
    if gz:
        meta, res = geo.opencity_find(disp)
        if res:
            try:
                wards = geo.parse_opencity_kml(geo._get(res["url"], timeout=OSM_STEP1_S))
                v = geo.validate(wards, gz)
                tried.append(f"OpenCity “{meta.get('title')}”: {geo.checklist_line(v)}")
                if v["ok"]:
                    chosen = {"source": f"OpenCity “{meta.get('title')}”", "url": f"{geo.OPENCITY}/dataset/{meta.get('name')}",
                              "date": str(res.get("created"))[:10], "licence": geo.OPENCITY_LICENCE, "wards": wards, "v": v}
            except Exception as e:                       # noqa: BLE001 - reported, not used
                tried.append(f"OpenCity: could not read the file ({type(e).__name__})")
        else:
            tried.append(f"OpenCity: no “{city_key(disp).replace('_', '-')}-wards-map” dataset")
        if chosen is None and osm["found"] and osm.get("geom") is not None:
            try:
                ow, oz = geo.osm_wards_in(osm["geom"], budget_s=OSM_STEP1_S)
                if ow:
                    v = geo.validate(ow, gz, osm_zones=oz)
                    tried.append(f"OpenStreetMap: {len(ow)} ward relations, {len(oz)} zones: {geo.checklist_line(v)}")
                    if v["ok"]:
                        chosen = {"source": "OpenStreetMap", "url": f"https://www.openstreetmap.org/relation/{osm['relation']}",
                                  "date": max((w.get("timestamp") or "") for w in ow)[:10] or None, "licence": geo.OSM_LICENCE,
                                  "wards": ow, "v": v}
                else:
                    tried.append("OpenStreetMap: no ward relations (admin_level 10) inside the outline")
            except RuntimeError as e:
                tried.append(f"OpenStreetMap: {e}")
        elif chosen is None:
            tried.append("OpenStreetMap: not searched (no corporation outline to search inside)")
    else:
        tried.append("not looked for: without the Gazette's ward list no ward set can be checked")
    if chosen:
        checks.append(_item("wards", True, "Wards", f"{len(chosen['wards'])} ward shapes from {chosen['source']}, checked "
                            f"against the Gazette ({geo.checklist_line(chosen['v'])})"
                            + (f"; {chosen['v']['repair_line']}" if chosen["v"].get("repair_line") else "") + ". Tried: " + " · ".join(tried)))
    else:
        checks.append(_item("wards", False, "Wards", "None usable found → zones are manual (Head office places areas in zones). "
                            "Tried: " + " · ".join(tried)))
    # 4. write: the corporation, its zones, its wards, the Head office user
    corp_id = f"{key}_cmc"
    corp_name = f"{disp} City Municipal Corporation"
    outline, kind, note = None, None, None
    if chosen:
        outline, kind, note = chosen["v"]["union"], "wards", f"the union of its {gz['wards_total']} wards ({chosen['source']})"
    elif osm["found"] and osm.get("geom") is not None:
        outline, kind = osm["geom"], "osm"
        note = f"OpenStreetMap relation {osm['relation']}" + (" (flagged: check it)" if osm["flags"] else "")
    if body.head and not (body.commissioner_name or "").strip():
        raise HTTPException(422, "Type the commissioner's name.")
    username = f"{key}.commissioner"
    password = auth.temporary_password()
    with pool.connection() as c:
        dup = existing(c, name) or existing(c, disp)     # D93: checked again, the map lookups above take a while
        if dup:
            raise HTTPException(409, f"{dup} is already on the platform. Open it from the list instead of adding it again.")
        if body.head and c.execute("select 1 from users where username = %s", (username,)).fetchone():
            raise HTTPException(409, f"The user name {username} is taken.")
        c.execute("""insert into corporations (id, name, city, outline, outline_kind, outline_note, wards_source, gazette, created_by)
                     values (%s, %s, %s, ST_Multi(ST_GeomFromGeoJSON(%s)), %s, %s, %s, %s, %s)""",
                  (corp_id, corp_name, key, geo.geojson(geo.as_multi(outline)) if outline is not None else None, kind, note,
                   chosen["source"] if chosen else None,
                   json.dumps({"notification": gz["notification"], "source": geo.GAZETTE_NAME, "wards_total": gz["wards_total"],
                               "zones": len(gz["committees"])}) if gz else None, p.id))
        by_num = {w["number"]: w for w in chosen["wards"]} if chosen else {}
        committees = gz["committees"] if gz else []
        for i, com in enumerate(committees):
            zid = f"{corp_id}_" + re.sub(r"[^a-z0-9]+", "_", geo.zone_label(com).lower()).strip("_")
            zo = unary_union([by_num[n]["geom"] for n in com["wards"]]) if chosen else None
            c.execute("""insert into zones (id, corporation_id, name, ord, gazette_committee, gazette_wards, outline)
                         values (%s, %s, %s, %s, %s, %s, ST_Multi(ST_GeomFromGeoJSON(%s)))""",
                      (zid, corp_id, geo.zone_label(com), i, com["committee"], com["wards"],
                       geo.geojson(geo.as_multi(zo)) if zo is not None else None))
            for n in com["wards"]:
                w = by_num.get(n)
                c.execute("""insert into wards (id, corporation_id, number, name, zone_id, geom, source, source_url, source_date,
                                                licence_note)
                             values (%s, %s, %s, %s, %s, ST_Multi(ST_GeomFromGeoJSON(%s)), %s, %s, %s, %s)""",
                          (f"{corp_id}_w{n:03d}", corp_id, n, f"Ward {n}", zid,
                           geo.geojson(geo.as_multi(w["geom"])) if w else None,
                           chosen["source"] if w else f"{geo.GAZETTE_NAME} (list only, no shape)",
                           chosen["url"] if w else None, chosen["date"] if w else None, chosen["licence"] if w else None))
        c.execute("insert into zones (id, corporation_id, name, ord) values (%s, %s, 'Unassigned', %s)",
                  (f"{corp_id}_unassigned", corp_id, len(committees)))
        uid = c.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash,
                                              must_change_password)
                           values (%s, %s, 'Commissioner', 'head', %s, null, %s, true) returning id""",
                        (username, body.commissioner_name.strip(), corp_id, auth.hash_password(password))).fetchone()[0] if body.head else None
        size = c.execute("select pg_database_size(current_database())").fetchone()[0]
    request.app.state.org.load(pool)
    if body.head:
        checks.append(_item("head", True, "Head office user", f"{username} ({body.commissioner_name.strip()}, Commissioner): a "
                            "temporary password, shown once below; it must be changed at the first sign-in."))
    summary = (f"Outline {'✓' if osm['found'] and not osm['flags'] else '⚠' if osm['found'] else '✗'}"
               + (" (OpenStreetMap)" if osm["found"] else " (not found)")
               + f" · Zones {'✓ (Gazette)' if gz else '✗ (not in the Gazette)'}"
               + f" · Wards {'✓ (' + chosen['source'] + ')' if chosen else '✗ (none found)'}"
               + ("" if chosen else " → zones are manual"))
    audit.note(request, object_type="corporation", object_id=corp_id, corporation=corp_name, checklist=summary,
               head_user=username if body.head else None, outline_relation=osm.get("relation"), zones=len(committees),
               wards_with_shape=len(by_num), object_corporation=corp_id, label=corp_name)
    return {"offline": False, "corporation": {"id": corp_id, "name": corp_name, "city": key}, "summary": summary,
            "checks": checks, "head_user": {"id": uid, "username": username, "name": body.commissioner_name.strip(),
                                            "temporary_password": password, "shown_once": True} if body.head else None,
            "map_data": {"label": "Map data: public servers (slower first time)",
                         "why": "Roads, buildings and shops for a new city come from OpenStreetMap's public servers until the "
                                "local copy is loaded; the first questions there are slower.",
                         "command": f"backend\\.venv\\Scripts\\python tools\\import_osm_local.py --cities {key}",
                         "readme": "README.md › Local map data (D53)",
                         "db_mb": round(size / 1e6, 1), "db_limit_mb": DB_LIMIT_MB,
                         "db_check": f"Database {size / 1e6:.0f} MB of the free 500 MB; the import stops above {DB_LIMIT_MB} MB."}}


@router.get("/platform/gazette-cities", tags=["platform"])
def gazette_cities(request: Request):
    """D88: the corporations of TN Gazette No. 594, and which are already on the platform (the wizard's city list)"""
    auth.need_principal(request)
    with _pool(request).connection() as c:
        have = on_platform(c)                        # D93: matched by Gazette entry / normalised name (trichy = Tiruchirappalli)
    audit.skip(request)
    return {"offline": False, "cities": [{"name": g["corporation"], "key": city_key(g["corporation"]), "wards": g["wards_total"],
                                          "zones": len(g["committees"]),
                                          "on_platform": any(k in have for k in _names(g["corporation"]))}
                                         for g in geo.gazette()["corporations"]]}
