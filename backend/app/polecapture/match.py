"""Pole capture, Part 3: is each pole in a new photo a SAVED pole or a NEW one? And, for a saved one, did it change?

Per box (a detected pole of the new photo):
  1. QR first: one of our QR codes inside / next to the box makes it that pole (qr.py), nothing else is asked.
  2. Candidates (same corporation, not deleted): (a) saved poles whose position is within K_LOC x sqrt(u_new^2 + u_saved^2)
     of the new estimate (both uncertainties; no fixed radius), plus (b) the TOP_CONTEXT saved poles most like it by
     context, wherever they are (a big GPS error).
  3. Image score = W_CROP x pole-crop similarity + W_CTX x context similarity (cosine of CLIP vectors), the best over the
     pole's LATEST saved photos; geometric check = SIFT + RANSAC inliers of the surroundings crops (geometry.py), the
     most over those photos; plus small terms for the lamp flag and the location agreeing (pair score).
  4. A candidate is ruled out only when inliers < INL_NEW AND its shown score < ASK_SCORE AND the location does not agree
     (a changed angle lowers the inliers of the same pole). The whole photo is assigned at once, one-to-one (Hungarian,
     scipy): two boxes never become the same pole. A solution that swaps the left-to-right order of two poles seen
     together before (from about the same side) costs ORDER_PENALTY; then every assignment of the top options is checked.
  5. Decision: SAME (shown score >= STRONG_SCORE AND inliers >= INL_SAME AND the next option at least MARGIN lower) ->
     "Same as", unless the location disagrees (location can only turn Same into Ask, never make it); NEW (every candidate
     ruled out) -> "New pole", no question; ASK everything else (e.g. "a different angle": low inliers, score >= 50).
The thresholds come from the accuracy test (calibrate.py) on the phone photos saved so far: re-run it as photos grow."""
import itertools
import math

import numpy as np

from . import features

# --- weights and thresholds (calibrate.py, 29 Nov 2026, 1 phone photo with 2 poles: 60 same / 60 different pairs) ----
# image score with W_CROP 0.3: same pole 0.809..0.977 (p05 0.846, median 0.921); different pole 0.734..0.848 (median 0.784).
# Context separates neighbouring poles better than the pole crop (two concrete poles look alike), hence 0.3 / 0.7.
W_CROP, W_CTX = 0.3, 0.7
# similarity score 0..100 (what the officer sees): 0 at the different-pole median image score, 100 at the same-pole median
SCORE_0, SCORE_100 = 0.784, 0.921
# The decision uses the DISPLAYED score itself, so the two never contradict each other:
#   score < ASK_SCORE -> New pole (no question, however close two weak candidates are);
#   ASK_SCORE <= score < STRONG_SCORE, or the image says "same" but the location disagrees / is unknown, or two
#   candidates are close -> the officer chooses;  score >= STRONG_SCORE + location agrees + a clear lead -> Same as.
ASK_SCORE = 50
STRONG_SCORE = 70
IMG_ASK = SCORE_0 + ASK_SCORE / 100 * (SCORE_100 - SCORE_0)        # = 0.8525 raw image score (was 0.80)
IMG_STRONG = SCORE_0 + STRONG_SCORE / 100 * (SCORE_100 - SCORE_0)  # = 0.8799 raw image score (about 0.88, as before)
MARGIN = 0.03                  # STRONG needs the next option at least this much lower (raw), else ASK
# --- geometric verification (geometry.py: SIFT + ratio test + RANSAC homography inliers of the surroundings crops) ---
# calibrate.py --geo, 29 Nov 2026, 6 saved photos (the officer's links; 2 links to another street counted wrong):
#   same pole 68..231 | same place, a neighbouring pole 41..142 | different place (another street) 0..14
# Inliers say "same PLACE", not "same pole": neighbours in one scene share their background, so CLIP, the one-to-one
# assignment and the left-to-right order still tell neighbours apart.
# A changed viewpoint lowers the inliers of the SAME pole, so low inliers alone never decide "New pole":
#   New pole (automatic)  only when inliers < INL_NEW AND shown score < ASK_SCORE AND the location does not agree;
#   Same as (automatic)   shown score >= STRONG_SCORE AND inliers >= INL_SAME AND a clear lead (location only demotes);
#   Ask                   everything else (e.g. low inliers but score >= 50: "a different angle"; or only the location).
INL_NEW = 20                   # "low inliers"
INL_SAME = 55                  # "Same as" (automatic) needs at least this many (above the neighbours' 47, below same 68)
INL_NOT_FOUND = 20             # comparison / re-check: "Pole not found here" only with inliers < this AND score < ASK_SCORE
INL_W = 0.05                   # pair score: + INL_W x min(inliers, 100) / 100 (geometry helps the assignment choose)
NEW_BASE = 0.0                 # the assignment's "new pole" value: below any possible candidate's pair score
K_LOC = 2.0                    # location agrees: distance <= K_LOC x sqrt(u_new^2 + u_saved^2)
LOC_BONUS = 0.03               # pair score: + LOC_BONUS x exp(-z^2/2) when the location agrees
LOC_FAR_PENALTY = 0.05         # pair score: - when the location disagrees
LAMP_AGREE, LAMP_DISAGREE = 0.01, 0.02
ORDER_PENALTY = 0.15
TOP_CONTEXT = 3
LATEST = 3                     # CLIP: the best over the pole's latest photos
ALL_PHOTOS = 50                # SIFT: the best over ALL its saved photos (at most this many)
MAX_OPTIONS = 4                # options per box in the exact order check
# --- comparison with the pole's previous photo (calibrate.py, same run) ------------------------------------------------
# pole-crop similarity of the same pole under capture changes: p05 0.780, median 0.913; of a different pole: median 0.708
VERDICT = {"no_change": 0.78, "minor": 0.70}   # crop sim >= no_change: no change; >= minor: slightly different; below: different
# context similarity of the same pole: min 0.844, p05 0.857; of a different pole: median 0.804
CTX_CHANGED = 0.82


