r"""import_boundaries.py — geo-admin: the exact corporation / zone / ward geography of the four covered cities.

    backend\.venv\Scripts\python tools\import_boundaries.py             (fetch if missing, validate, print; no database)
    backend\.venv\Scripts\python tools\import_boundaries.py --refresh   (fetch the raw files again)
    backend\.venv\Scripts\python tools\import_boundaries.py --load      (also write the database; guarded)

Sources (docs/studies/ward_boundaries_check.md):
- Coimbatore: OpenCity "Coimbatore Wards Map 2024" (100 wards with zones; its Ward 29 = data/study_area/Study_area.geojson)
- Madurai:    OpenCity "Madurai Wards Map 2024" (used only if it passes every check)
- Trichy:     OpenStreetMap: the corporation relation 1553009, its 5 zone and 65 ward relations (used only if they pass)
- Tiruppur:   no ward source: zones from the Gazette, kept manual; the outline is the stored square, "approximate outline"
OSM's Coimbatore wards are NOT used (the outdated 2011 layout).
Ward -> zone lists: data/boundaries/gazette/tn_gazette_ex_594_2021.json (tools/parse_gazette_594.py).

Raw files go to data/boundaries/<city>/ with a README.md (source, URL, date, licence) and validation.json (the checks).
--load writes corporations (outline), zones (Gazette committees + their outlines), wards; it refuses unless backend/.env
points at the test project vasrdiqjlhksciwavbjw and not at the live one. Run tools/place_findings.py afterwards.
"""
import argparse
import json
import os
import sys
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from shapely.geometry import box as sbox  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

from app import geography as geo  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"
CITIES = {
    "coimbatore": {"corp": "ccmc", "gazette": "Coimbatore", "source": "opencity", "dataset": "coimbatore-wards-map"},
    "madurai": {"corp": "mcmc", "gazette": "Madurai", "source": "opencity", "dataset": "madurai-wards-map"},
    "trichy": {"corp": "tcmc", "gazette": "Tiruchirappalli", "source": "osm", "relation": 1553009},
    "tiruppur": {"corp": "tpcmc", "gazette": "Tiruppur", "source": None},
}


def city_dir(city):
    d = os.path.join(geo.BOUNDARIES, city)
    os.makedirs(d, exist_ok=True)
    return d


def fetch_opencity(city, cfg, refresh):
    d = city_dir(city)
    kml = os.path.join(d, f"{cfg['dataset'].replace('-', '_')}_2024.kml")
    meta_f = os.path.join(d, "opencity_dataset.json")
    if refresh or not os.path.exists(kml):
        meta, res = geo.opencity_find(city)
        if not res:
            raise SystemExit(f"{city}: OpenCity dataset {cfg['dataset']} not found")
        raw = geo._get(res["url"], timeout=120)
        with open(kml, "wb") as f:
            f.write(raw)
        keep = {k: meta.get(k) for k in ("name", "title", "notes", "license_id", "license_title", "url", "author",
                                          "metadata_created", "metadata_modified")}
        keep["resource"] = {k: res.get(k) for k in ("name", "format", "size", "url", "created", "last_modified", "description")}
        keep["fetched"] = date.today().isoformat()
        with open(meta_f, "w", encoding="utf-8") as f:
            json.dump(keep, f, ensure_ascii=False, indent=1)
    with open(kml, "rb") as f:
        raw = f.read()
    with open(meta_f, encoding="utf-8") as f:
        meta = json.load(f)
    return geo.parse_opencity_kml(raw), meta, os.path.basename(kml)


