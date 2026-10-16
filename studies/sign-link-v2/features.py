"""Per-crop facts used by strata, candidates and the methods (geometry only; no method output here)."""
import math
from collections import defaultdict

from common import *
from geo_cascadia import boxpick
from geo_cascadia.config import Config
from geo_cascadia.signlink import box_bearing, ray_hits
from geo_cascadia.textmatch import loose, name_kind
from shapely.geometry import LineString

CFG = Config()


class AreaData:
    def __init__(self, slug):
        self.slug = slug
        self.dets = load(slug, "detections")
        self.links = load(slug, "sign_links")
        self.ocr = load(slug, "ocr")
        self.vn = {crop_key(w.get("file")): (w.get("vlm") or {}) for w in load(slug, "vlm_names", [])}
        self.streets = load(slug, "streets", [])
        self.area = area_of(slug, self.dets)
        self.by_view = defaultdict(list)
        for i, d in enumerate(self.dets):
            self.by_view[boxpick.view_of(d)].append(i)
        self.crop_idx = {crop_key(d["crop"]): i for i, d in enumerate(self.dets) if d.get("cls") == "signboard" and d.get("crop")}
        self.ocr_by = {crop_key(r.get("file")): r for r in self.ocr}
        self._hits = {}
        self._street_lines = None

    # ---- text
    def text(self, k):
        r = self.ocr_by.get(k) or {}
        if r.get("tier") == 2 and (r.get("best_conf") or 0) >= CFG.ocr_min_conf and r.get("best"):
            return r["best"]
        if r.get("tier") == 3:
            return (self.vn.get(k) or {}).get("business_name") or None
        return None

    def read(self, k):
        t = self.text(k)
        return bool(t) and name_kind(t) in ("name", "business_word", "tamil")

    def norm(self, k):
        t = self.text(k)
        n = loose(t) if t else ""
        return n if len(n) >= 4 else None

    # ---- geometry
    def cam(self, d):
        return self.area.L(d["camera_lat"], d["camera_lon"])

    def hits(self, d):
        """M3's per-column map for d's photo: [(outline id or None, metres)] per 4 px column"""
        vk = boxpick.view_of(d)
        if vk not in self._hits:
            self._hits[vk] = boxpick.first_hits(self.area, self.cam(d), vk[1], vk[2], vk[3], with_dist=True)
        return self._hits[vk]

    def boxes(self, d, cls):
        return [self.dets[j] for j in self.by_view[boxpick.view_of(d)] if self.dets[j]["cls"] in cls]

    def outline(self, fp):
        return self.area.footprints[self.area.idx_of[fp]] if fp in self.area.idx_of else None

    def street_lines(self):
        """analysed street lines in the area's frame (streets.json)"""
        if self._street_lines is None:
            self._street_lines = {}
            for st in self.streets:
                parts = st.get("lines_latlon") or []
                ls = [LineString([self.area.L(la, lo) for la, lo in p]) for p in parts if len(p) > 1]
                if ls:
                    self._street_lines[st["name"]] = ls
        return self._street_lines

    def cameras_for_text(self, k):
        """distinct cameras (pano) within 60 m of k's camera that read the same normalised text"""
        n = self.norm(k)
        if not n:
            return set()
        d0 = self.dets[self.crop_idx[k]]
        c0 = self.cam(d0)
        out = set()
        for k2, i in self.crop_idx.items():
            if self.norm(k2) == n and self.read(k2):
                d = self.dets[i]
                if math.dist(c0, self.cam(d)) <= 60:
                    out.add(d["pano_id"])
        return out


def cols_of(x1, x2):
    return boxpick.span(x1, x2)


def tags(A, k):
    """strata facts for crop k"""
    d = A.dets[A.crop_idx[k]]
    H = d.get("H") or 640
    vc = (d["y1"] + d["y2"]) / 2
    S = set(cols_of(d["x1"], d["x2"]))
    over = [b for b in A.boxes(d, ("building",)) if len(S & set(cols_of(b["x1"], b["x2"]))) >= 0.5 * len(S)]
    above = (bool(over) and all(vc < b["y1"] for b in over)) or (not over and (d.get("pitch") or 0) == 0 and vc < 0.35 * H)
    # corner: aimed outline within 12 m of two street lines >= 45 deg apart
    corner = False
    o = A.outline(d.get("footprint_faced"))
    if o is not None:
        dirs = []
        for ls in A.street_lines().values():
            for l in ls:
                if l.distance(o) <= 12:
                    # direction of the segment nearest the outline
                    cs = list(l.coords)
                    seg = min(zip(cs, cs[1:]), key=lambda s: LineString(s).distance(o))
                    dirs.append(math.degrees(math.atan2(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1])) % 180)
        corner = any(min(abs(a - b), 180 - abs(a - b)) >= 45 for i, a in enumerate(dirs) for b in dirs[i + 1:])
    # attached: >= 2 outlines in columns +-40 px, two of them < 1 m apart
    hs = A.hits(d)
    wide = cols_of(max(0, d["x1"] - 40), min(640, d["x2"] + 40))
    seen = sorted({hs[i][0] for i in wide if hs[i][0]})
    attached = any(A.outline(a).distance(A.outline(b)) < 2.0 for i, a in enumerate(seen) for b in seen[i + 1:])
    cams = len(A.cameras_for_text(k))
    primary = "above" if above else "corner" if corner else "attached" if attached else "detached"
    return {"above": above, "corner": corner, "attached": attached, "n_cameras": cams,
            "cameras": "several" if cams >= 2 else "one", "primary": primary}


def candidates(A, k):
    """method-independent candidate outlines, ordered left to right as seen from the camera"""
    d = A.dets[A.crop_idx[k]]
    hs = A.hits(d)
    wide = cols_of(max(0, d["x1"] - 40), min(640, d["x2"] + 40))
    c = {hs[i][0] for i in wide if hs[i][0]}
    cx, cy = A.cam(d)
    b = box_bearing(d)
    for s in (-1, 0, 1):
        c |= set(ray_hits(A.area, cx, cy, b + s * CFG.sign_link_margin_deg))
    if d.get("footprint_faced") in A.area.idx_of:
        c.add(d["footprint_faced"])
    h = d["heading"]

    def rel(fp):
        p = A.outline(fp).centroid
        a = math.degrees(math.atan2(p.x - cx, p.y - cy))
        return (a - h + 180) % 360 - 180
    return sorted(c, key=rel)