def cos(a, b):
    return float(np.dot(a, b))


def similarity(img):
    """an image score as the 0..100 similarity score shown (SCORE_0 -> 0, SCORE_100 -> 100; rounded down, so a score
    shown as 50 really is at least 50)"""
    return int(math.floor(max(0.0, min(1.0, (img - SCORE_0) / (SCORE_100 - SCORE_0))) * 100 + 1e-9))


def eligible(img):
    """a candidate worth asking about: its shown score is at least ASK_SCORE"""
    return similarity(img) >= ASK_SCORE


def metres(lat1, lon1, lat2, lon2):
    k = 111_320.0
    return math.hypot((lat2 - lat1) * k, (lon2 - lon1) * k * math.cos(math.radians((lat1 + lat2) / 2)))


# ------------------------------------------------------------------------------------------------ reading the database
def observations(c, pole_ids, before=None):
    """ALL saved photos of each pole with features (newest first, at most ALL_PHOTOS):
    {pole: [{det, capture, crop, ctx, lamp, x, heading, saved_at, box, photo}]}"""
    if not pole_ids:
        return {}
    rows = c.execute("""select d.id, d.pole_id, d.capture_id, d.crop_emb::text, d.ctx_emb::text, d.lamp, (d.x1 + d.x2) / 2,
                               c.heading_deg, c.saved_at, d.x1, d.y1, d.x2, d.y2, c.photo_path
                        from pole_detections d join pole_captures c on c.id = d.capture_id
                        where d.pole_id = any(%s) and d.crop_emb is not null and d.ctx_emb is not null
                          and (%s::bigint is null or d.capture_id < %s)
                        order by c.saved_at desc, d.id desc""", (list(pole_ids), before, before)).fetchall()
    out = {}
    for r in rows:
        lst = out.setdefault(r[1], [])
        if len(lst) < ALL_PHOTOS:
            lst.append({"det": r[0], "capture": r[2], "crop": features.parse_vec(r[3]), "ctx": features.parse_vec(r[4]),
                        "lamp": r[5], "x": r[6], "heading": r[7], "saved_at": r[8], "box": dict(zip(("x1", "y1", "x2", "y2"), r[9:13])),
                        "photo": r[13]})
    return out


