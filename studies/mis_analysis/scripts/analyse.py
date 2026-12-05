"""MIS (CCMC Ward 29 property register) vs Phase 2 Ward 29 analysis.
Read-only on the projects; writes only to mis_analysis/out. Never prints assessment numbers.
"""
import json, re, random, sys
from collections import Counter
from pathlib import Path
import pandas as pd
from rapidfuzz import fuzz, process

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(r"C:/full project/mis_analysis")
OUT = ROOT / "out"; OUT.mkdir(exist_ok=True)
P2 = Path(r"C:/full project/projects - Copy/geo-cascadia-app/data/areas/ward29")
SQFT_TO_M2 = 0.09290304

# ---------------------------------------------------------------- load MIS
mis = pd.read_excel(ROOT / "input/MIS_Data.xlsx")
mis.columns = [" ".join(str(c).split()) for c in mis.columns]
mis = mis.rename(columns={"Street Name": "street_raw", "Plot Area": "plot_sqft",
                          "Usage Name": "usage", "Build Location Name": "zone"})
mis = mis[["street_raw", "plot_sqft", "usage", "zone"]].copy()   # drop assessment numbers entirely
USAGE_SHORT = {"RESIDENTIAL": "RES", "COMMERCIAL": "COM", "INDUSTRIAL": "IND",
               "OFFICE / LODGE / THEATER / RESTUARANTS": "OFF_LODGE",
               "STAR HOTEL": "STAR_HOTEL", "Educational Institutions": "EDU"}
mis["u"] = mis["usage"].map(USAGE_SHORT)
assert mis["u"].notna().all()

# ---------------------------------------------------------------- Part A: clean MIS names
ROMAN = {"I": "1", "II": "2", "III": "3", "IV": "4", "V": "5"}

def clean(s: str) -> str:
    s = s.upper().replace(".", " ").replace("-", " ").replace(",", " ")
    s = re.sub(r"([A-Z])(\d)", r"\1 \2", s)
    s = re.sub(r"(\d)([A-Z])", r"\1 \2", s)
    s = s.replace("GANAPATHYPUDUR", "GANAPATHY PUDUR")
    toks = [ROMAN.get(t, t) for t in s.split()]
    return " ".join(toks)

# probable merges (same street, different spelling) - flagged, not silent
PROBABLE = {
    "GANAPATHY PUDUR NUMBER 2": ("GANAPATHY PUDUR STREET 2", "'NUMBER n' read as 'STREET n' (probable)"),
    "GANAPATHY PUDUR NUMBER 8": ("GANAPATHY PUDUR STREET 8", "'NUMBER n' read as 'STREET n' (probable)"),
    "GANAPATHY PUDUR NUMBER 9": ("GANAPATHY PUDUR STREET 9", "'NUMBER n' read as 'STREET n' (probable)"),
    "GANAPATHY PUDUR NUMBER 10": ("GANAPATHY PUDUR STREET 10", "'NUMBER n' read as 'STREET n' (probable)"),
    "ABHAIYA NAIDU LAYOUT": ("APPAIAH NAIDU LAYOUT", "spelling variant (probable)"),
}
mis["clean"] = mis["street_raw"].map(clean)
mis["canon"] = mis["clean"].map(lambda c: PROBABLE.get(c, (c, ""))[0])
clean_tbl = (mis.groupby(["street_raw", "clean", "canon"]).size().reset_index(name="assessments")
             .sort_values("assessments", ascending=False))
clean_tbl["note"] = clean_tbl["clean"].map(lambda c: PROBABLE.get(c, ("", ""))[1])
clean_tbl.to_csv(OUT / "A1_mis_street_cleaning.csv", index=False)
print("MIS raw names", mis.street_raw.nunique(), "clean", mis.clean.nunique(), "canonical", mis.canon.nunique())

# ---------------------------------------------------------------- our side
exp = json.load(open(P2 / "export.json", encoding="utf-8"))
B = exp["buildings"]
cands = json.load(open(Path(r"C:/full project/projects - Copy/gc-detector/areas_before_check/ward29/street_name_candidates.json"), encoding="utf-8"))
f2 = {}
for s in cands["streets"]:
    f2[s["raw"]] = s["f2"]["name"]
streets = json.load(open(P2 / "streets.json", encoding="utf-8"))
names_map = json.load(open(P2 / "street_names.json", encoding="utf-8"))
our_streets = []
for s in streets:
    disp = names_map.get(s["name"], s["name"])
    our_streets.append({"our_street": disp, "osm_raw": s["name"], "osm_type": s["type"], "length_m": s["length_m"],
                        "name_source": "OSM name" if not s["name"].startswith("(unnamed") else "Google route name (OSM unnamed)",
                        "cross_street_name": f2.get(s["name"])})
