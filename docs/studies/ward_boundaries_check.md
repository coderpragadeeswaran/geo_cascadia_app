# Ward boundaries check — Coimbatore (+ Madurai, Trichy, Tiruppur)

Study, 15 Oct 2026, branch `polish1`. Investigation only: no code, database or area data changed. Sources read:
OpenStreetMap (Overpass, live, 15 Oct 2026), Overture Maps divisions (release 2026-09-23.1, anonymous Azure read),
DataMeet `Municipal_Spatial_Data` (GitHub), data.opencity.in (CKAN API), ArcGIS Online / livingatlas.esri.in search.
Geometry measured in UTM 43N (EPSG:32643) with shapely 2.1.2. Scripts and downloads stayed in the session scratchpad.

## Verdict

**(A) Exact wards available: automatic ward / zone assignment is possible** — from **OpenCity "Coimbatore Wards Map
2024"**, not from OpenStreetMap.

- Its Ward 29 is *identical* to `data/study_area/Study_area.geojson` (IoU 1.0000, area difference 0.00 %, Hausdorff
  0.0 m, same 158 vertices, same attribute schema: `townname`, `ward_lgd_name`, `state`, `zone`). FarmwiseAI's
  boundary is almost certainly one feature of this same layer (Esri India Living Atlas, LGD-coded).
- 100 wards, all valid single polygons, 0 overlaps, 0 gaps, one outline of 258.48 km²; every ward carries its zone.
- Its North zone = exactly the Gazette list (TN Gazette Extraordinary No. 594, 14 Dec 2021, Notification III).
- Corporation outline = union of the 100 wards; zone outlines = union by the `zone` attribute.

**Caveat (licence):** OpenCity labels it "Other (Public Domain)" and names livingatlas.esri.in as the source. The
Esri India layer's own terms were not found (its ArcGIS items carry no licence text). Confirm with OpenCity / Esri India
before redistributing the file; using it internally to tag areas is lower-risk than re-publishing it.

**OpenStreetMap is not usable for wards or zones:** its 100 wards and 5 zones are the pre-2021 (2011) layout, imported
from DataMeet in Jan 2018. OSM "Ward 29" is a different place 4.25 km away (IoU 0 with our Ward 29).

## Sources — Coimbatore

| Source | What exists | Wards | Quality | Licence |
|---|---|---|---|---|
| **OpenCity** `coimbatore-wards-map` (KML, 889 KB, uploaded 25 Nov 2025, "as of 2024") | 100 wards with LGD codes + zone name; no separate corporation / zone polygons (derive by union) | 100 / 100, none missing | All valid, 0 multipart, 0 overlaps > 100 m², 0 interior gaps, single outline 258.48 km². Matches 2021 Gazette (North zone exact) and our Ward 29 exactly | "Other (Public Domain)" on OpenCity; upstream livingatlas.esri.in terms not found |
| **OpenStreetMap** | No corporation relation (no admin_level 8 in the city). 5 zone relations, admin_level 9 (East 7901555, South 7901592, West 7901728, North 7901764, Central 7901933). 100 ward relations, admin_level 10, `boundary=administrative`, tags only `name="Ward NN"` (no `ref`). Plus a stray `boundary=political` "Ward 5" (7570818) with no closed geometry | 100 / 100 names, **95 build** | **2011 layout**, not 2021. Zones: all closed and valid, tile with no gaps/overlaps, one polygon 260.22 km². Wards: 5 broken (58, 59, 62, 63, 64 — open rings after a 2023-02-24 edit); the 95 others valid, 0 overlaps, 0 interior gaps. Last edit: 95 on 2018-01-14 (v1, one importer), 4 on 2023-02-24, Ward 35 on 2024-01-27 | ODbL 1.0 |
| **DataMeet** `Coimbatore/Cbe2011Wards.geojson` (+ `CbeCensus2011Wards.geojson`, 72 census wards, "accuracy low") | 100 wards with `2011WardNumbers` and `Zone` | 100 / 100 | 2011 layout. Valid, tiles cleanly (6 slivers of ≤ 3 m²), 260.22 km². The OSM wards are a copy: 95 / 95 buildable OSM wards match it at IoU 1.000 | Folder ReadMe: CC BY-SA 2.5 India (repo default CC BY 4.0; the folder states its own) |
| **Overture divisions** (2026-09-23.1) | The OSM wards and zones re-packaged (`neighborhood` / `microhood`, record ids `r79018…`); `county` Coimbatore = district | Same as OSM (2011) | Same as OSM | ODbL 1.0 (from OSM); some features Esri Community Maps |
| Government portals | CCMC publishes the delimitation and a zone map as PDF only; no GIS download found. MIT Libraries holds a 2011 ward layer (restricted access). data.gov.in: none found | — | Not machine-usable | — |