def candidates(c, corp, f, pos):
    """{pole: {lat, lon, unc, spatial, context}} for one box"""
    out = {}
    if pos and pos.get("lat") is not None:
        u = pos.get("uncertainty_m") or 10.0
        umax = c.execute("select coalesce(max(uncertainty_m), 0) from poles where corporation_id = %s and deleted_at is null",
                         (corp,)).fetchone()[0]
        reach = K_LOC * math.hypot(u, umax or 0) + 1
        for pid, la, lo, us in c.execute(
                """select id, ST_Y(geom), ST_X(geom), uncertainty_m from poles
                   where corporation_id = %s and deleted_at is null and geom is not null
                     and ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, %s)""",
                (corp, pos["lon"], pos["lat"], reach)).fetchall():
            if metres(pos["lat"], pos["lon"], la, lo) <= K_LOC * math.hypot(u, us or 10.0):
                out[pid] = {"lat": la, "lon": lo, "unc": us, "spatial": True, "context": False}
    seen = 0
    for pid, la, lo, us, _sim in c.execute(
            """select d.pole_id, ST_Y(p.geom), ST_X(p.geom), p.uncertainty_m, 1 - (d.ctx_emb <=> %s::vector)
               from pole_detections d join poles p on p.id = d.pole_id
               where p.corporation_id = %s and p.deleted_at is null and d.ctx_emb is not null
               order by d.ctx_emb <=> %s::vector limit 40""",
            (features.vec_text(f["ctx"]), corp, features.vec_text(f["ctx"]))).fetchall():
        if seen >= TOP_CONTEXT:
            break
        if pid in out and out[pid]["context"]:
            continue
        seen += 1
        out.setdefault(pid, {"lat": la, "lon": lo, "unc": us, "spatial": False, "context": True})["context"] = True
    return out


def co_order(c, pole_ids):
    """left-to-right order of saved poles seen together: {(a, b): [(sign of x_a - x_b, heading)]}"""
    if len(pole_ids) < 2:
        return {}
    rows = c.execute("""select d.capture_id, d.pole_id, (d.x1 + d.x2) / 2, c.heading_deg from pole_detections d
                        join pole_captures c on c.id = d.capture_id where d.pole_id = any(%s)""", (list(pole_ids),)).fetchall()
    by = {}
    for cap, pid, x, hd in rows:
        by.setdefault(cap, []).append((pid, x, hd))
    out = {}
    for lst in by.values():
        for (a, xa, hd), (b, xb, _) in itertools.permutations(lst, 2):
            if a != b and xa != xb:
                out.setdefault((a, b), []).append((1 if xa > xb else -1, hd))
    return out


# ------------------------------------------------------------------------------------------------ scoring
def geo_inliers(kp_new, o, photos):
    """SIFT + RANSAC inliers between the new box's surroundings and one saved photo of a pole (0 without its photo)"""
    from . import geometry
    if kp_new is None or photos is None or not o.get("photo"):
        return 0
    return geometry.inliers(kp_new, photos.kp(o["photo"], o["box"]))


def pair(f, pos, cand, obs, kp_new=None, photos=None):
    """the new box vs one saved pole: image score (best over its LATEST photos), inliers (best over ALL its photos),
    parts, location and lamp agreement, pair score"""
    best, inl = None, 0
    for i, o in enumerate(obs):
        inl = max(inl, geo_inliers(kp_new, o, photos))
        if i >= LATEST:
            continue
        crop, ctx = cos(f["crop"], o["crop"]), cos(f["ctx"], o["ctx"])
        img = W_CROP * crop + W_CTX * ctx
        if best is None or img > best["img"]:
            best = {"img": img, "crop": crop, "ctx": ctx, "lamp_ok": bool(o["lamp"]) == bool(f["lamp"]), "det": o["det"]}
    if best is None:
        return None
    best["inliers"] = inl
    dist = z = None
    loc_ok = None
    if pos and pos.get("lat") is not None and cand.get("lat") is not None:
        dist = metres(pos["lat"], pos["lon"], cand["lat"], cand["lon"])
        z = dist / math.hypot(pos.get("uncertainty_m") or 10.0, cand.get("unc") or 10.0)
        loc_ok = z <= K_LOC
    total = best["img"] + (LAMP_AGREE if best["lamp_ok"] else -LAMP_DISAGREE)
    if loc_ok is True:
        total += LOC_BONUS * math.exp(-z * z / 2)
    elif loc_ok is False:
        total -= LOC_FAR_PENALTY
    total += INL_W * min(inl, 100) / 100
    return {**best, "dist_m": None if dist is None else round(dist, 1), "z": None if z is None else round(z, 2),
            "loc_ok": loc_ok, "total": total, "similarity": similarity(best["img"])}


