"""One review image per sampled sign (PROTOCOL.md): the photo with every box numbered and THE sign highlighted, plus a
plan of the candidate outlines numbered 1..k. No method's choice and no "aimed" outline is drawn.
A photo Google no longer serves -> the next reserve item of the same cell (replacements.json)."""
import json
import math
import os

from PIL import Image, ImageDraw, ImageFont

from features import AreaData, candidates, crop_key, tags
from fetch import fetch
from geo_cascadia.geo import pixel_to_bearing
from geo_cascadia.signlink import box_bearing

HERE = os.path.dirname(os.path.abspath(__file__))
RV = os.path.join(HERE, "review")
os.makedirs(RV, exist_ok=True)
CAND = [(230, 25, 75), (60, 180, 75), (0, 130, 200), (245, 130, 48), (145, 30, 180), (70, 240, 240), (240, 50, 230),
        (128, 128, 0), (0, 128, 128), (170, 110, 40)]
LET = {"building": "B", "signboard": "S", "pole": "P", "lamp_head": "L"}
COL = {"building": (255, 255, 255), "signboard": (125, 202, 214), "pole": (200, 200, 200), "lamp_head": (255, 194, 122)}


def font(sz, bold=False, tamil=False):
    try:
        if tamil:
            return ImageFont.truetype("Nirmala.ttc", sz)
        return ImageFont.truetype("arialbd.ttf" if bold else "arial.ttf", sz)
    except OSError:
        return ImageFont.load_default()


def label(dr, xy, text, fill, f):
    x, y = xy
    w = dr.textlength(text, font=f)
    dr.rectangle([x, y, x + w + 4, y + f.size + 3], fill=(0, 0, 0))
    dr.text((x + 2, y + 1), text, fill=fill, font=f)


def photo_panel(A, d, path):
    img = Image.open(path).convert("RGB").resize((640, 640))
    dr = ImageDraw.Draw(img)
    f = font(13, True)
    same = [A.dets[j] for j in A.by_view[(d["pano_id"], float(d["heading"]), float(d.get("pitch") or 0), float(d.get("fov") or 90))]]
    n = {}
    for b in sorted(same, key=lambda b: (b["cls"], b["x1"])):
        n[b["cls"]] = n.get(b["cls"], 0) + 1
        if b is d:
            continue
        dr.rectangle([b["x1"], b["y1"], b["x2"], b["y2"]], outline=COL[b["cls"]], width=2 if b["cls"] == "building" else 1)
        label(dr, (b["x1"] + 2, b["y1"] + 2 if b["cls"] == "building" else max(0, b["y1"] - 17)), f"{LET[b['cls']]}{n[b['cls']]}",
              COL[b["cls"]], f)
    for w, c in ((6, (0, 0, 0)), (3, (255, 0, 255))):
        dr.rectangle([d["x1"] - 3, d["y1"] - 3, d["x2"] + 3, d["y2"] + 3], outline=c, width=w)
    label(dr, (d["x1"], min(620, d["y2"] + 5)), "THE SIGN", (255, 0, 255), font(14, True))
    for u in (0, 160, 320, 480, 640):
        dr.line([(u, 632), (u, 640)], fill=(255, 255, 0), width=2)
    return img


