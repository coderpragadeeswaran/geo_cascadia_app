"""Round 2: collect name evidence for the 7 OSM-unnamed analysed streets. Read-only on the projects.
Google reverse geocoding: 3 points per street (25/50/75 %), cached in cache/google_revgeo/, key read from the
backend .env and never printed."""
import json, math, re, sys, time
from collections import Counter
from pathlib import Path
import requests
from shapely.geometry import LineString, Point
from shapely.ops import linemerge, unary_union
from rapidfuzz import fuzz, process
import pandas as pd

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(r"C:/full project/mis_analysis"); CACHE = ROOT / "cache"; OUT = ROOT / "out"
P2 = Path(r"C:/full project/projects - Copy/geo-cascadia-app/data/areas/ward29")
ENV = Path(r"C:/full project/projects - Copy/geo-cascadia-app/backend/.env")
LAT0 = 11.032; KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
xy = lambda la, lo: (lo * KX, la * KY)
ll = lambda x, y: (y / KY, x / KX)

streets = json.load(open(P2 / "streets.json", encoding="utf-8"))
names_map = json.load(open(P2 / "street_names.json", encoding="utf-8"))
B = json.load(open(P2 / "export.json", encoding="utf-8"))["buildings"]
ocr = json.load(open(P2 / "ocr.json", encoding="utf-8"))
cands = json.load(open(r"C:/full project/projects - Copy/gc-detector/areas_before_check/ward29/street_name_candidates.json", encoding="utf-8"))
f2 = {s["raw"]: s["f2"]["name"] for s in cands["streets"]}
osm_hw = json.load(open(CACHE / "osm_ward29.json", encoding="utf-8"))["elements"]
osm_feat = json.load(open(CACHE / "osm_named_features.json", encoding="utf-8"))["elements"]
ovt = json.load(open(CACHE / "overture_places_2026-11-18.json", encoding="utf-8"))

# MIS canonical names (reuse round-1 cleaning output)
mis_names = pd.read_csv(OUT / "A1_mis_street_cleaning.csv").groupby("canon").assessments.sum()
MIS = list(mis_names.index)

def geom(s):
    lines = [LineString([xy(a, b) for a, b in seg]) for seg in s["lines_latlon"]]
    u = unary_union(lines)
    return u if u.geom_type == "LineString" else linemerge(u)

# ---- Google key (never printed)
key = None
for line in ENV.read_text(encoding="utf-8").splitlines():
    if line.startswith("GOOGLE_PLACES_SERVER_KEY="):
        key = line.split("=", 1)[1].strip().strip('"').strip("'")
assert key, "no server key"
gdir = CACHE / "google_revgeo"; gdir.mkdir(exist_ok=True)
calls = {"made": 0, "cached": 0}