def fetch_osm(city, cfg, refresh):
    d = city_dir(city)
    raw_f = os.path.join(d, f"osm_{city}_boundaries.json")
    if refresh or not os.path.exists(raw_f):
        corp = geo.overpass(f"[out:json][timeout:180];rel({cfg['relation']});out body geom;")
        rel = corp["elements"][0]
        outline, _ = geo.relation_polygon(rel)
        w, s, e, n = outline.bounds
        sub = geo.overpass(f'[out:json][timeout:240];(rel["boundary"="administrative"]["admin_level"~"^(9|10)$"]'
                           f'({s},{w},{n},{e}););out body geom meta;')
        doc = {"fetched": date.today().isoformat(), "query": "relation + admin_level 9/10 relations in its box",
               "elements": corp["elements"] + sub["elements"]}
        with open(raw_f, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False)
    with open(raw_f, encoding="utf-8") as f:
        doc = json.load(f)
    rel = next(e for e in doc["elements"] if e["id"] == cfg["relation"])
    outline, _ = geo.relation_polygon(rel)
    wards, zones = [], []
    import re
    for el in doc["elements"]:
        t = el.get("tags", {})
        if el["id"] == cfg["relation"] or el.get("type") != "relation":
            continue
        poly, closed = geo.relation_polygon(el)
        if poly is None or not outline.buffer(0.002).covers(poly.representative_point()):
            continue
        item = {"osm_id": el["id"], "name": t.get("name"), "geom": poly if closed else None, "timestamp": el.get("timestamp")}
        if t.get("admin_level") == "10":
            m = re.search(r"\d+", t.get("name") or "")
            item["number"] = int(m.group()) if m else None
            wards.append(item)
        elif t.get("admin_level") == "9":
            zones.append(item)
    meta = {"relation": rel["id"], "name": rel.get("tags", {}).get("name"), "fetched": doc["fetched"],
            "last_edit": max((w["timestamp"] or "") for w in wards) if wards else None}
    return wards, zones, meta, os.path.basename(raw_f)


