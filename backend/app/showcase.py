"""D74: the landing page (signed out). Ward 29's real key numbers and a light drawing of it, from the API — never typed
into the page. Public: no sign-in, no owner names, no register fields, no photos; nothing here asks Google.

The numbers are report.kpis() of the stored area (the same formulas as the app's key numbers, web/src/lib/derive.ts),
with "waiting for review" from the review items' current status. The drawing: the ward outline (OpenCity, the same
polygon as data/study_area), the analysed street lines (OpenStreetMap), the building outlines coloured by the finding
(not in the register / differs / matches), and the possible dark stretches — coordinates rounded to ~1 m.
"""
import json
import os
import threading

from fastapi import APIRouter, HTTPException, Request

from . import audit, report

router = APIRouter()
SHOWCASE = "ward29"
_cache, _lock = {}, threading.Lock()


def _r(x):
    return round(float(x), 5)


def drawing(areas_dir, root, bundle):
    """outline + streets + buildings + dark stretches; read once per process (the files don't change)"""
    with _lock:
        if "d" in _cache:
            return _cache["d"]
    d = {"outline": [], "streets": [], "buildings": [], "dark": []}
    try:
        with open(os.path.join(root, "study_area", "Study_area.geojson"), encoding="utf-8") as f:
            g = json.load(f)["features"][0]["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        d["outline"] = [[[_r(lo), _r(la)] for lo, la in ring] for poly in polys for ring in poly[:1]]
    except (OSError, ValueError, KeyError, IndexError):
        pass
    try:
        with open(os.path.join(areas_dir, SHOWCASE, "streets.json"), encoding="utf-8") as f:
            for s in json.load(f):
                for line in s.get("lines_latlon") or []:
                    d["streets"].append([[_r(lo), _r(la)] for la, lo in line])
    except (OSError, ValueError):
        pass
    for b in bundle.get("buildings", []):
        poly = ((b.get("footprint") or {}).get("polygon_latlon")) or []
        if len(poly) >= 3:
            d["buildings"].append({"s": {"no_record": "n", "discrepancy": "d"}.get(b.get("match_status"), "m"),
                                   "p": [[_r(lo), _r(la)] for la, lo in poly]})
    try:
        with open(os.path.join(areas_dir, SHOWCASE, "export.geojson"), encoding="utf-8") as f:
            for ft in json.load(f)["features"]:
                if ft["geometry"]["type"] == "LineString" and (ft.get("properties") or {}).get("kind") == "streetlight_gap":
                    d["dark"].append([[_r(lo), _r(la)] for lo, la in ft["geometry"]["coordinates"]])
    except (OSError, ValueError, KeyError):
        pass
    with _lock:
        _cache["d"] = d
    return d


@router.get("/public/showcase", tags=["public"])
def showcase(request: Request):
    """Ward 29's key numbers (buildings checked · not in the register · differ · possible dark stretches · use not known ·
    waiting for review) and its drawing, for the landing page. Works offline (from the stored files) too."""
    D = request.app.state.data
    st = request.app.state.settings
    b, off = D.read(lambda s: s.bundle(SHOWCASE))
    if b is None:
        raise HTTPException(404, "The showcase area isn't loaded.")
    k = report.kpis(b)
    label = {key: (one if k[key] == 1 and one else lab) for key, lab, one in report.KPI_DEFS}
    nums = [{"key": key, "label": label[key], "value": k[key]}
            for key in ("buildings_analysed", "unmatched_properties", "buildings_with_discrepancy", "streetlight_gaps",
                        "use_not_classified", "waiting_for_review")]
    return {"offline": off, "area": audit.short_area(b.get("name")),
            "numbers": nums, "streets": k["streets_covered"], "poles": k["poles"], "streetlights": k["streetlights"],
            "drawing": drawing(st.areas_dir, st.data_dir, b)}