# the export uses names from street_names.json; check one mapping drift (66068589)
disp_in_export = Counter(b["street"] for b in B)
for o in our_streets:
    o["buildings"] = disp_in_export.get(o["our_street"], 0)
assert sum(o["buildings"] for o in our_streets) == len(B), disp_in_export

def our_norm(n: str) -> str:
    n = n.upper().replace("(APPROX.)", "")
    n = re.sub(r"(\d+)(ST|ND|RD|TH)\b", r"\1", n)
    return clean(n.replace("/", " ").replace("&", " "))

MIS_CANON = sorted(mis.canon.unique())
for o in our_streets:
    q = our_norm(o["our_street"])
    top = process.extract(q, MIS_CANON, scorer=fuzz.token_set_ratio, limit=3)
    o["fuzzy_top3"] = "; ".join(f"{m} ({s:.0f})" for m, s, _ in top)
    o["fuzzy_best"], o["fuzzy_score"] = top[0][0], round(top[0][1])

# manual review decisions (evidence gathered from OCR sign text, OSM tags, F2 cross-street names)
DECIDE = {
    "Sathy Main Road": ("SATHY ROAD", "High", "G1 Sathy Road",
        "OSM name + NH948; shop signs read '273 274 Sathy Road Ganapathy'"),
    "Sakthi Main Road": ("SATHY ROAD", "Medium", "G1 Sathy Road",
        "OSM trunk in the same corridor; a sign on it reads 'Sathy Road ... Ganapathy Bus Stand'; only 4 buildings"),
    "Sri Ganapathy Gardens 3rd Street (approx.)": ("SRI GANAPATHY GARDENS", "Medium", "G2 Sri Ganapathy Gardens",
        "Google route name; 3 name boards read 'GANAPATHY GARDENS'; MIS name is the whole layout, not '3rd Street'"),
    "2nd Street, Ganapathy Gardens (approx.)": ("SRI GANAPATHY GARDENS", "Low", "L1 Ganapathy Gardens 2nd St",
        "Google route name only (approx.); cross-street name is '2nd Street P&T Colony' -> MIS 'P T COLONY'/'TELEPHONE COLONY' also possible"),
    "Korathottam Road": ("KORATHA THOTTAM", "Low", "L2 Koratha Thottam",
        "Google route name; cross-street rule says Korathottam Road is a street at its END, i.e. maybe not this road"),
    "8th Street, Ganapathy": ("GANAPATHY PUDUR STREET 8", "Low", "L3 Ganapathy Pudur St 8",
        "Google route name; cross-street rule says 'between 7th Street and 8th Street'; MIS name is 'GANAPATHYPUDUR NUMBER 8'"),
    "2nd Street, Gandhi Nagar": ("GANDHI NAGAR", "Low", "L4 Gandhi Nagar",
        "Google route name; CONFLICT: a name board on this street reads 'MEENATCHI NAGAR' (also an MIS name)"),
    "2nd Cross Road, Gandhi Nagar (approx.)": ("GANDHI NAGAR", "Low", "L4 Gandhi Nagar",
        "Google route name (approx.); the previous run named the same road '1st Street, P&T Colony'"),
    "4th Street, Tatabad / Vinobaji Street": (None, "None", None,
        "Tatabad / Vinobaji not in MIS; Tatabad is another locality"),
    "Ganapathy - Avarampalayam Road": (None, "None", None,
        "OSM name (MDR987); no MIS street of this name - its properties are probably filed under nagar/layout names"),
}
for o in our_streets:
    m, conf, grp, ev = DECIDE[o["our_street"]]
    o.update(mis_match=m or "", confidence=conf, group=grp or "", evidence=ev,
             used_in_part_B="yes" if conf in ("High", "Medium") else ("indicative only" if conf == "Low" else "no"),
             mis_assessments=int((mis.canon == m).sum()) if m else 0)
match_df = pd.DataFrame(our_streets)[["our_street", "name_source", "osm_type", "length_m", "buildings", "cross_street_name",
                                      "fuzzy_best", "fuzzy_score", "fuzzy_top3", "mis_match", "mis_assessments",
                                      "confidence", "evidence", "used_in_part_B", "group"]]
match_df.to_csv(OUT / "A2_street_match.csv", index=False)
matched_mis = set(match_df.mis_match) - {""}
un_mis = (mis[~mis.canon.isin(matched_mis)].groupby("canon").size().sort_values(ascending=False)
          .reset_index(name="assessments"))
un_mis.to_csv(OUT / "A3_unmatched_mis_streets.csv", index=False)
print(match_df[["our_street", "fuzzy_best", "fuzzy_score", "mis_match", "confidence"]].to_string())
print("unmatched MIS names", len(un_mis), "assessments", un_mis.assessments.sum())

