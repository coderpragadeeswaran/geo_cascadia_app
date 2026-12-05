"""Round 2: street_names.csv (decisions with evidence) + re-run of the street-level comparison."""
import json, sys
from collections import Counter
from pathlib import Path
import pandas as pd

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(r"C:/full project/mis_analysis"); OUT = ROOT / "out"; CACHE = ROOT / "cache"
P2 = Path(r"C:/full project/projects - Copy/geo-cascadia-app/data/areas/ward29")
B = json.load(open(P2 / "export.json", encoding="utf-8"))["buildings"]
ev = {r["street_id"]: r for r in json.load(open(CACHE / "round2_evidence.json", encoding="utf-8"))}
near = json.load(open(CACHE / "round2_places_nearest.json", encoding="utf-8"))

# ---- decisions. Independent sources: Google (route + area names, incl. the pipeline label) | OCR signs on our
# buildings | OSM | Overture (Meta/Microsoft/Foursquare addresses, only points whose nearest road is this street).
# CONFIRMED = >= 2 independent sources name the same MIS street and no source names a different MIS street for it.
D = {
 "osm way 592678586": ("SRI GANAPATHY GARDENS", "CONFIRMED",
   "Google: route 'Sri Ganapathy Gardens 3rd Street' at 50%, area 'Ganapathy Gardens' at all 3 points; OCR: 'GANAPATHY GARDENS' on 5 boards; "
   "Overture: '153, Sri Ganapathy Gardens 1st St', '... Ganapathy Gardens'. Caveat: Google 25% = 'Sri Ganapathy Gardens 1st Street', 75% = 'Atthanoor Amman Kovil Street' -> "
   "a few units may be filed under ATHANUR AMMAN KOVIL STREET / MARIYAMMAN KOVIL STREET"),
 "osm way 29810143": ("(lead: none)", "NEEDS CHECK",
   "Google route changes along it: Atthanoor Amman Kovil Street (25%), Sri Ganapathy Gardens 3rd Street (50%), Avaram Palayam Road (75%); "
   "Overture: 'Coral Ennar Apartment, Avarampalayam Road'; OCR: nothing usable. Candidates: ATHANUR AMMAN KOVIL STREET, SRI GANAPATHY GARDENS, P.N.P ROAD"),
 "osm way 206801340": ("(lead: GANDHI NAGAR)", "NEEDS CHECK",
   "Area 'Gandhi Nagar' from Google (3/3) and Overture ('14, 15, Gandhi Nagar'), but street-level names conflict: Google route 'Teachers Colony' x2 / 'Chinnasamy Nagar'; "
   "OCR board 'MEENATCHI NAGAR' x2; Overture '33, Kattabomman St' (3 m). All five are separate MIS names"),
 "osm way 907980850": ("(lead: KORATHA THOTTAM)", "NEEDS CHECK",
   "Google route 'Korathottam Road' (2/3), areas VNS Nagar / Kumaran Nagar; Overture 'Venkatachalapathy Nagar Koorai Thootam' (spelling differs); "
   "pipeline cross-street rule puts Korathottam Road at its end. Candidates: KORATHA THOTTAM, VENKATACHALAPATHI NAGAR, V N S NAGAR"),
 "osm way 134792895": ("(lead: GANAPATHY PUDUR NUMBER 8)", "NEEDS CHECK",
   "Only Google: '8th Street' (25%, 50%), 'Ganapathy Pudur 8th Street' (75%). The Foursquare '8th Street' address is nearer a neighbouring road. "
   "MIS spells it 'GANAPATHYPUDUR NUMBER 8'"),
 "osm way 134792909": ("(lead: GANAPATHY PUDUR STREET 4)", "NEEDS CHECK",
   "Google: '4th Street' (25%, 50%), 'Vinobaji Street' (75%), areas Tatabad / Lakshmipuram; 3 Overture + 1 OSM addresses say 'Ganapathy Pudhur 3rd Street' "
   "but lie nearer the parallel road (way 134792945), which is therefore probably 3rd Street; only Google speaks for this road"),
 "osm way 66068589": ("(lead: GANDHI NAGAR)", "NEEDS CHECK",
   "Google: '2nd Cross Road' / 'Teachers Colony' / 'Gandhi Nagar Main Road', area Gandhi Nagar / Teachers Nagar; Overture 'Mariammankoil Street' (0 m). "
   "Candidates: GANDHI NAGAR, TEACHERS COLONY, MARIYAMMAN KOVIL STREET"),
}
rows = []
for sid, r in ev.items():
    mis, status, why = D[sid]
    rows.append({"street_id": sid, "pipeline_label": r["pipeline_label"], "length_m": r["length_m"], "buildings": r["buildings"],
                 "ev_ocr_signs": r["ocr_signs"], "ev_osm": "; ".join(x for x in (r["osm_crossing_named_roads"] and "crosses: " + r["osm_crossing_named_roads"], r["osm_features_60m"]) if x),
                 "ev_overture_nearest_road": " | ".join(near.get(sid, [])), "ev_google_revgeo": r["google_revgeo"],
                 "ev_pipeline_cross_street_rule": r["cross_street_rule"],
                 "chosen_mis_name": mis, "status": status, "reasoning": why, "map_link": r["map_link"]})
