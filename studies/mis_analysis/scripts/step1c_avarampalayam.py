"""Ganapathy - Avarampalayam Road (OSM-named, no MIS name in round 1): is it MIS 'P.N.P ROAD'? 3 Google calls."""
import json, math, sys, importlib.util
sys.stdout.reconfigure(encoding="utf-8")
from shapely.geometry import LineString, Point
spec = importlib.util.spec_from_file_location("ev", "scripts/step1_evidence.py")
P2 = r"C:/full project/projects - Copy/geo-cascadia-app/data/areas/ward29"
S = json.load(open(P2 + "/streets.json", encoding="utf-8"))
O = json.load(open("cache/overture_places_2026-11-18.json", encoding="utf-8"))
H = json.load(open("cache/osm_ward29.json", encoding="utf-8"))["elements"]
KX = 111320 * math.cos(math.radians(11.032)); KY = 110574; xy = lambda a, b: (b * KX, a * KY); ll = lambda x, y: (y / KY, x / KX)
s = next(x for x in S if x["name"] == "Ganapathy - Avarampalayam Road")
g = LineString([xy(a, b) for seg in s["lines_latlon"] for a, b in seg])
wids = set(s["way_ids"])
roads = [(e["id"], e.get("tags", {}).get("name") or f"(unnamed {e['id']})", LineString([xy(p["lat"], p["lon"]) for p in e["geometry"]]))
         for e in H if e.get("tags", {}).get("highway") and len(e.get("geometry", [])) > 1 and e["id"] not in wids
         and e["tags"]["highway"] not in ("footway", "path", "steps", "service", "track", "cycleway")]
ends = [Point(g.coords[0]), Point(g.coords[-1])]
for p in O:
    ff = (p["addresses"] or [{}])[0].get("freeform")
    if not ff: continue
    pt = Point(xy(p["lat"], p["lon"])); d = pt.distance(g)
    if d > 40 or any(pt.distance(e) < 30 for e in ends): continue
    dn, nn = min((r[2].distance(pt), r[1]) for r in roads)
    print(("KEEP " if d < dn else "drop ") + f"{p['src']}: {ff[:80]} ({d:.0f} m; next {nn} {dn:.0f} m)")
# Google, 3 points (same cache + key handling as step1_evidence)
key = next(l.split("=", 1)[1].strip().strip('"\'') for l in open(r"C:/full project/projects - Copy/geo-cascadia-app/backend/.env", encoding="utf-8") if l.startswith("GOOGLE_PLACES_SERVER_KEY="))
import requests, os
made = 0
for f in (0.25, 0.5, 0.75):
    q = g.interpolate(f, normalized=True); la, lo = ll(q.x, q.y)
    path = f"cache/google_revgeo/{la:.6f}_{lo:.6f}.json"
    if os.path.exists(path): j = json.load(open(path, encoding="utf-8"))
    else:
        j = requests.get("https://maps.googleapis.com/maps/api/geocode/json", params={"latlng": f"{la:.6f},{lo:.6f}", "key": key}, timeout=15).json(); made += 1
        j.pop("plus_code", None); json.dump(j, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    route = next((c["long_name"] for r in j.get("results", [])[:6] for c in r["address_components"] if "route" in c["types"] and c["long_name"].lower() != "unnamed road"), None)
    areas = []
    for r in j.get("results", [])[:6]:
        for c in r["address_components"]:
            if any(t in c["types"] for t in ("neighborhood", "sublocality_level_1", "sublocality_level_2", "sublocality_level_3")) and c["long_name"] not in areas: areas.append(c["long_name"])
    print(f"Google {int(f*100)}%: route={route}; areas={', '.join(areas[:4])}")
mid = g.interpolate(0.5, normalized=True); print("map", "https://www.google.com/maps/@%.6f,%.6f,18z" % ll(mid.x, mid.y), "length", round(g.length))
c = json.load(open("cache/google_calls.json")); c["made"] += made; json.dump(c, open("cache/google_calls.json", "w")); print("google calls total", c)