# ---------------------------------------------------------------- Part B
def use_of(b):
    v = b["attributes"]["use"]["value"]
    return {"residential": "house", "commercial": "shop", "mixed": "mixed", None: "unknown"}.get(v, "other")

def sign_read(b):
    return b["attributes"]["name"]["value"] is not None

def floors(b):
    f = b["attributes"]["floors"]
    return f["value"], f["status"]

str2grp = {o["our_street"]: o["group"] for o in our_streets}
grp2mis = {o["group"]: o["mis_match"] for o in our_streets if o["group"]}
ORDER = ["High", "Medium", "Low"]
grp2conf = {}  # a group is only as strong as its weakest street
for o in our_streets:
    if o["group"]:
        prev = grp2conf.get(o["group"], "High")
        grp2conf[o["group"]] = max(prev, o["confidence"], key=ORDER.index)

rows = []
for g, m in grp2mis.items():
    bs = [b for b in B if str2grp.get(b["street"]) == g]
    ms = mis[mis.canon == m]
    uc = Counter(use_of(b) for b in bs)
    known = len(bs) - uc["unknown"]
    shops = uc["shop"] + uc["mixed"]
    nonres = int((ms.u != "RES").sum())
    zc = ms.zone.value_counts()
    r = {
        "group": g, "confidence": grp2conf[g], "our_streets": " + ".join(sorted({b['street'] for b in bs})),
        "mis_street": m, "mis_assessments": len(ms),
        **{f"mis_{k}": int((ms.u == k).sum()) for k in USAGE_SHORT.values()},
        "mis_nonres": nonres, "mis_plot_area_sqft": round(ms.plot_sqft.sum()),
        "mis_zone_A": int(zc.get("ZONE-A", 0)), "mis_zone_B": int(zc.get("ZONE-B", 0)), "mis_zone_D": int(zc.get("ZONE-D", 0)),
        "our_buildings": len(bs), "our_house": uc["house"], "our_shop": uc["shop"], "our_mixed": uc["mixed"],
        "our_other": uc["other"], "our_unknown": uc["unknown"], "our_signs_read": sum(sign_read(b) for b in bs),
        "our_footprint_m2": round(sum(b["footprint"]["area_m2"] for b in bs)),
    }
    r["our_shop_share_known"] = round(shops / known, 3) if known else None
    r["mis_nonres_share"] = round(nonres / len(ms), 3)
    r["gap_pp"] = round(100 * (r["our_shop_share_known"] - r["mis_nonres_share"]), 1) if known else None
    r["shops_minus_nonres_assessments"] = shops - nonres
    flags = []
    if shops > nonres: flags.append(f"more shop/mixed buildings seen ({shops}) than non-residential assessments ({nonres})")
    if r["gap_pp"] is not None and r["gap_pp"] >= 15: flags.append(f"shop share {r['gap_pp']:+.0f} pts above MIS non-res share")
    if len(bs) > len(ms): flags.append(f"more buildings seen ({len(bs)}) than assessments ({len(ms)}): MIS street probably covers less ground than ours")
    r["flags"] = "; ".join(flags)
    rows.append(r)
bdf = pd.DataFrame(rows).sort_values("gap_pp", ascending=False)
bdf.to_csv(OUT / "B1_street_comparison.csv", index=False)
print(bdf[["group", "confidence", "mis_assessments", "mis_nonres", "our_buildings", "our_shop", "our_mixed", "our_house", "our_unknown", "gap_pp", "shops_minus_nonres_assessments"]].to_string())

# ward-level context (all streets)
ctx = {"mis_assessments": len(mis), "mis_by_usage": mis.u.value_counts().to_dict(), "mis_by_zone": mis.zone.value_counts().to_dict(),
       "mis_plot_zero": int((mis.plot_sqft == 0).sum()), "mis_plot_median_sqft": float(mis.plot_sqft.median()),
       "our_buildings": len(B), "our_use": Counter(use_of(b) for b in B), "our_floor_status": Counter(floors(b)[1] for b in B),
       "our_signs_read": sum(sign_read(b) for b in B), "osm_footprints_in_ward": exp["meta"]["run"]["coverage"]["footprints"]["osm"]}
# zone x usage for whole ward
zu = pd.crosstab(mis.zone, mis.u); zu.to_csv(OUT / "B2_mis_zone_by_usage.csv")
sz = pd.crosstab(mis.canon, mis.zone); sz.to_csv(OUT / "B3_mis_street_by_zone.csv")

# ---------------------------------------------------------------- Part C: plot-area matching feasibility
random.seed(29)
all_fp = [b["footprint"]["area_m2"] for b in B]
all_fl = [floors(b)[0] for b in B]

