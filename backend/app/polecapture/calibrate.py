"""Pole capture, Part 3: the accuracy test that sets the matching thresholds (match.py) and the verdict bands.

    backend/.venv/Scripts/python -m app.polecapture.calibrate        (from backend/; reads the test database + photos)

Only phone photos already saved (pole_captures with their file) and images generated from them in memory; nothing is
written. For every saved photo:
  - SAME-pole pairs: each pole box vs a changed copy of the same photo: box shift +-10 %, scale +-15 %, rotation +-5 deg,
    brightness +-20 %, slight blur (Gaussian 0.4-1.2 px), N_AUG copies per pole;
  - DIFFERENT-pole pairs: poles that appear together in the same photo (hard negatives: the saved boxes plus the extra
    pole-like boxes the detector finds at confidence >= EXTRA_FLOOR, not overlapping them), each against the changed
    copies of the others; and poles from different photos.
Prints the score ranges for several crop/context weights and how the pairs fall into STRONG / ASK / NEW with the
thresholds in match.py."""
import io
import json
import random
import sys

import numpy as np

from . import detector, features, match, store

N_AUG = 30
EXTRA_FLOOR = 0.12
SEED = 7


def augment(img, b, rng):
    """(changed photo, its box) — the same pole as a new visit might see it"""
    from PIL import ImageEnhance, ImageFilter
    W, H = img.size
    s = rng.uniform(0.85, 1.15)
    im = img.resize((max(1, round(W * s)), max(1, round(H * s))))
    bx = {k: b[k] * s for k in ("x1", "y1", "x2", "y2")}
    a = rng.uniform(-5, 5)
    cx, cy = (bx["x1"] + bx["x2"]) / 2, (bx["y1"] + bx["y2"]) / 2
    im = im.rotate(a, center=(cx, cy), resample=3, fillcolor=(124, 124, 124))
    # the box's corners turned about its own centre: the box of the turned box
    r = np.radians(-a)
    xs, ys = [], []
    for x, y in ((bx["x1"], bx["y1"]), (bx["x2"], bx["y1"]), (bx["x1"], bx["y2"]), (bx["x2"], bx["y2"])):
        dx, dy = x - cx, y - cy
        xs.append(cx + dx * np.cos(r) - dy * np.sin(r)); ys.append(cy + dx * np.sin(r) + dy * np.cos(r))
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    j = lambda: rng.uniform(-0.10, 0.10)                      # noqa: E731 — a re-detected box: each edge +-10 %
    nb = {"x1": min(xs) + j() * w, "x2": max(xs) + j() * w, "y1": min(ys) + j() * h, "y2": max(ys) + j() * h}
    Wn, Hn = im.size
    nb = {"x1": max(0, nb["x1"]), "y1": max(0, nb["y1"]), "x2": min(Wn, nb["x2"]), "y2": min(Hn, nb["y2"])}
    im = ImageEnhance.Brightness(im).enhance(rng.uniform(0.8, 1.2))
    im = im.filter(ImageFilter.GaussianBlur(rng.uniform(0.4, 1.2)))
    return im, nb


def feats(img, b):
    e = features.embed([features.pole_crop(img, b), features.context_crop(img, b)])
    return e[0], e[1]


def iou(a, b):
    ix = max(0, min(a["x2"], b["x2"]) - max(a["x1"], b["x1"])); iy = max(0, min(a["y2"], b["y2"]) - max(a["y1"], b["y1"]))
    i = ix * iy
    return i / ((a["x2"] - a["x1"]) * (a["y2"] - a["y1"]) + (b["x2"] - b["x1"]) * (b["y2"] - b["y1"]) - i)


