r"""import_overture.py — D68: Overture Maps buildings + places for each analysed area (its box + 300 m).

    backend\.venv\Scripts\python tools\import_overture.py                 # download every area (latest release)
    backend\.venv\Scripts\python tools\import_overture.py --release 2026-09-23.1 --slugs ward29
    backend\.venv\Scripts\python tools\import_overture.py --load          # also load the database tables (migration 012)

Needs `pip install duckdb==1.4.1` (DuckDB's httpfs + spatial extensions are fetched by DuckDB itself). Reads Overture's
public Azure container (overturemapswestus2 / release) over HTTPS, anonymously — no AWS, no key. Overture's STAC catalogue
(stac.overturemaps.org, one item per parquet file with its bounding box) picks the few files that overlap each city; a
query over the whole theme would scan the bbox column of all 512 building files (measured: > 30 min on the laptop).
One remote query per city (the union of its areas' boxes) over those files, split per area locally.

Writes data/overture/<slug>/buildings.parquet, places.parquet (GeoParquet, WGS 84) and overture.json (release, box,
rows, licences). The database keeps only what the app uses (outline + main source per building; name, category,
confidence, point per place). Licences (docs.overturemaps.org/attribution): buildings ODbL (OpenStreetMap, Microsoft;
Google Open Buildings and Esri parts CC BY 4.0); places CDLA Permissive 2.0 (Foursquare part Apache 2.0, AllThePlaces CC0).
"""
import argparse
import datetime as dt
import json
import math
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AREAS = os.path.join(ROOT, "data", "areas")
OUT = os.path.join(ROOT, "data", "overture")
ACCOUNT = "overturemapswestus2"
MARGIN_M = 300.0
LICENCES = {
    "buildings": "ODbL (Overture buildings theme); sources: OpenStreetMap and Microsoft Global ML Building Footprints "
                 "(ODbL), Google Open Buildings and Esri Community Maps (CC BY 4.0)",
    "places": "CDLA Permissive 2.0 (Overture places theme); Foursquare part Apache 2.0, AllThePlaces part CC0 1.0",
}
ATTRIBUTION = "© Overture Maps Foundation · © OpenStreetMap contributors · Microsoft · Esri Community Maps · Google Open Buildings · Meta · Foursquare"
# which city each area lies in: the D53 boxes (tools/import_osm_local.py)
sys.path[:0] = [os.path.join(ROOT, "tools"), os.path.join(ROOT, "backend")]


STAC = "https://stac.overturemaps.org"
_STAC_ITEMS = {}