### OSM zone membership vs the Gazette (North zone)

| | Wards |
|---|---|
| Gazette 2021 North | 1–4, 10–15, 18–21, 25–30 |
| OSM North (each ward ≥ 95 % inside one zone) | 1–4, 26–31, 38–44, 46, 47, 55 |
| In both | 9 of 20 (1–4, 26–30) |
| Gazette only | 10–15, 18–21, 25 |
| OSM only | 31, 38–44, 46, 47, 55 |

OpenCity 2024 North: 1–4, 10–15, 18–21, 25–30 — **exact match**. All five OpenCity zones have 20 wards.

## Ward 29 comparison (against `data/study_area/Study_area.geojson`, 1.1245 km²)

| Candidate | Area km² | Area diff | IoU | Max boundary distance (Hausdorff) |
|---|---|---|---|---|
| **OpenCity 2024, Ward 29** | 1.1245 | 0.00 % | **1.0000** | **0.0 m** (symmetric difference 0 m²) |
| OSM Ward 29 (rel 7901807, 2011 layout) | 1.7440 | +55.1 % | 0.000 | 4,377 m (centroids 4,250 m apart) |
| Best OSM match: OSM "Ward 46" | — | — | 0.396 | — (covers 66.7 % of our ward; Ward 47 23.8 %, 48 6.8 %) |

## Corporation outline

| Outline | Area km² | Note |
|---|---|---|
| OpenCity 2024 (union of 100 wards) | 258.48 | one polygon, no holes |
| OSM zones union = DataMeet 2011 union | 260.22 | one polygon, no holes; IoU 0.909 with the 2024 outline, vertex Hausdorff ≈ 2.0 km — the limits moved with the 2021 delimitation, so do not mix the two |

## Madurai, Trichy, Tiruppur (OpenStreetMap; OpenCity checked in passing)

| City | OSM corporation boundary | OSM ward relations | Other |
|---|---|---|---|
| **Trichy** | "Trichy Corporation Limits", rel 1553009, admin_level 8, closed + valid, 153.19 km², last edit 2023-09-05; 5 zones (admin 9, all valid, tile to the same 153.19 km²) | **65**, admin_level 10, all valid (Trichy has 65 wards), created 4–5 Sep 2023. Not checked against an official list | Overture repeats them. No OpenCity ward map |
| **Madurai** | rel 11268397, admin_level 8, `official_name` "Madurai Managaratchi", closed + valid, **206.97 km²**, last edit 2022-06-21 | **0** | OpenCity "Madurai Wards Map 2024": 100 valid wards, 143.82 km²; IoU with the OSM outline only 0.631 → the OSM outline is not the corporation limit |
| **Tiruppur** | **none** (no admin_level 8–10 relation in the city box; only district / taluk at level 5–6) | **0** | Nothing on OpenCity or Overture |

## What this means (no change made)

- Coimbatore: tagging an analysed area with ward + zone automatically (point- or polygon-in-ward against the OpenCity
  layer) would replace the hand-kept `data/org/zones.json` entries and the "Unassigned" zone. Licence confirmation first.
- Trichy: the OSM corporation + zones + 65 wards could serve the same purpose (ODbL; ward numbering not verified).
- Madurai: wards from OpenCity (same licence question); do not use the OSM outline as the limit.
- Tiruppur: no open ward or corporation boundary found.

## Sources

- OpenStreetMap via Overpass API (overpass-api.de), queried 15 Oct 2026 — © OpenStreetMap contributors, ODbL.
- Overture Maps Foundation, divisions theme, release 2026-09-23.1 (`division_area`).
- DataMeet, Municipal_Spatial_Data/Coimbatore (last commit 2017-03-30): https://github.com/datameet/Municipal_Spatial_Data/tree/master/Coimbatore
- OpenCity, Coimbatore Wards Map: https://data.opencity.in/dataset/coimbatore-wards-map ; Madurai Wards Map: https://data.opencity.in/dataset/madurai-wards-map
- MIT Geodata, IN_COIMBATORE_F7WARD_2011 (restricted): https://geodata.libraries.mit.edu/record/gismit:IN_COIMBATORE_F7WARD_2011
- Official ward list: TN Gazette Extraordinary No. 594, 14 Dec 2021, Notification III (as given in the brief).