def main():
    """--captures 2,6,7: only these saved photos (e.g. leave out test copies)"""
    from PIL import Image
    sys.path.insert(0, ".")
    from app.db import connect
    rng = random.Random(SEED)
    only = None
    if "--captures" in sys.argv:
        only = {int(x) for x in sys.argv[sys.argv.index("--captures") + 1].split(",")}
    photos = []
    with connect() as c:
        for cid, path in c.execute("select id, photo_path from pole_captures order by id").fetchall():
            if only is not None and cid not in only:
                continue
            try:
                f = store.path_of(path)
            except ValueError:
                continue
            if not f.is_file():
                print(f"capture {cid}: photo file missing (skipped)")
                continue
            boxes = [dict(zip(("n", "x1", "y1", "x2", "y2", "pole_id"), r)) for r in c.execute(
                "select n, x1, y1, x2, y2, pole_id from pole_detections where capture_id = %s and cls = 'pole' order by n", (cid,))]
            photos.append((cid, Image.open(f).convert("RGB"), boxes))
    if not photos:
        sys.exit("No saved phone photo with its file: nothing to test.")
    objs = []                                    # (photo index, label, box, real)
    for k, (cid, img, boxes) in enumerate(photos):
        for b in boxes:
            objs.append((k, f"capture {cid} pole {b['n']}" + (f" ({b['pole_id']})" if b["pole_id"] else ""), b, True))
        extra, _ = detector.detect(img, floor=EXTRA_FLOOR)
        for e in extra:
            if e["cls"] == "pole" and all(iou(e, b) < 0.3 for b in boxes):
                objs.append((k, f"capture {cid} extra pole-like box conf {e['conf']:.2f}", e, False))
    print("objects:"); [print("  ", o[1]) for o in objs]
    base = [feats(photos[o[0]][1], o[2]) for o in objs]
    aug = []                                     # per object: N_AUG (crop, ctx) of changed copies
    for o in objs:
        img = photos[o[0]][1]
        aug.append([feats(*augment(img, o[2], rng)) for _ in range(N_AUG if o[3] else N_AUG // 3)])
    same, hard, other, revisit = [], [], [], []  # (crop sim, ctx sim)
    pid = lambda o: o[2].get("pole_id")          # noqa: E731
    for i, o in enumerate(objs):
        if o[3]:
            same += [(float(base[i][0] @ a[0]), float(base[i][1] @ a[1])) for a in aug[i]]
        for j, q in enumerate(objs):
            if i == j or not (o[3] or q[3]):
                continue                         # a different pole: at least one side is a real saved pole box
            if o[0] == q[0]:
                hard += [(float(base[i][0] @ a[0]), float(base[i][1] @ a[1])) for a in aug[j]]
            elif pid(o) and pid(q) and pid(o) == pid(q):
                if i < j:                        # a real second photo of the same saved pole
                    revisit.append((float(base[i][0] @ base[j][0]), float(base[i][1] @ base[j][1])))
            elif pid(o) and pid(q):              # two different saved poles from different photos
                other += [(float(base[i][0] @ a[0]), float(base[i][1] @ a[1])) for a in aug[j]]
    print(f"\npairs: same (changed copies) {len(same)}, same (real second photos) {len(revisit)}, "
          f"different (same photo) {len(hard)}, different (other photos, different saved poles) {len(other)}")
    report = {}
    for w in (0.3, 0.4, 0.5, 0.6, 0.7):
        sc = lambda p: w * p[0] + (1 - w) * p[1]            # noqa: E731
        S, D = [sc(p) for p in same], [sc(p) for p in hard + other]
        report[w] = (min(S) - max(D)) if D else None
        print(f"w_crop {w:.1f}: same {min(S):.3f}..{max(S):.3f} (median {np.median(S):.3f}, p05 {np.percentile(S, 5):.3f})"
              + (f" | different {min(D):.3f}..{max(D):.3f} (median {np.median(D):.3f}) | gap {min(S) - max(D):+.3f}" if D else ""))
    cs, xs = [p[0] for p in same], [p[1] for p in same]
    cd, xd = [p[0] for p in hard + other], [p[1] for p in hard + other]
    print(f"\ncrop sim: same {min(cs):.3f}..{max(cs):.3f} (p05 {np.percentile(cs, 5):.3f}, p50 {np.median(cs):.3f})"
          + (f" | different {min(cd):.3f}..{max(cd):.3f} (p50 {np.median(cd):.3f})" if cd else ""))
    print(f"context sim: same {min(xs):.3f}..{max(xs):.3f} (p05 {np.percentile(xs, 5):.3f}, p50 {np.median(xs):.3f})"
          + (f" | different {min(xd):.3f}..{max(xd):.3f} (p50 {np.median(xd):.3f})" if xd else ""))
    sc = lambda p: match.W_CROP * p[0] + match.W_CTX * p[1]   # noqa: E731
    print(f"\nwith match.py: W_CROP {match.W_CROP}, W_CTX {match.W_CTX}, STRONG score {match.STRONG_SCORE} (raw {match.IMG_STRONG:.4f}), "
          f"ASK score {match.ASK_SCORE} (raw {match.IMG_ASK:.4f})")
    for name, P in (("same, changed copies", same), ("same, real second photos", revisit), ("different, same photo", hard),
                    ("different, other photos", other)):
        if not P:
            print(f"  {name}: no pairs"); continue
        v = [match.similarity(sc(p)) for p in P]
        print(f"  {name}: shown score {min(v)}..{max(v)}")
        n = {"STRONG": sum(x >= match.STRONG_SCORE for x in v), "ASK": sum(match.ASK_SCORE <= x < match.STRONG_SCORE for x in v),
             "NEW": sum(x < match.ASK_SCORE for x in v)}
        print(f"  {name} ({len(v)}): " + ", ".join(f"{k} {n[k]}" for k in n) + "  (image score only; STRONG also needs the location to agree)")
    print("\nverdict bands (crop sim of the same pole):", json.dumps({k: round(v, 3) for k, v in match.VERDICT.items()}))
    print("similarity score 0..100 anchors:", match.SCORE_0, match.SCORE_100)


def geo():
    """--geo [--wrong 4:1,5:1]: SIFT + RANSAC inliers between every two saved pole boxes (surroundings crops). Labels: the
    saved decisions (same pole id = same pole; different ids = different; two boxes of one photo = different), except the
    links named in --wrong (capture:box), which are counted as a pole of their own."""
    from app.db import connect
    from . import geometry
    wrong = set()
    if "--wrong" in sys.argv:
        wrong = {tuple(int(v) for v in x.split(":")) for x in sys.argv[sys.argv.index("--wrong") + 1].split(",")}
    ph = geometry.Photos()
    with connect() as c:
        rows = c.execute("""select d.capture_id, d.n, d.pole_id, d.x1, d.y1, d.x2, d.y2, c.photo_path, d.crop_emb::text, d.ctx_emb::text
                            from pole_detections d join pole_captures c on c.id = d.capture_id
                            where d.cls = 'pole' and d.pole_id is not null order by d.capture_id, d.n""").fetchall()
    objs = []
    for cid, n, pid, x1, y1, x2, y2, path, ce, xe in rows:
        box = {"x1": x1, "y1": y1, "x2": x2, "y2": y2}
        label = f"{pid}@c{cid}" if (cid, n) in wrong else pid
        objs.append({"name": f"c{cid}/{n} {pid}" + (" (link counted wrong)" if (cid, n) in wrong else ""), "cid": cid, "label": label,
                     "kp": ph.kp(path, box), "crop": features.parse_vec(ce), "ctx": features.parse_vec(xe)})
    same, diff, hard = [], [], []
    print("pairs (inliers, CLIP shown score):")
    for i in range(len(objs)):
        for j in range(i + 1, len(objs)):
            a, b = objs[i], objs[j]
            inl = max(geometry.inliers(a["kp"], b["kp"]), geometry.inliers(b["kp"], a["kp"]))
            img = match.W_CROP * float(a["crop"] @ b["crop"]) + match.W_CTX * float(a["ctx"] @ b["ctx"])
            kind = "SAME" if a["label"] == b["label"] else "diff, same photo" if a["cid"] == b["cid"] else "diff"
            (same if kind == "SAME" else hard if kind.endswith("photo") else diff).append(inl)
            print(f"  {a['name']:42} vs {b['name']:42} inliers {inl:4d} | score {match.similarity(img):3d} | {kind}")
    rng = lambda v: f"{min(v)}..{max(v)} (n {len(v)})" if v else "none"        # noqa: E731
    print(f"\ninliers: same pole {rng(same)} | different pole, same photo {rng(hard)} | different pole, other photos {rng(diff)}")
    print(f"match.py: INL_SAME {match.INL_SAME}, INL_NEW {match.INL_NEW}, INL_NOT_FOUND {match.INL_NOT_FOUND}")


if __name__ == "__main__":
    geo() if "--geo" in sys.argv else main()
