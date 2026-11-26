r"""D79: the landing page's story pool — 10-20 candidate views of Ward 29 buildings for "Follow one real building",
picked from the EXISTING run files (no new analysis, no photo fetched, no image stored) -> data/landing/story_pool.json.

A candidate is one building + the exact evidence view the app already shows for it (the planned 640x640 view: pano,
heading, pitch, fov — the very view the detector ran on, so its boxes line up with the live photo of that view) with at
least TWO of: the building's own box, a shop-sign box with OCR text, a pole / streetlight box — each a confident
detection that is not tiny and not cut off by the photo's edge. Only those 2-3 boxes are drawn (fewer boxes = a cleaner
picture); every box is the detector's own, at its own pixel coordinates.

Each candidate also gets the window of the photo the landing frame shows (`crop`: the 640x480 band on a 4:3 frame, the
480x480 square on a phone), placed so the chosen boxes are inside it.

Only views Google still serves: the free Street View metadata check (the app's 30-day cache, D60) drops a candidate
whose panorama is retired, unless Google re-issued the very same image under a new id (D61's verified re-issue: the
boxes stay valid, the candidate keeps the old id and the endpoint asks for the new one, exactly like the app).

Walls, vehicles and trees blocking the view are not in the detector's classes, so the file is only a SHORT LIST: the
owner approves / rejects each candidate by eye on the local review page (https://localhost:5173/story-review, the live
Google photo with the boxes; saves nothing but the approved flag). Re-running keeps every candidate's approved flag.

    backend\.venv\Scripts\python tools\build_story_pool.py [--max 20]
"""
import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "backend"), os.path.join(ROOT, "pipeline")]

from app import evidence, photos  # noqa: E402

SLUG = "ward29"
OUT = os.path.join(ROOT, "data", "landing", "story_pool.json")
W = H = 640
MIN_CONF = {"building": 0.6, "signboard": 0.5, "pole": 0.5, "lamp_head": 0.5}
EDGE = 3                       # px: a box touching the photo's side is cut off
BUILDING_FRAC = (0.04, 0.5)    # share of the photo: not tiny, not a wall filling the frame


def _readable(text):
    """OCR text a visitor can read: three letters in a row and mostly letters"""
    t = re.sub(r"\s+", "", text or "")
    letters = len(re.findall(r"[A-Za-z஀-௿]", t))
    return bool(re.search(r"[A-Za-z஀-௿]{3,}", t)) and letters >= 0.6 * max(1, len(t))


def _inside(b, top=25, bottom=615):
    return b["x1"] > EDGE and b["x2"] < W - EDGE and b["y1"] >= top and b["y2"] <= bottom


def _frac(b):
    return (b["x2"] - b["x1"]) * (b["y2"] - b["y1"]) / (W * H)


def _window(boxes, size):
    """the photo window (x0, y0) of width / height `size` that holds the chosen boxes' union, centred on it"""
    x1, y1 = min(b["x1"] for b in boxes), min(b["y1"] for b in boxes)
    x2, y2 = max(b["x2"] for b in boxes), max(b["y2"] for b in boxes)
    c = lambda lo, hi, n: int(round(min(max((lo + hi) / 2 - n / 2, 0), 640 - n)))
    x0 = c(x1, x2, size[0]) if size[0] < W else 0
    y0 = c(y1, y2, size[1]) if size[1] < H else 0
    fits = x1 >= x0 and x2 <= x0 + size[0] and y1 >= y0 and y2 <= y0 + size[1]
    return x0, y0, fits


