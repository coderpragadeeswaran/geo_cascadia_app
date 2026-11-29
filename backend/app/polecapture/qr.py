"""Pole capture, Part 3: the pole's QR label (OpenCV's own encoder and detector, no other package).
The QR holds "GEO-CASCADIA:POLE-CBE-000004". A QR found on a new photo inside or next to a pole box makes that box
that pole, with no further matching (match.run)."""
import re

import numpy as np

PREFIX = "GEO-CASCADIA:"
ID = re.compile(r"^GEO-CASCADIA:(POLE-[A-Z]{2,5}-\d{6})$")
NEAR_X = 1.0                    # "next to": within this many pole-box widths sideways
NEAR_Y = 0.15                   # and within this share of its height above / below


def png(pole_id, px=10, border=4):
    """the QR as a PNG (black on white, `px` pixels per module, a quiet zone of `border` modules)"""
    import cv2
    q = cv2.QRCodeEncoder.create().encode(PREFIX + pole_id)
    q = (q > 0).astype(np.uint8) * 255 if q.max() <= 1 else q
    q = np.pad(q, border, constant_values=255)
    q = cv2.resize(q, (q.shape[1] * px, q.shape[0] * px), interpolation=cv2.INTER_NEAREST)
    ok, buf = cv2.imencode(".png", q)
    return buf.tobytes()


def find(img):
    """every one of our QR codes in the photo: [(pole_id, (cx, cy))]"""
    import cv2
    a = np.asarray(img.convert("L"))
    out = []
    try:
        ok, texts, pts, _ = cv2.QRCodeDetector().detectAndDecodeMulti(a)
    except cv2.error:
        return out
    if not ok:
        return out
    for t, p in zip(texts, pts):
        m = ID.match(t or "")
        if m:
            out.append((m.group(1), (float(p[:, 0].mean()), float(p[:, 1].mean()))))
    return out


def assign(found, poles):
    """QR -> the pole box it is inside or next to (nearest centre first): {box n: pole id}"""
    hits = {}
    for pid, (cx, cy) in found:
        best = None
        for b in poles:
            w, h = b["x2"] - b["x1"], b["y2"] - b["y1"]
            if b["x1"] - NEAR_X * w <= cx <= b["x2"] + NEAR_X * w and b["y1"] - NEAR_Y * h <= cy <= b["y2"] + NEAR_Y * h:
                d = abs(cx - (b["x1"] + b["x2"]) / 2)
                if best is None or d < best[0]:
                    best = (d, b["n"])
        if best and best[1] not in hits and pid not in hits.values():
            hits[best[1]] = pid
    return hits
