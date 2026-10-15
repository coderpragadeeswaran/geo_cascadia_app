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

## 15 Oct 2026 · D69 — Sign-in and roles (Head office / Zonal office / Field); one "checked" number; Overture Places matching taken out of the app

Done in the test copy (every database write checked against its project ref first), branch `roles` (from `overture`).

### What
1. **One "checked" number.** The key numbers said 373 buildings checked; the Overture card said "360 of about 770".
   Everywhere now: **"373 checked · about 770 visible from these streets (Overture estimate)"** (key numbers, What
   stands out, Under the Hood › Coverage, PDF, Excel). A "How do we know?" fold accounts for every checked building.
2. **Overture Places matching removed from the app** (owner's change of plan, 15 Oct; it replaces the planned
   recount of "Businesses not in Overture"). Gone: the drawer line "Also in Overture Places", the questions
   "Businesses not / also in Overture" (and the "Show: Businesses vs Overture Places" option), the "In Overture Places"
   column (Excel, GIS, PDF) and the Excel rows, and the panels on Under the Hood and Trust. Kept: the coverage score and
   its two map layers, and ONE line on Under the Hood › Signs read: **"26 businesses listed in Overture sit inside
   buildings we analysed, but we did not read their sign."** The matching code and the data files stay (not shown).
3. **A study of the 331** Ward 29 buildings "in OSM, but no planned photo faced it" (15 at random; nothing in the app
   changed).
4. **Sign-in and roles** modelled on a Tamil Nadu city corporation: Corporation → Zones → analysed areas.
   - **Head office** (Commissioner / Deputy Commissioner / Assistant Commissioner, Revenue): every area of its
     corporation; Analyse (cost cap as before), approve jobs over the cap, reports, Settings (areas → zones, users).
   - **Zonal office** (Zonal Assistant Commissioner, Assistant Revenue Officer): only its zone's areas; view, review
     (Yes / No / Not sure), "Assign to" its zone's Field users, its zone's reports. No Analyse, no Jobs, no users.
   - **Field** (Bill Collector, Revenue Inspector): only the review items assigned to it; Yes / No / Not sure. Never
     other items, owner names, Jobs, Trust, Under the Hood or reports.

### Why
- Two different "checked" numbers on one screen read as a contradiction; the difference (13) needed saying, not hiding.
- Overture Places: too few real matches to be useful (**4 "same business" in Ward 29**), and many Overture points are
  placed on the road rather than on the building (of the 154 Overture businesses our camera did not name in Ward 29,
  92 sit in no building outline at all). A cross-check that mostly says "not found" for placement reasons misleads more
  than it helps. The one line kept is the part that holds up: Overture points that DO fall inside a building we analysed.
- Roles: a corporation works by zone; a bill collector should see the job in front of them, not the whole city.

### How it works
- **Part 1 (`tools/overture_compare.py`, `backend/app/overture.py`).** For each of our analysed buildings: does any
  Overture outline that is visible from the street overlap it (the 50 % rule)? Ward 29: 360 yes; **13 have an Overture
  outline that the street test never reaches first** (another Overture outline stands in front of it, but a camera
  photographed it: cameras stand at the photo positions, not on the centre line, and look at wider angles); 0 have no
  Overture outline. Other areas: Vadakku Masi Veethi 36 / 2 / 11 (Overture also splits there: 40 of its visible
  outlines overlap 36 of ours), Rathinapuri 47 / 4 / 0, Trichy 65 / 1 / 0, the rest 0–1 behind. The API's
  `/areas/{slug}/overture` and the Hood answer now carry `coverage` + `signs_unread` only; `/query` no longer passes the
  Overture source (an `overture_businesses` filter answers 422).
- **Study** (`tools/study_not_faced.py` → `docs/studies/d69_not_faced/`: README, 15 SVG plans, rows.json). 15 of 331
  drawn with `random.Random(69)` from the pool sorted by id. Rules written before looking, first that applies:
  Overture splits one OSM building / reached by a cross-street ray / gap between camera stops (> 10 m along the street)
  / set back (> 10 m) but first-hit / other.
- **Database (migration 013):** `corporations`, `zones`, `users` (bcrypt hash, role, corporation, zone, active),
  `sessions` (SHA-256 of the token, expires_at), `area_zones`; `review_items.assigned_to / assigned_by / assigned_at /
  reviewer_user_id`; `review_events.reviewer_user_id`. RLS on, as for every table.
- **Zones file:** `data/org/zones.json` (editable): CCMC with North / South / East / West / Central / Unassigned;
  Tiruchirappalli, Tiruppur and Madurai corporations with "Unassigned". Ward 29 → CCMC North; the other Coimbatore
  areas → CCMC Unassigned (their zones are not known); an area not in the file falls to the Unassigned zone of the
  corporation whose city box (D53) holds it. `tools/seed_org.py` loads the file and creates the demo users; Settings
  (Head office) changes an area's zone in the database and writes the file back.
- **Sign-in (`backend/app/orgapi.py`):** `POST /auth/login` → random token in a cookie `gc_session` (httpOnly,
  SameSite=Lax, Max-Age 8 h; Secure under https); `POST /auth/logout`; `GET /auth/me` (who, role, zone, and `can`, what
  the app shows). Wrong password and unknown user give the same answer (same bcrypt cost). Rate limit: 5 failed tries
  per user name, 20 per address, in 15 minutes → 429 "Too many failed sign-ins. Try again in N minutes."
- **Enforced on the API (`backend/app/auth.py`):** an app-wide dependency runs before every handler and looks the route
  up in `POLICY` (method + path → roles, which path parameter holds the area, offline allowed or not). **A route with
  no rule is refused** (a test checks every route has one). Area routes check the zone (Head office: its
  corporation); Field reaches a building / asset / evidence photo only when that object is in one of its assigned
  items; review item routes check the item's area or the assignment; `/areas`, `/review`, `/trust/register` and
  `/trust/consistency` list only what the user may see; `/query` checks the body's area. 401 "Sign in to use the
  app." / 403 "Not allowed: <plain reason>". Worker routes keep their X-Worker-Token, unchanged.
