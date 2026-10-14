# GEO-CASCADIA explainer · 08 — Updates after the 11 Oct review, test copy

**What's in this file**
- The running log of changes made after the 11 Oct review, in the test copy of the project, newest at the bottom. It
  continues [07 Updates, part 2](07_updates_2.md), which is now closed (D59–D66).
- Each entry has a date, its decision number (D…), and the same parts: what it does, why, how it works, the files
  changed, the key numbers, and the limits.

---

## 14 Oct 2026 · D68 — One "fresh run" rule; Overture Maps: building coverage and Overture Places as a real business reference

Done in a test copy of the project (new Supabase project; every database write checked against its project ref
first), branch `overture`. D67 (the sign → building study) is on branch `sign-link-v2` and is not applied.

### What
1. **Fresh vs resumed run, one rule.** The database said "fresh run" only for an area with a job id; offline mode only
   with `live_run.json`. An area loaded from files (Ward 29's D64 re-run, the streets analysed from the app) showed
   "resumed run, not representative" from the database and not offline. Now both use `freshrun.is_fresh_run`: a job id
   OR the worker's run record (`live_run.json` / `worker_run.json`). Stored per area as `areas.fresh_run`.
2. **Overture Maps data** (release 2026-09-23.1) for every analysed area: buildings and places in the area's box + 300 m.
3. **Building coverage** on every area: "We checked X of about Y buildings along these streets (Overture estimate)"
   (first version; since the fix below: "… buildings visible from these streets"),
   with the missed ones by reason and a map layer.
4. **Overture Places** as a real (not synthetic) business reference, because the gate passed (158 relevant places in
   Ward 29, rule ≥ about 40).

### Why
- The two stores disagreeing made Ward 29's Time and cost panel claim a resumed run in the database version.
- "373 buildings checked" said nothing about how many buildings stand along those streets. Overture merges
  OpenStreetMap, Microsoft and Google Open Buildings outlines, so it can say roughly how many the analysis did not reach,
  and why.
- Our only business reference was the synthetic register and OpenStreetMap (14 shop points in Ward 29). Overture
  Places (Meta, Microsoft, Foursquare and others) lists far more, so it is a better real cross-check.

### How it works
- **Step 1.** `backend/app/freshrun.py`; migration 011 adds `areas.fresh_run` (true where a job made the area); the
  loader sets it on every load; `tools/fresh_run_flag.py` sets it for areas already loaded (that column only; a second
  run changes nothing). `DbStore` reads `fresh_run`; `JsonStore` calls the same function. Deleting an area still
  requires a job id (unchanged: that decides what may be deleted, not whether a run is fresh).
- **Download** (`tools/import_overture.py`, needs `duckdb==1.4.1`): the release STAC marks latest; Overture's STAC
  catalogue gives every parquet file's bounding box, so only the files overlapping each city are read (buildings 1–2
  files, places 1 file per city), over HTTPS from the public Azure container — no AWS, no key. One query per city, split
  per area: `data/overture/<slug>/buildings.parquet`, `places.parquet`, `overture.json` (release, box, rows, licences).
  First attempt (one query over the whole theme) read the bbox column of all 512 building files at 1.7 MB/s and was
  stopped after 30 min; the STAC selection took 3 min for all areas. `--load` fills `overture_buildings` /
  `overture_places` / `overture_releases` (migration 012: outline + main source per building; name, categories,
  confidence, point per place).
