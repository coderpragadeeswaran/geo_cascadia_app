"""Pole capture: geometric verification — is it the same PLACE? SIFT keypoints (OpenCV) of the pole's surroundings crop
in the new photo vs a saved photo, Lowe's ratio test, then a RANSAC homography: the number of inliers.
CLIP says "looks alike"; inliers say "the same buildings, wires and trees in the same layout". Keypoints in the top
TOP_IGNORE and the bottom BOTTOM_IGNORE of each FULL photo are ignored (screen edges, taskbar, overlays)."""
import numpy as np

from . import features

TOP_IGNORE = 0.05
BOTTOM_IGNORE = 0.12
RATIO = 0.75                    # Lowe's ratio test
RANSAC_PX = 5.0                 # reprojection error (px, on the crop at WORK_PX)
WORK_PX = 640                   # crops are scaled to at most this on the long side
MIN_MATCHES = 8                 # fewer good matches: no homography, 0 inliers

_sift = None


def _sift_():
    global _sift
    if _sift is None:
        import cv2
        _sift = cv2.SIFT_create(nfeatures=1500)
    return _sift


def keypoints(img, box):
    """(keypoints, descriptors) of the surroundings crop of `box`, without the top / bottom bands of the full photo"""
    import cv2
    W, H = img.size
    crop = features.context_crop(img, box)
    # where the crop sits in the full photo (as features.context_crop cuts it)
    cx, cy = (box["x1"] + box["x2"]) / 2, (box["y1"] + box["y2"]) / 2
    h = (box["y2"] - box["y1"]) * features.CONTEXT_H
    y0 = max(0, int(cy - h / 2))
    g = np.asarray(crop.convert("L"))
    mask = np.full(g.shape, 255, np.uint8)
    top, bottom = int(TOP_IGNORE * H) - y0, int((1 - BOTTOM_IGNORE) * H) - y0
    if top > 0:
        mask[:top, :] = 0
    if bottom < g.shape[0]:
        mask[max(0, bottom):, :] = 0
    k = min(1.0, WORK_PX / max(g.shape))
    if k < 1:
        g = cv2.resize(g, (round(g.shape[1] * k), round(g.shape[0] * k)), interpolation=cv2.INTER_AREA)
        mask = cv2.resize(mask, (g.shape[1], g.shape[0]), interpolation=cv2.INTER_NEAREST)
    return _sift_().detectAndCompute(g, mask)


def inliers(a, b):
    """RANSAC homography inliers between two (keypoints, descriptors)"""
    import cv2
    (ka, da), (kb, db) = a, b
    if da is None or db is None or len(ka) < 2 or len(kb) < 2:
        return 0
    good = [m for m, n in (p for p in cv2.BFMatcher(cv2.NORM_L2).knnMatch(da, db, k=2) if len(p) == 2) if m.distance < RATIO * n.distance]
    if len(good) < MIN_MATCHES:
        return 0
    src = np.float32([ka[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    dst = np.float32([kb[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
    _H, mk = cv2.findHomography(src, dst, cv2.RANSAC, RANSAC_PX)
    return int(mk.sum()) if mk is not None else 0


class Photos:
    """saved photos opened once per request"""
    def __init__(self):
        self._img, self._kp = {}, {}

    def image(self, path):
        if path not in self._img:
            from PIL import Image
            from . import store
            try:
                self._img[path] = Image.open(store.path_of(path)).convert("RGB")
            except Exception:                            # noqa: BLE001 — a missing photo file: no geometry
                self._img[path] = None
        return self._img[path]

    def kp(self, path, box):
        key = (path, box["x1"], box["y1"], box["x2"], box["y2"])
        if key not in self._kp:
            img = self.image(path)
            self._kp[key] = keypoints(img, box) if img is not None else (None, None)
        return self._kp[key]