# the OSM-named road that round 1 could not match
rows.append({"street_id": "osm way 1247742551", "pipeline_label": "Ganapathy - Avarampalayam Road (OSM name)", "length_m": 322, "buildings": 29,
             "ev_ocr_signs": "", "ev_osm": "name 'Ganapathy - Avarampalayam Road', ref MDR987",
             "ev_overture_nearest_road": "meta: '1, PN Palayam Rd, opp. post office'; 'Pn Palayam Road'; 'P.N.Palayam'; '679-A, LMW pirivu ... P.N palayam'; 4x '... Avarampalayam Road'",
             "ev_google_revgeo": "25%: route=PN Palayam Road | 50%: route=PN Palayam Road | 75%: route=Sathy Road (junction end)",
             "ev_pipeline_cross_street_rule": "", "chosen_mis_name": "P N P ROAD", "status": "CONFIRMED",
             "reasoning": "Google (2/3 points) and Overture (4 addresses on this road) both say 'PN Palayam Road'; MIS 'P.N.P ROAD' read as P.N. Palayam Road; "
                          "MIS gives it ZONE-A like Sathy Road, fitting a main road (OSM: secondary, MDR987)",
             "map_link": "https://www.google.com/maps/@11.032476,76.979074,18z"})
names = pd.DataFrame(rows); names.to_csv(OUT / "street_names.csv", index=False)
print(names[["street_id", "pipeline_label", "chosen_mis_name", "status"]].to_string())

# ---- re-run comparison
mis = pd.read_excel(ROOT / "input/MIS_Data.xlsx"); mis.columns = [" ".join(str(c).split()) for c in mis.columns]
clean = pd.read_csv(OUT / "A1_mis_street_cleaning.csv")[["street_raw", "canon"]]
mis = mis.rename(columns={"Street Name": "street_raw", "Plot Area": "plot_sqft", "Usage Name": "usage", "Build Location Name": "zone"})[["street_raw", "plot_sqft", "usage", "zone"]]
mis = mis.merge(clean, on="street_raw", how="left"); assert mis.canon.notna().all()
mis["res"] = mis.usage.eq("RESIDENTIAL")

GROUPS = [  # (group, our streets, MIS name, status)
    ("Sathy Road", ["Sathy Main Road", "Sakthi Main Road"], "SATHY ROAD", "High (round 1)"),
    ("P.N.P Road", ["Ganapathy - Avarampalayam Road"], "P N P ROAD", "CONFIRMED (round 2)"),
    ("Sri Ganapathy Gardens", ["Sri Ganapathy Gardens 3rd Street (approx.)"], "SRI GANAPATHY GARDENS", "CONFIRMED (round 2)"),
    ("lead: Gandhi Nagar", ["2nd Street, Gandhi Nagar", "2nd Cross Road, Gandhi Nagar (approx.)"], "GANDHI NAGAR", "NEEDS CHECK"),
    ("lead: Koratha Thottam", ["Korathottam Road"], "KORATHA THOTTAM", "NEEDS CHECK"),
    ("lead: Ganapathy Pudur No. 8", ["8th Street, Ganapathy"], "GANAPATHY PUDUR STREET 8", "NEEDS CHECK"),
    ("lead: Ganapathy Pudur St 4", ["4th Street, Tatabad / Vinobaji Street"], "GANAPATHY PUDUR STREET 4", "NEEDS CHECK"),
]
def use(b):
    v = b["attributes"]["use"]["value"]
    return {"residential": "house", "commercial": "shop", "mixed": "mixed", None: "unknown"}.get(v, "other")
out = []
for g, ours, m, status in GROUPS:
    bs = [b for b in B if b["street"] in ours]; ms = mis[mis.canon == m]
    assert len(bs) and len(ms), (g, len(bs), len(ms))
    u = Counter(use(b) for b in bs); known = len(bs) - u["unknown"]; shops = u["shop"] + u["mixed"]
    nonres = int((~ms.res).sum()); com = int((ms.usage == "COMMERCIAL").sum())
    z = ms.zone.value_counts()
    r = {"rank_group": g, "status": status, "mis_street": m, "mis_assessments": len(ms), "mis_res": int(ms.res.sum()),
         "mis_commercial": com, "mis_industrial": int((ms.usage == "INDUSTRIAL").sum()), "mis_other_nonres": nonres - com - int((ms.usage == "INDUSTRIAL").sum()),
         "mis_plot_area_sqft": round(ms.plot_sqft.sum()), "mis_zone": ", ".join(f"{k}:{v}" for k, v in z.items()),
         "our_buildings": len(bs), "our_shop": u["shop"], "our_mixed": u["mixed"], "our_house": u["house"], "our_other": u["other"],
         "our_unknown": u["unknown"], "our_signs_read": sum(b["attributes"]["name"]["value"] is not None for b in bs),
         "our_shop_share_known": round(shops / known, 3), "mis_nonres_share": round(nonres / len(ms), 3)}
    r["gap_pts"] = round(100 * (r["our_shop_share_known"] - r["mis_nonres_share"]), 1)
    r["shops_minus_nonres"] = shops - nonres
    solid = not status.startswith("NEEDS")
    if solid:
        f = []
        if shops > nonres: f.append(f"GAP: {shops} shop/mixed buildings seen vs {nonres} non-residential assessments")
        else: f.append(f"consistent in counts ({shops} shops seen <= {nonres} non-res assessments)")
        if r["gap_pts"] >= 15: f.append(f"share +{r['gap_pts']:.0f} pts (front-row sampling: we see frontage, MIS lists every unit)")
        r["flag"] = "; ".join(f)
    else:
        r["flag"] = "not flagged (name NEEDS CHECK)"
    out.append(r)
cmp_ = pd.DataFrame(out).sort_values("gap_pts", ascending=False)
cmp_.to_csv(OUT / "B4_street_comparison_round2.csv", index=False)
print(cmp_.drop(columns=["mis_street"]).to_string())
print("sum MIS assessments on confirmed/high:", cmp_[~cmp_.status.str.startswith("NEEDS")].mis_assessments.sum())