- **Review:** a decision records the signed-in user (`reviewer` = their name, `reviewer_user_id` = their id); a typed
  name is ignored; Undo restores the user of the decision that is current again. Older history rows are unchanged.
  "Assign to" (`POST /review/{id}/assign`, `GET /org/assignees`): Head office for any item of its corporation, Zonal
  office for its zone, only to an active Field user of the item's zone.
- **Web:** sign-in page (Night Survey sheet, sodium button); "Signed in as <name> · <role> · <zone>" and sign-out in
  the Explore top bar, initials + role on the rail; the rail shows only what the role may open (Settings for Head
  office); a page the role may not open shows the API's own refusal ("Jobs isn't open to you · Not allowed: Only Head
  office can see and start analyses (Jobs). The server answered 403."); Analyse hidden unless Head office; street-name
  edits Head office only; Review: "Assign to" box, "Reviewing as <name> (signed in)" (the name dialog is gone); Field:
  its own phone-first page (list → item: evidence photo, the question, Yes / No / Not sure + note; Not sure = sent back
  with the note); a 401 anywhere returns to the sign-in page; signing out drops every cached answer.
- **Offline (database down):** nobody can sign in, so the app opens without the sign-in page in read-only mode: the
  rail shows Explore, Under the hood and Trust and an "OFFLINE" mark; the top bar keeps its "Offline" badge; the map,
  key numbers and reports work from the JSON copy; Review / Jobs / Settings answer 503 "The database is not reachable,
  so nobody can sign in: only the areas can be viewed, read only. Review, analyses, users and settings come back with
  the database." (shown on the page when opened by address).

### Key numbers
- Part 1: Ward 29 "373 checked · about 770 visible from these streets"; 360 + 13 + 0 = 373; 410 visible Overture
  buildings not analysed (79 no OSM / Microsoft outline, 331 not faced); 1,161 within 40 m.
- Signs read line: Ward 29 26; Trichy 50; Vadakku Masi Veethi 8; Sanganur Road 4; Rathinapuri 3; 3rd Street 1; others 0.
- Study split (15): **gap between camera stops 7 · Overture splits one OSM building 3 · set back but first-hit 2 ·
  other 3 · reached by a cross-street ray 0.** By eye: 9 of the 15 are met first by only 1–3 of the street rays (seen
  through a narrow gap between two Overture outlines), so part of the 331 is the visible-from-the-street estimate being
  generous, not the camera plan missing a building in plain view.
- Roles (live): commissioner sees 7 areas (CCMC); north.zonal 1 (Ward 29); south.zonal 0; north.field1 only its 3
  assigned items (no area cards).
- Demo users (`tools/seed_org.py`; passwords only in the git-ignored `data/org/demo_users.local.json`): commissioner
  (Head office, CCMC), north.zonal (Zonal office, North), north.field1 (Field, North), south.zonal (Zonal office, South),
  trichy.commissioner, tiruppur.commissioner, madurai.commissioner (Head office of the other three corporations).
  Three Ward 29 review items (188, 189, 190) are assigned to north.field1 for the demo.

### Limits
- The role rules are as asked; they are not taken from a real corporation's delegation rules. "Not sure" is stored as
  the existing "sent back" (appeal) with the note "Not sure: …", not as a new status.
- Only Ward 29's zone is known; every other area is in its corporation's "Unassigned" zone (Head office only) until
  someone sets it.
- No single user sees every corporation, so the regression and the tests sign in as each corporation's Head office.
- Rate limiting and the 1-minute session cache are in the API process's memory: they reset when the API restarts, and
  would need a shared store with more than one API process.
- Users with history can't be deleted (review_events is append-only); they are switched off instead.
- With a side panel open, the top bar's "Signed in as …" line shortens to "Sig…" (full text on hover; the rail keeps
  the initials and role).
- The Field page shows the evidence photo above the question; on a phone the question is one scroll down.

### Checks (15 Oct, test copy)
- Live API calls: the Part 1 numbers and lines above; `/overture` has no places; the drawer has no Overture line;
  "Businesses not / also in Overture" are answered as ordinary building questions; the Excel has no Overture column;
  the role table below, the cookie attributes (HttpOnly, Max-Age=28800, SameSite=lax), "6 wrong passwords → 401 ×5
  then 429", no owner names in any Field answer.
- Backend: new `test_d69_roles.py` (30: every route has a rule; role × endpoint matrix for Head / Zonal North / Zonal
  South / Field / signed out; zone isolation; Field sees only its assigned item, nothing else, no owner names; assign
  rules; a decision records the user and Undo restores it; cookie attributes; expired session → 401; sign-out ends it;
  rate limit per user name and per address; same answer for wrong password and unknown user; Settings moves an area
  and writes zones.json back; offline answers). Whole suite: 583 passed, 1 failed (the offline write message, intended
  wording change; assertion updated, then passes). Existing tests changed where the rule changed: offline review /
  jobs / Analyse now refused; reviewer = the signed-in user; area lists per corporation.
- `npm run typecheck` and `npm run build`: pass.
- `tools/regression.py --only ABD` (signed in as each corporation's Head office; C skipped: it asks Google's Street
  View search): ALL PASSED, 67 checks (70 before minus the three removed Overture questions); D over all 10 areas.
  **No other expected answer changed.**
- Screenshots (`web/scripts/roles-shots.ts`, 1366 × 768, Night and Daylight) → `docs/screenshots/roles/`: sign-in page;
  Explore as Head office and as Zonal office; What stands out with "How do we know?" open; Under the Hood › Signs read;
  Review as Zonal with "Assign to"; Field list (1366 × 768 and 390 × 844) and one item on the phone; "Jobs isn't open to
  you" (Zonal); Settings (zones, users); offline Explore. **4 Google map loads** (the Explore shots: 2 roles × 2
  themes); every other shot ran with Google blocked; Street View, Places and Geocoding blocked throughout.