- **Rules** (`docs/OVERTURE_RULES.md`, written before any result): Y = Overture outlines ≤ 40 m from an analysed
  street line; analysed = overlaps one of ours by ≥ 50 % of the smaller outline (or contains its point); missed reasons:
  Overture only (no OSM / Microsoft outline in the app's local copy overlaps it) · in OSM / Microsoft but no planned
  photo faced it · other. Places: relevant (a business with a sign, judged on Overture's most specific category) within
  30 m; our businesses = names read clearly + businesses with no analysed building (Tamil skipped); names normalised
  (case, punctuation, shop / stores / & co …); same business = ratio ≥ 0.80 or containment (≥ 5 letters) within 40 m;
  near = 15 m, location only; one to one, best first. Amendment 1 (after the gate's category counts, before any
  matching): two businesses wrongly excluded by word match (hardware_home_and_garden_store, specialty_school).
- **Results** (`tools/overture_compare.py --places`) → `data/areas/<slug>/overture.json`; the API (`app/overture.py`)
  reads only that file: `GET /areas/{slug}/overture`, `/overture/missed` (GeoJSON), `overture_coverage` in
  `GET /areas/{slug}`, `overture` in the Hood answer, `overture_place` in the building answer, the question
  (`views.overture_answer`, intent `overture_businesses`, three directions).
- **Display.** Explore: "of about 1,161 along these streets (Overture)" under Buildings checked; What stands out: the
  coverage sentence first (click = the layer on); Under the Hood › Coverage: sentence, bar, reasons, distances, release
  and attribution; "Businesses vs Overture Places" on Under the Hood and "Overture Places cross-check" on Trust; drawer
  row "Overture"; Layers › "Buildings not analysed (Overture)" (off by default; dashed outlines, red = no OSM / Microsoft
  outline) with two Key rows; the question chips "Businesses vs Overture Places"; map footer and PDF / Excel / GIS
  "© Overture Maps Foundation"; Excel About block; PDF line under the number cards; column "In Overture Places" in the
  buildings table (Excel, GIS field `in_overtur`, PDF).

### Key numbers (first version, before the fix below)
| area | X analysed | Y Overture ≤ 40 m | missed | Overture only | in OSM/MS, not faced | missed ≤ 10 m from street |
|---|---|---|---|---|---|---|
| Ward 29 | 373 | 1,161 | 790 | 110 | 680 | 138 |
| Bharathidasan Salai, Trichy | 66 | 141 | 76 | 41 | 35 | 10 |
| Sanganur Road | 52 | 142 | 90 | 4 | 86 | 6 |
| Rathinapuri (Sanganoor) Main Road | 51 | 128 | 78 | 14 | 64 | 6 |
| Vadakku Masi Veethi | 49 | 124 | 74 | 40 | 34 | 17 |
| 3rd Street, Sridevi Nagar | 25 | 76 | 51 | 3 | 48 | 11 |
| Unnamed road (Bharathiar Road) | 10 | 32 | 22 | 10 | 12 | 1 |
| Kattabomman Street Extention | 8 | 40 | 32 | 6 | 26 | 5 |
| Unnamed road near 5th Street | 5 | 32 | 27 | 1 | 26 | 6 |
| Uthukuli Road, Tiruppur | 1 | 108 | 107 | 107 | 0 | 23 |

"Other" is 0 everywhere: every outline the photo plan faced became a building in the export. Ward 29's 790 missed: 138
within 10 m of the street, 192 at 10–20 m, 460 at 20–40 m (mostly behind the front row).

Places (our names / Overture / same / near / ours only / Overture only): Ward 29 110 / 158 / 5 / 50 / 55 / 103; Trichy
53 / 137 / 5 / 24 / 24 / 108; Vadakku Masi Veethi 29 / 32 / 2 / 15 / 12 / 15; Tiruppur 14 / 19 / 1 / 2 / 11 / 16;
Sanganur Road 28 / 14 / 1 / 10 / 17 / 3; Rathinapuri 26 / 7 / 1 / 5 / 20 / 1; the four small streets 0–2 each. 15 "same
business" pairs in all; the owner was given all 15 plus the 10 closest "near" pairs to check by eye.

Overture rows (box + 300 m): Ward 29 8,288 buildings / 730 places; Trichy 3,669 / 924; Tiruppur 2,537 / 468; Vadakku Masi
Veethi 1,567 / 898; the six other streets 799–2,776 / 29–119. Files 3.2 MB. Database 270.0 → 280.7 MB (limit 325).

### Limits
- Y is an estimate: Overture merges machine-detected outlines (Ward 29: 129 of 1,161 from Google Open Buildings) that can
  split or join real buildings (Vadakku Masi Veethi: 50 Overture outlines overlap 49 of ours), and it counts every outline
  within 40 m, including those behind the front row that no street photo could show.
- (Fixed below, change 2.) The name rule's containment clause accepted generic words: "traders" ⊂ "Adithya Traders", "studio" ⊂ "Mask Tattoo
  Studio", "moto service" ⊂ "… Moto Services …". Not changed after seeing results; a stricter rule (containment only for
  a word that is not a business word) is the owner's call.
- Overture's categories are imperfect (green trends, a salon, is "education"); a place with no category (9 in Ward 29)
  is not counted.
- The map layer could not be screenshotted: this round allowed no Google call, so the Google base map (which carries
  the deck.gl layers) was blocked; its data was checked through the API (790 outlines in Ward 29, each with a reason).
- Overture Places is open data, not an official register; no answer changes our results.

### Checks (14 Oct, test copy)
- Backend: `test_d68.py` (12 new: the rule, the cost panel, coverage, layer, places, drawer, question, report),
  `test_offline.py` (`test_same_answers_from_db_and_json` now over all 11 area folders: pass; widened, intended),
  `test_report.py`, `test_extras.py`, `test_spec_queries.py`, `test_query_ux.py`: all pass.
- `npm run typecheck` and `build`: pass.
- `tools/regression.py --only ABD` (C, the Analyse estimate, asks Google's Street View search, which this round did not
  allow): ALL PASSED, 70 checks, with three new questions (55 / 103 / 5). No existing expected answer changed.
- Live API calls and screenshots (`web/scripts/overture-shots.ts`, 1366 × 768, Night and Daylight, every Google host
  blocked in the browser: 57 requests blocked over the runs, none sent) → `docs/screenshots/overture/`: Time and cost (9.8 min, no
  badge), Explore, What stands out, Under the Hood › Coverage, Businesses vs Overture Places, Trust, the question and the
  drawer line.

### Files changed
- Backend: new `app/freshrun.py`, `app/overture.py`, migrations `011_fresh_run.sql`, `012_overture.sql`; `loader.py`,
  `store.py`, `main.py`, `views.py`, `report.py`, `gisexport.py`; tests: new `test_d68.py`, `test_offline.py` (all areas).
- Tools: new `import_overture.py`, `overture_compare.py`, `fresh_run_flag.py`; `regression.py` (three questions).
- Web: new `components/OverturePanels.tsx`, `scripts/overture-shots.ts`; `api/queries.ts`, `api/types.ts`, `api/p5.ts`,
  `components/EvidenceDrawer.tsx`, `Explore.tsx`, `Key.tsx`, `KpiRibbon.tsx`, `LayerPanel.tsx`, `Panel.tsx`,
  `QueryPanel.tsx`, `lib/derive.ts`, `labels.ts`, `sentences.ts`, `map/MapView.tsx`, `layers.ts`, `pages/Hood.tsx`,
  `Trust.tsx`, `store/ui.ts`.
- Data: `data/overture/<slug>/` (10 areas), `data/areas/<slug>/overture.json`; docs `OVERTURE_RULES.md`, DECISIONS D68.

### Fix (14 Oct, after the first results): five changes
The numbers above are the first version. These five changes followed the owner's review of them.

1. **Coverage counts the buildings visible from the street.** The first Y counted every Overture outline within 40 m,
   including the rows behind the front row (Ward 29: 460 of the 790 missed were 20–40 m away), which no street camera can
   see. New Y: every **3 m** along each analysed street line, a ray goes out to each side, perpendicular and at **±35°**
   (the camera plan's `oblique_deg`), up to **40 m** (`ray_max_range_m`). A building counts when it is the **first
   outline** a ray hits, and every Overture outline in the downloaded box blocks. The rule is the same for every area,
   with no per-area tuning. X is now the visible Overture buildings that overlap one of ours, so X + missed = Y. The
   card reads "We checked X of about Y buildings visible from these streets (Overture estimate)". The old figure is kept
   as a smaller line: "N buildings within 40 m, including those behind the front row". The "missed" split (Overture only
   / in OSM or Microsoft but no photo faced it / other) is now for the visible set. The map layer "Buildings not analysed
   (Overture)" shows only the visible missed ones. A second layer, "Behind the front row (Overture)", off by default,
   shows the rest as faint outlines.
2. **Name matching blocks generic containment. This rule was changed AFTER seeing the first results.** When the owner
   checked the 15 "same business" pairs by eye, three were matched only because a generic word sat inside a longer name:
   #1 "traders" ⊂ "Adithya Traders" (Rathinapuri), #13 "studio" ⊂ "Mask Tattoo Studio" (Ward 29) and #3 "moto service"
   ⊂ "TotalEnergies Hi-Perf Moto Services - Jothi Motors" (Tiruppur). Containment now counts only when the shorter name
   has at least one word that is not on the generic list. The list is in `data/overture/config.json`: trader(s),
   studio(s), shop(s), store(s), enterprise(s), service(s), centre / center, agency / agencies, works, mart, hotel(s),
   bakery / bakers, motor(s), moto, auto, co / company, sales, stall and similar shop-type words. One rule everywhere.
   The 0.80 name-ratio rule is unchanged.
3. **The drawer shows the same business only.** "Near each other, different name" was removed from the building
   drawer, the Excel / GIS / PDF column (those buildings now read "Not in Overture Places") and the Hood panel's pair
   list. It stays only as a count on Under the Hood and Trust, worded "An Overture place at this building with a
   different name (often another shop in the same building)".
4. **Recall check (a reframe, no new data).** Under the Hood › Signs read now says "Businesses listed in Overture along
   these streets that our camera did not name: N". N is every relevant Overture place in scope that is not a "same
   business" match. It is split by where Overture's point lies: inside a building we analysed, but its sign wasn't read
   (our outline, or an Overture outline matched to one) / inside a building outline we didn't analyse (any Overture
   outline) / not inside any building outline. The panel says that Overture is open data, not an official register, and
   that this is a rough check, not a measured miss rate.
5. **Tools dependency.** `tools/requirements-overture.txt` (`duckdb==1.4.1`; shapely and numpy are already in the
   backend's requirements), and one paragraph in the README's map-data section.

### Key numbers after the fix
Coverage (Y within 40 m → Y visible from the street; X = visible ones we analysed; the missed split is for the visible set):

| area | Y ≤ 40 m (first) | Y visible | X | missed | Overture only | in OSM/MS, not faced | other | behind the front row |
|---|---|---|---|---|---|---|---|---|
| Ward 29 | 1,161 | 770 | 360 | 410 | 79 | 331 | 0 | 380 |
| Bharathidasan Salai, Trichy | 141 | 121 | 65 | 56 | 37 | 19 | 0 | 20 |
| Sanganur Road | 142 | 81 | 52 | 29 | 2 | 27 | 0 | 61 |
| Rathinapuri (Sanganoor) Main Road | 128 | 69 | 47 | 22 | 6 | 16 | 0 | 56 |
| Vadakku Masi Veethi | 124 | 85 | 40 | 45 | 26 | 19 | 0 | 29 |
| 3rd Street, Sridevi Nagar | 76 | 37 | 24 | 13 | 2 | 11 | 0 | 38 |
| Unnamed road (Bharathiar Road) | 32 | 15 | 8 | 7 | 5 | 2 | 0 | 15 |
| Kattabomman Street Extention | 40 | 24 | 8 | 16 | 3 | 13 | 0 | 16 |
| Unnamed road near 5th Street | 32 | 12 | 4 | 8 | 0 | 8 | 0 | 19 |
| Uthukuli Road, Tiruppur | 108 | 80 | 1 | 79 | 79 | 0 | 0 | 28 |

Ward 29's 410 visible missed buildings by distance from the street: 134 within 10 m, 133 at 10–20 m, 143 at 20–40 m.
Those at 20–40 m are visible across open plots or gaps. X counts Overture outlines, so it differs from our own count
(Ward 29: 373 buildings analysed, 360 visible Overture outlines overlap one of them).

Same business before → after the generic block: Ward 29 5 → 4, Trichy 5 → 5, Vadakku Masi Veethi 2 → 2, Sanganur Road
1 → 1, Rathinapuri 1 → 0, Tiruppur 1 → 0, the four small streets 0 → 0; 15 → 12 in all. Exactly the three pairs above
dropped out. "Studio" and "moto service" became "a place at this building with a different name" (Ward 29 50 → 51,
Tiruppur 2 → 3). "Traders" became "ours only" / "Overture only", because its Overture place is 12.3 m away and the near
step pairs each place once. No new pair appeared. The question "Businesses also in Overture" now answers 4 (was 5);
"not in Overture" 55 and "not seen by the camera" 103 are unchanged.

Recall check (Overture businesses along these streets that our camera did not name: inside an analysed building whose
sign wasn't read / inside an outline we didn't analyse / no outline): Ward 29 **154** (26 / 36 / 92); Trichy 132 (50 / 5 /
77); Vadakku Masi Veethi 30 (8 / 3 / 19); Tiruppur 19 (0 / 9 / 10); Sanganur Road 13 (4 / 1 / 8); Rathinapuri 7 (3 / 0 /
4); 3rd Street, Sridevi Nagar 2 (1 / 1 / 0); the other three streets 0.

### Limits of the fix
- Visible from the street is still an estimate. The rays use Overture's outlines, not real walls, so a gap between two
  outlines lets a ray through to a building behind, and a split outline can hide its neighbour. Trees, walls and parked
  vehicles do not block. A ray that starts inside an outline (a street line drawn through a building) stops there.
- The generic list was written after the first results and fitted to the three bad pairs plus common shop-type words.
  It may block a real match whose shorter name is only generic words (none in this data: no pair dropped other than the
  three).
- Recall: many Overture points sit on the road or the pavement rather than inside an outline (Ward 29: 92 of 154), so
  "no outline" is often a placement issue, not a missing building. Some Overture places are closed or are not shops
  with a sign.

### Checks for the fix (14 Oct, test copy; project ref checked before any database access: the tool only reads)
- Real API calls (`/areas/{slug}`, `/overture`, `/overture/missed`, `?behind=true`, `/hood`, `/buildings`, `/query`):
  every number in the tables above. Ward 29's layer serves 410 outlines (790 with `behind=true`). Drawer for w1252504711
  (OpticCity): "Also in Overture Places: Optic City, 7.2 m". Drawer for w1252504945 (savitha dry cleaner, which only had
  a different-name place nearby): no Overture row.
- Backend: `test_d68.py` (14: visible Y, X + missed = Y, the smaller line, the layer with and without `behind`, the
  generic block on the three pairs while "HAPPY BIKES" and "reens makeover" still match, no drawer line for a near pair,
  the recall split adds up), `test_offline.py`, `test_report.py`, `test_extras.py`, `test_spec_queries.py`,
  `test_query_ux.py`: 90 passed.
- `npm run typecheck` and `npm run build`: pass.
- `tools/regression.py --only ABD` (`--quick` without C, which asks Google's Street View search): ALL PASSED, 70 checks.
  The only changed expectation is the Overture question "Businesses also in Overture" (5 → 4). **No non-Overture number
  changed.**
- Screenshots (`web/scripts/overture-fix-shots.ts`, 1366 × 768, Night and Daylight) → `docs/screenshots/overture-fix/`:
  the area card and What stands out, Under the Hood › Coverage, › Signs read (recall check), the Overture panel, the map
  with the layer on, and the two drawers. Every Google host was blocked except in the map session, where only the Google
  Maps JS map loaded; Street View, Places and Geocoding URLs were blocked there too. **4 Google map loads** were used (2
  runs × 2 themes; the second run moved the drawer to the Overture row).

### Files changed (fix)
- Tools: `overture_compare.py` (visibility rays, generic block, recall check, config), new `requirements-overture.txt`,
  `regression.py` (one expectation); data: new `data/overture/config.json`, `data/areas/<slug>/overture.json` (10 areas).
- Backend: `app/overture.py`, `app/main.py`, `app/report.py`; `tests/test_d68.py`.
- Web: `api/queries.ts`, `api/types.ts`, `api/p5.ts`, `components/EvidenceDrawer.tsx`, `KpiRibbon.tsx`, `Key.tsx`,
  `LayerPanel.tsx`, `OverturePanels.tsx`, `lib/labels.ts`, `sentences.ts`, `map/MapView.tsx`, `layers.ts`,
  `pages/Hood.tsx`, `store/ui.ts`; new `scripts/overture-fix-shots.ts`.
- Docs: `OVERTURE_RULES.md` (amendments 2–4), `DECISIONS.md` (D68), README, CLAUDE.md (the log is now this file). This
  entry moved here from `07_updates_2.md`, which is back to how it was before D67 / D68.

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md, the map footer: it now also names © Overture Maps Foundation; Explore's "Buildings checked" card
  carries the Overture estimate line.
- 03_APP_AND_FLOWS.md / 07: the coverage line now says "of about N visible from these streets".

---

[← 07 Updates, part 2](07_updates_2.md) · [Start here](00_START_HERE.md) · (this is the last file) →
