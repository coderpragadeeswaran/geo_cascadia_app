# City / zone / ward boundaries (geo-admin)

One folder per city, each with a README.md (source, URL, date, licence) and validation.json (the checks of
`tools/import_boundaries.py`). Sources were chosen by `docs/studies/ward_boundaries_check.md`.

| City | Wards from | Checks | Used |
|---|---|---|---|
| Coimbatore | OpenCity "Coimbatore Wards Map 2024" | all pass | yes: 100 wards, 5 zones, outline = union of the wards |
| Madurai | OpenCity "Madurai Wards Map 2024" | wards 14 and 33 overlap by 141 m² | no: zones from the Gazette, manual; approximate outline |
| Tiruchirappalli | OpenStreetMap (relation 1553009, 5 zones, 65 wards) | pass; warning: the wards form 2 pieces (a 2.8 km² strip, the river channel, is in no ward) | yes |
| Tiruppur | none found | — | no: zones from the Gazette, manual; approximate outline |

`gazette/`: the ward -> zone lists of all 17 corporations in TN Gazette Extraordinary No. 594 (14 Dec 2021).
OpenStreetMap's Coimbatore wards are not used: they are the 2011 layout (the study).

Commands: `tools/parse_gazette_594.py` · `tools/import_boundaries.py [--refresh] [--load]` · `tools/place_findings.py`.
