# Coimbatore — ward boundaries

- **Source:** OpenCity, dataset "Coimbatore Wards Map" — Wards map of Coimbatore Municipal Corporation
- **URL:** https://data.opencity.in/dataset/coimbatore-wards-map (file: https://data.opencity.in/dataset/bcedc1ea-ba01-468d-83c2-6aa5afe74db0/resource/3a068058-d69d-4621-8f2a-e3dcfa7224be/download/3111f6d4-f8db-44c2-a608-61c975e9b744.kml)
- **Date:** resource uploaded 2025-11-25, dataset modified 2025-11-27; "Wards map of Coimbatore as of 2024 with 100 wards."; fetched 2026-10-15
- **Licence:** Public Domain per OpenCity, source Esri India Living Atlas; licence to be confirmed. OpenCity lists "Other (Public Domain)" and names livingatlas.esri.in as the source.
- **File:** `coimbatore_wards_map_2024.kml` (as downloaded)

## Ward -> zone list

TN Gazette Extraordinary No. 594 (14 Dec 2021), notification II(2)/MAWS/871(e-3)/2021 (`../gazette/tn_gazette_ex_594_2021.json`): 100 wards in 5 zones (North 20, East 20, South 20, West 20, Central 20).

## Checks (tools/import_boundaries.py)

| Check | Result | Detail |
|---|---|---|
| wards | pass | 100 wards, numbered 1–100 as in the Gazette |
| shapes | pass | every ward is a valid polygon |
| overlaps | pass | no two wards overlap by more than 100 m² |
| gaps | pass | the wards cover the corporation in one piece with no gap over 100 m² |
| zones | pass | every ward's zone equals the Gazette's list |

**Used:** every check passed, so the wards, their zones and the corporation outline (the union of the wards) are loaded.