def revgeo(la, lo):
    p = gdir / f"{la:.6f}_{lo:.6f}.json"
    if p.exists():
        calls["cached"] += 1
        return json.load(open(p, encoding="utf-8"))
    r = requests.get("https://maps.googleapis.com/maps/api/geocode/json",
                     params={"latlng": f"{la:.6f},{lo:.6f}", "key": key}, timeout=15)
    calls["made"] += 1
    j = r.json(); j.pop("plus_code", None)
    json.dump(j, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    time.sleep(0.2)
    return j

def google_summary(j):
    if j.get("status") != "OK":
        return {"status": j.get("status"), "route": None, "areas": []}
    route = None; areas = []
    for r in j["results"][:6]:
        for c in r["address_components"]:
            t = c["types"]
            if "route" in t and route is None and c["long_name"].lower() != "unnamed road":
                route = c["long_name"]
            if any(x in t for x in ("neighborhood", "sublocality_level_2", "sublocality_level_3", "sublocality_level_1")):
                if c["long_name"] not in areas: areas.append(c["long_name"])
    return {"status": "OK", "route": route, "areas": areas[:4]}

AREA_KW = re.compile(r"\b([A-Z][A-Z ]{2,30}?(NAGAR|STREET|ST|ROAD|RD|LAYOUT|COLONY|GARDENS?|PUDUR|PUDHUR|THOTTAM|CROSS|PURAM|AVENUE))\b")

def mis_best(name):
    if not name: return ("", 0)
    q = re.sub(r"(\d+)(ST|ND|RD|TH)\b", r"\1", name.upper())
    q = re.sub(r"[^A-Z0-9 ]", " ", q).replace("PUDHUR", "PUDUR").replace("GANAPATHYPUDUR", "GANAPATHY PUDUR")
    m = process.extractOne(q, MIS, scorer=fuzz.token_sort_ratio)
    return (m[0], round(m[1])) if m else ("", 0)

rows = []
for s in streets:
    if not s["name"].startswith("(unnamed"):
        continue
    g = geom(s)
    L = g.length
    sid = s["name"].split("#")[1].rstrip(")")
    disp = names_map.get(s["name"], s["name"])
    mid = g.interpolate(0.5, normalized=True); mla, mlo = ll(mid.x, mid.y)
    # --- OCR signs on this street's buildings
    fps = {b["id"] for b in B if b["street"] == disp}
    sig = Counter()
    for o in ocr:
        if o["fp"] in fps:
            for m in AREA_KW.finditer((o.get("clean") or "").upper()):
                sig[m.group(1).strip()] += 1
    # --- OSM: named highways within 20 m (crossing/adjacent), other named features within 60 m
    osm_x, osm_f = set(), []
    for e in osm_hw:
        t = e.get("tags", {})
        if t.get("highway") and t.get("name") and e.get("geometry"):
            gl = LineString([xy(p["lat"], p["lon"]) for p in e["geometry"]]) if len(e["geometry"]) > 1 else None
            if gl is not None and gl.distance(g) <= 20: osm_x.add(t["name"])
    for e in osm_feat:
        t = e.get("tags", {}); c = e.get("center") or ({"lat": e["lat"], "lon": e["lon"]} if "lat" in e else None)
        if not c or t.get("highway"): continue
        d = Point(xy(c["lat"], c["lon"])).distance(g)
        if d <= 60:
            addr = t.get("addr:street") or t.get("addr:full") or ""
            osm_f.append(f"{t.get('name') or '(no name)'}{' [addr: ' + addr + ']' if addr else ''} ({d:.0f} m)")
    # --- Overture places within 40 m of the line, not within 30 m of its ends (ends belong to cross streets)
    ends = [Point(g.coords[0]), Point(g.coords[-1])] if g.geom_type == "LineString" else []
    ov = Counter()
    for p in ovt:
        pt = Point(xy(p["lat"], p["lon"]))
        if pt.distance(g) > 40 or any(pt.distance(e) < 30 for e in ends): continue
        for a in (p["addresses"] or []):
            ff = (a.get("freeform") or "").strip()
            if ff:
                for m in AREA_KW.finditer(ff.upper()):
                    ov[m.group(1).strip()] += 1
    # --- Google at 25/50/75 %
    gl = []
    for f in (0.25, 0.5, 0.75):
        q = g.interpolate(f, normalized=True); la, lo = ll(q.x, q.y)
        gs = google_summary(revgeo(la, lo))
        gl.append(f"{int(f*100)}%: route={gs['route']}; areas={', '.join(gs['areas'])}" if gs["status"] == "OK" else f"{int(f*100)}%: {gs['status']}")
    rows.append({
        "street_id": f"osm way {sid}", "pipeline_label": disp, "cross_street_rule": f2.get(s["name"]),
        "length_m": round(L), "buildings": len(fps),
        "ocr_signs": "; ".join(f"{k} x{v}" for k, v in sig.most_common(6)),
        "osm_crossing_named_roads": "; ".join(sorted(osm_x)),
        "osm_features_60m": "; ".join(osm_f[:6]),
        "overture_addresses_40m": "; ".join(f"{k} x{v}" for k, v in ov.most_common(6)),
        "google_revgeo": " | ".join(gl),
        "map_link": f"https://www.google.com/maps/@{mla:.6f},{mlo:.6f},18z",
    })

json.dump(rows, open(CACHE / "round2_evidence.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
for r in rows:
    print("\n=====", r["street_id"], r["length_m"], "m", r["buildings"], "bldgs |", r["pipeline_label"], "| F2:", r["cross_street_rule"])
    for k in ("ocr_signs", "osm_crossing_named_roads", "osm_features_60m", "overture_addresses_40m", "google_revgeo", "map_link"):
        print(f"  {k}: {r[k]}")
print("\nGoogle calls:", calls)
json.dump(calls, open(CACHE / "google_calls.json", "w"))
