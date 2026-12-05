"""Keep only Overture / OSM address points whose nearest OSM road is the street itself."""
import json, math, sys
sys.stdout.reconfigure(encoding="utf-8")
from shapely.geometry import LineString, Point
from shapely.ops import unary_union, linemerge
P2 = r"C:/full project/projects - Copy/geo-cascadia-app/data/areas/ward29"
S = json.load(open(P2 + "/streets.json", encoding="utf-8")); nm = json.load(open(P2 + "/street_names.json", encoding="utf-8"))
O = json.load(open("cache/overture_places_2026-11-18.json", encoding="utf-8"))
F = json.load(open("cache/osm_named_features.json", encoding="utf-8"))["elements"]
H = json.load(open("cache/osm_ward29.json", encoding="utf-8"))["elements"]
KX = 111320 * math.cos(math.radians(11.032)); KY = 110574; xy = lambda a, b: (b * KX, a * KY)
roads = {}
for e in H:
    t = e.get("tags", {})
    if t.get("highway") and len(e.get("geometry", [])) > 1 and t["highway"] not in ("footway", "path", "steps", "service", "track", "cycleway"):
        roads[e["id"]] = (t.get("name") or f"(unnamed {e['id']})", LineString([xy(p["lat"], p["lon"]) for p in e["geometry"]]))
out = {}
for s in S:
    if not s["name"].startswith("(unnamed"): continue
    wid = int(s["name"].split("#")[1].rstrip(")"))
    u = unary_union([LineString([xy(a, b) for a, b in seg]) for seg in s["lines_latlon"]]); g = u if u.geom_type == "LineString" else linemerge(u)
    ends = [Point(g.coords[0]), Point(g.coords[-1])] if g.geom_type == "LineString" else []
    pts = [(p["src"], p["name"], (p["addresses"] or [{}])[0].get("freeform"), p["lat"], p["lon"]) for p in O if (p["addresses"] or [{}])[0].get("freeform")]
    for e in F:
        t = e.get("tags", {}); c = e.get("center") or ({"lat": e.get("lat"), "lon": e.get("lon")})
        a = t.get("addr:street") or t.get("addr:full")
        if a and c.get("lat"): pts.append(("OSM", t.get("name"), a, c["lat"], c["lon"]))
    keep = []
    for src, name, addr, la, lo in pts:
        pt = Point(xy(la, lo)); d = pt.distance(g)
        if d > 40 or any(pt.distance(e) < 30 for e in ends): continue
        others = [(r[1].distance(pt), r[0]) for rid, r in roads.items() if rid != wid]
        dn, nn = min(others)
        if d < dn: keep.append(f"{src}: {addr} ({d:.0f} m; next road {dn:.0f} m)")
        else: print(f"   [{nm[s['name']]}] dropped {src} '{addr[:50]}' {d:.0f} m - nearer to {nn} {dn:.0f} m")
    out[f"osm way {wid}"] = keep
    print("=====", nm[s["name"]]); [print("    KEEP", k) for k in keep]
json.dump(out, open("cache/round2_places_nearest.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
