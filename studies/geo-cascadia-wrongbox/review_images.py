"""Part 2 (2a): fetch each sampled photo (Street View Static, server key; still-served panoramas only) into ./photos and
draw a review image per item into ./review: the photo with ALL detected boxes numbered (building boxes 1..n, left to
right; signs S, poles P, lamps L) next to a mini-map (the camera, the photo's field of view with the image columns
0 / 160 / 320 / 480 / 640 marked, the target outline in orange, the other outlines grey). Nothing about any method's
choice is drawn. READ-ONLY on the repo. Raw photos in ./photos are deleted when the experiment ends (Google terms).

    python review_images.py           (needs GOOGLE_PLACES_SERVER_KEY in the repo's backend/.env)
"""
import io
import json
import math
import os
import socket

import requests
import urllib3.util.connection as uc
from PIL import Image, ImageDraw, ImageFont

import wb

uc.allowed_gai_family = lambda: socket.AF_INET
PH = os.path.join(wb.HERE, "photos")
RV = os.path.join(wb.HERE, "review")
os.makedirs(PH, exist_ok=True)
os.makedirs(RV, exist_ok=True)
COL = {"building": (235, 240, 255), "signboard": (125, 202, 214), "pole": (255, 255, 255), "lamp_head": (255, 194, 122)}
LET = {"signboard": "S", "pole": "P", "lamp_head": "L"}


def key():
    with open(os.path.join(wb.REPO, "backend", ".env"), encoding="utf-8") as f:
        for line in f:
            if line.startswith("GOOGLE_PLACES_SERVER_KEY="):
                return line.split("=", 1)[1].strip().strip('"')