def plan_panel(A, d, cands):
    W = 640
    img = Image.new("RGB", (W, W), (24, 26, 30))
    dr = ImageDraw.Draw(img)
    cx, cy = A.cam(d)
    pts = [(cx, cy)]
    for fp in cands:
        pts += list(A.outline(fp).exterior.coords)
    r = max(20.0, max(math.dist((cx, cy), p) for p in pts) * 1.15)
    ox, oy = (min(p[0] for p in pts) + max(p[0] for p in pts)) / 2, (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2
    s = W / (2 * r)
    P = lambda x, y: (W / 2 + (x - ox) * s, W / 2 - (y - oy) * s)
    from shapely.geometry import box as sbox
    view = sbox(ox - r, oy - r, ox + r, oy + r)
    for i in A.area.tree.query(view):
        fp = A.area.fp_ids[int(i)]
        if fp in cands:
            continue
        g = A.area.footprints[int(i)]
        dr.polygon([P(*q) for q in g.exterior.coords], outline=(110, 110, 110), fill=(45, 47, 52))
    fb = font(20, True)
    for k, fp in enumerate(cands):
        g = A.outline(fp)
        c = CAND[k % len(CAND)]
        dr.polygon([P(*q) for q in g.exterior.coords], outline=c, fill=tuple(int(v * 0.45) for v in c), width=3)
        px, py = P(g.representative_point().x, g.representative_point().y)
        label(dr, (px - 8, py - 12), str(k + 1), c, fb)
    # field of view + image column ticks
    fov = float(d.get("fov") or 90)
    for u in (0, 160, 320, 480, 640):
        b = math.radians(pixel_to_bearing(d["heading"], u, 640, fov))
        L = 40 if u in (0, 640) else 8
        dr.line([P(cx, cy), P(cx + L * math.sin(b), cy + L * math.cos(b))], fill=(200, 200, 90), width=1)
        ex, ey = P(cx + (L + 1.5) * math.sin(b), cy + (L + 1.5) * math.cos(b))
        dr.text((ex, ey), str(u), fill=(200, 200, 90), font=font(11))
    # the sign's left and right edges (lines of sight, pitch-aware)
    yc = (d["y1"] + d["y2"]) / 2
    for x in (d["x1"], d["x2"]):
        b = math.radians(box_bearing({**d, "x1": x, "x2": x, "y1": yc, "y2": yc}))
        dr.line([P(cx, cy), P(cx + 40 * math.sin(b), cy + 40 * math.cos(b))], fill=(255, 0, 255), width=2)
    x, y = P(cx, cy)
    for rr in (10, 20, 30):
        dr.ellipse([x - rr * s, y - rr * s, x + rr * s, y + rr * s], outline=(90, 90, 60))
        dr.text((x + rr * s * 0.71, y + rr * s * 0.71), f"{rr} m", fill=(150, 150, 90), font=font(11))
    dr.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(255, 255, 0))
    # scale bar 10 m + north
    dr.line([(20, W - 20), (20 + 10 * s, W - 20)], fill=(255, 255, 255), width=3)
    dr.text((20, W - 40), "10 m", fill=(255, 255, 255), font=font(12))
    dr.text((W - 30, 10), "N↑", fill=(255, 255, 255), font=font(14, True))
    return img


def make(A, n, row):
    k = row["crop"]
    d = A.dets[A.crop_idx[k]]
    path = fetch(d["pano_id"], d["heading"], d.get("pitch") or 0, d.get("fov") or 90)
    if path is None:
        return None
    cands = candidates(A, k)
    out = Image.new("RGB", (1290, 700), (12, 12, 14))
    out.paste(photo_panel(A, d, path), (0, 60))
    out.paste(plan_panel(A, d, cands), (650, 60))
    dr = ImageDraw.Draw(out)
    t = row.get("text") or "(not read)"
    dr.text((8, 6), f"#{n:03d}  {A.slug}  sign text: ", fill=(255, 255, 255), font=font(18, True))
    dr.text((8 + dr.textlength(f"#{n:03d}  {A.slug}  sign text: ", font=font(18, True)), 4), t, fill=(255, 0, 255),
            font=font(20, True, tamil=True))
    dr.text((8, 34), f"photo: pitch {d.get('pitch') or 0}°, fov {d.get('fov') or 90}°   ·   plan: yellow = camera, "
                     f"magenta = sign's left/right edges, numbered = candidate outlines (left to right from the camera)",
            fill=(190, 190, 190), font=font(13))
    fn = os.path.join(RV, f"{n:03d}.jpg")
    out.save(fn, quality=88)
    return fn, cands


def main():
    s = json.load(open(os.path.join(HERE, "sample_frozen.json"), encoding="utf-8"))
    reps = {}
    items = []
    n = 0
    for slug, a in s["areas"].items():
        A = AreaData(slug)
        used = {r["crop"] for r in a["items"]}
        reserve = list(a["reserve"])
        for row in a["items"]:
            n += 1
            got = make(A, n, row)
            while got is None:                       # photo not served -> next reserve of the same cell
                cell = [row["primary"], row["cameras"]]
                nxt = next((x for x in reserve if x["cell"] == cell and x["crop"] not in used), None)
                if nxt is None:
                    break
                used.add(nxt["crop"])
                reps[row["crop"]] = nxt["crop"]
                old = row
                row = {**row, "crop": nxt["crop"], "why": "reserve", "text": A.text(nxt["crop"]), **tags(A, nxt["crop"])}
                d = A.dets[A.crop_idx[row["crop"]]]
                row.update({"pano_id": d["pano_id"], "heading": d["heading"], "pitch": d.get("pitch") or 0,
                            "fov": d.get("fov") or 90, "box": [d[q] for q in ("x1", "y1", "x2", "y2")],
                            "candidates": candidates(A, row["crop"]), "replaces": old["crop"]})
                got = make(A, n, row)
            items.append({"n": n, **row, "image": None if got is None else os.path.basename(got[0]),
                          "candidates": got[1] if got else row["candidates"]})
            print(n, slug, row["crop"], "ok" if got else "NO PHOTO", flush=True)
    json.dump({"items": items, "replacements": reps}, open(os.path.join(HERE, "items.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