def candidates(rec_m2, bld, tol, mode):
    out = []
    for i, (fp, fl) in enumerate(bld):
        a = fp if mode == "footprint" else (fp * fl if fl else None)
        if a and abs(a - rec_m2) <= tol * rec_m2: out.append(i)
    return out

def run(recs, bld, tol, mode):
    cnt = [candidates(r, bld, tol, mode) for r in recs]
    one = sum(len(c) == 1 for c in cnt); amb = sum(len(c) >= 2 for c in cnt); none = sum(len(c) == 0 for c in cnt)
    # 1-to-1: record has exactly one candidate and that building is the sole candidate of exactly one record
    hits = Counter(c[0] for c in cnt if len(c) == 1)
    rev = Counter(i for c in cnt for i in c)
    one2one = sum(1 for c in cnt if len(c) == 1 and rev[c[0]] == 1)
    return one, amb, none, one2one

crows = []
for g, m in grp2mis.items():
    bs = [b for b in B if str2grp.get(b["street"]) == g]
    ms = mis[(mis.canon == m)]
    recs = [a * SQFT_TO_M2 for a in ms.plot_sqft if a > 0]
    bld = [(b["footprint"]["area_m2"], floors(b)[0]) for b in bs]
    dup = ms.plot_sqft[ms.plot_sqft > 0].value_counts()
    for mode in ("footprint", "footprint_x_floors"):
        for tol in (0.10, 0.20):
            one, amb, none, o2o = run(recs, bld, tol, mode)
            # null: same number of buildings drawn at random from the whole ward (areas only), 300 draws
            null1 = []
            for _ in range(300):
                idx = random.sample(range(len(B)), len(bld))
                nb = [(all_fp[i], all_fl[i]) for i in idx]
                null1.append(run(recs, nb, tol, mode)[0])
            crows.append({"group": g, "confidence": grp2conf[g], "mode": mode, "tolerance": f"±{int(tol*100)}%",
                          "mis_records_with_area": len(recs), "mis_records_area_0": int((ms.plot_sqft == 0).sum()),
                          "buildings": len(bld), "buildings_with_floors": sum(1 for _, f in bld if f),
                          "exactly_one": one, "ambiguous_2plus": amb, "none": none, "one_to_one_pairs": o2o,
                          "exactly_one_if_buildings_random": round(sum(null1) / len(null1), 1),
                          "mis_area_values_shared_by_3plus_records": int((dup >= 3).sum()),
                          "median_mis_plot_m2": round(pd.Series(recs).median(), 1) if recs else None,
                          "median_our_footprint_m2": round(pd.Series([x for x, _ in bld]).median(), 1)})
cdf = pd.DataFrame(crows)
cdf.to_csv(OUT / "C1_area_matching_feasibility.csv", index=False)
print(cdf.to_string())

# ---------------------------------------------------------------- Part E: built-up area of flagged buildings (no rates)
erows = []
for g in grp2mis:
    bs = [b for b in B if str2grp.get(b["street"]) == g and use_of(b) in ("shop", "mixed")]
    meas = [b for b in bs if floors(b)[1] == "measured"]
    lowc = [b for b in bs if floors(b)[1] == "low_confidence"]
    nof = [b for b in bs if floors(b)[1] == "not_measured"]
    bu_meas = sum(b["footprint"]["area_m2"] * floors(b)[0] for b in meas)
    bu_low = sum(b["footprint"]["area_m2"] * floors(b)[0] for b in lowc)
    fp_nof = sum(b["footprint"]["area_m2"] for b in nof)
    erows.append({"group": g, "confidence": grp2conf[g], "shop_or_mixed_buildings": len(bs),
                  "floors_measured": len(meas), "floors_low_conf": len(lowc), "floors_unknown": len(nof),
                  "builtup_m2_measured_floors": round(bu_meas), "builtup_m2_lowconf_floors": round(bu_low),
                  "footprint_m2_floors_unknown": round(fp_nof),
                  "builtup_sqft_low": round((bu_meas + bu_low + fp_nof) / SQFT_TO_M2),
                  "note": "low = unknown-floor buildings counted as 1 floor; floors validated 61% exact / 100% within 1 (n=33)"})
edf = pd.DataFrame(erows); edf.to_csv(OUT / "E1_builtup_area_flagged_streets.csv", index=False)
print(edf.to_string())
json.dump({k: (dict(v) if isinstance(v, Counter) else v) for k, v in ctx.items()}, open(OUT / "context.json", "w"), indent=1, default=str)
print(json.dumps({k: (dict(v) if isinstance(v, Counter) else v) for k, v in ctx.items()}, default=str))