def font(sz, bold=False):
    for n in (("arialbd.ttf" if bold else "arial.ttf"), "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(n, sz)
        except OSError:
            pass
    return ImageFont.load_default()


def photo(r, k):
    p = os.path.join(PH, f"{r['n']:03d}.jpg")
    if os.path.exists(p):
        return Image.open(p).convert("RGB"), False
    ph = r["photo"]
    q = {"size": "640x640", "pano": ph["pano_id"], "heading": ph["heading"] % 360, "pitch": ph["pitch"], "fov": ph["fov"],
         "return_error_code": "true", "key": k}
    res = requests.get("https://maps.googleapis.com/maps/api/streetview", params=q, timeout=30)
    res.raise_for_status()
    img = Image.open(io.BytesIO(res.content)).convert("RGB")
    img.save(p, quality=92)
    return img, True


def numbered(r, dets):
    """the photo's boxes: building boxes numbered 1..n left to right, others S1 / P1 / L1 ..."""
    boxes = [dets[i] | {"_i": i} for i in r["det_ids"]]
    out, cnt = [], {}
    for d in sorted([b for b in boxes if b["cls"] == "building"], key=lambda b: (b["x1"], b["y1"])):
        out.append((str(len([o for o in out if o[1]["cls"] == "building"]) + 1), d))
    for d in sorted([b for b in boxes if b["cls"] != "building"], key=lambda b: (b["cls"], b["x1"])):
        cnt[d["cls"]] = cnt.get(d["cls"], 0) + 1
        out.append((f"{LET[d['cls']]}{cnt[d['cls']]}", d))
    return out


def draw_photo(img, labels):
    im = img.copy()
    dr = ImageDraw.Draw(im)
    fb, fs = font(26, True), font(15, True)
    for lab, d in sorted(labels, key=lambda t: t[1]["cls"] == "building"):   # building boxes drawn last (on top)
        c = COL[d["cls"]]
        bld = d["cls"] == "building"
        dr.rectangle([d["x1"], d["y1"], d["x2"], d["y2"]], outline=(0, 0, 0), width=5 if bld else 3)
        dr.rectangle([d["x1"], d["y1"], d["x2"], d["y2"]], outline=(255, 210, 60) if bld else c, width=3 if bld else 1)
    for lab, d in labels:                                                    # tags after all boxes
        bld = d["cls"] == "building"
        f = fb if bld else fs
        tw = dr.textlength(lab, font=f)
        x = min(max(2, d["x1"] + 3), 638 - tw - 8)
        y = min(max(2, d["y1"] + 3), 640 - (32 if bld else 20))
        dr.rectangle([x, y, x + tw + 8, y + (30 if bld else 19)], fill=(0, 0, 0))
        dr.text((x + 4, y), lab, fill=(255, 210, 60) if bld else COL[d["cls"]], font=f)
    return im


def draw_map(r, a, size=640, R=45.0):
    ph = r["photo"]
    cx, cy = a.L(*r["camera"])
    s = size / (2 * R)
    tf = lambda x, y: (size / 2 + (x - cx) * s, size / 2 - (y - cy) * s)
    im = Image.new("RGB", (size, size), (22, 26, 38))
    dr = ImageDraw.Draw(im)
    from shapely.geometry import box as sbox
    near = [int(i) for i in a.tree.query(sbox(cx - R, cy - R, cx + R, cy + R))]
    k = a.idx_of[r["bid"]]
    for i in near:
        poly = a.footprints[i]
        dr.polygon([tf(x, y) for x, y in poly.exterior.coords], outline=(150, 156, 175), fill=(52, 58, 76))
    dr.polygon([tf(x, y) for x, y in a.footprints[k].exterior.coords], outline=(255, 140, 30), fill=(150, 80, 20), width=3)
    # field of view: edges + the image columns 0 / 160 / 320 / 480 / 640
    from geo_cascadia.geo import pixel_to_bearing
    fl = font(14, True)
    for u in (0, 160, 320, 480, 640):
        b = math.radians(pixel_to_bearing(ph["heading"], u, 640, ph["fov"]))
        ex, ey = cx + 42 * math.sin(b), cy + 42 * math.cos(b)
        dr.line([tf(cx, cy), tf(ex, ey)], fill=(255, 220, 120) if u in (0, 640) else (120, 130, 160), width=2 if u in (0, 640) else 1)
        tx, ty = tf(cx + 30 * math.sin(b), cy + 30 * math.cos(b))
        dr.rectangle([tx - 16, ty - 9, tx + 16, ty + 9], fill=(0, 0, 0))
        dr.text((tx - 14, ty - 8), f"x{u}", fill=(255, 220, 120), font=fl)
    ox, oy = tf(cx, cy)
    dr.ellipse([ox - 7, oy - 7, ox + 7, oy + 7], fill=(80, 200, 255), outline=(0, 0, 0), width=2)
    dr.line([(size - 30, 50), (size - 30, 20)], fill=(255, 255, 255), width=3)
    dr.text((size - 36, 52), "N", fill=(255, 255, 255), font=font(16, True))
    dr.line([(20, size - 20), (20 + 10 * s, size - 20)], fill=(255, 255, 255), width=3)
    dr.text((20, size - 42), "10 m", fill=(255, 255, 255), font=font(15, True))
    return im


def main():
    with open(os.path.join(wb.HERE, "sample.json"), encoding="utf-8") as f:
        rows = json.load(f)
    k = key()
    fetched = 0
    for r in rows:
        a = wb.area(r["slug"])
        dets = wb.load(r["slug"], "detections.json")
        b = next(x for x in wb.load(r["slug"], "export.json")["buildings"] if x["id"] == r["bid"])
        img, new = photo(r, k)
        fetched += new
        labels = numbered(r, dets)
        r["labels"] = {lab: d["_i"] for lab, d in labels}
        canvas = Image.new("RGB", (1280, 760), (12, 14, 20))
        canvas.paste(draw_photo(img, labels), (0, 120))
        canvas.paste(draw_map(r, a), (640, 120))
        dr = ImageDraw.Draw(canvas)
        at = b["attributes"]
        nm = (at.get("name") or {}).get("value")
        cam = a.L(*r["camera"])
        from shapely.geometry import Point
        dist = Point(cam).distance(a.footprints[a.idx_of[r["bid"]]])
        dr.text((12, 8), f"#{r['n']:03d}  {r['slug']}  ·  {r['street']}  ·  {r['bid']}", fill=(255, 255, 255), font=font(22, True))
        dr.text((12, 40), f"target (orange outline): use {(at.get('use') or {}).get('value')}, floors {(at.get('floors') or {}).get('value')}, "
                          f"sign text {nm!r}, outline {a.footprints[a.idx_of[r['bid']]].area:.0f} m², {dist:.1f} m from the camera",
                fill=(220, 225, 240), font=font(18))
        dr.text((12, 70), "Which numbered box is the orange building?  (a number / none / can't tell)     photo: "
                          f"heading {r['photo']['heading']:.0f}°, pitch {r['photo']['pitch']:.0f}°, fov {r['photo']['fov']:.0f}°",
                fill=(255, 210, 60), font=font(18, True))
        dr.text((12, 96), "Imagery © Google — Street View, for this experiment only", fill=(150, 156, 175), font=font(14))
        canvas.save(os.path.join(RV, f"{r['n']:03d}_{r['split']}.png"))
    with open(os.path.join(wb.HERE, "sample.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    print("review images", len(rows), "photos fetched now", fetched)


if __name__ == "__main__":
    main()
