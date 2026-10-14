"""D68: Overture Maps as an open-data cross-check — building coverage ("We checked X of about Y buildings along these
streets") and, where the gate passed, Overture Places as a real (non-synthetic) business reference.

Everything is computed by tools/overture_compare.py with fixed rules (docs/OVERTURE_RULES.md) and stored per area in
data/areas/<slug>/overture.json; this module only reads that file, so the database and offline mode answer the same.
Overture is open data, NOT an official register: it never changes our results.
"""
import json
import os
import re

FILE = "overture.json"
ATTRIBUTION = "© Overture Maps Foundation"
PLACES_LABEL = "Overture Places (open data, not an official register)"
REASONS = {"overture_only": "not in OpenStreetMap or Microsoft (Overture only)",
           "not_faced": "in OpenStreetMap / Microsoft, but no planned photo faced it",
           "other": "a planned photo faced it, but the analysis kept no result"}


def load(slug, areas_dir):
    try:
        with open(os.path.join(areas_dir, slug, FILE), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def coverage(doc):
    """the coverage summary without outlines (the map layer has its own call). Y = Overture buildings visible from the
    analysed streets (the first outline a sideways ray hits); X = those that overlap one of our buildings. The first
    estimate (every outline within 40 m, including those behind the front row) is kept as the smaller line."""
    c = (doc or {}).get("coverage") or {}
    if c.get("y_visible") is None:
        return {"available": False}
    v = c["visible_rule"]
    return {"available": True, "release": doc.get("release"), "attribution": ATTRIBUTION, "reach_m": c["reach_m"],
            "x_analysed": c["x_analysed"], "x_visible": c["x_visible"], "y_visible": c["y_visible"],
            "y_overture": c["y_overture"], "y_analysed": c["y_analysed"], "behind_front_row": c["behind_front_row"],
            "missed": c["missed"], "missed_by_reason": c["missed_by_reason"],
            "missed_by_street_m": c.get("missed_by_street_m") or {},
            "reasons": [{"key": k, "label": REASONS[k], "n": c["missed_by_reason"].get(k, 0)} for k in REASONS],
            "sentence": sentence(c), "within_line": within_line(c), "how": how(c),
            "ours_vs_visible": c.get("ours_vs_visible"),
            "rule": (f"Overture buildings visible from the analysed streets: every {v['step_m']:g} m along each street line a "
                     f"ray is cast to each side, straight out and at ±{v['oblique_deg']:g}° (like the camera plan), up to "
                     f"{v['reach_m']:g} m; a building counts when it is the first outline a ray hits (every Overture outline "
                     "blocks). Overture Maps release " + str(doc.get("release")) + ". An Overture building counts as "
                     "analysed when it overlaps one of our buildings by at least half of the smaller outline. “About” "
                     "because Overture also merges machine-detected outlines that can split or join real buildings. Open "
                     "data, not an official register.")}


def sentence(c):
    """D69: one "checked" number everywhere: ours (the key-number card's), next to Overture's visible count"""
    return f"{c['x_analysed']:,} checked · about {c['y_visible']:,} visible from these streets (Overture estimate)."


def how(c):
    """D69 "How do we know?": why our checked count and Overture's numbers are not the same thing"""
    o = c.get("ours_vs_visible") or {}
    n_vis, n_beh, n_none = o.get("visible", 0), o.get("behind", 0), o.get("no_overture", 0)
    parts = [f"Of the {c['x_analysed']:,} buildings we checked, {n_vis:,} are among the {c['y_visible']:,} that Overture's "
             "outlines show visible from the street."]
    if n_beh:
        parts.append(f"{n_beh:,} {'has' if n_beh == 1 else 'have'} an Overture outline that the street test never reaches "
                     "first: in Overture's map another outline stands in front of it, but a camera still photographed it "
                     "(cameras stand at the photo positions, not on the street's centre line, and look at wider angles).")
    if n_none:
        parts.append(f"{n_none:,} {'has' if n_none == 1 else 'have'} no Overture outline at all.")
    if c["x_visible"] != n_vis:
        parts.append(f"Counted on Overture's side, {c['x_visible']:,} of its visible outlines overlap one of ours: Overture can "
                     "split one building into two outlines or join two into one.")
    parts.append(f"The other {c['missed']:,} visible Overture buildings were not checked (reasons below).")
    return " ".join(parts)


def within_line(c):
    return f"{c['y_overture']:,} buildings within {c['reach_m']:g} m, including those behind the front row."


def missed_geojson(doc, behind=False):
    """the map layer "Buildings not analysed (Overture)": one polygon per missed building visible from the street, with
    its reason; behind=True adds the ones behind the front row (property "visible": false)"""
    feats = []
    for m in ((doc or {}).get("coverage") or {}).get("missed_buildings") or []:
        if not m.get("visible") and not behind:
            continue
        feats.append({"type": "Feature", "id": m["id"],
                      "geometry": {"type": "Polygon", "coordinates": [[[lo, la] for la, lo in m["ring"]]]},
                      "properties": {"id": m["id"], "reason": m["reason"], "reason_label": REASONS[m["reason"]],
                                     "source": m.get("source"), "visible": bool(m.get("visible"))}})
    return {"type": "FeatureCollection", "features": feats, "attribution": ATTRIBUTION}


def places(doc):
    p = (doc or {}).get("places")
    if not p:
        return {"available": False, "note": "Overture Places is not compared for this area."}
    return {"available": True, "label": PLACES_LABEL, "attribution": ATTRIBUTION, "release": doc.get("release"), **p,
            "near_label": NEAR_LABEL,
            "rule": (f"Our businesses: buildings with a name read clearly, plus businesses read from signs with no analysed "
                     f"building (Tamil names are not compared). Overture: shop, office and service places within "
                     f"{p['scope_m']:g} m of an analysed street. Same business = similar name (after dropping case, "
                     f"punctuation and words like shop, stores, & co) and within {p['name_m']:g} m; one name inside the "
                     f"other counts only when the shorter has a word that is not a generic business word (traders, studio, "
                     f"service, motors …). One to one, best first.")}


NEAR_LABEL = "an Overture place at this building with a different name (often another shop in the same building)"
RECALL = {"in_analysed": "inside a building we analysed, but its sign wasn't read",
          "in_other_outline": "inside a building outline we didn't analyse",
          "no_outline": "not inside any building outline"}


def signs_unread(doc):
    """D69: the one Overture Places line still shown (Under the Hood > Signs read): Overture businesses whose point lies
    inside a building we analysed, where we read no sign naming them. The matching itself is no longer shown."""
    r = ((doc or {}).get("places") or {}).get("recall")
    if not r:
        return {"available": False}
    n = r["by_where"].get("in_analysed", 0)
    return {"available": True, "n": n, "attribution": ATTRIBUTION,
            "line": f"{n:,} {'business' if n == 1 else 'businesses'} listed in Overture {'sits' if n == 1 else 'sit'} inside "
                    "buildings we analysed, but we did not read their sign."}


def recall(doc):
    """D68 fix 4: Overture businesses along these streets that our camera did not name, by where Overture's point lies"""
    r = ((doc or {}).get("places") or {}).get("recall")
    if not r:
        return {"available": False}
    return {"available": True, "not_named": r["not_named"],
            "by_where": [{"key": k, "label": RECALL[k], "n": r["by_where"].get(k, 0)} for k in RECALL],
            "note": "Overture Places is open data, not an official register: some of its places are closed, misplaced or "
                    "not shops with a sign, so this is a rough check of what the camera missed, not a measured miss rate."}


def place_for(doc, kind, ref_id):
    """the drawer line for one of our buildings / sign businesses: {"name", "distance_m", "outcome"} or None"""
    p = (doc or {}).get("places") or {}
    for m in p.get("same_business") or []:             # only the same business; "near, other name" is a count on Hood / Trust
        if m["ours"]["id"] == ref_id and (m["ours"]["kind"] == "building") == (kind == "building"):
            return {"name": m["overture"]["name"], "category": m["overture"].get("category"),
                    "distance_m": m["distance_m"], "outcome": "same", "label": PLACES_LABEL}
    return None


def status_by_id(doc):
    """{our id: report text} for the Excel / GIS / PDF column"""
    p = (doc or {}).get("places")
    if not p:
        return {}
    out = {m["ours"]["id"]: f"Also in Overture Places: {m['overture']['name']}, {m['distance_m']:g} m" for m in p["same_business"]}
    out.update({m["ours"]["id"]: "Not in Overture Places" for m in p["near_different_name"]})
    out.update({c["id"]: "Not in Overture Places" for c in p["only_ours"]})
    return out


# ------------------------------------------------------------------------------------------------ the question
OV_WORD = re.compile(r"\boverture\b", re.I)
MODES = {"only_ours": "seen by our camera, not in Overture Places",
         "only_overture": "in Overture Places, not seen by our camera",
         "same_business": "also in Overture Places (same name)"}


def extract_question(text):
    """(mode, phrase) for "businesses not in Overture" (and the other directions), else (None, None)"""
    t = " ".join((text or "").lower().split())
    m = OV_WORD.search(t)
    if not m:
        return None, None
    if re.search(r"\boverture\b.*\b(not seen|unseen|missed|not found|but not)\b", t) or re.search(r"\bonly in overture\b", t) \
            or re.search(r"\bcamera (did ?n.?t|never|missed)\b", t):
        return "only_overture", m.group(0)
    if re.search(r"\b(not|missing|absent|without|no)\b|n't\b", t):
        return "only_ours", m.group(0)
    return "same_business", m.group(0)


def answer_rows(p, mode):
    if mode == "only_overture":
        return [{"kind": "overture", "id": o["id"], "street": None, "lat": o["lat"], "lon": o["lon"], "name": o["name"],
                 "category": o.get("category")} for o in p["only_overture"]]
    if mode == "same_business":
        return [{"kind": "building" if m["ours"]["kind"] == "building" else "unmapped", "id": m["ours"]["id"],
                 "street": m["ours"]["street"], "lat": m["ours"]["lat"], "lon": m["ours"]["lon"], "name": m["ours"]["name"],
                 "overture_name": m["overture"]["name"], "distance_m": m["distance_m"]} for m in p["same_business"]]
    return [{"kind": "building" if c["kind"] == "building" else "unmapped", "id": c["id"], "street": c["street"],
             "lat": c["lat"], "lon": c["lon"], "name": c["name"]} for c in p["only_ours"]]
