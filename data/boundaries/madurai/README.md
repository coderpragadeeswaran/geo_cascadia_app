# Madurai — ward boundaries

- **Source:** OpenCity, dataset "Madurai Wards Map" — Wards map of Madurai Municipal Corporation
- **URL:** https://data.opencity.in/dataset/madurai-wards-map (file: https://data.opencity.in/dataset/cc31c08b-1463-43e9-b613-1863e6b3eac1/resource/dbfa5196-71ad-4858-ac88-d874c975da85/download/49412899-c569-474a-9868-c3d4c7d46655.kml)
- **Date:** resource uploaded 2025-11-25, dataset modified 2025-11-27; "Wards map of Madurai as of 2024 with 100 wards."; fetched 2026-10-15
- **Licence:** Public Domain per OpenCity, source Esri India Living Atlas; licence to be confirmed. OpenCity lists "Other (Public Domain)" and names livingatlas.esri.in as the source.
- **File:** `madurai_wards_map_2024.kml` (as downloaded)

## Ward -> zone list

TN Gazette Extraordinary No. 594 (14 Dec 2021), notification II(2)/MAWS/871(e-2)/2021 (`../gazette/tn_gazette_ex_594_2021.json`): 100 wards in 5 zones (East 21, North 21, Central 19, South 18, West 21).

## Checks (tools/import_boundaries.py)

| Check | Result | Detail |
|---|---|---|
| wards | pass | 100 wards, numbered 1–100 as in the Gazette |
| shapes | pass | every ward is a valid polygon |
| repairs | pass | 1 tiny overlap fixed (141 m²): each sliver stays with the ward that shares the longer border with it (tie: the lower number); larger ones are not touched |
| overlaps | pass | no two wards overlap by more than 100 m² |
| gaps | pass | the wards cover the corporation in one piece with no gap over 100 m² |
| zones | pass | every ward's zone equals the Gazette's list |

**Used:** every check passed, so the wards, their zones and the corporation outline (the union of the wards) are loaded.