def candidates(D, bundle, orders, served=lambda v: True):
    names = {b["id"]: ((b.get("attributes") or {}).get("name") or {}).get("value") for b in bundle["buildings"]}
    out, rejected = [], {}
    for b in bundle["buildings"]:
        for v in evidence.evidence(D, bundle, "building", b["id"]) or []:
            t = next((x for x in v["boxes"] if x["target"] and x["cls"] == "building"), None)
            why = None
            if t is None:
                why = "no box for this building"
            elif t["conf"] < MIN_CONF["building"] or not t["geom_ok"]:
                why = f"building box not confident ({t['conf']:.2f})"
            elif not BUILDING_FRAC[0] <= _frac(t) <= BUILDING_FRAC[1]:
                why = f"building box {'tiny' if _frac(t) < BUILDING_FRAC[0] else 'fills the photo'} ({_frac(t):.0%})"
            elif not _inside(t):
                why = "building cut off at the photo's edge"
            if why:
                if b["id"] in orders:
                    rejected.setdefault(b["id"], []).append(f"{v['key']}: {why}")
                continue
            signs = [x for x in v["boxes"] if x["cls"] == "signboard" and x.get("text") and x["conf"] >= MIN_CONF["signboard"]
                     and _readable(x["text"]) and _inside(x, 60, 590) and x["x2"] - x["x1"] >= 40 and x["y2"] - x["y1"] >= 14]
            nm = re.sub(r"\W+", "", (names.get(b["id"]) or "").lower())
            signs.sort(key=lambda x: (not x.get("linked"), re.sub(r"\W+", "", x["text"].lower()) != nm, -x["conf"]))
            poles = [x for x in v["boxes"] if x["cls"] in ("pole", "lamp_head") and x["conf"] >= MIN_CONF[x["cls"]]
                     and x["x1"] > EDGE and x["x2"] < W - EDGE and x["y2"] - x["y1"] >= 70]
            poles.sort(key=lambda x: (x["cls"] != "lamp_head", -x["conf"]))
            if not served(v):
                if b["id"] in orders:
                    rejected.setdefault(b["id"], []).append(f"{v['key']}: Google no longer serves this panorama")
                continue
            if not signs and not poles:
                if b["id"] in orders:
                    rejected.setdefault(b["id"], []).append(f"{v['key']}: only the building (no confident sign or pole)")
                continue
            chosen = [("building", t)] + ([("sign", signs[0])] if signs else []) + \
                     ([("streetlight" if poles[0]["cls"] == "lamp_head" else "pole", poles[0])] if poles else [])
            bx = [x for _, x in chosen]
            wx, wy, fits43 = _window(bx, (640, 480))
            sx, sy, fits11 = _window(bx, (480, 480))
            score = sum(x["conf"] for x in bx) + 0.6 * (len(chosen) == 3) + 0.4 * (b["id"] in orders) \
                - 0.02 * max(0, len(v["boxes"]) - 8) - 0.3 * (not fits43)
            out.append({
                "id": f"{b['id']}-{int(round(float(v['heading'])))}",
                "building": b["id"], "street": b.get("street"), "match_status": b.get("match_status"),
                "view": {"pano_id": v["pano_id"], "heading": float(v["heading"]), "pitch": float(v.get("pitch") or 0),
                         "fov": float(v.get("fov") or 90), "size": "640x640", "camera": v.get("camera"), "date": v.get("date")},
                "crop": {"wide": [wx, wy], "square": [sx, sy], "fits": fits43 and fits11},
                "boxes": [{"role": role, "cls": x["cls"], "conf": x["conf"],
                           "box": [x["x1"], x["y1"], x["x2"], x["y2"]], **({"text": x["text"]} if role == "sign" else {})}
                          for role, x in chosen],
                "other_boxes": len(v["boxes"]) - len(chosen),
                "work_order": orders.get(b["id"]),
                "score": round(score, 3),
            })
    out.sort(key=lambda c: -c["score"])
    seen, uniq = set(), []
    for c in out:                                  # one view per building
        if c["building"] not in seen:
            seen.add(c["building"])
            uniq.append(c)
    return uniq, rejected


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=20)
    args = ap.parse_args()
    from app.settings import Settings
    st = Settings()
    with open(os.path.join(st.areas_dir, SLUG, "export.json"), encoding="utf-8") as f:
        bundle = {"slug": SLUG, **json.load(f)}
    orders = {}
    if st.database_url:                            # which buildings have a real work order (the page reads it live)
        import psycopg
        with psycopg.connect(st.database_url) as c:
            for oid, num in c.execute("""select object_id, min(number) from work_orders where area_slug = %s and
                                         object_type = 'building' and not is_test group by object_id""", (SLUG,)):
                orders[oid] = num
    meta = photos.PhotoMeta(os.path.join(st.data_dir, "cache", "streetview_meta.json"), st.google_server_key)
    same = photos.same_images(st.areas_dir)
    gone = []

    def served(v):                                 # free metadata (cached 30 days); a verified re-issue counts
        s = photos.status(meta, v["pano_id"], v.get("camera"), lookup=bool(st.google_server_key), same=same)
        ok = s["served"] is True or bool((s.get("current") or {}).get("same_image"))
        if not ok:
            gone.append(v["pano_id"])
        return ok
    cands, rejected = candidates(evidence.Detections(st.areas_dir), bundle, orders, served)
    meta.save()
    print(f"{len(set(gone))} retired panoramas skipped (Google no longer serves them)")
    old = {}
    if os.path.isfile(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = {c["id"]: c.get("approved") for c in json.load(f).get("candidates", [])}
    for c in cands:
        c["approved"] = bool(old.get(c["id"], False))
    cands.sort(key=lambda c: (not c["approved"], -c["score"]))     # approved ones always stay; then the best scores
    cands = cands[: args.max]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"area": SLUG, "note": "D79: candidate views for the landing story. No image is stored here or anywhere: "
                   "the page loads each photo live from Google. tools/build_story_pool.py; approve on /story-review.",
                   "candidates": cands}, f, ensure_ascii=False, indent=1)
    print(f"{len(cands)} candidates -> {os.path.relpath(OUT, ROOT)} ({sum(c['approved'] for c in cands)} approved)")
    for c in cands:
        print(f"  {c['id']:<22} {c['match_status']:<12} {c['score']:.2f} {[b['role'] for b in c['boxes']]} "
              f"{'WO ' + c['work_order'] if c['work_order'] else ''}{'' if c['crop']['fits'] else ' (boxes outside the frame)'}")
    for b, why in rejected.items():
        print(f"  work-order building {b} ({orders[b]}) not a candidate: {'; '.join(why)}")


if __name__ == "__main__":
    main()
