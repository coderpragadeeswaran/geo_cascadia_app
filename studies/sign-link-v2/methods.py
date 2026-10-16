"""S0-S4 (PROTOCOL.md). Each returns, per crop, (outline id or None, applies: bool). Geometry only: no photo, no model."""
import math
from collections import defaultdict

import numpy as np
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

from features import AreaData, CFG, cols_of
from geo_cascadia import boxpick
from geo_cascadia.signlink import box_bearing, link_signs

ANGLE_MIN = 20.0           # owner: rays from 2+ cameras at least 20 deg apart
GROUP_M = 60.0             # same text, cameras within 60 m
RAY_MIN, RAY_MAX = 2.0, CFG.ray_max_range_m


def s0(A):
    return {k: v["fp"] for k, v in link_signs(A.dets, A.area, CFG.sign_link_margin_deg).items()}


def _box_outline(A, d, b):
    """a building box's outline by M3: the outline whose visible columns best overlap the box (IoU >= M3's 0.4)"""
    hits = [h[0] for h in A.hits(d)]
    S = set(cols_of(b["x1"], b["x2"]))
    best, score = None, 0.0
    for fp in {h for i, h in enumerate(hits) if h and i in S}:
        V = {i for i, h in enumerate(hits) if h == fp}
        s = len(S & V) / len(S | V)
        if s > score:
            best, score = fp, s
    return best if score >= boxpick.MIN_OVERLAP else None


def s1(A, k, t_contain):
    d = A.dets[A.crop_idx[k]]
    area = (d["x2"] - d["x1"]) * (d["y2"] - d["y1"])
    if area <= 0:
        return None, False
    inside = []
    for b in A.boxes(d, ("building",)):
        ix = max(0.0, min(d["x2"], b["x2"]) - max(d["x1"], b["x1"]))
        iy = max(0.0, min(d["y2"], b["y2"]) - max(d["y1"], b["y1"]))
        if ix * iy / area >= t_contain:
            inside.append(b)
    if not inside:
        return None, False
    b = min(inside, key=lambda b: (b["x2"] - b["x1"]) * (b["y2"] - b["y1"]))
    fp = _box_outline(A, d, b)
    return fp, fp is not None


def s2(A, k, t_own):
    d = A.dets[A.crop_idx[k]]
    hits = [h[0] for h in A.hits(d)]
    cols = cols_of(d["x1"], d["x2"])
    c = defaultdict(int)
    for i in cols:
        if hits[i]:
            c[hits[i]] += 1
    if not c:
        return None, False
    fp, n = max(c.items(), key=lambda t: (t[1], t[0]))
    return (fp, True) if n / len(cols) >= t_own else (None, False)


class Multi:
    """S3: triangulate the same normalised text from 2+ cameras; nearest road-facing wall"""
    def __init__(self, A):
        self.A = A
        self.by_text = defaultdict(list)
        for k2 in A.crop_idx:
            n = A.norm(k2)
            if n and A.read(k2):
                self.by_text[n].append(k2)
        from app.frontwall import road_facing_edge
        self.rfe = road_facing_edge
        lines = [l for ls in A.street_lines().values() for l in ls]
        self.streets = unary_union(lines) if lines else None
        self._wall = {}

    def wall(self, fp):
        if fp not in self._wall:
            poly = self.A.outline(fp)
            e = None
            if self.streets is not None and self.streets.distance(poly) <= 40:
                try:
                    e = self.rfe(poly, self.streets)
                except Exception:
                    e = None
            self._wall[fp] = e if e is not None else poly.exterior
        return self._wall[fp]

    def point(self, k):
        A = self.A
        n = A.norm(k)
        if not n:
            return None
        d0 = A.dets[A.crop_idx[k]]
        c0 = A.cam(d0)
        rays = {}
        for k2 in self.by_text[n]:
            d = A.dets[A.crop_idx[k2]]
            c = A.cam(d)
            if math.dist(c, c0) <= GROUP_M:
                rays.setdefault(d["pano_id"], (c, box_bearing(d)))     # one ray per camera (first crop)
        R = list(rays.values())
        if len(R) < 2:
            return None
        used = set()
        for i in range(len(R)):
            for j in range(i + 1, len(R)):
                (ci, bi), (cj, bj) = R[i], R[j]
                if min(abs(bi - bj) % 360, 360 - abs(bi - bj) % 360) < ANGLE_MIN:
                    continue
                p = _cross(ci, bi, cj, bj)
                if p is not None:
                    used |= {i, j}
        if len(used) < 2:
            return None
        # least squares over every ray that took part in a valid crossing
        M, v = np.zeros((2, 2)), np.zeros(2)
        for i in used:
            (cx, cy), b = R[i]
            u = np.array([math.sin(math.radians(b)), math.cos(math.radians(b))])
            P = np.eye(2) - np.outer(u, u)
            M += P; v += P @ np.array([cx, cy])
        try:
            return tuple(np.linalg.solve(M, v))
        except np.linalg.LinAlgError:
            return None

    def s3(self, k, d_max):
        p = self.point(k)
        if p is None:
            return None, False
        A = self.A
        P = Point(p)
        near = [A.area.fp_ids[int(i)] for i in A.area.tree.query(P.buffer(d_max))]
        if not near:
            return None, False
        fp = min(near, key=lambda f: self.wall(f).distance(P))
        return (fp, True) if self.wall(fp).distance(P) <= d_max else (None, False)


def _cross(c1, b1, c2, b2):
    """crossing of two rays, 2-40 m in front of both, else None"""
    u1 = (math.sin(math.radians(b1)), math.cos(math.radians(b1)))
    u2 = (math.sin(math.radians(b2)), math.cos(math.radians(b2)))
    den = u1[0] * (-u2[1]) - u1[1] * (-u2[0])
    if abs(den) < 1e-9:
        return None
    dx, dy = c2[0] - c1[0], c2[1] - c1[1]
    t = (dx * (-u2[1]) - dy * (-u2[0])) / den
    s = (u1[0] * dy - u1[1] * dx) / den
    if not (RAY_MIN <= t <= RAY_MAX and RAY_MIN <= s <= RAY_MAX):
        return None
    return (c1[0] + t * u1[0], c1[1] + t * u1[1])


def s4(outs, s0fp, min_agree):
    """outs: [(fp, applies)] of S1, S2, S3 -> (fp, flagged)"""
    got = [fp for fp, ok in outs if ok]
    if len(got) >= min_agree and len(set(got)) == 1:
        return got[0], False
    return s0fp, True
