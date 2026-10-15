# Trichy — ward boundaries

- **Source:** OpenStreetMap: the corporation relation 1553009 ("Trichy Corporation Limits"), its zone (admin_level 9) and ward (admin_level 10) relations, via the Overpass API
- **URL:** https://www.openstreetmap.org/relation/1553009
- **Date:** fetched 2026-10-15; latest ward edit 2023-09-05
- **Licence:** © OpenStreetMap contributors, ODbL 1.0
- **File:** `osm_trichy_boundaries.json` (the Overpass answer)

## Ward -> zone list

TN Gazette Extraordinary No. 594 (14 Dec 2021), notification II(2)/MAWS/871(e-4)/2021 (`../gazette/tn_gazette_ex_594_2021.json`): 65 wards in 5 zones (Zone I 13, Zone II 13, Zone III 13, Zone IV 13, Zone V 13).

## Checks (tools/import_boundaries.py)

| Check | Result | Detail |
|---|---|---|
| wards | pass | 65 wards, numbered 1–65 as in the Gazette |
| shapes | pass | every ward is a valid polygon |
| overlaps | pass | no two wards overlap by more than 100 m² |
| gaps | warning | the wards form 2 separate pieces |
| zones | pass | every ward lies in the zone the Gazette lists (5 zones) |

**Used:** every check passed, so the wards, their zones and the corporation outline (the union of the wards) are loaded. Warning: the wards form 2 separate pieces: a finding there is placed as "outside every ward" and handled by hand.