def possible(s):
    """a candidate the box may be (offered to the officer): NOT (inliers < INL_NEW AND shown score < ASK_SCORE AND the
    location does not agree). Low inliers with a score >= 50 (another angle) or an agreeing location: still asked."""
    return s["inliers"] >= INL_NEW or s["similarity"] >= ASK_SCORE or s["loc_ok"] is True


def _order_cost(assign, xs, heading, order):
    """ORDER_PENALTY for every pair of boxes whose poles were seen together before in the other left-to-right order"""
    cost = 0.0
    items = [(n, p) for n, p in assign.items() if p]
    for (n1, a), (n2, b) in itertools.combinations(items, 2):
        new = 1 if xs[n1] > xs[n2] else -1
        for prev, hd in order.get((a, b), []):
            if heading is not None and hd is not None:
                diff = abs((heading - hd + 180) % 360 - 180)
                if 60 < diff < 120:
                    continue                                    # seen side-on: the order says nothing
                expect = prev if diff <= 60 else -prev          # from the other side the order flips
            else:
                expect = prev
            if new != expect:
                cost += ORDER_PENALTY
                break
    return cost


def assign_all(boxes, S, xs, heading, order):
    """one-to-one assignment of boxes to saved poles (or new): Hungarian on the pair scores, then an exact check of the
    top options when the order penalty applies. S: {n: {pole: pair}} with only options >= IMG_ASK."""
    from scipy.optimize import linear_sum_assignment
    ns = [b["n"] for b in boxes]
    poles = sorted({p for n in ns for p in S.get(n, {})})
    BIG = 1e6
    m = np.full((len(ns), len(poles) + len(ns)), BIG)
    for i, n in enumerate(ns):
        for j, p in enumerate(poles):
            if p in S.get(n, {}):
                m[i, j] = -S[n][p]["total"]
        m[i, len(poles) + i] = -NEW_BASE                        # "new pole": any possible candidate is preferred
    r, cidx = linear_sum_assignment(m)
    best = {ns[i]: (poles[j] if j < len(poles) else None) for i, j in zip(r, cidx)}
    unary = lambda a: sum((-S[n][p]["total"]) if p else -NEW_BASE for n, p in a.items())   # noqa: E731
    if order and _order_cost(best, xs, heading, order) > 0 and len(ns) <= 7:
        opts = [[None] + sorted(S.get(n, {}), key=lambda p: -S[n][p]["total"])[:MAX_OPTIONS] for n in ns]
        top = None
        for combo in itertools.product(*opts):
            used = [p for p in combo if p]
            if len(used) != len(set(used)):
                continue
            a = dict(zip(ns, combo))
            cost = unary(a) + _order_cost(a, xs, heading, order)
            if top is None or cost < top[0] - 1e-9:
                top = (cost, a)
        best = top[1]
    return best