def readme(city, cfg, gz, meta, raw_name, v, used):
    lines = [f"# {city.title()} — ward boundaries", ""]
    if cfg["source"] == "opencity":
        r = meta["resource"]
        lines += [f"- **Source:** OpenCity, dataset \"{meta.get('title')}\" — {meta.get('notes') or ''}",
                  f"- **URL:** {OPENCITY_PAGE.format(meta.get('name'))} (file: {r.get('url')})",
                  f"- **Date:** resource uploaded {str(r.get('created'))[:10]}, dataset modified {str(meta.get('metadata_modified'))[:10]}; "
                  f"\"{r.get('description') or ''}\"; fetched {meta.get('fetched')}",
                  f"- **Licence:** {geo.OPENCITY_LICENCE}. OpenCity lists \"{meta.get('license_title')}\" and names "
                  f"{meta.get('url')} as the source.", f"- **File:** `{raw_name}` (as downloaded)"]
    elif cfg["source"] == "osm":
        lines += [f"- **Source:** OpenStreetMap: the corporation relation {meta['relation']} (\"{meta['name']}\"), its zone "
                  "(admin_level 9) and ward (admin_level 10) relations, via the Overpass API",
                  f"- **URL:** https://www.openstreetmap.org/relation/{meta['relation']}",
                  f"- **Date:** fetched {meta['fetched']}; latest ward edit {str(meta['last_edit'])[:10]}",
                  f"- **Licence:** {geo.OSM_LICENCE}", f"- **File:** `{raw_name}` (the Overpass answer)"]
    else:
        lines += ["- **Source:** none. No open ward boundaries were found for this corporation (OpenCity, OpenStreetMap: "
                  "docs/studies/ward_boundaries_check.md). Its zones and their ward lists come from the Gazette only; "
                  "areas are placed in a zone by Head office (manual).",
                  "- **Outline:** the stored square (16 × 16 km around the city node, D53), shown as \"approximate outline\"."]
    lines += ["", f"## Ward -> zone list", "", f"{geo.GAZETTE_NAME}, notification {gz['notification']} "
              f"(`../gazette/tn_gazette_ex_594_2021.json`): {gz['wards_total']} wards in {len(gz['committees'])} zones "
              f"({', '.join(geo.zone_label(c) + ' ' + str(len(c['wards'])) for c in gz['committees'])}).", ""]
    if v:
        lines += ["## Checks (tools/import_boundaries.py)", "", "| Check | Result | Detail |", "|---|---|---|"]
        lines += [f"| {c['check']} | {'pass' if c['ok'] else 'warning' if c.get('warn_only') else 'FAIL'} | {c['detail']} |" for c in v["checks"]]
        lines += ["", f"**{'Used' if used else 'Not used'}:** " + ("every check passed, so the wards, their zones and the "
                  "corporation outline (the union of the wards) are loaded." + (" Warning: " + "; ".join(v["warnings"]) +
                  ": a finding there is placed as \"outside every ward\" and handled by hand." if v.get("warnings") else "") if used else
                  "a check failed, so the ward shapes are not loaded and the zones stay manual.")]
    lines.append("")
    with open(os.path.join(city_dir(city), "README.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


OPENCITY_PAGE = "https://data.opencity.in/dataset/{}"


def build(city, cfg, refresh):
    gz = geo.gazette_corp(cfg["gazette"])
    out = {"city": city, "corp": cfg["corp"], "gazette": gz, "source": cfg["source"], "wards": [], "zones_osm": None,
           "valid": None, "meta": None}
    if cfg["source"] == "opencity":
        wards, meta, raw = fetch_opencity(city, cfg, refresh)
        v = geo.validate(wards, gz)
        out.update(wards=wards, meta=meta, valid=v, raw=raw,
                   source_name=f"OpenCity \"{meta.get('title')} {str(meta['resource'].get('name', '')).split()[-1]}\"",
                   source_url=OPENCITY_PAGE.format(meta.get("name")), source_date=str(meta["resource"].get("created"))[:10],
                   licence=geo.OPENCITY_LICENCE)
    elif cfg["source"] == "osm":
        wards, zones, meta, raw = fetch_osm(city, cfg, refresh)
        v = geo.validate(wards, gz, osm_zones=zones)
        out.update(wards=wards, zones_osm=zones, meta=meta, valid=v, raw=raw, source_name="OpenStreetMap",
                   source_url=f"https://www.openstreetmap.org/relation/{meta['relation']}",
                   source_date=str(meta["last_edit"])[:10], licence=geo.OSM_LICENCE)
    else:
        raw = None
    readme(city, cfg, gz, out["meta"], out.get("raw"), out["valid"], bool(out["valid"] and out["valid"]["ok"]))
    if out["valid"]:
        with open(os.path.join(city_dir(city), "validation.json"), "w", encoding="utf-8") as f:
            json.dump({"city": city, "checked": date.today().isoformat(), "gazette": gz["notification"],
                       "ok": out["valid"]["ok"], "checks": out["valid"]["checks"]}, f, ensure_ascii=False, indent=1)
    return out


def zone_id(corp, committee):
    import re
    return f"{corp}_" + re.sub(r"[^a-z0-9]+", "_", geo.zone_label(committee).lower()).strip("_")


def load(c, b):
    """write one city: zones (Gazette committees; outlines from the wards), wards, the corporation outline"""
    corp, gz, ok = b["corp"], b["gazette"], bool(b["valid"] and b["valid"]["ok"])
    by_num = {w["number"]: w for w in b["wards"]} if ok else {}
    wz = geo.ward_zone_map(gz)
    for i, com in enumerate(gz["committees"]):
        zid = zone_id(corp, com)
        outline = unary_union([by_num[n]["geom"] for n in com["wards"]]) if ok else None
        c.execute("""insert into zones (id, corporation_id, name, ord, gazette_committee, gazette_wards, outline)
                     values (%s, %s, %s, %s, %s, %s, ST_Multi(ST_GeomFromGeoJSON(%s)))
                     on conflict (id) do update set name = excluded.name, ord = excluded.ord,
                       gazette_committee = excluded.gazette_committee, gazette_wards = excluded.gazette_wards,
                       outline = excluded.outline""",
                  (zid, corp, geo.zone_label(com), i, com["committee"], com["wards"],
                   geo.geojson(geo.as_multi(outline)) if outline is not None else None))
    c.execute("update zones set ord = %s where id = %s", (len(gz["committees"]), f"{corp}_unassigned"))
    for n in range(1, gz["wards_total"] + 1):
        w = by_num.get(n)
        c.execute("""insert into wards (id, corporation_id, number, name, zone_id, geom, source, source_url, source_date, licence_note)
                     values (%s, %s, %s, %s, %s, ST_Multi(ST_GeomFromGeoJSON(%s)), %s, %s, %s, %s)
                     on conflict (id) do update set zone_id = excluded.zone_id, geom = excluded.geom, source = excluded.source,
                       source_url = excluded.source_url, source_date = excluded.source_date, licence_note = excluded.licence_note""",
                  (f"{corp}_w{n:03d}", corp, n, f"Ward {n}", zone_id(corp, wz[n]),
                   geo.geojson(geo.as_multi(w["geom"])) if w else None,
                   b.get("source_name") if w else f"{geo.GAZETTE_NAME} (list only, no shape)",
                   b.get("source_url") if w else None, b.get("source_date") if w else None, b.get("licence") if w else None))
    gaz = {"notification": gz["notification"], "source": geo.GAZETTE_NAME, "wards_total": gz["wards_total"],
           "zones": len(gz["committees"])}
    if ok:
        c.execute("""update corporations set outline = ST_Multi(ST_GeomFromGeoJSON(%s)), outline_kind = 'wards',
                     outline_note = %s, wards_source = %s, gazette = %s where id = %s""",
                  (geo.geojson(geo.as_multi(b["valid"]["union"])), f"the union of its {gz['wards_total']} wards ({b['source_name']})",
                   b["source_name"], json.dumps(gaz), corp))
    else:
        city = b["city"]
        row = c.execute("select ST_XMin(box), ST_YMin(box), ST_XMax(box), ST_YMax(box), box_source from map_cities where city = %s",
                        (city,)).fetchone()
        sq = sbox(*row[:4])
        c.execute("""update corporations set outline = ST_Multi(ST_GeomFromGeoJSON(%s)), outline_kind = 'approximate',
                     outline_note = %s, wards_source = null, gazette = %s where id = %s""",
                  (geo.geojson(geo.as_multi(sq)), f"approximate outline (the stored square: {row[4]})", json.dumps(gaz), corp))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--load", action="store_true")
    ap.add_argument("--only", nargs="*")
    a = ap.parse_args()
    built = []
    for city, cfg in CITIES.items():
        if a.only and city not in a.only:
            continue
        b = build(city, cfg, a.refresh)
        v = b["valid"]
        print(f"{city:<11} gazette {b['gazette']['wards_total']} wards / {len(b['gazette']['committees'])} zones · source "
              f"{b['source'] or 'none'} · {len(b['wards'])} ward shapes · "
              + ("USED" if v and v["ok"] else "not used (zones manual)" if v else "no source (zones manual)"))
        for ch in (v["checks"] if v else []):
            print(f"   {'✓' if ch['ok'] else '⚠' if ch.get('warn_only') else '✗'} {ch['check']:<9} {ch['detail']}")
        if v and v["union"] is not None:
            print(f"   outline = union of the wards: {geo.area_m2(v['union']) / 1e6:.2f} km²")
        built.append(b)
    if not a.load:
        return
    from app.db import connect
    from app.settings import Settings, points_at_live
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url) or TEST_REF not in (s.database_url or ""):
        sys.exit("refused: backend/.env does not point at the test project")
    with connect() as c:
        for b in built:
            load(c, b)
        c.commit()
        for r in c.execute("""select c.id, c.outline_kind, round((ST_Area(c.outline::geography) / 1e6)::numeric, 2),
                                     (select count(*) from wards w where w.corporation_id = c.id),
                                     (select count(*) from wards w where w.corporation_id = c.id and w.geom is not null),
                                     (select count(*) from zones z where z.corporation_id = c.id and z.id not like '%%_unassigned')
                              from corporations c order by c.id""").fetchall():
            print(f"loaded {r[0]:<6} outline {r[1]} {r[2]} km² · wards {r[3]} ({r[4]} with a shape) · zones {r[5]}")


if __name__ == "__main__":
    main()