### Role × endpoint (what each role can do)
| | Head office | Zonal office | Field | offline |
|---|---|---|---|---|
| Areas, map, key numbers, questions | its corporation | its zone | — | all, read only |
| A building / evidence photo | its corporation | its zone | its assigned items only | all |
| Under the Hood, Trust | yes | yes | no | yes |
| Reports (PDF, Excel, GIS) | its corporation | its zone | no | yes |
| Review list / decide / undo / history | its corporation | its zone | assigned items | no |
| Assign to | its corporation | its zone | no | no |
| Analyse, Jobs, approve over the cap, worker status | yes | no | no | no |
| Street names (change) | yes | no | no | no |
| Settings: areas → zones, users | yes | no | no | no |
| Worker routes | X-Worker-Token, unchanged | | | |

### Files changed
- Backend: new `app/auth.py`, `app/orgapi.py`, `migrations/013_roles.sql`, `tests/test_d69_roles.py`; `app/main.py`,
  `app/review.py`, `app/overture.py`, `app/report.py`, `app/gisexport.py`, `app/views.py`, `requirements.txt` (bcrypt);
  tests `conftest.py` (signed-in clients), `test_d68.py`, `test_offline.py`, `test_p5.py`, `test_p6.py`, `test_d40.py`,
  `test_d64_m3_level2.py`, `test_m3_level1.py`, `test_p7r2.py`, `test_pick_drive.py`, `test_report.py`,
  `test_review_fixes.py`, `test_sign_use.py`, `test_ui_polish2.py`.
- Tools: new `seed_org.py`, `study_not_faced.py`; `overture_compare.py` (our buildings vs the visible set),
  `regression.py` (signs in; three Overture questions removed).
- Data / docs: new `data/org/zones.json`, `docs/studies/d69_not_faced/`; `data/areas/<slug>/overture.json` (10 areas,
  the new field); `.gitignore` (`data/org/*.local.json`); README (sign-in and roles), CLAUDE.md unchanged this time,
  DECISIONS D69.
- Web: new `api/auth.ts`, `components/Login.tsx`, `components/AssignTo.tsx`, `pages/Settings.tsx`, `pages/Field.tsx`,
  `scripts/roles-shots.ts`; removed `components/OverturePanels.tsx`; `App.tsx`, `api/client.ts`, `api/queries.ts`,
  `api/types.ts`, `api/p5.ts`, `components/Rail.tsx`, `TopBar.tsx`, `AskBar.tsx`, `StreetNames.tsx`, `ReportButton.tsx`,
  `EvidenceDrawer.tsx`, `QueryPanel.tsx`, `Panel.tsx`, `lib/sentences.ts`, `labels.ts`, `useAreaData.ts`,
  `map/MapView.tsx`, `pages/Review.tsx`, `Hood.tsx`, `Trust.tsx`, `store/ui.ts`.

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: the app opens on a sign-in page; Review asks for no typed name (the signed-in user); Field users
  get their own page; the rail depends on the role.