# ------------------------------------------------------------------------------------------------ the photo
def run(c, corp, boxes, feats, heading, qr_hits, target=None, img=None):
    """decisions for every pole box: {n: {kind, pole_id, options[], reason}}; `target` = the pole being re-checked;
    `img` = the new (upright) photo, for the geometric check"""
    from . import geometry
    poles = [b for b in boxes if b["cls"] == "pole"]
    photos = geometry.Photos()
    kps = {b["n"]: geometry.keypoints(img, b) for b in poles} if img is not None else {}
    xs = {b["n"]: (b["x1"] + b["x2"]) / 2 for b in poles}
    cands = {b["n"]: candidates(c, corp, feats[b["n"]], b.get("position")) for b in poles}
    if target:
        row = c.execute("select ST_Y(geom), ST_X(geom), uncertainty_m from poles where id = %s and deleted_at is null", (target,)).fetchone()
        if row:
            for b in poles:
                cands[b["n"]].setdefault(target, {"lat": row[0], "lon": row[1], "unc": row[2], "spatial": False, "context": False})
    obs = observations(c, {p for v in cands.values() for p in v})
    S, allp = {}, {}
    for b in poles:
        allp[b["n"]] = {}
        for p, cand in cands[b["n"]].items():
            if p in obs and b["n"] not in qr_hits:
                s = pair(feats[b["n"]], b.get("position"), cand, obs[p], kps.get(b["n"]), photos)
                if s:
                    allp[b["n"]][p] = s
        S[b["n"]] = {p: s for p, s in allp[b["n"]].items() if possible(s) and p not in qr_hits.values()}
    rest = [b for b in poles if b["n"] not in qr_hits]
    order = co_order(c, {p for v in S.values() for p in v})
    a = assign_all(rest, S, xs, heading, order) if rest else {}
    out = {}
    for b in poles:
        n = b["n"]
        opts = sorted(allp[n].values(), key=lambda s: -s["total"])
        named = sorted(allp[n].items(), key=lambda kv: -kv[1]["total"])
        options = [{"pole_id": p, **{k: s[k] for k in ("img", "crop", "ctx", "similarity", "inliers", "dist_m", "z", "loc_ok", "lamp_ok", "det")}}
                   for p, s in named if possible(s)][:3]                # only possible candidates (same place)
        if n in qr_hits:
            out[n] = {"kind": "qr", "pole_id": qr_hits[n], "options": [], "reason": "qr"}
            continue
        p = a.get(n)
        if p is None:
            if options:                                    # a possible pole went to another box (or lost on order): ask
                out[n] = {"kind": "ask", "pole_id": None, "options": options, "reason": "taken_or_order"}
            else:                                          # no candidate from the same place: a new pole, no question
                out[n] = {"kind": "new", "pole_id": None, "options": [], "reason": "different_place" if opts else "no_candidate",
                          "best": round(max(o["img"] for o in opts), 3) if opts else None,
                          "best_score": max(o["similarity"] for o in opts) if opts else None,
                          "best_inliers": max(o["inliers"] for o in opts) if opts else None}
            continue
        s = S[n][p]
        others = [o for q, o in S[n].items() if q != p]
        close = any(s["img"] - o["img"] < MARGIN for o in others)
        same = s["similarity"] >= STRONG_SCORE and s["inliers"] >= INL_SAME and not close
        if same and s["loc_ok"] is not False:              # location can only turn Same into Ask
            out[n] = {"kind": "strong", "pole_id": p, "options": options, "reason": "strong"}
        else:
            why = ("close_scores" if close else "location_far" if same
                   else ("different_angle" if s["similarity"] >= ASK_SCORE else "location_only") if s["inliers"] < INL_NEW
                   else "weaker_image")
            out[n] = {"kind": "ask", "pole_id": None, "suggested": p, "options": options, "reason": why}
    return out


# ------------------------------------------------------------------------------------------------ comparison
def compare(f, prev, inl=None):
    """the new photo of a matched pole vs its previous photo: sims, lamp before / now, score 0..100, verdict, reasons.
    `inl`: the most SIFT inliers with any of its saved photos. Inliers < INL_NOT_FOUND AND a shown score < ASK_SCORE: another
    place, "Pole not found here", no score. Low inliers with a score >= ASK_SCORE: compared as usual, with the note
    "different angle, check the photos"."""
    crop, ctx = cos(f["crop"], prev["crop"]), cos(f["ctx"], prev["ctx"])
    img = W_CROP * crop + W_CTX * ctx
    low = inl is not None and inl < INL_NOT_FOUND
    if low and similarity(img) < ASK_SCORE:
        return {"crop_sim": round(crop, 4), "ctx_sim": round(ctx, 4), "lamp_before": bool(prev["lamp"]), "lamp_now": bool(f["lamp"]),
                "img": round(img, 4), "score": None, "verdict": "not_found", "reasons": ["different_place"], "inliers": inl}
    reasons = ["different_angle"] if low else []
    if prev["lamp"] and not f["lamp"]:
        reasons.append("lamp_not_seen_now")
    if not prev["lamp"] and f["lamp"]:
        reasons.append("lamp_seen_now")
    if crop < VERDICT["minor"]:
        reasons.append("pole_looks_different")
    elif crop < VERDICT["no_change"]:
        reasons.append("pole_looks_slightly_different")
    if ctx < CTX_CHANGED:
        reasons.append("surroundings_changed")
    change = [r for r in reasons if r != "different_angle"]                # the angle note is not a change
    verdict = "changed" if ("pole_looks_different" in change or "lamp_not_seen_now" in change) else "minor_change" if change else "no_change"
    return {"crop_sim": round(crop, 4), "ctx_sim": round(ctx, 4), "lamp_before": bool(prev["lamp"]), "lamp_now": bool(f["lamp"]),
            "img": round(img, 4), "score": similarity(img), "verdict": verdict, "reasons": reasons, "inliers": inl}
