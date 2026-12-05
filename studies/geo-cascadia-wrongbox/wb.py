"""Part 2 experiment (wrong "this building" box): shared loading + geometry. READ-ONLY on the repo.

Every repo file is opened for reading only; the outline caches were copied into ./cache so the pipeline's Area never
writes into the repo's data/cache.
"""
import json
import math
import os
import sys
from collections import defaultdict
from functools import lru_cache

REPO = r"C:\projects\geo-cascadia-app"
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(REPO, "pipeline"))

from shapely.geometry import LineString, Point, box as sbox  # noqa: E402

import geo_cascadia.area as _area_mod  # noqa: E402
from geo_cascadia.area import Area  # noqa: E402


def _map_source():
    """outlines: the copied Overpass cache first (exactly what the runs read), else the app's local OSM / Microsoft copy
    (D53, verified identical for every analysed area) over a READ-ONLY database session, else None (network)."""
    import hashlib
    import pickle
    sys.path.insert(0, os.path.join(REPO, "backend"))
    from app import db, mapdata

    class ReadOnlyPool(db.Pool):
        def _new(self):
            c = super()._new()
            c.execute("set default_transaction_read_only = on")
            c.commit()
            return c

    mapdata.configure(ReadOnlyPool(db.Settings().database_url))
    cache = os.path.join(HERE, "cache", "p45_overpass")

    def src(kind, arg):
        if kind == "overpass":
            p = os.path.join(cache, hashlib.md5(arg.encode()).hexdigest() + ".pkl")
            if os.path.exists(p):
                with open(p, "rb") as f:
                    return pickle.load(f)
            got = mapdata.answer(arg)
            return got[0] if got is not None else None
        return None                                   # Microsoft: the copied tile cache, as the runs read it
    return src


_area_mod.MAP_SOURCE = _map_source()
from geo_cascadia.config import Config  # noqa: E402
from geo_cascadia.geo import pixel_to_bearing  # noqa: E402

AREAS = os.path.join(REPO, "data", "areas")
PAD_DEG = 0.0007
CFG = Config()


def load(slug, name, default=None):
    p = os.path.join(AREAS, slug, name)
    if not os.path.isfile(p):
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=None)
def area(slug):
    """the outlines around the cameras as the run loaded them (OSM, + Microsoft where the run used them)"""
    dets = load(slug, "detections.json")
    la = [d["camera_lat"] for d in dets]
    lo = [d["camera_lon"] for d in dets]
    poly = sbox(min(lo) - PAD_DEG, min(la) - PAD_DEG, max(lo) + PAD_DEG, max(la) + PAD_DEG)
    a = Area(poly, os.path.join(HERE, "cache", "p45_overpass"), CFG.ray_max_range_m)
    ms = ((load(slug, "coverage.json", {}).get("footprints") or {}).get("microsoft") or 0) > 0
    a.load_footprints(ms_fill=ms)
    return a


def bearing(d, u=None):
    return pixel_to_bearing(d["heading"], d["u"] if u is None else u, d.get("W", 640), d["fov"])


def m0_assign(slug):
    """today's rule (geometry.building_views): each level building box -> the first outline its centre ray hits"""
    a = area(slug)
    out = {}
    for i, d in enumerate(load(slug, "detections.json")):
        if d["cls"] != "building" or not d["geom_ok"]:
            continue
        b = math.radians(bearing(d))
        cx, cy = a.L(d["camera_lat"], d["camera_lon"])
        dist, idx = a.cast(cx, cy, math.sin(b), math.cos(b))
        out[i] = (a.fp_ids[idx], dist) if idx is not None else (None, None)
    return out


def check_m0(slug):
    """does the rebuilt M0 reproduce the run's building_views.json (fp -> its chosen box)?"""
    dets = load(slug, "detections.json")
    asg = m0_assign(slug)
    bv = load(slug, "building_views.json")
    key = lambda d: (d["pano_id"], float(d["heading"]), float(d["pitch"]), round(float(d["x1"]), 1), round(float(d["y1"]), 1))
    idx_of = {key(d): i for i, d in enumerate(dets) if d["cls"] == "building"}
    ok = bad = miss = 0
    for q in bv:
        i = idx_of.get(key(q))
        if i is None:
            miss += 1
            continue
        if asg.get(i, (None,))[0] == q["fp"]:
            ok += 1
        else:
            bad += 1
    return ok, bad, miss, len(bv)


if __name__ == "__main__":
    for s in sorted(os.listdir(AREAS)):
        if os.path.isfile(os.path.join(AREAS, s, "detections.json")):
            print(s, "M0 reproduces building_views (ok, wrong, box not found, n):", check_m0(s), "outlines", len(area(s).footprints))
