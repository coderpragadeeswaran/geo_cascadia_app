"""Shared loading for the sign -> building study (D67). Saved run files + run-era outlines only; no photo, no model."""
import json, os, sys
APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "geo-cascadia-app"))
sys.path[:0] = [os.path.join(APP, "pipeline"), os.path.join(APP, "backend"), os.path.join(APP, "tools")]
AREAS = os.path.join(APP, "data", "areas")
CACHE = os.path.join(APP, "data", "cache", "p45_overpass")
# runs whose own Area was the job polygon (not the camera box): the D64 Ward 29 re-run used the study area
RUN_POLYGON = {"ward29": os.path.join(APP, "data", "study_area", "Study_area.geojson")}


def load(slug, name, default=None):
    p = os.path.join(AREAS, slug, name + ".json")
    if not os.path.isfile(p):
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def crop_key(p):
    return os.path.basename(p or "")


def area_of(slug, dets):
    """the outlines the run used. Camera-box area from the run-era cache (box_choice / p7a_reapply); for a run made on a
    job polygon, that polygon's Area fed with the same cached outline answer (the run kept outlines touching it)."""
    import geo_cascadia.area as A
    from app import boxchoice
    A.MAP_SOURCE = None
    a = boxchoice.area_for(os.path.join(AREAS, slug), dets, CACHE)
    if slug not in RUN_POLYGON:
        return a
    from shapely.geometry import shape
    from shapely.ops import unary_union
    with open(RUN_POLYGON[slug], encoding="utf-8") as f:
        poly = unary_union([shape(x["geometry"]) for x in json.load(f)["features"]])
    raw = []
    import hashlib, pickle
    # the camera-box query's cached answer (same snapshot); re-filtered by the run's polygon in its own frame
    q = f'[out:json][timeout:300];(way["building"]({a.bbox});relation["building"]({a.bbox}););out geom tags;'
    with open(os.path.join(CACHE, hashlib.md5(q.encode()).hexdigest() + ".pkl"), "rb") as f:
        raw = pickle.load(f)
    old = A.overpass
    A.overpass = lambda query, cache_dir: raw
    try:
        b = A.Area(poly, CACHE, a.max_range)
        b.load_footprints(ms_fill=False)
    finally:
        A.overpass = old
    return b