def _json(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return json.load(r)
        except Exception:                                   # noqa: BLE001 - retried, then raised
            if i == 3:
                raise
            time.sleep(1 + i)


def latest_release():
    """the release STAC marks as latest"""
    return _json(f"{STAC}/catalog.json")["latest"]


def stac_files(release, theme, typ, box):
    """Azure HTTPS URLs of the parquet files whose STAC bbox overlaps box (W, S, E, N)"""
    from concurrent.futures import ThreadPoolExecutor
    key = (release, theme, typ)
    if key not in _STAC_ITEMS:
        col = _json(f"{STAC}/{release}/{theme}/{typ}/collection.json")
        items = [l["href"] for l in col["links"] if l["rel"] == "item"]
        with ThreadPoolExecutor(32) as ex:
            _STAC_ITEMS[key] = list(ex.map(_json, items))
    got = _STAC_ITEMS[key]
    W, S, E, N = box
    return sorted(it["assets"]["azure"]["href"] for it in got
                  if it["bbox"][0] <= E and it["bbox"][2] >= W and it["bbox"][1] <= N and it["bbox"][3] >= S)


def area_box(slug):
    """(west, south, east, north) of the area's analysed street lines and its buildings / assets, + 300 m"""
    pts = []
    with open(os.path.join(AREAS, slug, "streets.json"), encoding="utf-8") as f:
        for s in json.load(f):
            for part in s.get("lines_latlon") or []:
                pts += [(la, lo) for la, lo in part]
    with open(os.path.join(AREAS, slug, "export.json"), encoding="utf-8") as f:
        exp = json.load(f)
    pts += [(o["lat"], o["lon"]) for o in exp.get("buildings", []) + exp.get("assets", [])]
    s, n = min(p[0] for p in pts), max(p[0] for p in pts)
    w, e = min(p[1] for p in pts), max(p[1] for p in pts)
    dla = MARGIN_M / 111320.0
    dlo = MARGIN_M / (111320.0 * math.cos(math.radians((s + n) / 2)))
    return (w - dlo, s - dla, e + dlo, n + dla)


def areas(slugs=None):
    out = []
    for d in sorted(os.listdir(AREAS)):
        if slugs and d not in slugs:
            continue
        if not os.path.isfile(os.path.join(AREAS, d, "export.json")) or os.path.isfile(os.path.join(AREAS, d, "hidden.json")):
            continue
        out.append(d)
    return out


def city_of(box):
    from import_osm_local import CITIES
    w, s, e, n = box
    for c, (_, (bs, bw, bn, be), _) in CITIES.items():
        if bs <= s and n <= bn and bw <= w and e <= be:
            return c
    return "other"


def duck():
    import duckdb
    c = duckdb.connect()
    c.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    return c


BLD_COLS = """id, sources[1].dataset AS source, subtype, class, height, num_floors, names."primary" AS name, geometry"""
PLC_COLS = """id, names."primary" AS name, basic_category, taxonomy."primary" AS category,
              array_to_string(taxonomy.hierarchy, ' > ') AS hierarchy, confidence, operating_status,
              addresses[1].freeform AS address, sources[1].dataset AS source, geometry"""


def download(release, slugs=None):
    os.makedirs(OUT, exist_ok=True)
    boxes = {s: area_box(s) for s in areas(slugs)}
    groups = {}
    for s, b in boxes.items():
        groups.setdefault(city_of(b), []).append(s)
    c = duck()
    report = {}
    for city, members in groups.items():
        W = min(boxes[s][0] for s in members); S = min(boxes[s][1] for s in members)
        E = max(boxes[s][2] for s in members); N = max(boxes[s][3] for s in members)
        where = f"bbox.xmin <= {E} AND bbox.xmax >= {W} AND bbox.ymin <= {N} AND bbox.ymax >= {S}"
        for theme, typ, cols in (("buildings", "building", BLD_COLS), ("places", "place", PLC_COLS)):
            t = time.time()
            files = stac_files(release, theme, typ, (W, S, E, N))
            c.execute(f"""CREATE OR REPLACE TABLE {theme}_{city} AS SELECT {cols}, bbox
                          FROM read_parquet({files!r}, hive_partitioning=0)
                          WHERE {where}""")
            n = c.execute(f"SELECT count(*) FROM {theme}_{city}").fetchone()[0]
            print(f"{city:10} {theme:9} {n:7} rows in the city's area boxes, from {len(files)} file(s) ({time.time() - t:.0f} s)",
                  flush=True)
        for s in members:
            w, so, e, no = boxes[s]
            d = os.path.join(OUT, s)
            os.makedirs(d, exist_ok=True)
            rows = {}
            for theme in ("buildings", "places"):
                p = os.path.join(d, f"{theme}.parquet").replace("\\", "/")
                c.execute(f"""COPY (SELECT * EXCLUDE (bbox) FROM {theme}_{city}
                                   WHERE bbox.xmin <= {e} AND bbox.xmax >= {w} AND bbox.ymin <= {no} AND bbox.ymax >= {so})
                              TO '{p}' (FORMAT parquet)""")
                rows[theme] = c.execute(f"SELECT count(*) FROM read_parquet('{p}')").fetchone()[0]
            meta = {"release": release, "fetched": dt.date.today().isoformat(),
                    "source": f"https://{ACCOUNT}.blob.core.windows.net/release/{release}",
                    "box_wsen": [round(x, 6) for x in boxes[s]], "margin_m": MARGIN_M, "city": city, "rows": rows,
                    "licences": LICENCES, "attribution": ATTRIBUTION}
            with open(os.path.join(d, "overture.json"), "w", encoding="utf-8") as f:
                json.dump(meta, f, indent=1, ensure_ascii=False)
            report[s] = rows
            print(f"  {s:50} buildings {rows['buildings']:6}  places {rows['places']:5}", flush=True)
    return report


def load_db(slugs=None):
    """data/overture/<slug>/*.parquet -> overture_buildings / overture_places (delete + insert per area, one transaction)"""
    from app.db import connect
    c = duck()
    with connect() as conn:
        ids = dict(conn.execute("select slug, id from areas").fetchall())
        for s in areas(slugs):
            d = os.path.join(OUT, s)
            if s not in ids or not os.path.isdir(d):
                continue
            meta = json.load(open(os.path.join(d, "overture.json"), encoding="utf-8"))
            B = c.execute(f"""SELECT id, source, ST_AsText(geometry) FROM read_parquet('{d.replace(os.sep, '/')}/buildings.parquet')
                               WHERE ST_GeometryType(geometry) IN ('POLYGON', 'MULTIPOLYGON')""").fetchall()
            P = c.execute(f"""SELECT id, name, basic_category, category, hierarchy, confidence, operating_status, source,
                                     ST_X(geometry), ST_Y(geometry)
                              FROM read_parquet('{d.replace(os.sep, '/')}/places.parquet')
                              WHERE ST_GeometryType(geometry) = 'POINT'""").fetchall()
            a = ids[s]
            with conn.transaction(), conn.cursor() as cur:
                cur.execute("delete from overture_buildings where area_id = %s", (a,))
                cur.execute("delete from overture_places where area_id = %s", (a,))
                cur.executemany("insert into overture_buildings (area_id, id, source, geom) "
                                "values (%s, %s, %s, ST_Multi(ST_GeomFromText(%s, 4326)))", [(a, *r) for r in B])
                cur.executemany("insert into overture_places (area_id, id, name, basic_category, category, hierarchy, "
                                "confidence, operating_status, source, geom) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, "
                                "ST_SetSRID(ST_MakePoint(%s, %s), 4326))", [(a, *r) for r in P])
                cur.execute("""insert into overture_releases (area_id, release, fetched, box, rows) values (%s, %s, %s,
                                 ST_MakeEnvelope(%s, %s, %s, %s, 4326), %s)
                               on conflict (area_id) do update set release = excluded.release, fetched = excluded.fetched,
                                 box = excluded.box, rows = excluded.rows""",
                            (a, meta["release"], meta["fetched"], *meta["box_wsen"], json.dumps(meta["rows"])))
            print(f"loaded {s:50} buildings {len(B):6}  places {len(P):5}", flush=True)
        mb = conn.execute("select pg_database_size(current_database())").fetchone()[0] / 1e6
        print(f"database size: {mb:.1f} MB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--release")
    ap.add_argument("--slugs", nargs="*")
    ap.add_argument("--load", action="store_true", help="load the database tables after downloading")
    ap.add_argument("--load-only", action="store_true")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    if not a.load_only:
        rel = a.release or latest_release()
        print("Overture release:", rel, flush=True)
        download(rel, a.slugs)
    if a.load or a.load_only:
        load_db(a.slugs)


if __name__ == "__main__":
    main()