- 04_BACKEND_DB_WORKER.md: every route needs a session (except /health, /config/public, /auth/*, the worker routes);
  offline mode has no review list any more.
- 08, D68: the drawer line, the questions, the report column and the Places panels are gone (above).

---

## 15 Oct 2026 · D70 — A complete, tamper-evident audit log: every action traced to a signed-in person

Done in the test copy (every database write checked against its project ref first: `vasrdiqjlhksciwavbjw`, the D69
live-project guard passes), branch `audit` (from `roles`).

### What
1. **Table `audit_events`** (migration 014), append-only like `review_events`: time, user id, user name, role,
   corporation, zone, action, object type + id, area, result (ok / denied / failed), short details (JSON), a keyed hash
   of the client address (never the address), the review history row for a decision or undo — plus the area's
   corporation and zone at the time (who may see the row) and the hash chain (`prev_hash`, `row_hash`).
2. **What is logged** (one row per action):
   - sign-in (ok), failed sign-in (failed; traced to the account it tried), sign-in refused after too many tries
     (denied), sign-out, session expiry;
   - opening an object: a building / pole / streetlight / business drawer, an evidence photo (Live 360°), a Review
     item (Review's current item, a Field item) — opens only, never map pans or hovers;
   - every review decision (Yes / No / sent back), undo and assignment; decisions and undos carry the
     `review_events` id;
   - report downloads (PDF / Excel / GeoJSON / Shapefile) with area and street;
   - Analyse: preview (the final answer only, not the "still loading" polls), start, approve over the cap, cancel,
     retry, remove from the list, clear test jobs (not a dry run), delete an area;
   - Settings: area → zone, user created, user changed (switched off / on, zone, new password — never the password),
     street display name;
   - the audit log's own CSV export and integrity check;
   - **every 403 on any route** (action "Refused request" with what was tried, or the logged action with result
     denied).
3. **Audit page** (new rail item "Audit", Head office and Zonal office): filters (person, role, action, area, result,
   from / to date), newest first, 50 per page; each row: time, who (name · role · zone), what in plain words
   ("north.zonal opened: review item 188 (Building on 8th Street, Ganapathy), Ward 29, Coimbatore"), result, and a link
   to the object (map drawer, Review item, Jobs, Settings); **Export CSV** (the filtered list; the export is logged);
   **Check log integrity** ("Intact: N entries checked", or the first broken entry and why).
4. **Top bar fix (from D69):** "Signed in as …" no longer shrinks to "Sig…" with a side panel open: two short lines,
   name, then role · zone, which keep their width (the ask bar gives way); the full line on hover.

### Why
A city corporation must be able to answer "who looked at, decided, downloaded or changed this, and when" for every
action, including attempts that were refused, and must be able to show that the record itself was not edited
afterwards.

### How it works
- **One place writes rows** (`backend/app/audit.py`): an ASGI middleware sees every request after its answer has gone
  out and logs the routes in `audit.ACTIONS` (and any 403 / 429 elsewhere). Result: < 400 ok, 403 / 429 denied, anything
  else failed. Handlers only add details (`audit.note`) or mark a request as not an action (`audit.skip`: a preview
  still loading, a dry run). Opening an object is reported by the app (`POST /audit/open`), checked exactly like
  reading that object (Field: only its assigned items), so a refused open is logged as denied.
- **Never blocks or fails the user's action:** rows go to an in-memory queue and one background thread writes them;
  any error goes to the API console ("audit: could not write a row for … (ErrorClass)") — the request has already
  been answered.
- **Hash chain:** `row_hash = SHA-256(prev_hash | canonical JSON of the row's content)` (sorted keys, time as UTC ISO
  with microseconds), the first `prev_hash` = 64 zeros. The writer takes `pg_advisory_xact_lock` and reads the last hash
  and the next id under it, so several API processes still build one chain. **Verify** (`audit.verify`, `POST
  /audit/verify`) recomputes the chain in id order and reports the first row whose hash or link does not match.
- **Append-only:** triggers refuse UPDATE, DELETE and TRUNCATE (`audit_events is append-only`). RLS on, as for every
  table.
- **Who may see a row:** Head office — rows whose person OR area is in its corporation (+ failed sign-ins with an
  unknown user name, which belong to no corporation); Zonal office — rows whose person OR area is in its zone; Field —
  403. So a South zonal user refused on a Ward 29 building is seen by South (who) and North (where), not by another
  corporation.
- **Never logged:** passwords, session tokens or their hashes, keys, cookies, the synthetic register's owner names, the
  review note text, the raw client address. Objects are named by kind + street only ("Building on 8th Street,
  Ganapathy"). The typed text of an unknown user name is not stored (it could be a password typed in the wrong box). A
  second guard drops any details key that looks like a secret. The address hash is an HMAC with a key from
  `AUDIT_ADDRESS_KEY`, else a random key kept in the git-ignored `data/org/audit_key.local.json` (made once).
- **Session expiry:** an expired session met by a request, or found when anyone signs in, is ended and logged once
  ("session expired", with the expiry time).
- **Web:** `pages/Audit.tsx`; `lib/audit.ts` logs drawer opens through one store subscription (clicks, table, ask bar,
  tour, links; a 1.5 s guard against React's double effects), Live 360° in `EvidenceViews`, Review's and Field's
  current item; `Explore` opens an object asked for by an Audit link once its area has loaded.

### Key numbers
- **Rows after the tests, the regression and the live checks: 613** — ok 357, denied 145, failed 111; by pytest users
  486, by the demo users 91, failed sign-ins with an unknown user name 36. By action: sign-in 165, refused request 94,
  report download 60, Analyse start 59, review decision 41, review undo 36, opened an object 27, review assignment 20,
  Analyse preview 16, Analyse cancel 16, area → zone 16, delete an area 9, integrity check 8, Analyse retry 7, Analyse
  remove 7, sign-out 7, session expired 6, user changed 5, Analyse approve 5, clear test jobs 4, CSV export 3, street
  name 1, user created 1.
- **Integrity: intact, 613 entries checked**, first broken none; latest chain hash `65362e698c4d…`.
- 62 rows carry a `review_events` id; every one exists.
- Live (API on :8000, demo users): commissioner (Head office, CCMC) saw 231 entries, north.zonal (North) 109 at
  the time of the screenshots; north.field1 → `/audit` 403 (logged as "tried to open the Audit log — refused").
- Top bar at 1366 × 768 with What stands out open: "North Zone AC (demo) / Zonal office · North", 177 px wide (was
  "Sig…"); hover: "Signed in as North Zone AC (demo) · Zonal office · North".

### Limits
- **Opens are reported by the app.** The API checks each one, but someone calling the data API directly (not through
  the app) reads a building without an "opened" row; every write, download, refusal and sign-in is logged by the API
  itself.
- Rows wait in memory for a moment before they are written: if the API process is killed in that moment, those rows
  are lost (a full queue of 10,000 also drops rows). Both go to the console.
- Tamper-evident, not tamper-proof: someone with database owner rights can drop the trigger and rewrite every hash
  consistently. The page shows the latest chain hash so it can be written down and compared later; sending it outside
  the database (e.g. a daily email) is not done.
- One chain for all corporations: "Check log integrity" reports the count of every entry, not only the reader's.
- Behind a proxy (cloudflared) every address is the proxy's, so the address hash is the same for everyone.
- Times are stored in UTC and shown in the browser's local time; the date filter uses India days (UTC+5:30).
- The audit page's own views and filter changes are not logged (only its export and integrity check).
- Rows written before this change do not exist: the log starts with migration 014 (15 Oct 2026). Older history is
  only in `review_events`.

### Checks (15 Oct, test copy)
- **API tests:** new `tests/test_d70_audit.py`, 19 tests: sign-in / sign-out / failed sign-in (traced to the account;
  the typed text of an unknown name is not stored) / refused after too many tries / session expiry (once); opening a
  building, an evidence photo, a review item (allowed and refused); decision, undo and assignment each write exactly
  one row with the right `review_events` id; report download with area, format and street; Analyse start / cancel /
  retry (409 → failed) / approve (409 → failed) / remove, a dry run writes nothing, preview refused for Zonal, delete
  of an original area refused; every 403 logged as the attempt; area → zone and user created / changed (no password in
  the row); the trigger refuses UPDATE, DELETE and TRUNCATE; the chain verifies and a TEMPORARY copy, changed inside a
  rolled-back transaction, is caught at the changed row (content) and, after deleting a row, at the next one (link) —
  the real table is never touched; visibility for Head office (CCMC, Tiruchirappalli), Zonal North / South, Field (403)
  and signed out (401); filters, pagination, newest first; the CSV equals the filtered list and is logged; no
  password, session token or its hash, key, owner name or raw address in any row.
- **Whole backend suite:** 606 passed, 1 skipped, 5 failed on the first run — all 5 in the new file: they counted rows
  that my live API calls and screenshots wrote into the same table at the same time, and one assertion was wrong (a
  CCMC user refused on a Trichy area is meant to be visible to Tiruchirappalli too). The tests now look only at rows by
  the pytest users; rerun of D70 + D69: **49 passed**. No other test changed.
- **Every row scanned** after all runs: no demo or test password, no owner name (379 known), no raw address, no key, no
  token-like string other than area slugs and the hashes.
- `npm run typecheck` and `npm run build`: pass.
- `tools/regression.py --only ABD` (signed in as each corporation's Head office): **ALL PASSED, 67 checks** (as D69);
  **no expected answer changed**. B's Ward 29 decision + undo wrote their audit rows like any other.
- **Live API calls** as the demo users (opens, an Excel report of 8th Street, Ganapathy, refused attempts by Zonal
  South / Field / Zonal North, a wrong password): every answer as expected, each one row, read back in plain words.
- **Browser check** (`web/scripts/audit-link-check.ts`, Google blocked): an Audit row's "Open" opens that building's
  drawer on Explore, and that drawer open is logged exactly once (no double row from React's development effects).
- **Screenshots** (`web/scripts/audit-shots.ts`, 1366 × 768, Night and Daylight) → `docs/screenshots/audit/`: the Audit
  page as Head office and as Zonal office; filtered (Result = Refused: 77 entries); the integrity result ("Intact: 297 /
  305 entries checked" at the time); the top bar with a side panel open (+ a close-up of the bar). **2 Google map
  loads** (the top-bar shots, one per theme); every other shot ran with Google blocked; Street View, Places and Geocoding
  blocked throughout (164 Google requests blocked). On the top-bar shots the map's own tiles show "no imagery" (the
  shots block tile hosts too); the bar is what they check.

### Files changed
- Backend: new `app/audit.py`, `app/auditapi.py`, `migrations/014_audit.sql`, `tests/test_d70_audit.py`;
  `app/main.py` (middleware, router, report / street name / area delete details), `app/auth.py` (POLICY rows for
  /audit/*, session expiry, the review item's area), `app/orgapi.py` (sign-in / sign-out, settings details, `can.audit`),
  `app/review.py` (decision / undo / assign details), `app/jobs.py` (Analyse details, preview and dry-run skips).
- Web: new `pages/Audit.tsx`, `lib/audit.ts`, `scripts/audit-shots.ts`, `scripts/audit-link-check.ts`; `App.tsx`,
  `api/auth.ts`, `components/Rail.tsx`, `TopBar.tsx`, `Explore.tsx`, `EvidenceViews.tsx`, `pages/Review.tsx`,
  `Field.tsx`, `store/ui.ts`.
- Docs: this entry; DECISIONS D70.

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: the rail has an Audit page (Head office, Zonal office).
- 04_BACKEND_DB_WORKER.md: every request may write an audit row; table `audit_events` (append-only, hash-chained).
- 08, D69 Limits: "With a side panel open, the top bar's 'Signed in as …' line shortens to 'Sig…'" is fixed.

### Follow-up (15 Oct): test activity, the manual checklist
- **`is_test`** (migration 015): rows written by automated tests or test users. Set by the API when the row is written:
  a `pytest.*` user, the API test client, or a request carrying the server's test-run marker (`X-GC-Test-Run` = an HMAC
  of the git-ignored audit key, so a browser can't forge it; `tools/regression.py` now sends it on every call). Existing
  rows: the migration marked the `pytest.*` users' rows (486); `tools/audit_mark_tests.py` marked the test client's rows
  (36 failed sign-ins with an unknown user name) and the regression run of 15 Oct (08:08:00–08:09:17 India time, the
  four Head office users, 52 rows; window from its log). `is_test` is a label outside the hash chain: the append-only
  trigger was off only for those two marking statements (inside their transactions); the chain verified intact before
  and after (613 entries then).
- **Audit page and CSV hide test activity by default.** Head office has a "Show test activity" box (footer: "N test
  entries hidden"; shown rows say "· test activity"; the CSV gets a "test activity" column). Zonal office has no box;
  `?test=true` from anyone but Head office answers 403 "Not allowed: only Head office can show test activity." (and is
  logged as refused). "Check log integrity" covers every row, test ones included.
- **Numbers (end of 15 Oct):** 791 rows, 721 test, **70 visible** (commissioner's page 66, north.zonal's 40). The 70
  are the demo users' rows from my scripted live checks and screenshots (commissioner 30, north.zonal 20, north.field1
  9, south.zonal 7, trichy / tiruppur commissioners 2 each): real accounts driven by scripts, so they are not marked.
  Chain intact, 791 entries checked.
- **Manual checklist:** `docs/MANUAL_CHECK_UPDATES_3.md` (the owner's checklist for every post-review change) is now in
  the repo, checked against the live app: sections A–E corrected (names shown in the app, the 7 Coimbatore areas, exact
  messages, the PDF's first page, the Overture question now answered as an ordinary building question, D67 on branch
  sign-link-v2), section F rewritten to match what was built (F1–F17, incl. "Show test activity"). CLAUDE.md has the
  standing rule: every change adds or updates its own section there; the Result column is never filled.
- Checks: tests `test_d70_audit.py` 21 (+2: test activity hidden / Head-only; the test-run marker) + D69 30: **51 passed**;
  `npm run typecheck` and `npm run build` pass; screenshots `audit_show_test_*`, `audit_head_*`, `audit_zonal_*` (Night,
  Daylight, Google blocked, 0 map loads).
- Limits: rows of real accounts driven by scripts (screenshots, live checks) are not test activity by this rule; a script
  that should be hidden must send the test-run marker. `is_test` is not covered by the hash chain: someone with database
  owner rights could flip it (the row stays visible to Head office with "Show test activity", and the chain still
  verifies its content).
- Files: new `backend/migrations/015_audit_is_test.sql`, `tools/audit_mark_tests.py`, `docs/MANUAL_CHECK_UPDATES_3.md`;
  `backend/app/audit.py`, `auditapi.py`, `main.py`, `tests/test_d70_audit.py`, `tools/regression.py`,
  `web/src/pages/Audit.tsx`, `web/scripts/audit-shots.ts`, `CLAUDE.md` (the manual-check rule).

### The log records its own change (added 15 Oct with D71)
- The marking above paused the append-only trigger, and the log itself did not say so. **One audit row now records it**
  (row #797, written by `tools/audit_record_marking.py`, which runs once and refuses the live project): actor
  **"system"** (role system), action `audit.mark_test` = **"audit rows marked as test"**, result OK, details: **88 rows
  marked** (36 rows from the API test client + 52 rows of the regression run), the **time window 15 Oct 2026
  08:08:00–08:09:17 India time** (the four Head office users), **"trigger paused for one statement"**, only `is_test`
  changed (outside the chain); and, for completeness, migration 015's own statement (486 rows by `pytest.*` user
  names, trigger paused for that statement only). The tool first re-counted 36 and 52 from the log itself and would
  have written nothing if they differed.
- The row joins the hash chain like any other (`audit.append`, now shared by the writer thread and the tool). **Integrity:
  intact before (796 checked) and after (797 checked)**; at the end of D71's checks: intact, 1,753 checked.
- Who sees it: every Head office (the row belongs to no corporation), not Zonal office. It reads "system marked 88
  audit rows as test (trigger paused for one statement)".

---

## 15 Oct 2026 · D71 — Work orders and the Revenue notice list; a removed feature's word applies nothing

Done in the test copy (project ref `vasrdiqjlhksciwavbjw`; the live-project guard checked before every database write),
branch `workorders` (from `audit`).

### What
1. **Part 1 fix 1 — "Businesses not in Overture".** The parser already listed "overture" as ignored, but dropped the
   "not in" that tied it to the question as filler and offered "Show the 83 shops & businesses for what I understood" —
   the opposite of what was asked. Now every word of a feature taken out of the app (`overture`, `foursquare`: D69;
   `projection`, `projected`: D59) is unknown: the answer is **"partly understood"**, the ignored phrase keeps its
   glue (**"not in overture"**, "also in overture", "in overture places"), the reason is shown ("Comparing businesses
   with Overture Places was taken out of the app (15 Oct): too few real matches."), and **nothing is applied**: the API
   sends no rows, no count and no funnel, and the panel has no "Show … for what I understood" button.
2. **Part 1 fix 2 — the log records its own change:** see "The log records its own change" at the end of the D70 entry.
3. **Departments** (`data/org/departments.json`, editable; **names to confirm with the corporation**): **Revenue**
   (not in the register; differs: bigger area / extra floor / use change / wrong pin; due 7 days; outcome: a notice with
   a 15-day objection window), **Engineering – Electrical** (possible dark stretches; poles / streetlights not in the
   register; due 14 days; outcome: fixed), **Town Planning** (optional, chosen by hand, extra floor / use change that may
   need a building-plan check; due 14 days; closed after the visit).
4. **Work orders** (migration 016: `work_orders`, `work_order_events`): number **WO-<zone letter>-NNNN** per
   corporation (WO-N-0001 = North), corporation, zone, department, kind (+ every finding of the object), the object
   (building / pole or streetlight / dark stretch + id), area, street, a plain title, priority, created by, assigned to
   (an active Field user of the order's zone), due date, status, history. **One open order per object** (a partial
   unique index; 409 names the open one).
5. **Statuses:** Open → Assigned → Visited (field result) → Notice drafted (Revenue) / Fixed (Electrical) → Closed;
   **No issue found** = closed without action (from Open, Assigned or Visited); Town Planning goes Visited → Closed.
   **Overdue** is computed (past the due date in India time, not Closed / No issue found), never stored.
6. **Creating:** from a building / pole / streetlight drawer and a dark stretch's drawer ("Work order" section: "Create
   work order" with department, assignee, due date — or the open order as a link); on each stretch of the dark-stretch
   list; **in bulk** from a key number's list or a question's answer: "Create work orders for these N" opens a
   **preview** (count by department with due dates, skipped duplicates, skipped "nothing to act on", optional "assign
   all to"), then creates them in one transaction. Head office: any zone of its corporation; Zonal office: its zone.
7. **Field:** "My work" lists the assigned work orders above the review items; an order shows what to check, the
   evidence photo (building / pole / streetlight; a stretch has none), the place on a small plan (the object, the
   buildings around it, the roads), and the **visit form**: result (Confirmed / Not found / Different), note, **photo
   (required to mark it Visited**, private bucket, path `<area>/workorder-<number>-….jpg`), "Add my location"
   (optional; the browser gives it only over HTTPS or on localhost).
8. **Work orders page** (rail "Orders"): counts by status (+ Overdue), department and zone (Head office), filters
   (status, department, zone, assignee, overdue), the list, and one order's detail: facts, what to check, the plan, the
   field visit (photo by a 10-minute signed link), the notice, the **next steps this user may take** (assign, due date,
   Draft notice / Mark fixed / Close / No issue found) and the **timeline**.
9. **Notice list** (Revenue; tab on the same page): per zone, the orders with field result **confirmed** and status
   **Visited**: notice no. (proposed until drafted: RN-N-2026-NNNN), assessment no. (from the **synthetic** register,
   "new (not in the register)" when there is none), street, the finding in plain words, field-verified by + date,
   evidence link, **objection due = notice date + 15 days**. "Draft notices" sets them to Notice drafted with their
   numbers and today's date; the "Drafted" view lists those. **PDF and Excel** with the header **"Draft — for officer
   review. Register data is synthetic (demo)."** No owner names anywhere (the notice list has no owner column; Field
   can't open it).
10. **Map:** layer **"Open work orders"** (off by default): a dot per open order coloured by department (Revenue pink,
    Electrical orange, Town Planning blue), a **red ring when overdue**; a click opens the order.
11. **Demo data:** 9 Ward 29 orders (below), assigned to north.field1, flagged `demo` (not test).

### Why
The app found likely issues but stopped there. A city corporation acts on them through a department and a field visit,
and Revenue needs a list it can turn into notices with the objection window. Every step had to be traceable (audit
log) and limited by zone, as for review.

### How it works
- **Backend** `app/workorders.py` (router; rules in `auth.POLICY`: lists / one order every role, Field only its own —
  checked in the handler; create / bulk / assign / status / due date / notice list Head office + Zonal office; the
  visit Field only, and only the assignee). What an order says comes from the object's own record (`resolve`): kind,
  every finding, title, place, priority = the review queue's priority (1–2 High, 3–4 Medium, 5–6 Low; no review item:
  severity) or, for a dark stretch, its lighting priority (D54). A matched building or a pole that is in the register
  answers 422 "nothing to act on". The next number and notice numbers are taken under a `pg_advisory_xact_lock`.
- Steps are checked against `next_actions` (the same list the app shows as buttons); anything else is **409** "Not a
  valid step: Assigned → Notice drafted (Revenue)". The visit needs status Assigned and a photo (422 without, 415 for a
  non-image) and is recorded only by the assignee.
- **Field access:** `auth.field_objects` = the objects of the Field user's review items + the buildings / poles /
  streetlights of its work orders, so the evidence photo and the drawer data open for them; the Review list still uses
  review items only.
- **Audit (D70):** every action is one row: `workorder.create`, `.bulk_create`, `.assign`, `.visit` (result, has note /
  photo / GPS — never the note text), `.status`, `.due`, `.photo` (opening the field photo), `.notices_draft`,
  `.notices_export`; opening an order is reported by the app (`POST /audit/open` kind `work_order`, checked like reading
  it); a bulk **preview** and plain reads write nothing; every refusal is a "denied" row ("north.zonal… — refused").
- **Test orders** (made by the test client or `pytest.*` users) are `is_test`, hidden from real users, and deleted by
  the tests with their photos.
- **Web:** `api/workorders.ts`, `components/WorkOrder.tsx` (badge, drawer section, per-stretch control, bulk dialog,
  plan, timeline), `pages/WorkOrders.tsx`, the Field page, the map layer (`map/layers.ts`).

### Key numbers
- Part 1: "Businesses not in Overture" → partly understood, ignored "not in overture", rows none, total none (was 83 rows
  offered behind "Show what I understood").
- **Demo work orders (Ward 29, North; all assigned to North Bill Collector 1 (demo)):**

| Number | Department | Finding | Where | Priority | Status |
|---|---|---|---|---|---|
| WO-N-0001 | Revenue | Not in the register (w1252504670, review item 188) | 8th Street, Ganapathy | High (review 1) | Assigned |
| WO-N-0002 | Revenue | Not in the register (w1236977886) | 2nd Street, Gandhi Nagar | High (review 1) | Visited, confirmed |
| WO-N-0003 | Revenue | Extra floor: 2 seen, 1 in the register (w1252505460) | 4th Street, Tatabad / Vinobaji Street | High (review 2) | Visited, confirmed |
| WO-N-0004 | Revenue | Use change: shop, register says house (w1252504945) | 8th Street, Ganapathy | High (review 2) | Notice drafted RN-N-2026-0001, objection by 30 Oct 2026 |
| WO-N-0005 | Revenue | Bigger area (w1252504840) | 8th Street, Ganapathy | Medium (severity) | No issue found (visit: not found) |
| WO-N-0006 | Revenue | Wrong pin: register pin about 19 m from the building (w1252504311) | 8th Street, Ganapathy | Low (review 5) | Assigned, **overdue** (due 12 Oct) |
| WO-N-0007 | Electrical | Dark stretch gap60-001, 660 m | Sathy Main Road | High (lighting) | Assigned |
| WO-N-0008 | Electrical | Dark stretch gap60-005 | Ganapathy - Avarampalayam Road | High (lighting) | Fixed |
| WO-N-0009 | Electrical | Streetlight not in the register (asset-0052) | 2nd Street, Gandhi Nagar | Low (no review item) | Closed |

  Made by `tools/seed_workorders_demo.py` through the running API as north.zonal (Revenue), commissioner (Electrical)
  and north.field1 (visits, with a generated photo that says "DEMO … generated, not taken on site"), so each step has
  its ordinary audit row. **WO-N-0006's created / assigned dates and its timeline were moved 10 days back** (due 12 Oct)
  so Overdue can be seen; the audit log keeps the real time.
- Counts (Head office and North): 9 all · 0 Open · 3 Assigned · 2 Visited · 1 Notice drafted · 1 Fixed · 1 Closed ·
  1 No issue found · **1 overdue**; Revenue 6, Electrical 3, Town Planning 0.
- **Notice list, North zone, ready to draft (2 rows):**

| Notice no. | Assessment no. (synthetic) | Street | Finding | Field-verified | Objection due |
|---|---|---|---|---|---|
| RN-N-2026-0002 (proposed) · WO-N-0002 | new (not in the register) | 2nd Street, Gandhi Nagar | Building not in the property register | North Bill Collector 1 (demo), 15 Oct 2026 | 30 Oct 2026 |
| RN-N-2026-0003 (proposed) · WO-N-0003 | 7/213 | 4th Street, Tatabad / Vinobaji Street | 2 floors seen, 1 in the register | North Bill Collector 1 (demo), 15 Oct 2026 | 30 Oct 2026 |

  Drafted: RN-N-2026-0001 (WO-N-0004, assessment 3/323, 8th Street, Ganapathy). The bulk preview on "22 not in
  register" (North zone AC): 20 new Revenue orders due 22 Oct, 2 skipped (WO-N-0001, WO-N-0002 already open).

### Limits
- Department names, due days, the notice number format (RN-<zone>-<year>-NNNN) and the 15 days are placeholders to
  confirm with the corporation; no real notice is produced (the export is a draft list, no owner, no address).
- Assessment numbers are from the synthetic register; a building not in the register shows "new".
- GPS needs HTTPS (or localhost); on the laptop's plain-HTTP address the button says so. The photo is not checked for
  being taken on site (no EXIF / location check).
- Field users can't record a visit offline; there is no sync queue for poor network.
- The numbering takes max + 1: numbers of deleted (test) orders are reused; real orders are never deleted.
- A dark stretch has no evidence photo in the order (the plan shows where it runs).
- The demo visit photos are generated images, not photos of the places.
- The bulk preview lists at most 30 skipped objects by id (all are counted).

### Checks (15 Oct, test copy)
- **API tests:** new `tests/test_d71_workorders.py`, **17 passed**: roles and zones for every action (create, read,
  assign, visit, status, due date, notice list, exports, map layer; Head office CCMC / Tiruchirappalli, Zonal North /
  South, Field assigned / not, signed out); nothing to act on → 422; one open order per object (409, the bulk preview
  skips it, a new one after No issue found); every legal and illegal step (Revenue, Electrical, Town Planning; a result
  other than confirmed never becomes a notice); photo required (422, 415, nothing recorded) and GPS stored; overdue
  computed (yesterday yes, today no, closed never; no column); the notice list holds only Revenue + Visited + confirmed,
  objection = notice date + 15, drafting moves them to "drafted"; PDF (`%PDF-`) and Excel (header line, columns, every
  value and hyperlink equal to the list); one audit row per action, previews none, refusals denied, opens reported;
  test orders marked; Part 1 (three Overture phrasings + "projected" apply nothing; supported questions unchanged; the
  system row: 88, the window, the trigger text, visible to Head office only, chain intact).
- **Whole backend suite:** 582 passed, 8 skipped, 41 failed on the first run — all "503 / offline": the Supabase pooler
  cut an idle connection and the test app served read-only for 30 s (the same happened once to the API, see below). The
  25 failed tests (43 cases) rerun: **43 passed**. D69 + D70 + query + spec questions + D71 together: 111 passed.
- `npm run typecheck` and `npm run build`: pass.
- `tools/regression.py --only ABD` (Head office of each corporation, against the new API): **ALL PASSED, 67 checks,
  no expected answer changed**.
- **Live API** (as the demo users): the Part 1 question; notice list PDF (2 pages) and Excel (the two rows above);
  Field → notice list and its PDF 403; audit rows read back in plain words; chain intact (1,753 checked).
- **Screenshots** (`web/scripts/workorders-shots.ts`, 1366 × 768, Night and Daylight) → `docs/screenshots/workorders/`:
  Work orders as Head office and as Zonal office; the bulk-create preview; an order's detail and timeline (WO-N-0004);
  Field's list (1366 × 768 and 390 × 844), one order on the phone and the visit form ("A photo is required to mark it
  Visited." when sent without one; no owner name on the page); the notice list (ready, drafted); the map layer.
  **Google map loads: 4** for the final bulk + map-layer shots (2 shots × 2 themes), plus about 22 while getting those
  shots right (6 refused by the key's referrer rule on port 5174, the others with the map's vector tiles blocked, with
  the GPU off so deck.gl drew nothing, in two runs that stopped half way, and two single-load probes): **about 26 Maps JS
  loads in all** (counted from the runs' own totals; the two half-way runs printed none and are estimated at 1 each).
  Street View, Places and Geocoding blocked throughout; every other shot with Google blocked (so their evidence photos
  show "No Street View image").
- **Setup note:** the API from an earlier session still held :8000 and the old dev server :5173 (not stopped). The new
  API ran on :8001 and the dev server on :5174; for the map shots Playwright served the :5174 app under the :5173
  address (the Maps key allows only that referrer). Restart the API before the manual check (section I, step 0).

### Files changed
- Backend: new `app/workorders.py`, `migrations/016_workorders.sql`, `tests/test_d71_workorders.py`; `app/auth.py`
  (POLICY rows, `field_objects`), `app/audit.py` (actions, plain words, `append`, `audit.mark_test`), `app/auditapi.py`
  (open kind `work_order`), `app/orgapi.py` (`can`), `app/main.py` (router), `app/storage.py` (photo kind),
  `app/queryparse.py` (REMOVED words), `app/views.py` (no rows for them).
- Tools: new `tools/audit_record_marking.py`, `tools/seed_workorders_demo.py`. Data: new `data/org/departments.json`.
- Web: new `api/workorders.ts`, `components/WorkOrder.tsx`, `pages/WorkOrders.tsx`, `scripts/workorders-shots.ts`;
  `App.tsx`, `api/auth.ts`, `api/types.ts`, `components/EvidenceDrawer.tsx`, `GapList.tsx`, `LayerPanel.tsx`,
  `Panel.tsx`, `QueryPanel.tsx`, `Rail.tsx`, `lib/audit.ts`, `map/MapView.tsx`, `map/layers.ts`, `pages/Field.tsx`,
  `store/ui.ts`.
- Docs: this entry, the D70 addition, DECISIONS D71, `docs/MANUAL_CHECK_UPDATES_3.md` section I (and C10 corrected).

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: the rail has "Orders"; drawers have a "Work order" section; Field users see work orders.
- 04_BACKEND_DB_WORKER.md: tables `work_orders`, `work_order_events` (migration 016); `/workorders/*` routes.
- 08, D69 / D70 manual check C10: "Businesses not in Overture" is no longer answered as 83 commercial buildings.

---

[← 07 Updates, part 2](07_updates_2.md) · [Start here](00_START_HERE.md) · (this is the last file) →
