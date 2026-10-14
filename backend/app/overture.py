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
    """the coverage summary without outlines (the map layer has its own call)"""
    if not doc or not doc.get("coverage"):
        return {"available": False}
    c = doc["coverage"]
    return {"available": True, "release": doc.get("release"), "attribution": ATTRIBUTION, "reach_m": c["reach_m"],
            "x_analysed": c["x_analysed"], "y_overture": c["y_overture"], "y_analysed": c["y_analysed"],
            "missed": c["missed"], "missed_by_reason": c["missed_by_reason"],
            "missed_by_street_m": c.get("missed_by_street_m") or {},
            "reasons": [{"key": k, "label": REASONS[k], "n": c["missed_by_reason"].get(k, 0)} for k in REASONS],
            "sentence": sentence(c),
            "rule": (f"Overture buildings whose outline is within {c['reach_m']:g} m of an analysed street line (the camera "
                     "plan's reach), from the Overture Maps release " + str(doc.get("release")) + ". An Overture building "
                     "counts as analysed when it overlaps one of our buildings by at least half of the smaller outline. "
                     "“About” because Overture also merges machine-detected outlines that can split or join real "
                     "buildings. Open data, not an official register.")}


def sentence(c):
    return f"We checked {c['x_analysed']:,} of about {c['y_overture']:,} buildings along these streets (Overture estimate)."


def missed_geojson(doc):
    """the map layer "Buildings not analysed (Overture)": one polygon per missed building, with its reason"""
    feats = []
    for m in ((doc or {}).get("coverage") or {}).get("missed_buildings") or []:
        feats.append({"type": "Feature", "id": m["id"],
                      "geometry": {"type": "Polygon", "coordinates": [[[lo, la] for la, lo in m["ring"]]]},
                      "properties": {"id": m["id"], "reason": m["reason"], "reason_label": REASONS[m["reason"]],
                                     "source": m.get("source")}})
    return {"type": "FeatureCollection", "features": feats, "attribution": ATTRIBUTION}


def places(doc):
    p = (doc or {}).get("places")
    if not p:
        return {"available": False, "note": "Overture Places is not compared for this area."}
    return {"available": True, "label": PLACES_LABEL, "attribution": ATTRIBUTION, "release": doc.get("release"), **p,
            "rule": (f"Our businesses: buildings with a name read clearly, plus businesses read from signs with no analysed "
                     f"building (Tamil names are not compared). Overture: shop, office and service places within "
                     f"{p['scope_m']:g} m of an analysed street. Same business = similar name (after dropping case, "
                     f"punctuation and words like shop, stores, & co) and within {p['name_m']:g} m; near each other = "
                     f"within {p['near_m']:g} m with a different name (location only). One to one, best first.")}


def place_for(doc, kind, ref_id):
    """the drawer line for one of our buildings / sign businesses: {"name", "distance_m", "outcome"} or None"""
    p = (doc or {}).get("places") or {}
    for key, outcome in (("same_business", "same"), ("near_different_name", "near")):
        for m in p.get(key) or []:
            if m["ours"]["id"] == ref_id and (m["ours"]["kind"] == "building") == (kind == "building"):
                return {"name": m["overture"]["name"], "category": m["overture"].get("category"),
                        "distance_m": m["distance_m"], "outcome": outcome, "label": PLACES_LABEL}
    return None


def status_by_id(doc):
    """{our id: report text} for the Excel / GIS / PDF column"""
    p = (doc or {}).get("places")
    if not p:
        return {}
    out = {m["ours"]["id"]: f"Also in Overture Places: {m['overture']['name']}, {m['distance_m']:g} m" for m in p["same_business"]}
    out.update({m["ours"]["id"]: f"Near an Overture place with another name ({m['overture']['name']}, {m['distance_m']:g} m)"
                for m in p["near_different_name"]})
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
