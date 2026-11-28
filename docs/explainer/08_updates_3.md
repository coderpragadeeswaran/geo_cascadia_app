# GEO-CASCADIA explainer · 08 — Updates after the 11 Oct review, test copy

**What's in this file**
- The running log of changes made after the 11 Oct review, in the test copy of the project, newest at the bottom. It
  continues [07 Updates, part 2](07_updates_2.md), which is now closed (D59–D66).
- Each entry has a date, its decision number (D…), and the same parts: what it does, why, how it works, the files
  changed, the key numbers, and the limits.

---

## 14–15 Oct 2026 · D67 — Sign → building linking that works on any street: a study (S0–S4), nothing applied yet

**Status (15 Oct): study finished. Decision: S1 is NOT applied; today's rule (S0) is kept** — the owner overrode the
frozen decision rule, which said adopt S1 (reasons under "Owner decision" below). Nothing in any area, the database or
the pipeline's defaults has changed. Branch `sign-link-v2`, in a test copy of the project on a new Supabase project.

### What
On attached shop rows a sign is often credited to the neighbouring building. Example (Ward 29): the "SAVITHA DRY
CLEANER" sign is drawn inside building box B3 of its Sign photo, but is linked to w1252504945. Today's rule (D44) moves a
sign off the outline its photo was aimed at only when its own line of sight and the lines ±4° all hit the same other
outline first; between touching outlines those lines are ambiguous, so the sign stays with the aimed outline. This study
compares four general rules with today's, from saved run files only:
- **S0** today's rule (D44), rebuilt.
- **S1 containment**: the sign box lies mostly inside one building box of the same photo; that box's outline by M3's
  visible span (D62/D64).
- **S2 column ownership**: M3's per-column "first outline seen" map applied to the sign box's own image columns.
- **S3 multi-view**: the same sign text read from ≥ 2 cameras ≥ 20° apart is triangulated; the outline whose road-facing
  wall (D51) is nearest wins.
- **S4 combined**: S1 / S2 / S3 must agree; otherwise S0's link stays and the building gets a new review reason
  "sign's building uncertain".

### Why
The sign decides a building's name, its use when no photo shows it (D32), and the Google check. A sign on the wrong
building moves all three. The rule must hold on any street: OSM or Microsoft outlines, few outlines (Tiruppur), one or
many cameras; no per-area, per-street or per-name rule; every parameter in pipeline config, tuned on a development half
only, then frozen.

### How (protocol fixed before any method ran: `geo-cascadia-signlink/PROTOCOL.md`, beside the repo)
- **Reproduction first.** S0 rebuilt with `signlink.link_signs` on the run's own outlines reproduces `sign_links.json`
  exactly: Ward 29 2,031 / 2,031, Trichy 1,267 / 1,267, Sep Ward 29 2,065 / 2,065, and every other area whose run-era
  outlines are cached (Sanganur Road, Tiruppur, Vadakku Masi Veethi, Unnamed road off 4th Street). The Ward 29 re-run
  (D64) kept only the outlines touching its job polygon (the study area): rebuilt on the camera box instead, 137 signs
  whose photo faced no outline moved onto one; rebuilt on the job polygon, 2,031 / 2,031. M3 on the same outlines
  reproduces the run's `box_pairs.json` 1,282 / 1,282.
- **Population** = read signs (OCR ≥ 0.55 or the cloud model's reading; text a business name, business word or Tamil):
  Ward 29 652, Trichy 462. Forced in: savitha's Sign-photo crop (put in TEST so nothing is tuned on it) and the 20
  crops of Ward 29's 9 Oct sign spot-check.
- **Strata** (geometry facts only): sign above the building / corner (the aimed outline within 12 m of two street lines
  ≥ 45° apart) / attached (two outlines < 2 m apart in the sign's columns ± 40 px) / detached; one vs several cameras
  (the same normalised text from ≥ 2 cameras within 60 m). Amendment 1, before any method or label: "attached" was
  < 1 m (OSM draws Ward 29's rows with ~1.8 m gaps) and allocation proportional (42 of 59 draws "detached, one camera");
  now < 2 m and ≥ 6 per cell.
- **Sample** (seed 20261014): Ward 29 80 (dev 41 / test 39), Trichy 30 (unseen city, scored separately).
- **Review images**: the stored photo with every box numbered (B building, S sign, P pole, L lamp) and THE sign
  highlighted, plus a plan with the candidate outlines numbered left to right, the camera, the field of view and the
  sign's two edge lines of sight. No method's choice and no "aimed" outline is drawn.
- **Labels** (`labels.csv`): candidate number / `other` (a building that is not a candidate) / `cant_tell`, plus "not a
  shop sign". AI first pass by Claude Code, one look per image; the owner corrects.
- **Decision rule, stated before scoring:** adopt the best method only if, on the Ward 29 test half AND on Trichy, it has
  more right AND no more wrong than S0. Otherwise keep S0.

### Key numbers (Part A, 14 Oct)
- AI first pass: dev 28 outline / 2 other / 11 can't tell; test 30 / 1 / 8; Trichy 18 / 1 / 11. Not shop signs (posters,
  barricades, adverts, one false detection): 8 / 4 / 8.
- Savitha (#073): the first pass labels the sign to w1252504945, the outline that starts beside the camera and runs back
  under the long blue roof; this disagreed with the brief and was flagged for the owner, who confirmed it (Part B).
- Only 23 of 498 normalised Ward 29 sign texts are read from ≥ 2 cameras: S3 can apply to few signs.

### Part B (15 Oct): labels confirmed, parameters frozen on dev, test and Trichy scored once
- **Labels: all 110 labels confirmed by the owner by eye; 0 changed** (`owner_label` = ok on every row; recorded in
  PROTOCOL.md before any scoring). This includes savitha (#073), labelled w1252504945.
- **Parameters, chosen on the 41 Ward 29 DEV rows only** (objective right − 3 × wrong; ties → fewest links changed on
  all 2,031 Ward 29 crops, then the stricter value), written into PROTOCOL.md before test or Trichy was scored:
  S1 `t_contain` = 0.9, S2 `t_own` = 1.0, S3 `d_max` = 2 m, S4 `min_agree` = 2. On dev no method beat S0 (28 right /
  2 wrong): S2 and S3 tied it, S1 26 / 4, S4 17 / 0 with 13 flagged.
- **Scores** (right / wrong; can't-tell not scored; S4's flagged items are neither, their kept S0 link judged apart):

| | Ward 29 TEST, n 39 (8 can't tell) | Trichy, n 30 (11 can't tell) |
|---|---|---|
| S0 today | 23 / 8 | 14 / 5 |
| S1 containment | **25 / 6** | **15 / 4** |
| S2 column ownership | 24 / 7 | 14 / 5 |
| S3 multi-view | 23 / 8 | 12 / 7 |
| S4 combined | 16 / 3 + 12 flagged (kept S0: 8 / 4) | 9 / 0 + 10 flagged (kept S0: 6 / 4) |

  By group, TEST (S0 → S1): attached n 6, 3 / 2 → 3 / 2; detached n 25, 16 / 5 → 17 / 4; corner n 5, 3 / 1 → 4 / 0;
  sign above the building n 3, 1 / 0 → 1 / 0; one camera n 34, 19 / 7 → 21 / 5; several cameras n 5, 4 / 1 → 4 / 1.
  Trichy (S0 → S1): attached n 10, 3 / 3 → 3 / 3; detached n 13, 9 / 1 → 10 / 0; corner n 0; above n 7, 2 / 1 → 2 / 1;
  one camera n 19, 7 / 3 → 7 / 3; several cameras n 11, 7 / 2 → 8 / 1 (S3 there 5 / 4). Every cell is small.
- **Decision rule (stated before scoring): S1 qualifies** — the only method with more right AND no more wrong than S0
  on both the test half and Trichy. **By the rule: adopt S1 (containment, `t_contain` 0.9).** Said plainly beside it:
  the margin is 2 items on test and 1 on Trichy; on DEV S1 was worse (26 / 4 vs 28 / 2), and over all 80 Ward 29 rows
  S1 and S0 tie (51 right / 10 wrong each). S1 does not help where the problem was posed — attached rows: 3 / 2 and
  3 / 3, the same as S0.
- **Savitha (#073, test):** every method links the sign to w1252504945 — the confirmed label. S0 is already right here;
  S4 flags it (its parts disagree).
- **The 20 signs of the 9 Oct spot-check** (8 dev, 12 test): S0, S1, S2 and S3 give the same answer on all 20 —
  8 right / 3 wrong / 9 can't tell; S4 flags 10.
- **Impact if S1 were applied** (`impact.py`, nothing written; the S0 pass reproduces each area's saved attributes,
  names and register results exactly first). Links changed: **Ward 29 211 of 2,031 (75 of them read signs)**, Trichy
  94 / 1,267 (34), Vadakku Masi Veethi 95 / 654 (30), Sanganur Road 73 / 410 (29), Unnamed road off 4th Street 6 / 53
  (1), Tiruppur 1 / 132 (1); Ward 29 Sep run 234 / 2,065 (87). Four small streets could not be rebuilt (their run-era
  outlines are not cached; a fresh map query would not reproduce the run): Rathinapuri, Unnamed road between Bharathiar
  Road…, Unnamed road near 5th Street, Kattabomman Street Extention. Over the 6 current areas: **480 links (170 read)**.
  What moves (now → with S1, register kept):

| area | names read clearly | use from a sign | use known | matched / differs / not in register | review items |
|---|---|---|---|---|---|
| Ward 29 | 87 → 86 | 29 → 28 | 205 → 204 | 297 / 54 / 22 (same) | 221 (same) |
| Trichy | 31 (same) | 11 → 9 | 52 → 50 | 56 / 9 / 1 (same) | 64 (same) |
| Vadakku Masi Veethi | 25 → 27 | 5 → 6 | 45 → 46 | 41 / 4 / 4 (same) | 25 (same) |
| Sanganur Road | 28 → 26 | 4 → 5 | 43 → 44 | 45 / 5 / 2 (same) | 26 (same) |
| Unnamed road off 4th St | 1 (same) | 1 (same) | 18 (same) | 20 / 3 / 2 (same) | 18 (same) |
| Tiruppur | 0 (same) | 0 (same) | 1 (same) | 1 / 0 / 0 (same) | 13 (same) |

  Buildings whose name or use changes: Ward 29 35, Sanganur Road 16, Trichy 9, Vadakku Masi Veethi 8, 4th Street 1.
  Most changes move a sign's NAME to the neighbouring building; uses change only where a building's use came from a
  sign (D32), and then it appears or disappears rather than switching to another use.

### Owner decision (15 Oct): keep S0, do not apply S1 — the frozen rule is overridden
**Decision: S1 not applied; S0 kept. The frozen rule said adopt, and we overrode it.** Reasons:
- S1's gain on test / Trichy (+2 / +1 right) is within noise at 31 / 19 scored items;
- on DEV S1 was worse (26 / 4 vs 28 / 2);
- across all 80 Ward 29 rows it ties S0 (51 right / 10 wrong each);
- it brings no gain on attached shop rows (test 3 / 2, Trichy 3 / 3, as S0), the problem the study targeted;
- applying it would move 211 Ward 29 links (75 read signs) without evidence of improvement.

Recorded with it:
- **S0's human-checked sign → building accuracy** (labels checked by the owner): **Ward 29 test 23 of 31 (74%),
  Trichy 14 of 19 (74%)** right of scored; can't-tell items excluded.
- **Savitha (#073):** today's link (w1252504945) is correct, confirmed by every method (S0–S4 all pick it; S4 flags it)
  and by the owner's label. The visible error in that example is the Best-photo box choice (it boxes the shuttered
  front part), not the sign link. That is a separate box-choice issue, not part of this study.

The impact estimate and the register options below are kept as the record of what S1 would have done; neither is
applied.

### The register question (recorded; moot now that S1 is not applied)
The synthetic register copies the run's own observations (D42) plus planted mistakes, so a building whose observed use
changes would, against the old register, look like a new "differs".
- **(a) Keep the register as it is.** Measured with S1: no area's matched / differs / not-in-register count changes, and
  no review item is added or removed — the changed uses go from or to "not known", which the matching does not compare.
  The register then holds a few observations S1 no longer makes (Ward 29: 1 use; Trichy 2).
- **(b) Rebuild it with `tools/rebuild_register.py`** (same method, seed key and number of planted mistakes): Ward 29,
  Vadakku Masi Veethi, Sanganur Road and Tiruppur come out identical to (a); **Trichy** differs 9 → 5 and not in
  register 1 → 5, **Unnamed road off 4th Street** differs 3 → 2 and not in register 2 → 3 (the planted mistakes fall
  on other buildings once the observations change); review items unchanged. Every planted-mistake score is recomputed.
Neither is applied.

### Limits
- One set of labels (AI first pass, every one confirmed by the owner by eye; no second independent labeller); small
  strata (n per cell ≥ 6, several cells smaller); 31 scored test items and 19 scored Trichy items decide the rule.
- Can't-tell items (8 test, 11 Trichy) are not scored: where a person can't tell, the methods are not judged.
- The impact estimate covers the 6 current areas whose run-era outlines are cached (and the Sep Ward 29 run), not the
  4 small streets.
- OSM outlines are hand-drawn: a gap of 1–2 m between row buildings is drawing, not a real gap.
- Photos of the sample are the analysis photos at their stored views (all 97 still served on 14 Oct).
- No model is trained, tuned or validated on Street View images (Google Maps Platform Terms 3.2.3(c)(vii)): the rules
  are geometric; the photos are used only for people to label.

### Cost
Street View Static: **97 photos × $0.007 list price = $0.68**, for the review images only (one per sampled sign; 13
signs share a photo). No metadata, Places, Geocoding or AWS call. **Deleted 15 Oct** after the owner's label check:
`photos/` (97) and `review/` (110 images). Part B made no Google call of any kind (every network call refused in the
scripts).

### Test copy set-up (14 Oct, new Supabase project `vasrdiqjlhksciwavbjw`; checked before every write)
- PostGIS 3.3.7 in `extensions` (D6); migrations 001–010; private Storage bucket `appeal-photos`.
- All 11 area folders loaded: every row count equals `meta.counts`; `ward29_v1` hidden.
- Map data (D53), OpenStreetMap snapshot **13 Oct 2026** (the live copy has 2 Oct), Microsoft 23 Feb 2026: Coimbatore
  37,801 roads (live 37,778) / 160,390 outlines / 2,667 shop points (live 2,666) / 280,995 Microsoft; Trichy, Tiruppur and
  Madurai identical to the live load. Database **269.9 MB** (54 % of 500 MB; limit 325 MB).
- Ward 29 (`tools/audit_numbers.py`, API and Explore screenshot `docs/screenshots/sign-link-v2/explore_ward29.png`):
  373 buildings · 22 not in register · 54 differ · 11 possible dark stretches · 168 use not known · 221 review — equal
  to the live app.
- Tests (owner: only the ones touching the new database): `test_offline.py`, `test_writes.py`, `test_d53.py`, the
  loader's reload test (`test_p7a`) and the worker-result load test (`test_p6`): 22 passed, 1 failed —
  `test_same_answers_from_db_and_json[ward29]`: the database says Ward 29 is not a fresh app run, the files say it is.
  Cause: "fresh run" is `areas.source_job_id` in the database, `live_run.json` in offline mode; the copy was loaded from
  files, so no job id. Same for the 7 streets analysed from the app. Effect in the copy only: their cost / time panel
  shows "resumed run, not representative". Not changed.
- Differences from the live project: decided review items (0 here; decisions live in the live database only), the
  13 Oct map snapshot, and the job-id flag above.

### Files
- `geo-cascadia-signlink/` (beside the repo, like the M3 study's folder): `PROTOCOL.md`, `common.py`, `features.py`,
  `s0_check.py`, `m3_check.py`, `sample.py`, `sample_frozen.json`, `fetch.py`, `photos_fetched.json`,
  `review_images.py`, `items.json`, `labels_draft.txt`, `make_labels.py`, `labels.csv`; `photos/` and `review/`
  (deleted after the owner's check).
- `geo-cascadia-signlink/methods.py`: S1–S4. Part B adds `score.py` (tune on dev → `params_frozen.json`; score test +
  Trichy once → `results.json`), `test_score.py` (5 tests: judging, counts and groups, flagged items, tie-break order,
  owner-confirmed labels), `impact.py` (→ `impact.json`).
- Repo: `studies/sign-link-v2/` (snapshot of the code, protocol, labels, frozen parameters and results; no image),
  `web/scripts/sign-link-v2-shot.ts`, this entry (moved here from 07, which is back to how it was before D67), CLAUDE.md
  (the log is now 08), DECISIONS D67. No app, pipeline or tool code changed.

### Checks (15 Oct)
- `test_score.py`: 5 passed. S0 still reproduces the saved links: Ward 29 2,031 / 2,031, Trichy 1,267 / 1,267
  (`s0_check.py`, network refused). `impact.py`'s S0 pass reproduces each covered area's saved attributes, names read
  clearly, register results and review count exactly.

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
- Roles (live): coimbatore.commissioner (named `commissioner` until D72) sees 7 areas (CCMC); north.zonal 1 (Ward 29); south.zonal 0; north.field1 only its 3
  assigned items (no area cards).
- Demo users (`tools/seed_org.py`; passwords only in the git-ignored `data/org/demo_users.local.json`): coimbatore.commissioner
  (Head office, CCMC; `commissioner` until D72), north.zonal (Zonal office, North), north.field1 (Field, North), south.zonal (Zonal office, South),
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
- Live (API on :8000, demo users): coimbatore.commissioner (then `commissioner`; its audit rows keep that name) (Head office, CCMC) saw 231 entries, north.zonal (North) 109 at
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
- **Numbers (end of 15 Oct):** 791 rows, 721 test, **70 visible** (coimbatore.commissioner's page 66, then `commissioner`; north.zonal's 40). The 70
  are the demo users' rows from my scripted live checks and screenshots (`commissioner` 30 — now coimbatore.commissioner, the rows keep the old name —, north.zonal 20, north.field1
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

  Made by `tools/seed_workorders_demo.py` through the running API as north.zonal (Revenue), coimbatore.commissioner (then `commissioner`; Electrical)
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

## 15 Oct 2026 · D72 — Each office sees only its own city or zone; Head office → zone → Field; departments; a 4-step Field visit; polish

Done in the test copy (project ref `vasrdiqjlhksciwavbjw`; the live-project guard checked before every database write),
branch `polish1` (from `workorders`). The workflow it enforces is a Tamil Nadu city corporation's: each city has its own
Corporation Commissioner (**Head office**; no common commissioner across cities), which sees and does everything for its
own city; a **Zonal office** sees only its zone and assigns that zone's work to its **Field** staff; Field does only what is
assigned to it, on the phone.

### Item 1 — Each user sees only their own city or zone on the map
- **What.** Head office: the map opens framed on its own corporation (the city box already stored for the four cities in
  `map_cities`), everything outside it dimmed, with a thin outline and a small label **"Outside Coimbatore Corporation ↑"**
  (Tiruppur: "Outside Tiruppur Corporation"). Zonal office: the map opens framed on its zone's analysed areas (no zone
  outlines exist yet, so the extent of the zone's areas); with none, an empty state **"No analysed areas in South zone
  yet"** over its corporation instead of a blank map. Field: no map page (its map is inside each visit, item 6).
- **Data never sent across corporations:** areas (already), the covered-city list (`/mapdata`: own city only), the jobs
  list, one job and every job action (another corporation's job answers "not found"), the worker light's street, the "clear
  test jobs" list. An old job with no corporation, area or place stays visible (it carries no location).
- **Analyse refused outside the corporation**, on the server (`/jobs/preview`, `/jobs/plan-estimate`, `POST /jobs`, the
  click or every polygon corner): 403 "Not allowed: This street is outside Coimbatore Corporation." The app answers the
  same click itself without asking the server: **"This street is outside Coimbatore Corporation."**
- **New areas are tagged** to the corporation of the person who started the analysis (the job records `corporation_id` and
  `started_by`); the delivered area goes to that corporation's "Unassigned" zone (database + `data/org/zones.json`) until
  Head office sets its zone in Settings. An area made by a test job is tagged in the database only (never the file), and
  deleting an area removes its tag (the first full test run had left 17 test tags in the file and the table; removed).
- **The empty-map bug.** The browser kept the previous user's area (e.g. Ward 29 after a Coimbatore sign-in), so a Zonal
  office or another Head office (Tiruppur) first asked for an area it may not open (the probe showed a run of refused requests for Ward 29 on every first screen) and a
  zone with no areas sat on a bare map. Now the area is replaced by one of the user's own **before** the map, key numbers
  or lists ask for anything, the first flight frames the user's corporation or zone, and an empty zone shows its empty
  state. The area switcher says "No areas yet" instead of "Loading…".
- **How.** `GET /org/frame` (Head office and Zonal office): city name, the city box (w, s, e, n), the label, and the box to
  frame (corporation: the city box; zone: the extent of its areas; none when empty). The map draws the mask as one Google
  polygon with the city box as a hole (clicks pass through), the outline as a polyline and the label as an advanced
  marker; the first camera flight uses the frame (later area changes fly to the area).

### Item 2 — Work orders follow the chain
- **Head office sends a work order to a ZONE**, never to a person: new status **"With zone office"** (`zone`); "Waiting
  for a zone" (`open`) only while the area is still "Unassigned" and no zone was chosen. Head office may re-route an order
  to another zone (`POST /workorders/{id}/zone`; the old zone's assignee is cleared); it always sees who has it (zone, who
  sent it, the assignee and who assigned them).
- **That zone's Zonal office assigns it** to one of its Field staff of the order's department (item 5); re-assigning
  says "re-assigned from … to …" in the audit log and keeps the previous person in the timeline.
- **Status flow:** Waiting for a zone → With zone office → Assigned → Visited → Notice drafted (Revenue) / Fixed
  (Electrical) → Closed; No issue found from any of the first four. Head office can still move a visited order on.
- **Demo orders:** the 9 Ward 29 orders now read: sent to North zone by the person who made them (Coimbatore
  Commissioner for the Electrical ones, North Zone AC for the Revenue ones), **assigned by North Zone AC (demo)**; the three
  Electrical orders moved to north.electrical1 (with their recorded visits). Timelines got the "Sent to zone" step at the
  creation time. One system note row in the audit log records the change (#1837).

### Item 3 — Who sees which page (server + rail + routes)

| Page | Head office | Zonal office | Field |
|---|---|---|---|
| Explore (the map) | its corporation | its zone | — (a small plan inside each visit) |
| Review | its corporation | its zone | — (its questions are in My work) |
| Orders (work orders, notice list) | its corporation; sends to zones | its zone; assigns its staff | — |
| Under the Hood | yes | **no** — "This page is for Head office." | no |
| Trust | yes | **no** — "This page is for Head office." | no |
| Jobs | its corporation's analyses | no — "This page is for Head office." | no |
| Settings | yes | no — "This page is for Head office." | no |
| Audit | its corporation | its zone | no |
| My work (`#/field`) | no — "This page is for field staff, on their phones." | no | **only this** |

- The API refuses the same (Under the Hood and Trust are Head office only now: `auth.POLICY`; "Not allowed: Under the
  Hood is for Head office." / "Trust is for Head office."). Links into Hood / Trust (the "How do we know?" links, the
  command palette, the question help) are offered only to Head office.
- A page a role may not open shows the page name and one plain sentence; **no status code, no "the server answered"**.
- Field is always at **`#/field`**: opened or sent to any other address (e.g. `#/hood`), it goes back to `#/field`.
- **Guided tour per role:** only steps of pages the role can open. Head office: key numbers → a building → Review →
  Work orders → Analyse → Jobs → Trust → done (8 steps). Zonal office: key numbers → a building → Review → Work orders →
  done (5; no Analyse, Jobs or Trust). Field: its own 3-step tour (Your site visits → Four short steps → That's it), once
  on the first visit and from the "?" in its header.

### Item 4 — Account menu
- The rail's bottom role item (initials that turned into "sign out" on hover) is gone; so is the top bar's sign-out icon.
- **Top right on every page:** an initials badge + the name; it opens a panel with the name, user name, role (+ title),
  department (Field), zone ("Whole corporation" for Head office), corporation and **Sign out**. On Explore with a side
  panel open it keeps the badge and drops the name; measured at 1366 × 768 with "What stands out" open: the panel sits at
  x 634–934, y 57–334 (fits). On the other pages it floats on a solid pill.

### Item 5 — Departments for Field staff
- Each Field user has a **department**: Revenue (Bill Collector / Revenue Inspector), Engineering – Electrical
  (electrical engineering staff), Town Planning (Building Inspector) — migration 017 `users.department` (required for
  Field; the existing Field users became Revenue).
- **"Assign to" offers only staff of the order's department** (dark stretch / pole or streetlight → Electrical; property
  findings → Revenue; plan checks → Town Planning) and the server refuses a mismatch: 422 "North Bill Collector 1 (demo)
  works in Revenue; this work order is for Engineering – Electrical. Choose someone from Engineering – Electrical." Bulk
  "assign all to" is offered only when every new order is for one department, and refused otherwise.
- New demo user **north.electrical1** ("North Electrical 1 (demo)", Field, Engineering – Electrical, North; title "Junior
  Engineer (Electrical)"); WO-N-0007 / 0008 / 0009 moved to them.
- **Settings** shows each Field user's department and changes it; the add-user form asks for it (titles per department).
- **The engineering titles are placeholders — confirm with the corporation:** "Junior Engineer (Electrical)",
  "Assistant Engineer (Electrical)", "Electrical Inspector", "Building Inspector", "Town Planning Inspector" (as the
  department names already were, D71).

### Item 6 — The Field visit: a 4-step phone flow
For a person standing in the street; English (Tamil comes later); icons first, few words, touch targets ≥ 48 px (the
answer cards 64 px, the step buttons 56 px), no technical text (no "How do we know?", percentages, detector tags, box
names, angles or "Live 360°": the photo shows only this building's orange outline).
1. **Find it:** the street in large type and "About 36 m from the camera" (nearest analysis camera), the photo with the
   building outlined, the small plan (this building; **"You are here"** once location is on), **Navigate** (opens Google
   Maps walking directions to the spot in a new tab; nothing is requested by the app) and **Where am I?**.
2. **Answer:** the question in large type ("Is this building here?"; a pole / streetlight / dark stretch has its own),
   the finding in one line, then three big cards: **Yes, it's here / Not there / Different** ("Yes, it's dark / No, the
   lamps work / Different" for a dark stretch). "Different" opens quick choices: **More floors** with a − / + counter, **Now a
   shop / Now a house**, **Bigger building**, **Other** (a few words).
3. **Photo:** a large camera button (the phone's camera), a preview and **Retake**; location optional (it needs https).
4. **Check and submit:** the place, the question, the answer (+ what differs), the photo, the location, an optional note;
   **Submit visit** stays disabled until the answer (and, for Different, a choice) and the photo exist, and the box says
   what is missing ("Take a photo (step 3)").
- "Step 2 of 4" with a 4-part bar on every step; Back / Next at the bottom of the screen. Then "Visit sent".
- **Server:** `details` on `POST /workorders/{id}/visit` (stored as `work_orders.field_details`); "Different" needs at
  least one choice (floors 1–60; shop → house and house → shop are exclusive; Other needs a note); the audit row lists
  the choices, never the note text. The order then shows "What differs: 3 floors seen; now a shop (was a house)".
- 390 × 844 first; the same flow on a desktop (centred, 680 px).

### Item 7 — Readability and the technical-text sweep
- **Drop-down lists:** the colour scheme follows the mode and every `option` gets the surface and ink colours (selected =
  a solid sodium tint), so a native list is never light grey on white (e.g. the Audit "Role" filter, Settings).
- **Strings changed** (developer text → plain words):

| Where | Before | After |
|---|---|---|
| Settings › Areas and zones | "Saved to the database and to data/org/zones.json." (the API also sent the path) | "A change is saved at once." (no path in the answer) |
| A page the role may not open | "Jobs isn't open to you · Not allowed: … · The server answered 403." | "Jobs · This page is for Head office." (and the other pages' sentences above) |
| Any failed request (app-wide) | "API unreachable" · "HTTP 500" | "The server isn't answering. Try again in a moment." · a plain sentence by kind ("Something went wrong on the server. Try again in a moment.") |
| Any 422 with field errors | a raw list (shown as "[object Object]") | "Some of the entries aren't valid. Check them and try again." |
| Report download | "Couldn't make the report (the API answered 403)" · "The API is not reachable." | the server's own sentence · "The server isn't answering. Try again in a moment." |
| Audit CSV export | "Couldn't export (the API answered 500)." | the server's own sentence · "Couldn't export: the server isn't answering." |
| Notice list PDF / Excel | "HTTP 403" | the server's own sentence |
| Drive the street | "Couldn't load the drive: the API didn't answer." | "Couldn't load the drive. Close it and try again." |
| Examples sheet | "The API may be restarting; try again in a moment." | "Couldn't load the examples. Try again in a moment." |
| Side panel | "…: the API didn't answer." | "…: the server didn't answer." |
| Trust | "Couldn't load the model card from the API." | "Couldn't load the accuracy figures." |
| Evidence photo | "Street View photos need the Google Maps browser key (not set on the API)" | "Street View photos can't be shown on this server." |
| Evidence photos | "…: the API didn't answer." | "…: the server didn't answer." |
| Bulk work orders › Skipped | "w1252504670: WO-N-0001 is already open" (an internal id as the label) | the reasons only, grouped: "WO-N-0001 is already open", "3 × This building matches the register: there is nothing to act on." |
| Analyse / Settings errors | "Not allowed: This street is …" | "This street is outside Coimbatore Corporation." (no prefix) |
| Settings › add user | "user name: 2-40 characters, a-z, 0-9, dot, dash or underscore" · "role must be head, zonal or field" · "no such user in your corporation" · "only a Zonal or Field user moves, …" | "A user name has 2 to 40 characters: small letters, digits, dot, dash or underscore." · "Choose a role: Head office, Zonal office or Field." · "That user is not in your corporation." · "Only a Zonal or Field user moves, and only to a zone of your corporation." |
| Field visit | "result must be one of ['confirmed', 'not_found', 'different']" | "Choose an answer: Yes, it's here / Not there / Different." |
| Assigning | "assign to an active Field user" · "that Field user works in another zone." | "Assign it to an active Field user." · "That Field user works in another zone." |
| Order timeline / detail | "GPS recorded" · row "GPS" | "location recorded" · row "Location" |
| Under the Hood › Street names | "All 1 streets have one name in our sources." | "The street has one name in our sources." |

- **Under the Hood at 1366 × 768** (every area of each corporation, rendered 1366 px wide and checked section by section;
  an automatic probe found nothing because the cases below don't overflow their own element):
  - Step 05 "Signs read" funnel: a short bar's label ran off the bar, half on the orange ("also found o|n Google Maps"),
    and the numbers wrapped ("2,031 / crops"). Now a label that doesn't fit sits after its bar, and the number column is
    wider and never wraps. Before: `docs/screenshots/polish1/hood_signs_funnel_before_night.png`.
  - Compare: the title said "Three runs, side by side" over 7 runs (now "All 7 runs, side by side"); "373 + 9 seen only
    by camera" wrapped into three mono lines and the dates into two (now a small line under the number; dates on one
    line; labels get the free width).
  - Businesses vs OpenStreetMap: the "(names didn't match)" note squeezed the labels into two lines (now its own column).

### Item 8 — Design pass on the new pages
Night Survey tokens only (DESIGN.md), no new visual language.
- **Settings:** proper section headings; the area table with fixed columns; the users table with fixed columns and a
  department column (dot + short name); a separate **"Add a user"** section with labelled fields in a 3-column grid
  (Full name, User name, Password / Role, Zone, Department / Title, Add user) instead of the cramped one-row form; success
  and error messages in their own tone.
- **Orders:** count tiles on one row at 1366 (short labels "No zone yet", "With zone", "Notice", "No issue"; the full name
  on hover); "Assigned to" shows who has it at every stage ("with North zone office"); the detail shows Zone (who sent it,
  when) and Assigned to (who assigned it, when); route / assign controls by role.
- **Notice list:** wider number columns, the work-order number never broken across lines.
- **Account menu, Field app:** as items 4 and 6. Audit: dropdown colours (item 7); otherwise unchanged.
- **The `.btn` height trap:** `.ns .btn` is plain CSS and silently overrides Tailwind's `h-…` / `text-…` / icon sizes, so
  the Field buttons first came out 34 px tall; the Field app now uses explicit touch-target classes (`tap`, `tap-lg`,
  `tap-md`, `tap-icon`, `tap-square` in `index.css`).

### Item 9 — The Coimbatore Head office demo user renamed
- `commissioner` → **`coimbatore.commissioner`**, display name **"Coimbatore Commissioner (demo)"**: the database (its
  sessions ended), the git-ignored passwords file (same password, new key), `tools/seed_org.py`,
  `tools/seed_workorders_demo.py`, `tools/regression.py`, the tests, README, this file and the manual checklist.
- **Audit rows are append-only:** the old rows keep "commissioner". One system note row (#1835): "system renamed the demo
  user commissioner to coimbatore.commissioner (Coimbatore Commissioner (demo)); earlier log rows keep the old name".
  `tools/audit_mark_tests.py` and `tools/audit_record_marking.py` keep the old name on purpose: they match those old rows.

### Key numbers
- **No finding number changed:** Ward 29 still **373 · 22 · 54 · 11 · 168 · 221** (regression and screenshots).
- Frames (live): Coimbatore Commissioner → Coimbatore box 76.8636–77.0708 E, 10.9094–11.1085 N, 7 areas; Tiruppur → its
  16 × 16 km box, 1 area; North Zone AC → 76.9699–76.9868 E, 11.0273–11.0379 N (Ward 29), 1 area; South Zone AC → empty.
- Analyse at a Tiruppur point as Coimbatore Commissioner: 403 "Not allowed: This street is outside Coimbatore Corporation."
- Work orders (Head office, North): 9 all · 0 waiting for a zone · 0 with zone office · 3 assigned · 2 visited · 1 notice
  drafted · 1 fixed · 1 closed · 1 no issue found · 1 overdue; Revenue 6, Electrical 3, Town Planning 0. north.field1:
  WO-N-0001…0006 (2 to visit); north.electrical1: WO-N-0007 (assigned), 0008 (fixed), 0009 (closed).
- Audit: three system note rows #1835 (rename), #1836 (north.electrical1 created), #1837 (demo orders re-routed); chain
  intact before (1,834) and after (1,837) the tool.

### Limits
- The "corporation boundary" is the **D53 city box** (the OSM city boundary + 550 m, a rectangle; Tiruppur has no city
  boundary in OSM: 16 × 16 km around the city node). The dimming and the Analyse check use that rectangle, so a street just
  outside the real boundary but inside the box is accepted, and the mask is square.
- Zones have no outlines: a Zonal office is framed on the extent of its analysed areas; an area is in a zone only by
  Settings (or the file), never by its position.
- Department and title names, and the notice rules, are placeholders to confirm with the corporation.
- A Field user's department can be changed in Settings while they hold orders of the old department; their open orders
  keep them (the next re-assignment checks the department).
- The Field app is English only; GPS needs https (on the laptop's plain-http address "Where am I?" says so); Navigate opens
  Google Maps in a new tab (a Google page, outside the app).
- The re-routed demo orders' "Sent to zone" step carries the creation time (it was not a separate action then); the audit
  log has the real history and the note row.
- A native drop-down list is drawn by the system: its colours are set, but screenshots can't capture an open one (the
  "list open" screenshots show it opened in place with the same option colours).

### Checks (15 Oct, test copy)
- **API tests:** new `tests/test_d72_polish1.py` (9 tests): corporation isolation (each Head office's areas and covered
  city, Analyse refused at the preview / estimate / job / polygon with the exact sentence, accepted inside), a Tiruppur job
  invisible to Coimbatore and its delivered area tagged `tpcmc_unassigned` in the database and the file (cleaned up after),
  the frames (corporation, zone, empty zone, Field refused with no status code in the sentence), the chain (Head office can't
  name a person; the zone office assigns; a wrong department refused with the plain sentence; re-assignment logged as
  "re-assigned from … to …"; re-routing to South clears the assignee, North loses it, South gets it; "Unassigned" refused;
  another corporation and a Zonal office can't re-route), department-filtered assignees and bulk, page access per role with
  the plain messages, Settings departments, the rename (users, the note row, old rows kept, seed and regression files), and
  the Field submit validation (8 refusals with their sentences, photo required, "Different" details stored and shown,
  the audit row has the choices and not the note). **9 passed.** D69 + D71 tests updated where the rule changed (Head
  office no longer assigns people; Zonal office has no Hood / Trust; Electrical orders need Electrical staff): **47 passed**.
  Tests that analysed a made-up street outside every city switch the city check off for themselves; the shared test polygons
  moved into Coimbatore. **Whole backend suite: 640 passed, 1 skipped** (a first run, before the fixes for the new rules, had 11 failures, all from them: tests analysing a made-up street outside every city, and Tiruppur test jobs listed through the Coimbatore client; fixed as above, then the affected files 161 passed). `npm run test:ui`: 28 passed.
- `npm run typecheck`, `npm run build`: pass.
- `tools/regression.py --only ABD` (Head office of each corporation, Coimbatore = coimbatore.commissioner): **ALL PASSED,
  67 checks** (as D71), no answer changed.
- **Screenshots** (`web/scripts/polish1-shots.ts`, Night and Daylight) → `docs/screenshots/polish1/`: each role's first
  screen at 1366 × 768 (Coimbatore and Tiruppur Head office, North Zonal, South Zonal = the empty state, Field), the Head
  office map with the outside dimming and the Analyse refusal, the Field list and the four steps at 390 × 844 and on a
  desktop (step 2 with "Different", step 4 with and without the photo; nothing submitted), the Field tour and the Electrical
  user's list, the account menu (Explore with a side panel, Orders), a page Zonal may not open, Settings / add user / an
  open list, Audit / an open "Role" list, Orders as Head office and Zonal office with details, the notice list, Under the
  Hood (sign funnel before and after, Compare, OpenStreetMap panel).
- **Google:** Maps JS map loads **20** (the 8 first-screen shots twice: once with the map's cloud style blocked by the
  script's host list, then with it; + 4 probes). Street View images, Places and Geocoding: **0** (blocked throughout; the
  evidence photos in the shots show "No Street View image for this view"). Everything else ran with Google blocked.

### Files changed
- Backend: new `migrations/017_polish1.sql`, `tests/test_d72_polish1.py`; `app/auth.py` (department and city on the
  user, city boxes, `need_in_city`, Hood / Trust Head office only, `/org/frame`, `/workorders/{id}/zone` rules),
  `app/orgapi.py` (`can`, `/org/frame`, departments and titles, assignees by zone + department, plain messages, no file
  path), `app/jobs.py` (Analyse inside the corporation, job corporation, lists and actions per corporation, new areas
  tagged), `app/workorders.py` (the chain, `zone` status, re-route, department match, visit details, question, camera
  distance, timeline order), `app/audit.py` (sent to zone, re-assigned, system note), `app/main.py` (`/mapdata` per city);
  tests `conftest.py` (departments, the Head office of a point's / a job's city), `test_d69_roles.py`,
  `test_d70_audit.py`, `test_d71_workorders.py`, `test_d40.py`, `test_d53.py`, `test_pick_drive.py`, `test_p5.py`,
  `test_p6.py`, `test_p6b.py`, `test_extras.py`.
- Tools: new `tools/polish1_data.py` (the rename, north.electrical1, the demo re-route, the note rows; guarded, once);
  `seed_org.py`, `seed_workorders_demo.py`, `regression.py`.
- Web: new `components/AccountMenu.tsx`, `scripts/polish1-shots.ts`, `scripts/overflow-probe.ts`, `scripts/tall-shot.ts`;
  `App.tsx`, `index.css`, `api/auth.ts`, `api/client.ts`, `api/workorders.ts`, `components/Rail.tsx`, `TopBar.tsx`,
  `Tour.tsx`, `WorkOrder.tsx`, `EvidencePhoto.tsx`, `EvidenceViews.tsx`, `HowWeKnow.tsx`, `CommandPalette.tsx`,
  `QueryHelp.tsx`, `ReportButton.tsx`, `DrivePanel.tsx`, `ExampleSheet.tsx`, `Panel.tsx`, `OsmPanels.tsx`,
  `StreetNames.tsx`, `viz.tsx`, `map/MapView.tsx`, `map/analyse.ts`, `pages/Field.tsx` (rewritten), `Settings.tsx`
  (rewritten), `WorkOrders.tsx`, `Audit.tsx`, `Hood.tsx`, `Trust.tsx`, `store/ui.ts`.
- Data / docs: `data/org/departments.json` (note), README, DECISIONS D72, this entry (and the rename in D69–D71 above),
  `docs/MANUAL_CHECK_UPDATES_3.md` (section J; rows in 0, A, C, D, E, F, I changed).

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: the account menu is top right (not on the rail); Zonal office has no Under the Hood or Trust; Field
  has a 4-step visit at `#/field`; the map opens on the user's corporation or zone.
- 04_BACKEND_DB_WORKER.md: migration 017 (`users.department`, work-order status `zone`, `field_details`); `/org/frame`,
  `/workorders/{id}/zone`; Analyse only inside the user's corporation.
- 08, D69 "Role × endpoint": Under the Hood and Trust are Head office only now; D71: Head office no longer assigns a Field
  user (it sends the order to a zone).

---

## 15 Oct 2026 · D73 — Exact city, zone and ward geography; automatic placement and routing; three fixes; the Platform admin's "Add a city"

Done in the test copy (project ref `vasrdiqjlhksciwavbjw`; the live-project guard checked before every database write),
branch `geo-admin` (from `polish1`). Rule for everything automatic: exact and rule-based (a point inside a polygon, the
longest length inside a polygon, an official list); never a probability or a guess; missing data is said plainly and
falls back to manual.

### Item 1 — Fix: a fixed top bar on every page
- **What.** The account badge used to float over the page and the page scrolled under it (seen on Audit). Every page
  (Review, Orders, Under the Hood, Trust, Jobs, Settings, Audit) now has a 52 px top bar: the page name and the
  corporation (a zonal office: "North zone · Coimbatore City Municipal Corporation") on the left, the account menu on the
  right. The page scrolls in the space below the bar, so nothing can slide under the badge.
- **Measured** (`web/scripts/geo-admin-shots.ts topbar`, 1366 × 768, each page scrolled to the bottom, Night and
  Daylight): bar y 0–52, the page starts at y 52, the badge at y 6–46; what lies under the badge's centre is the badge
  itself on all 7 pages × 2 modes. The Orders detail panel's height follows (100vh − 228 px).

### Item 2 — Fix: Zonal's empty map, the real cause
- **Reproduced** (`web/scripts/zonal-repro.ts`, GPU Chrome as the owner's): a clean profile → north.zonal opened framed on
  Ward 29 (zoom 15.8, findings drawn). **Another user first, in the same tab:** coimbatore.commissioner signs in, signs
  out, north.zonal signs in → the map stayed on Coimbatore at **zoom 11.66** (the Head office's view; at that zoom no
  finding is drawn, only Ward 29's small glow) — "empty". Signing out from a page (e.g. Settings) also left north.zonal on
  `#/settings` ("This page is for Head office"). A reload in between did NOT show it (only `localStorage` survives).
- **Cause.** Sign out cleared the server data cached in the tab but not the *view* kept in memory: the camera, the page,
  the selection. The map is mounted again after sign-in; it took the kept camera as "returning to a view" and skipped
  its opening flight to the new user's corporation / zone; and the area (Ward 29) had not changed, so no area flight
  either.
- **Fix.** `useUi.forgetView()` (camera, page → Explore, selection, question, panels, ward filter) runs after Sign out has
  finished (after the sign-in page is up, so the old map asks for nothing more) and when a session ends under the app
  (401). Measured after the fix: both "another user first" cases → zoom 15.80 on Ward 29 (before the zone frame below
  existed), address `/`; no request for the old user after sign-out. With item 9 the Zonal map now opens on its zone's
  outline: clean profile and after another user both at the same camera (zoom 12.8, North zone, its 5 areas glowing).

### Item 3 — Fix: strong passwords
- **Rule** for every NEW or RESET password (Settings › Add a user, a reset, "Add a city"'s temporary password, a user's own
  change): at least 10 characters, an uppercase letter, a lowercase letter, a digit and a special character, and not
  (containing) the user name. One plain sentence says what is missing ("The password needs an uppercase letter, a digit
  and a special character (such as ! # @ -)."); the add-user form says the rule under the field and checks it as you type
  (`web/src/lib/password.ts` = `auth.password_problem`). Existing demo passwords are left as they are.
- **Hashing confirmed:** bcrypt, cost 12 (`$2b$12$…`, `auth.hash_password`), never stored or logged in clear.
- **Temporary password** (a new city's first Head office user): `users.must_change_password`; until changed, the API
  answers every request except `POST /auth/password` with "Choose a new password first: you signed in with a temporary
  one."; the app shows only "Choose your own password". A change ends the user's other sessions.

### Item 4 — Sources and the Gazette lists
- **Gazette:** TN Government Gazette Extraordinary No. 594, 14 Dec 2021, Part II—Section 2 (MAWS), notifications I–XVII
  (stationeryprinting.tn.gov.in). Its two-column table comes out of the PDF interleaved; `tools/parse_gazette_594.py` reads
  each notification as two ordered streams and accepts it only when the lists are an **exact partition** of wards 1..N and
  their number equals the committees constituted. All **17** corporations pass (Greater Chennai 200 wards / 15 zones …
  Salem 60 / 4: Suramangalam, Asthampatti, Ammapettai, Kondalampatti … Karur 48 / 4). Coimbatore North = 1–4, 10–15,
  18–21, 25–30 (as in the brief). Files and a README in `data/boundaries/gazette/`.
- **Ward shapes** (`tools/import_boundaries.py`; raw files + README + `validation.json` per city in `data/boundaries/`):

| City | Source | wards | shapes | overlaps | gaps | zones vs Gazette | Used |
|---|---|---|---|---|---|---|---|
| Coimbatore | OpenCity "Coimbatore Wards Map 2024" (KML) | 100 = 1–100 ✓ | ✓ | ✓ none > 100 m² | ✓ one piece | ✓ ward by ward | **yes**: 100 wards, 5 zones, outline 258.39 km² |
| Madurai | OpenCity "Madurai Wards Map 2024" | 100 ✓ | ✓ | **✗ wards 14 and 33 overlap by 141 m²** | ✓ | ✓ | **no**: zones from the Gazette, manual; approximate outline |
| Trichy | OpenStreetMap: rel 1553009, 5 zones, 65 wards | 65 ✓ | ✓ | ✓ | ⚠ 2 pieces | ✓ every ward in its Gazette committee (I–V) | **yes**: 65 wards, outline 149.89 km² |
| Tiruppur | none found | — | — | — | — | — | **no**: 4 Gazette zones, manual; approximate outline |

- **Licence notes stored with every ward:** OpenCity: "Public Domain per OpenCity, source Esri India Living Atlas; licence
  to be confirmed"; OpenStreetMap: "© OpenStreetMap contributors, ODbL 1.0".
- **Changed after seeing the results (said plainly):** the gaps check became a *warning* after the Trichy result: OSM's 65
  wards leave a 2.80 km² strip of the OSM corporation relation (the river channel between Srirangam, wards 1–7, and the
  rest, ~0.5 km wide) in no ward. A gap only leaves a point in no ward ("outside every ward", handled by hand); an overlap
  would put one point in two wards, so overlaps still fail (Madurai). The 100 m² thresholds were set before running.

### Item 5 — Tables and outlines (migration 018)
- `corporations` + `outline` (MultiPolygon), `outline_kind` (wards | osm | approximate), `outline_note`, `wards_source`,
  `gazette`, `created_by`; `zones` + `outline` (union of its wards), `gazette_committee`, `gazette_wards`; new `wards`
  (number, name, zone, polygon or none, source, source URL, source date, licence note); `placements`; `user_wards`;
  `area_zones.rule` / `share`; `work_orders.ward_id` / `route_rule` / `needs_person`; the `platform` role (no
  corporation, no zone) and `users.must_change_password`.
- Zones created from the Gazette: Coimbatore keeps North / East / South / West / Central (+ Unassigned); Madurai East,
  North, Central, South, West; Trichy and Tiruppur "Zone I" … (the Gazette names no committee there).
- **The corporation outline replaces the stored rectangle** for the city isolation, the map dimming (one Google polygon
  whose holes are the outline's rings) and the Analyse check (the server: `shapely` point in polygon on the exact outline;
  the app: the same rule on the same outline, so both say the same). Madurai and Tiruppur keep their square, now labelled
  "Outside Madurai Corporation (approximate outline)".

### Item 6 — Automatic placement
- **Rules** (`backend/app/placement.py`, PostGIS): building, pole / streetlight, business read from a sign: the ward whose
  polygon covers its point (a point on a shared border: the lower ward number) — "point in ward"; a possible dark stretch:
  the ward holding the longest part of its line — "longest length in ward" (with the share); none: "outside every
  ward"; a corporation without ward boundaries: "no ward boundaries". Zone = the ward's zone.
- **An area's zone** = the zone holding most of its analysed street length (`streets.geom` ∩ zone outline), recorded as
  "automatic from ward boundaries" with the share; run when the worker delivers an area; a Head office choice in Settings
  is recorded as "set by Head office" and kept on later runs.
- **Re-placed once** (`tools/place_findings.py --apply`, audit row #3646): 11 areas; **1,915 findings, 1,792 in a ward**
  (1,758 point in ward, 34 longest length in ward; 123 "no ward boundaries": Madurai's Vadakku Masi Veethi and Tiruppur's
  Uthukuli Road); 0 outside every ward. 9 areas got their zone automatically: Ward 29 (both runs) North 100 %; 3rd Street
  Sridevi Nagar, Kattabomman Street Extention, Unnamed road near 5th Street, Unnamed road between Bharathiar Road and …
  North 100 %; Rathinapuri (Sanganoor) Main Road Central 100 %; Sanganur Road Central 88 %; Trichy's Bharathidasan Salai
  Zone IV 100 %. **One manual choice changed:** "3rd Street, Sridevi Nagar" had been set to East by hand; all of its streets
  lie in North. A stale zone tag of a deleted test area was removed.
- **Ward 29** (373 · 22 · 54 · 11): all **373 buildings in Ward 29 / North**; 252 of 262 poles / streetlights, 4 of 23
  businesses read from a sign and 10 of 11 dark stretches too. The other 30 lie **in Ward 30 (also North)**, all on Sathy
  Main Road, which is the Ward 29 / 30 border: 10 poles / streetlights (asset-0053, -0062, … on the road's east side), 19
  businesses read from a sign (their positions are approximate) and the dark stretch gap60-001 (97 % of its length in
  Ward 30). Listed by `tools/place_findings.py`; none moved by hand.

### Item 7 — Field users' wards and automatic routing
- **Settings:** each Field user has a department and the wards they cover (a ward picker with the zone's Gazette wards).
  Head office edits every Field user; **a zonal office now opens Settings for its own zone's Field staff only** (department
  and wards; no areas, accounts or passwords — the API refuses those with "A zonal office sets only the department and
  wards of its own Field staff."). A ward of another zone is refused ("Ward 76 is in another zone: …"). Demo
  (`tools/geo_admin_data.py`, audit rows #3650–3652): north.field1 (Revenue) Wards 29, 30; north.electrical1 (Electrical)
  Ward 29.
- **Routing** (`backend/app/autoroute.py`): the finding's ward → its zone → the one active Field user of that zone and
  the order's department who covers the ward: **exactly one → assigned**, labelled **"auto: Ward 29 · Revenue"**; nobody,
  more than one, or no ward → nobody is chosen and the order waits in the zonal office's **"Needs a person"** list (a tile
  "No person" on Orders, a filter) with one sentence ("Nobody in North zone covers Ward 30 for Engineering – Electrical.
  Choose a person, or give someone Ward 30 in Settings." / "2 people cover Ward 29 for Revenue (…). Choose one."). No
  load balancing, no nearest person.
- Head office still chooses any zone (the order form offers "North (Ward 29: automatic)" first; another zone sends it there
  and the rule runs again there). The zonal office can always (re-)assign: "chosen by North Zone AC (demo)". A zonal office
  can't make an order for a finding in another zone's ward (422, one sentence). Bulk: each finding to its own ward's zone;
  the preview says how many go automatically and how many will need a person.
- **Audit:** the create / bulk / re-route rows carry `route_rule` and the rule in words; the order's timeline shows
  "Assigned" by "automatic (ward + department)".
- **Examples (real orders made by north.zonal, 15 Oct):** WO-N-0010 "Building not in the property register", 4th Street,
  Tatabad / Vinobaji Street, Ward 29 → **Assigned to North Bill Collector 1 (demo), auto: Ward 29 · Revenue** (audit
  #4590); WO-N-0011 "Pole not in the asset register", Sathy Main Road, Ward 30 → **With zone office, needs a person**
  (#4591). A preview of "Create work orders for these 22" (not in the register) now says 19 new, all 19 automatic to North
  Bill Collector 1 (3 skipped: WO-N-0001, -0002, -0010 already open).

### Item 8 — Map and panels
- **Layers › Boundaries: "Zones"** (subtle zone fills with their outline and "NORTH ZONE"-style labels at city / area zoom)
  and **"Wards"** (outlines and "W 29" labels); off by default; from `GET /org/geography` (simplified to ~2 m for drawing).
- **Ward filter** in Explore (next to the area switcher: "All wards" / the area's wards with their zone and count) and in
  Orders (a Ward column filter). In Explore it filters the map, the key numbers, the lists, charts and panels with the
  same placement (Ward 30 on Ward 29's area: 0 · 0 · 0 · 1 dark stretch; Ward 29: 373 · 22 · 54 · 10); the chosen ward's
  outline is drawn in sodium; the whole-area notes (Overture estimate, camera-only buildings) are hidden while it is on.
- **Counts by zone and ward:** "What stands out" › "By zone and ward" (the area's zone and how it was decided, a row per
  ward and per zone; a click filters to that ward); the PDF has a "Where the findings are · By zone and ward" page (Ward 29:
  20 pages, was 19), the Excel a "By zone and ward" sheet.
- **The Zonal map is framed on the zone's real outline** (`/org/frame` `zone_outline`), everything outside the zone dimmed,
  "Outside North zone ↑". South (no area yet): framed on South's outline with its empty-state card.

### Item 9 — The Platform admin and "Add a city"
- New role **Platform admin** (the state / vendor team): `GET /platform/corporations` and `POST /platform/cities` only;
  every other route refuses it (deny by default), and it has its own page (no rail, no map): "Corporations" (outline kind
  and km², zones, wards with a shape, Head office users, the database size) and "Add a city".
- **Add a city** (city + commissioner's name) → the server, by the rules above: (1) the OSM corporation boundary
  (admin_level 8 named after the city, in Tamil Nadu), flagged when missing or suspicious (not closed, several matches, area
  outside 10–500 km²); (2) zones + ward lists from the stored Gazette data; (3) ward shapes only from OpenCity
  ("<city>-wards-map") then OSM admin_level 10 inside the outline, each through the five checks; (4) the Head office user
  "<city>.commissioner" with a temporary strong password, **shown once**. A checklist line and four rows; "Map data: public
  servers (slower first time)" with the command `backend\.venv\Scripts\python tools\import_osm_local.py --cities <city>`
  (`import_osm_local.py` now takes a city added this way, from its stored outline + 550 m) and the database-size check
  ("Database 288 MB of the free 500 MB; the import stops above 325 MB"). Nothing is imported from the screen. One audit
  row (never the password), visible to the new city's Head office.
- **Salem (run by platform.admin in the test database, 15 Oct, audit #4612):** **Outline ✗ (not found) · Zones ✓
  (Gazette) · Wards ✗ (none found) → zones are manual.** OpenStreetMap has no Salem corporation boundary — only the Salem
  district (admin_level 5) and the Salem / Salem West / Salem South taluks (level 6), which are not the corporation;
  OpenCity has no "salem-wards-map"; OSM wards were not searched (no outline to search inside). Stored: Salem City
  Municipal Corporation, 4 zones (Suramangalam 14, Asthampatti 14, Ammapettai 16, Kondalampatti 16 wards), 60 wards
  (list only, no shape), "Unassigned", and `salem.commissioner` (Salem Commissioner (demo)), temporary password kept only
  in the git-ignored `data/org/demo_users.local.json`. Without an outline, Analyse stays off for Salem.

### Key numbers
- **No finding number changed:** Ward 29 still **373 · 22 · 54 · 11 · 168 · 221** (regression, screenshots).
- Wards loaded: Coimbatore 100 (100 shapes), Trichy 65 (65), Madurai 100 (list only), Tiruppur 60 (list only), Salem 60
  (list only) = 385. Outlines: Coimbatore 258.39 km² (wards), Trichy 149.89 km² (wards), Madurai 428.38 km² and Tiruppur
  254.07 km² (approximate squares). Placements 1,915 (1,792 with a ward).
- Work orders (North): 11 (9 demo + WO-N-0010 auto + WO-N-0011 needs a person); Revenue 7, Electrical 4.
- Audit: system rows #3646 (re-placement), #3650–3652 (platform.admin, demo wards); chain intact (3,652 checked then).

### Limits
- OpenCity's licence for the Esri India layer is "to be confirmed"; Madurai's layer fails one overlap of 141 m² (strict
  rule); Trichy's OSM wards leave the river strip (2.80 km²) in no ward, and the outline (union of the wards) excludes it,
  so a street on that strip is refused by Analyse.
- Businesses read from a sign have approximate positions: their ward is that of the approximate point (19 of Ward 29's lie
  in Ward 30 on Sathy Main Road).
- The register's "in the register, not seen" points are not placed (no position of their own): hidden while a ward filter
  is on. Offline (database down) there is no ward data (no layers, filter or counts).
- Routing names a person only when exactly one covers the ward for the department; ties are never broken automatically.
- "Add a city" calls OpenStreetMap's and OpenCity's public servers and may take minutes; a city without an OSM outline
  (Salem) can't use Analyse until an outline is added. The suspicious-area bounds (10–500 km²) are the platform team's,
  not official.
- The 9 older demo orders keep their hand assignments (no route label; "by hand (made before automatic routing)").

### Checks (15 Oct, test copy)
- **API tests:** new `tests/test_geo_admin.py` (20): weak passwords refused with their sentence (6 cases), a strong one
  accepted, bcrypt cost 12, a weak reset refused; the temporary-password gate and the own-password change; the Zonal frame
  = its zone outline, South framed while empty, sign-ins one after another each get their own frame; point in ward on known
  points (Ward 29 → 29 / North, a Sathy Main Road pole → 30 / North; all 373 buildings in Ward 29; the rest only Ward 30);
  the area → zone rule (Ward 29 North 100 %, Trichy Zone IV, Madurai "no ward boundaries") inside a rolled-back
  transaction; routing: one person → "auto: Ward 29 · Town Planning" (timeline "automatic", audit rule), several → needs a
  person, the zonal office's choice → "chosen by …", nobody (Electrical, Ward 30) → needs a person, Head office re-routes
  to South → the rule runs there; wards of another zone refused, a zonal office's limits; a point inside the old rectangle
  but outside the real outline refused (403 "This street is outside Coimbatore Corporation."); the Platform admin refused
  on 9 other routes and the other roles refused its routes; "Add a city" with the lookups answered by fixed rules (Hosur:
  the exact checklist line, 4 zones, 45 wards, the password rule, 409 on a second try, the audit row without the
  password; everything removed after); Salem as stored by the real run; the Excel / PDF counts by zone and ward.
  **20 passed** (the Salem check skipped until Salem was added, then passed).
- Earlier tests updated where a rule changed on purpose (each marked "geo-admin"): `/org/users` and Settings for a zonal
  office, South's frame now has a box, a stronger test password; the D71 / D72 work-order tests run with nobody covering a
  ward (fixture `manual_routing`, every user's wards put back after) because they check the chain by hand; the two tests
  that move Sanganur Road between zones now put its exact row and `zones.json` back (they had left it "set by Head office"
  in Unassigned); the session teardown removes test areas' zone tags and placements (228 orphan placements and 3 tags left
  by the first run were removed); deleting an area removes its placements. **Whole backend suite: 657 passed, 1 skipped (torch), 3 failed on a dropped database connection** (`DbUnavailable: OperationalError` from the Supabase pooler in two geo-admin password tests, and one D40 job test whose job request met the same drop); **the 3 pass when re-run** (3 passed). An earlier attempt skipped every online test because the database did not answer the session's first probe; it was run again. First full run, before the test updates: 15 failures, all from the rules changed here.
- `npm run typecheck`, `npm run build`: pass; `npm run test:ui`: 28 passed.
- `tools/regression.py --only ABD` (Head office of each corporation, Coimbatore = coimbatore.commissioner): **ALL PASSED,
  67 checks**, no answer changed (Ward 29's PDF 20 pages).
- **Screenshots** (`web/scripts/geo-admin-shots.ts`, `web/scripts/zonal-repro.ts`, 1366 × 768, Night and Daylight) →
  `docs/screenshots/geo-admin/`: the 7 pages scrolled under the top bar; north.zonal's first screen from a clean profile
  and after another user; Zones / Wards layers on Coimbatore (corporation and Ward 29 zoom) and the Layers panel; "What
  stands out" › By zone and ward; the ward filter (Ward 30, Ward 29); Orders with "auto: Ward 29 · Revenue" (list and
  detail), the "No person" list (WO-N-0011), the Orders ward filter; Settings (areas with "Automatic", users with wards,
  the add-user password rule, the zonal ward picker); the Platform admin's corporations before / after, the Salem checklist
  (temporary password masked in the picture), salem.commissioner's "Choose your own password".
- **Google:** Maps JS map loads **24** (zonal-repro 12, geo-admin-shots 12). Street View images, Places and Geocoding: **0**
  (blocked throughout). OpenStreetMap (Overpass) and data.opencity.in were read for the boundaries and "Add a city"; the TN
  Gazette PDF once.

### Files changed
- Backend: new `migrations/018_geo_admin.sql`, `app/geography.py`, `app/placement.py`, `app/autoroute.py`,
  `app/platformapi.py`, `tests/test_geo_admin.py`; `app/auth.py` (Platform admin, outlines in `Org`, point-in-polygon
  isolation, password rule, temporary password, policy), `app/orgapi.py` (frame from outlines, wards, geography, ward
  counts, Field users' wards for a zonal office, own password, password rule), `app/workorders.py` (routing, ward filter,
  needs a person), `app/jobs.py` (placement on delivery; deleting an area removes its placements), `app/audit.py` (new
  actions, the object's corporation), `app/report.py`, `app/main.py` (reports by zone and ward; router); tests
  `conftest.py`, `test_d69_roles.py`, `test_d70_audit.py`, `test_d71_workorders.py`, `test_d72_polish1.py`.
- Tools: new `parse_gazette_594.py`, `import_boundaries.py`, `place_findings.py`, `geo_admin_data.py`;
  `import_osm_local.py` (a city added by the Platform admin).
- Data: new `data/boundaries/` (README; gazette PDF / text / JSON; coimbatore, madurai: KML + dataset metadata;
  trichy: the Overpass answer; validation.json per city; tiruppur: README); `data/org/zones.json` (areas follow the
  automatic zones).
- Web: new `api/geo.ts`, `map/boundaries.ts`, `components/WardCounts.tsx`, `pages/Platform.tsx`,
  `pages/ChangePassword.tsx`, `lib/password.ts`, `scripts/geo-admin-shots.ts`, `scripts/zonal-repro.ts`; `App.tsx` (page
  bar, Platform / password routes, session-end reset), `store/ui.ts` (`forgetView`, ward filter, layers), `api/auth.ts`,
  `api/workorders.ts`, `lib/useAreaData.ts`, `map/MapView.tsx` (outline mask, layers, ward filter), `map/analyse.ts`,
  `components/TopBar.tsx`, `LayerPanel.tsx`, `Panel.tsx`, `KpiRibbon.tsx`, `WorkOrder.tsx`, `AccountMenu.tsx`, `Rail.tsx`,
  `pages/Settings.tsx` (rewritten), `pages/WorkOrders.tsx`.
- Docs: README, DECISIONS D73, this entry, `docs/MANUAL_CHECK_UPDATES_3.md` (section K; rows in 0, A, E, I, J changed).

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: pages have a fixed top bar; a zonal office opens Settings (its Field staff's wards / department);
  the Zonal map opens on its zone's outline; Layers › Zones / Wards; a ward filter; the Platform admin's page.
- 04_BACKEND_DB_WORKER.md: migration 018 (wards, placements, user_wards, outlines, routing columns, the platform role);
  `/org/wards`, `/org/geography`, `/areas/{slug}/wards`, `/org/users/{id}/wards`, `/auth/password`, `/platform/*`; the
  corporation outline (not the D53 box) decides "inside the corporation".
- 08, D72 Item 1 / Limits: the corporation boundary is no longer the D53 box where wards exist; zones have outlines.

---

## 16 Oct 2026 · D74 — A landing page, a read-only demo, Zonal "Request analysis", the ward border rule, zones in Settings, polish

Done in the test copy (project ref `vasrdiqjlhksciwavbjw`; every database write went through the test-project guard),
branch `landing` (from `geo-admin`). No finding number changed: Ward 29 is still **373 · 22 · 54 · 11 · 168 · 221**. No
retraining, no new Street View analysis.

### Item 1 — Landing page (the signed-out start screen)
- **What.** The app no longer opens on the sign-in form. Signed out, it shows a landing page in the Night Survey style:
  the name, one line ("Street View → verified building, streetlight and sign records for city corporations"), Ward 29's
  six key numbers, a drawing of Ward 29 (the map), "How it works" in six steps (Street View → Detect → Position → Match to
  register → Review → Work order), and the data credits (Google, OpenStreetMap, Overture, OpenCity; registers synthetic).
- **Sign in** is a button at the top right that opens a panel over the drawing (no longer a centred page). **Try the
  demo** opens its three choices in the same place (on a phone: under the button).
- **Language:** English by default; an **EN / தமிழ்** switch sits in the top bar; தமிழ் says "Tamil coming soon" (batch B).
  A Night / Daylight button is there too.
- **The numbers come from the API**, never typed into the page: new public `GET /public/showcase` (`backend/app/showcase.py`)
  = `report.kpis()` of the stored Ward 29 (the same formulas as the app's key numbers; "waiting for review" from the review
  items' current status), plus the drawing: the ward outline (the OpenCity polygon in `data/study_area`), the analysed
  street lines (OpenStreetMap), the 373 building outlines coloured by finding, and the 11 dark stretches, rounded to ~1 m
  (58 KB). No owner, no register field, no photo; nothing asks Google. **The landing page loads no Google map** (the
  drawing is ours), so a visitor costs no Maps load.
- Measured (`web/scripts/landing-shots.ts landing`): 1366 × 768 and 390 × 844, Night and Daylight: horizontal overflow
  0 px; the numbers on screen 373 · 22 · 54 · 11 · 168 · 221 = the API's.

### Item 2 — Demo mode ("Try the demo")
- **Three choices:** Head office (Coimbatore), Zonal office (North), Field (North). Each opens that role's real view on
  Ward 29, signed in as the matching demo account (`coimbatore.commissioner`, `north.zonal`, `north.field1`;
  `auth.DEMO_ACCOUNTS`) through **`POST /auth/demo`** (public). A demo session is flagged in `sessions.demo` (migration
  019), lasts 2 hours, and at most 20 are started per address in 15 minutes.
- **Read only on the server** (`auth.guard`): every request that is not a read answers **"Demo mode — changes are not
  saved."** (403, but the sentence has no number in it; the app shows the sentence). Exceptions that change nothing: sign
  out, questions (`/query`), "opened an object", the integrity check, and a bulk work-order **preview** (creating is
  refused in the handler).
- **The audit chain is untouched by a demo**: the session writes exactly **one row, "demo session"** (`auth.demo`, e.g.
  "coimbatore.commissioner started a demo session (read only, Head office view)"); nothing else it does — opens,
  refused changes, report downloads, sign-out — is written (`audit.build_event` skips a demo principal).
- **Photos in the demo:** no Street View photo or panorama is requested. The evidence photo shows "Street View photos
  aren't loaded in the demo. Sign in to see the evidence photo." (the Field step 1 too); Live 360° is hidden and a
  panorama never opens; the server's own photo checks (`/photos/{pano}` and the evidence API's free metadata look-up)
  read only the 30-day cache for a demo session. The Google map itself loads as for anyone signed in (Maps JS, not Street
  View). Measured over every demo screenshot: **0 Street View requests attempted** by the page.
- **Visible:** a sodium **DEMO** badge + "Head office · read only" / "North zone · read only" and **Exit demo** in every top
  bar (Explore, the pages, the Field app) instead of the account menu. Exit demo = sign out → the landing page.

### Item 3 — First sign-in password change after a reset
- The change-password screen (D73, for "Add a city") already opened for any account flagged `must_change_password`; the
  API refuses everything else until the change. **Already done; verified** (test below).
- **New:** Settings › Users › **Reset password** (Head office): a temporary password (the strong-password rule, bcrypt
  cost 12) that **sets the flag**; the person chooses their own at the next sign-in. Never for oneself, and **never for a
  demo account** (Settings says so for those three). The audit row says "new password (to change at the next sign-in)".

### Item 4 — Zonal "Request analysis"
- **Zonal office:** Explore › **Request analysis** (top bar) → click a street → the card shows its name and ward
  (`GET /requests/check`: the nearest named road within 40 m in the app's own OpenStreetMap copy, the ward by point in
  polygon; nothing asked of Google or OSM's servers) → note → **Send to Head office**. A point outside the zone or the city
  outline is refused in one sentence: "This street is outside North zone. Its own zone office, or Head office, can ask for
  it." / "This street is outside Coimbatore Corporation." (checked again on the server).
- **Status:** Requested → Approved / Declined (Head office, optional note) → Done (Head office). Table `analysis_requests`
  (migration 019), numbers AR-NNNN. New page **Analysis requests** (rail, Head office and Zonal office): count tiles, the
  list, Show on the map; Head office: Approve / Decline; approved: **Open in Analyse** (Explore in Analyse mode at that
  spot: the existing step; nothing is started) and **Mark done**. The rail item carries Head office's count of waiting
  requests.
- **Approving starts nothing:** no job, worker, EC2, Nova or Street View (a test counts the jobs before and after).
- Audit: "requested an analysis of", "approved / declined the analysis request for", "marked done …"; refusals as usual.
- Live (test copy): **AR-0001** and **AR-0005** (Ganapathy - Avarampalayam Road, Ward 29, made by north.zonal from the map,
  approved by coimbatore.commissioner in the screenshots). AR-0002…0004 were test rows (removed).

### Item 5 — The ward border rule (deterministic)
- **Rule** (`backend/app/placement.py`, the single constant **`BORDER_M = 15.0`**): a finding within 15 m (geodesic) of
  ANOTHER ward's polygon — a building / pole / streetlight point, or any part of a dark stretch's line — or a finding whose
  position is approximate (a business read from a sign) is **not routed automatically**. It keeps its placed ward for
  every count; its work order waits in **"Needs a person"** with "**On the Ward 29 / Ward 30 border — confirm ward**" (or
  "Approximate position — confirm ward"), and the zonal office (or Head office) **picks the ward with one click**
  (`POST /workorders/{id}/ward`): the order records who and when, the timeline gets "ward confirmed", the audit log a row
  ("north.zonal confirmed Ward 30 for: …", with the wards offered), and the ward + department rule then runs on the chosen
  ward. A ward of another zone moves the order there. A test checks no other copy of 15 m exists in the routing code.
- **Data** (`tools/border_rule_data.py --apply`, guarded; system row **#5827**): `placements.border_ward_id / border_m /
  approximate` for every area with ward boundaries. All areas: 233 findings within 15 m of another ward, 72 approximate
  (20 businesses are both: the system row's "233 … and 72" counts those twice).
- **Ward 29 / Ward 30 (Ward 29's area): 81 findings now need a person to confirm their ward** — 58 near another ward
  (Ward 29: 36 poles / streetlights, 8 buildings, 3 dark stretches; Ward 30: 10 poles / streetlights, 1 dark stretch) and 23
  approximate businesses (4 in Ward 29, 19 in Ward 30). **All 30 Ward 30 findings** are among them (they lie on Sathy Main
  Road, the border). No count changed: still 373 buildings in Ward 29; Ward 29 373 · 22 · 54 · 10, Ward 30 0 · 0 · 0 · 1.
- **WO-N-0011** (pole asset-0165, Sathy Main Road, Ward 30): was "Nobody in North zone covers Ward 30 for Engineering –
  Electrical…"; now "**On the Ward 29 / Ward 30 border — confirm ward**: it lies within 15 m of the ward border. Choose the
  ward (Ward 29 or Ward 30)…", with two buttons. Not clicked (left for the manual check).
- **gap60-001** (Sathy Main Road, 660 m, 97 % in Ward 30): 0.0 m from Ward 29 → "On the Ward 29 / Ward 30 border — confirm
  ward". Its order **WO-N-0007** is already assigned (North Electrical 1, by hand) and is **kept as it is**; a new order for
  it would wait for the ward. WO-N-0001 (a border building) likewise keeps its person.
- "What stands out › By zone and ward" adds: "81 findings need a person to confirm their ward: 58 lie close to another
  ward and 23 have an approximate position…"; `/areas/{slug}/wards` gives each object's `confirm` text.

### Item 6 — Settings / zones
- **Zones** card (Head office): every zone with its number of areas; **rename** in place (pencil); **Add a zone** ("East
  zone" → "East"; duplicates 409; "Unassigned" can't be added or renamed). `POST /org/zones`, `PATCH /org/zones/{id}`;
  audit rows "added the zone …" / "renamed a zone to … (was …)". Areas are assigned to zones in "Areas and zones" below, as
  before. A new zone has no outline (no wards): its areas are placed by hand.
- **"Unassigned · N"** badge on "Areas and zones" when areas have no zone (CCMC: 0 now, so hidden), and "no zone yet" on
  those rows.
- Plain words only: "bcrypt" → "Passwords are never stored in readable form"; checked by script: no file path, `.json`,
  zone id or "bcrypt" on the page (Night and Daylight).

### Item 7 — Polish
- **Drop-down options:** the D72 rule (native lists follow the mode; options dark at Night, light in Daylight) covers
  every page, including the new ones (they use the same `select`). Already done.
- **Technical text:** the app now drops the server's "Not allowed:" prefix everywhere (one plain sentence); Analyse's
  "server error" / "The API is not reachable." → "Couldn't prepare this street. Try again in a moment." / "The server isn't
  answering. Try again in a moment." No "403" or "server answered" text found in the app.
- **Trust and Under the Hood are Head office only** (rail, direct `#/hood` / `#/trust`: "This page is for Head office.";
  the API refuses too): **already done (D72); verified** for north.zonal.
- **Tour:** skips steps the role can't open — **already done (D72); verified**: Zonal 5 steps, Head office 8.
- **Under the Hood overflow:** the D72 probe (updated for the new sign-in panel) finds none in the 7 Coimbatore areas, and
  all 17 Ward 29 sections were checked by eye. Fixed: **Compare all 7** cut area names to a few letters ("Unnamed road
  betwe…"); the label column is wider and names wrap to two lines (`viz.tsx AlignedBars`, full name on hover).
- **PDF:** page 1 still leads with the key numbers and the coverage line; "By zone and ward" is page 5. **20 pages**
  (unchanged; regression D checks every key number). Already done; verified (`report_page1.png`).
- **Design pass** on Settings, Audit, Orders, Analysis requests and the landing: the new pages use the Orders page's frame
  (eyebrow, display title, lead, count tiles, `btn` styles); fixed during the pass: Settings' action column (Reset password
  wrapped), the request card's send button (wrapped), the demo chooser (clipped under "How it works" on desktop), the
  landing header (text showed through on a phone), the Analysis requests "Waiting" tile (looked selected).

### Item 8 — D67 on this branch
- The D67 sign-link study was missing on `landing`: `studies/sign-link-v2/` (study files) and its entries in this file and
  in DECISIONS were copied from branch `sign-link-v2` (docs and study files only; its screenshot script and its CLAUDE.md
  line were not taken; no app change).

### Item 9 — docs/explainer/09_plain_words_updates.md
- New: everything after the 11 Oct review in plain words (roles, audit log, work orders, Overture coverage, geography,
  border rule, landing / demo, request analysis), each with what it does, a real Ward 29 example, the data source and who
  owns an error; "Still to do" A / B / C.

### Item 10 — the owner's manual check
- No PROBLEM rows were pasted with this batch (the placeholder was left in the brief), so none were worked on.

### Housekeeping
- `just.txt` (credentials) deleted, never committed; `.gitignore` now also covers `.env*` (except `.env.example`),
  `*.local.json` anywhere and `just.txt`.
- New tool `tools/migrate_test.py` (migrations only on the test project).

### Key numbers
- Ward 29: 373 · 22 · 54 · 11 · 168 · 221 (landing, screenshots, regression).
- Border rule: Ward 29 area 81 findings to confirm (58 + 23); all areas 233 near a border, 72 approximate; 1 waiting order
  changed its reason (WO-N-0011).
- Demo: 42 "demo session" rows written during this work (33 by the screenshots / live checks, 9 by tests, marked test); 0
  other rows from demo sessions. Audit chain: **intact, 6,613 entries checked**.

### Limits
- The demo signs in as the three demo accounts, so it shows what they see, including their Audit log and anything the
  owner did with them; it can't change it. A demo visitor sees the real test data, not a copy.
- A demo session reads freely (reports, the Audit CSV): reads are not logged for it.
- Street names for a request come from OpenStreetMap: a lane with no name there is "Unnamed road".
- The border rule uses the ward polygons as they are (OpenCity); a shape error of a few metres moves a finding in or out
  of the 15 m band. Orders already assigned keep their person (WO-N-0001, WO-N-0007).
- A zone added in Settings has no outline: a zonal office of it is framed on its areas, and findings are never placed in it
  automatically.
- Tamil is a placeholder.
- One demo capture (Field, desktop, Night) shows "Loading the photo…": the first evidence answer took over 20 s then; the
  other three Field captures show the demo placeholder.

### Checks (16 Oct, test copy)
- **API tests:** new `tests/test_d74_landing.py`, **12 passed**: the public numbers = `report.kpis` (373 · 22 · 54 · 11 ·
  168) and no register field / photo in them; demo per role (read works; 8 kinds of change refused with the exact sentence,
  no number in it; bulk preview yes, create no; no photo look-up; exactly one audit row); unknown demo role; a demo account
  never flagged by a reset; reset → flag → the user must change first (403 sentence, weak password 422, then works,
  bcrypt `$2b$12$`); request check / refusals / roles; the full request flow with zone and corporation isolation, no job
  started, audit rows; the border constant in one place; border / approximate / inner findings; the counts unchanged; the
  border order waits and the zonal office picks the ward (Field refused, a ward not offered refused, once only, timeline,
  audit); zones add / rename / refusals.
- Changed on purpose (marked D74): `test_geo_admin.py` (`_free` picks findings away from the border; the Ward 30 "nobody"
  check goes through the ward confirmation), `test_d70_audit.py` (the reset row's wording).
  `test_geo_admin` + D69 + D70 + D71 + D72: **all pass** (D74 + geo-admin + D69: 62; geo-admin + D70–D72: 68 after the
  two updates).
- `npm run typecheck`, `npm run build`: pass; `npm run test:ui`: 28 passed.
- `tools/regression.py --only ABD --quick` (C asks Google's Street View search, not allowed): **ALL PASSED, 67 checks**, no
  expected answer changed; Ward 29 PDF 20 pages.
- **Screenshots** (`web/scripts/landing-shots.ts`, `hood-sections.ts`, `hood-scroll.ts`; Night and Daylight) →
  `docs/screenshots/landing/`: landing desktop + phone (top, bottom, Sign in, Try the demo, Tamil note); demo Head office
  (Explore with the badge, a refused change in Settings, Review with no photo), Zonal (Request analysis refused on send),
  Field phone + desktop (list, step 1); request flow (start, outside the zone, picked, sent; Head office waiting and
  approved; zonal list); WO-N-0011 confirm ward; By zone and ward; Settings zones / rename / reset password; Zonal rail,
  #/hood, #/trust; Under the Hood sections, Compare; PDF page 1.
- **Google:** Maps JS map loads **18** (demo shots 12, request / border shots 6); Street View images, panoramas, Places,
  Geocoding: **0** (blocked; the page tried 0 Street View requests). Amazon Nova: 0. EC2: 0.

### Files changed
- Backend: new `migrations/019_landing.sql`, `app/showcase.py`, `app/analysisreq.py`, `tests/test_d74_landing.py`;
  `app/auth.py` (demo sessions, `DEMO_*`, POLICY rows), `app/orgapi.py` (`/auth/demo`, reset flag, zones, `demo_account`,
  ward counts' `confirm`), `app/audit.py` (new actions, demo skipped), `app/placement.py` (`BORDER_M`, `mark_borders`),
  `app/autoroute.py` (confirm rule), `app/workorders.py` (routing, `/ward`, bulk demo), `app/main.py` (routers, demo photo
  cache-only); tests `test_geo_admin.py`, `test_d70_audit.py`.
- Tools: new `tools/border_rule_data.py`, `tools/migrate_test.py`.
- Web: new `pages/Landing.tsx`, `pages/Requests.tsx`, `components/RequestAnalysis.tsx`, `api/requests.ts`,
  `scripts/landing-shots.ts`, `scripts/hood-sections.ts`, `scripts/hood-scroll.ts`; `App.tsx`, `api/auth.ts`,
  `api/client.ts`, `api/workorders.ts`, `api/geo.ts`, `components/Login.tsx` (now the sign-in panel), `AccountMenu.tsx`,
  `EvidencePhoto.tsx`, `EvidenceViews.tsx`, `Explore.tsx`, `Rail.tsx`, `TopBar.tsx`, `WardCounts.tsx`, `WorkOrder.tsx`,
  `viz.tsx`, `map/MapView.tsx`, `map/analyse.ts`, `pages/Settings.tsx`, `pages/WorkOrders.tsx`, `store/ui.ts`,
  `scripts/overflow-probe.ts`.
- Docs: this entry, the D67 entry (copied), DECISIONS D67 (copied) + D74, `docs/MANUAL_CHECK_UPDATES_3.md` section L,
  new `docs/explainer/09_plain_words_updates.md`; `studies/sign-link-v2/` (copied); `.gitignore`.

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: the app opens on a landing page (Sign in is a panel; Try the demo); a zonal office has "Request
  analysis" and the Analysis requests page; border findings wait for a person to confirm their ward.
- 04_BACKEND_DB_WORKER.md: migration 019 (`sessions.demo`, `analysis_requests`, placement border columns, work-order
  confirm columns); `/public/showcase`, `/auth/demo`, `/requests*`, `/org/zones`, `/workorders/{id}/ward`.

---

## 16 Oct 2026 · D75 — The field app on the phone (on-site check, own photo, waiting answers), HTTPS, a version stamp, demo photos with caps, one "Confirm ward" list

Done in the test copy (project ref `vasrdiqjlhksciwavbjw`; migration and every data fix through the test-project guard),
branch `fieldapp` (from `landing`). No finding number changed: Ward 29 is still **373 · 22 · 54 · 11 · 168 · 221**. No
retraining, no new analysis. Nothing was run in `tools/deploy/`; the live server, its database and the Google keys were
not touched (HTTPS for the live server is prepared as files and notes only).

### Item 1 — The field app (phone first, Field role only)
- **Five steps** (`web/src/pages/Field.tsx`, rewritten): **1 My jobs** — big cards (icon, street, what to check, a
  status chip **To visit / Overdue / Waiting to send / Not sent / Sent**, "due …", the distance when known), **Nearest /
  Oldest** first (nearest asks for the phone's location; without it: oldest first, said in one line; the choice is
  remembered on the phone) → **2 Look** — the photo of the place (only this building's outline), the one plain question,
  **Open in Google Maps** (walking directions, Google's own page) and the small plan → **3 Answer** — **Yes / No / Not
  sure**, three 76 px buttons → **4 Add** (optional) — a note and the person's own photo (the phone camera; Retake /
  Remove) → **5 Confirm** — place, answer, location, photo, note (each with Change) and **Send**; then **Sent** with
  "Answered on site ✓" / "Answered off site", or **Waiting to send**.
- **Plain screen:** no work-order numbers, object ids, owner names, page addresses or "How do we know?" — checked on
  every phone screenshot by script (`measure`: page text). English; Night and Daylight.
- **The answer** is `confirmed` (Yes) / `not_found` (No) / new **`unsure` (Not sure)** (migration 020 widens the check;
  D72's `different` stays readable on old visits; the D72 "Different" quick choices are no longer offered). **The photo
  is optional now** (D71–D74 required it): proof of presence is the on-site check below. Old tests changed on purpose
  (marked D75): `test_d71_workorders.test_photo_is_checked_when_sent`, one line of `test_d72_polish1`.
- **On-site check** (deterministic, the server decides): answering asks for the phone's location; `POST
  /workorders/{id}/visit` measures the geodesic distance (PostGIS) from it to the **object**: a building's **outline**
  (its point if it has none), a pole's / streetlight's point, a dark stretch's **line**. Within **`ONSITE_M = 50`**
  (`backend/app/workorders.py`, the one place; the app shows the server's `onsite_rule_m`, a test checks there is no
  other copy) → **"Answered on site"**; farther, or no location (refused, switched off, plain http) → **"Answered off
  site"**, still saved. Stored on the order (`onsite`, `onsite_m`); shown to Zonal / Head office in **Orders** (list:
  "on site" / "off site" under the status; detail: "Answered on site ✓ · 0 m from it when answering (on site = within
  50 m)"), in the order's timeline ("answer: yes · on site (0 m)") and in the **audit log** ("north.field1 recorded the
  field visit (yes) for: WO-N-0012 … — answered on site (0 m)"; "… — answered off site (281 m away)"; "… — answered off
  site (no location)").
- **The own photo** (`web/src/lib/photoResize.ts`, `backend/app/fieldphoto.py`): the phone draws it at most **1280 px**
  on the longer side and saves a JPEG of at most **400 KB** (quality steps 0.85 → 0.45, then smaller); that drops every
  metadata field. The time it was taken (EXIF DateTimeOriginal, else the file's time) is read first and sent alongside.
  The server checks again (JPEG only — 415 otherwise; ≤ 1280 px, ≤ 400 KB — 422 with a plain sentence), removes every
  APPn / COM segment **without re-encoding** (same pixels) and writes **one** EXIF block with the time only (a time in
  the future or > 30 days old is not believed: none). Stored in the **test project's private bucket**
  (`appeal-photos`, `ward29/workorder-<number>-<random>.jpg`); a public URL is refused; a **10-minute signed link** only
  for the order's zone office, its Head office and the Field user it is assigned to (another city, another zone,
  another Field user: 403; signed out: 401). Not a Street View image, so storing it is allowed.
- **Installable:** `web/public/manifest.webmanifest` ("My jobs", start `/#/field`, standalone, portrait, Night
  colours) + icons 192 / 512 / maskable 512 / apple-touch 180 (our hexagon mark), `index.html` links. Chrome's
  installability check: **no errors**. No service worker (no full offline mode, as asked). `make_bundle.py` refuses any
  image in the deploy bundle (Street View rule): the four icon files are allowed by name (edited, not run).
- **Waiting answers** (`web/src/lib/visitQueue.ts`, `useVisitQueue.ts`): Send tries at once; a network drop (or a server
  hiccup, 5xx / 408 / 429) keeps the answer **on the phone** (IndexedDB, with the photo; memory if blocked), shows
  **"Waiting to send (1)"** as a strip under the header on every screen (+ "Send now") and the card chip "Waiting to
  send", and sends it **by itself** when the phone is back online, every 15 s while something waits, and when the app
  opens. Each answer has its own id (`client_id`): if a try reached the server and only the reply was lost, the resend
  is answered "already recorded" (`already: true`, no second visit, no second audit row); a refusal no resend can fix
  (re-assigned, a bad photo) stops the retries and shows the server's sentence ("Not sent", Remove). Per user: after a
  sign-out an answer waits for its own user.
- **"Loading the photo…" (D74 limit) — a slow server, not a stuck photo.** Measured: warm, the photo's evidence answer
  takes 0.4–0.9 s (Field user, 6 calls) and 1.3–2.9 s in the browser runs; on a **freshly started API** the evidence
  call is 0.9 s but the first request that reads the area (opening the job) takes **9.8 s** (sign-in 6.9 s) — with four
  screenshot sessions in parallel that became the > 20 s of the D74 capture. Nothing kept the photo waiting forever.
  Two changes anyway: the Field app passes the job's area to the photo itself (it no longer depends on the map's area
  being set during drawing), and after 8 s the box says "The server is slow to answer. Try again" (a retry button).
- **Phone sizes, measured by script** at **390 × 844 and 360 × 800, Night and Daylight** (list, Look, Answer, Add,
  Confirm, Sent, Waiting; demo list): page overflow **0 px**, **no button under 44 px**, nothing past the right edge.
  Fixed during the pass: the demo's "Exit demo" was 34 px (the D72 `.btn` height trap; now the touch class, "Exit" on
  the phone), "My jobs" was cut to "M…" at 360 px in the demo (the logo mark hides below 380 px), the waiting count lost
  its words at 360 px in the header (now a full-width strip), the on-site line had two ticks.

### Item 2 — HTTPS
- **Local (phone on the same Wi-Fi):** `npm run dev:https` (`vite --mode https`): a self-signed certificate from
  `@vitejs/plugin-basic-ssl` (new dev dependency), the app on the Wi-Fi address, the API through the same origin at
  `/api` (Vite proxy to `127.0.0.1:8000`, `API_PORT` to change), so the phone never reaches port 8000 and the cookie
  stays on one origin; a trusted mkcert certificate instead with `HTTPS_KEY` / `HTTPS_CERT` (`.gitignore` now keeps
  `*.pem`, `*.key`, `*.crt` out). Steps, the Google key referrer to add and checks: **`docs/HTTPS_LOCAL.md`**.
  Measured on the laptop: the page, the manifest and `/api/version` over TLS on `https://10.143.74.146:5175`; a sign-in
  through it set `gc_session` **HttpOnly; Secure; SameSite=lax** and the session worked. **Not tried on a real phone**.
- **Live (prepared, NOT run):** `tools/deploy/server/Caddyfile.https` — Caddy for **`65-1-253-18.sslip.io`** with
  automatic Let's Encrypt, the http → https redirect, **HSTS** (1 year, no subdomains), the same routes as the nginx
  config (worker routes closed, `/api` prefix stripped, cache headers, single-page fallback), 10 MB body limit; parsed
  and formatted with Caddy 2.8.4 (`caddy adapt`: no warning). Secure cookies need no code change: the API already runs
  with `--proxy-headers` and sets `Secure` when the request is https. **`docs/HTTPS_LIVE_NOTES.md`**: ports 80 + 443 in
  the security group, the referrer `https://65-1-253-18.sslip.io/*` for the Maps browser key, install / rollback steps,
  a check table (redirect 308, HSTS header, issuer, `/api/version`, closed worker routes, Secure cookie, photos, phone
  location, SSL Labs), and the nginx + certbot alternative.

### Item 3 — Version stamp
- **`GET /version`** (public; **`/api/version`** behind the web server): `version` (web/package.json, the one place:
  now **0.75.0**), `hash` (git short, 7), `branch`, `built_at`, `dirty`, `source`; with `?area=` the **data snapshot**
  (the area's export date, Ward 29 **2026-10-08**) — only for a user who may see that area (another city / zone /
  signed out: none). `backend/app/version.py`: git in a working copy; on the server (no `.git`) `BUNDLE_INFO.json`,
  which `make_bundle.py` now also fills with `branch` and `built_at` (edited, not run).
- **Fails loudly:** the API refuses to start when neither gives the commit (`VersionError`, tested with a folder
  without both); `npm run build` fails with "Version stamp: the git commit can't be read … Build from a git working
  copy." (tried with a broken `GIT_DIR`: exit 1). Never "unknown".
- **Shown:** account menu → **About this build** (small; App and Server lines, the area's data date, "The app and the
  server are different builds: reload the page" when the hashes differ); **PDF footer on every page** ("… · page 1 of
  20 · build 0.75.0 · <hash> (fieldapp) · data 2026-10-08") and the **Excel** About sheet ("Build" row, the footer row)
  and every sheet's print footer.

### Item 4 — Demo photos (the demo showed none since D74)
- A demo session now loads the **live** Street View photos like the signed-in app, but asks the server for each view:
  **`POST /demo/photo`** (`backend/app/demophotos.py`) counts it and answers the same Google URL (browser key; the
  browser loads the image from Google). **Nothing stored** but a count: table `demo_photos` (session hash, view key,
  day) — no image, no URL. The same view again in a session is not counted twice. The drive panel goes through it too
  (no prefetch of the next stop in the demo).
- **Caps** (one place, `demophotos.py`): **`DEMO_PHOTOS_PER_SESSION = 40`**, **`DEMO_PHOTOS_PER_DAY = 300`** (all demo
  sessions together; the day turns at **midnight India time**). Counted on the server when served, under a database
  lock (exact with parallel requests). Over a cap the photo box says **"Demo photo limit reached — sign in for full
  access."** (no error text, no caption). The **360° view stays off**: "Sign in to open the 360° view".
- **Audit:** one row **"Demo: photo limit reached"** the first time a session meets a cap (`demo_photo_capped`), never
  per photo ("coimbatore.commissioner reached the demo photo limit for one session; further photos show …"). A demo
  session still writes nothing else; a signed-in user calling `/demo/photo` is refused and logged as "tried to ask for
  a demo photo".
- **Under the Hood › Time and cost** (Head office): "Demo ("Try the demo") today: N of 300 Street View photos in M demo
  sessions, K sessions at a limit (at most 40 per session; the day resets at midnight India time). Counted on the
  server when a photo is served; no photo is stored." (`GET /demo/photos/today`, Head office only).

### Item 5 — One "Confirm ward (N)" list
- Orders (zonal office and Head office): the orders waiting for a ward (D74 border / approximate rule) are **one
  grouped list** at the top, "**Confirm ward (N)**" (`GET /workorders?confirm=1`, `counts.confirm_ward`), each row with
  its ward buttons (**one click**), checkboxes and a bulk bar **"Same ward for 2 selected orders: Ward 29 · Ward 30"**
  (the wards every selected order offers).
- **`POST /workorders/ward-bulk`** — all or nothing (a ward an order doesn't offer and isn't in its zone: 422 naming
  the orders, nothing changed), the same routing rule as one click (D74), **one audit row per order** ("north.zonal
  confirmed Ward 29 for: WO-N-0031 … (one of 2 confirmed together)") and none for the request itself (`audit.also`, a
  new helper: extra rows with the same person / address / test flag).
- Live: WO-N-0030 and WO-N-0031 (Sathy Main Road, new border orders) confirmed Ward 29 together (audit #6813–6814);
  **WO-N-0011 and WO-N-0032 are left waiting** for the manual check.

### Item 6 — Audit / PDF
- Field answers: "on site / off site" in the sentence (above). Demo cap: once per session (above). PDF / Excel: the
  version stamp (item 3).

### Item 7 — The owner's manual check (section L)
- No PROBLEM rows were pasted with this batch (the placeholder was left in the brief), so none were worked on.

### Changes to existing test data (said plainly)
- **New orders** (made by the screenshot script as north.zonal, assigned automatically to north.field1 or waiting for a
  ward): **WO-N-0012** (4th Street, Tatabad / Vinobaji Street; answered **Yes, on site, 0 m**, with a photo),
  **WO-N-0013** (2nd Street, Gandhi Nagar; **No, off site, 281 m**, with a photo), **WO-N-0014** and **WO-N-0015** (2nd
  Street, Ganapathy Gardens (approx.); **Not sure, off site, no location**, sent while the network was cut, sent again
  by themselves), **WO-N-0030 / 0031** (ward confirmed together, then assigned), **WO-N-0032** (waiting for its ward).
- **Five of them closed again** as "No issue found" by North Zone AC through the app (logged as usual): WO-N-0013,
  0014, 0015, 0030, 0031 (their field answers and on-site verdicts stay on the order). The API tests need free Ward 29
  buildings (no open order on them) and these examples had used the last free border buildings and some plain ones (a
  first test run failed 5 tests on "no free … left", a second 1). Kept open for the manual check: **WO-N-0012** (on
  site), **WO-N-0032** and WO-N-0011 (confirm ward).
- **Two mistakes of the screenshot script, undone:** (1) it picked a job by its street name, and **WO-N-0010** (the D73
  routing example) is on the same street as WO-N-0012, so it recorded a visit on WO-N-0010; the order was put back to
  Assigned exactly (fields, timeline event and photo removed; audit row #6752 stays; system note **#6761**). (2) Looking
  for border buildings it created an order for every free building it passed: **WO-N-0016 … WO-N-0029** (14, never
  sent or visited) were removed (system note **#6806**; their "created" rows stay). The script now opens a job by its
  hidden id and creates orders only on the buildings it is given.
- **Screenshots that held Street View photos were deleted** (8 files: the Look steps and two demo captures); the Look
  steps were taken again with Street View blocked, and the demo photo is now checked and logged, never saved.

### Key numbers
- Ward 29: **373 · 22 · 54 · 11 · 168 · 221** (`/public/showcase`, regression); PDF 20 pages.
- Work orders, North zone: 18 (11 before + WO-N-0012…0015 + 0030…0032; 0014, 0015, 0030, 0031 closed "No issue
  found", and 0013 after the second test run). Waiting for a ward: 2 (WO-N-0011, 0032).
- Field app checks: 34 screens measured (2 sizes × 2 themes), all within the rules after the fixes above.
- Stored field photos (WO-N-0012, 0013): 1280 × 960, **148 KB**, no GPS / camera fields (from a 4000 × 3000 camera
  photo with GPS and camera EXIF, resized in the browser).
- Audit chain: **intact, 7,173 entries checked** (after the two system notes).

### Limits
- The on-site check trusts the phone's reported position (a phone can be made to report another place); the accuracy
  the phone gives is stored but not used by the rule. Indoors or under trees a real visit can read > 50 m: "off site"
  is a flag for the office, not a refusal.
- The photo's time comes from the phone (EXIF or the file); a wrong phone clock gives a wrong time (> 30 days old or
  in the future: none kept).
- Waiting answers are sent while the app is open (no service worker / background sync); an answer waits on the phone
  that made it, and clearing the browser's data removes it.
- The demo's photo URL carries the referrer-restricted browser key, as the signed-in app's do; a demo visitor who
  copies a URL can load that one photo again outside the count (the key's referrer rule still applies).
- HTTPS on a real phone, the live Caddy set-up and the new Google referrers are not tried (no phone attached; live
  server untouched).
- Under the Hood's demo count is today's (India time) only.

### Checks (16 Oct, test copy)
- **API tests:** new `tests/test_d75_fieldapp.py` (**13**): one ONSITE_M (and the web shows the server's), on site at
  the building / off site at ~300 m / no location, the 40 m / 70 m edge to a building's outline, a dark stretch's line,
  the audit sentences; the photo: PNG 415, 1600 px 422, > 400 KB 422, accepted JPEG stripped of GPS and camera make with
  its time kept (lossless: same pixels), the stored file's size and EXIF, access per role (zone, Head office, the
  assignee yes; another city, another zone, another Field user 403; signed out 401), no public URL; the resend (same id
  → "already", one visit, one row; another id → 409); demo caps (40 per session, the same view counted once, the cap
  sentence, one audit row; the day cap across sessions and its reset at midnight IST; a signed-in user refused and
  logged; Head office's count; a zonal office refused); `/version` (= git, package version, the area's date only for
  who may see it), the version refuses to start without a commit, the PDF / Excel footers; "Confirm ward" (the list
  and count, all-or-nothing 422, Field 403, another zone 404, two at once with one audit row each, the third still
  waiting, again → 422). **13 passed.** The files this batch touches, in one session (D69, D70, D71, D72, D74, D75,
  geo-admin, photo fallback, report): first run **6 failed, 139 passed** (5 × no free Ward 29 building, see above; 1 ×
  the D72 test below); after freeing the buildings **2 failed, 143 passed**; after closing WO-N-0013, D71 + D72 together
  **27 passed**. **One failure remains and is not from D75:** `test_d72_polish1::test_each_head_office_gets_only_its_own_corporation`
  fails when `test_d69_roles.py` runs first in the same session (reproduced with just those two files; it passes alone
  and after D71): D69's offline test builds an app with no database, which switches the shared map-data module to
  "no cities" for the rest of the session, so `/mapdata` then lists none. No D75 change touches map data. Not fixed here
  (a test-isolation change in older tests, outside this batch).
- `npm run typecheck`, `npm run build`: pass; the build without a readable commit fails (exit 1). `npm run test:ui`:
  **34 passed** (28 + 6: the resize size, the EXIF time in both byte orders, the job order, the chip, the common wards,
  the waiting queue: drop → kept → resent oldest first, 5xx retried, 409 stops, per user).
- `tools/regression.py --only ABD --quick` (API on :8001, the branch): **ALL PASSED** (71 checks: the usual 67 + the
  test area of the parallel test run), no expected answer changed; Ward 29 PDF 20 pages.
- **Screenshots** (`web/scripts/fieldapp-shots.ts`) → `docs/screenshots/fieldapp/`: the Field flow at 390 × 844 and
  360 × 800, Night and Daylight (list, nearest, Look, Answer, Add with the resized photo, Confirm, Sent on site / off
  site, Waiting to send (1), sent again); the demo Field list at both sizes; Orders with on site / off site (list and
  detail), the Audit sentences; Confirm ward (list, two selected, done, the audit rows); the demo cap message; Under the
  Hood's demo count; About this build. Live checks logged by the script: installability (no errors), the stored photos,
  the demo photo loaded (true) with the 360° note.
- The Google browser key accepts only `http://localhost:5173`: pages that load Google content were opened from the
  owner's running dev server on 5173 (it serves this folder's files) with their API calls sent to the branch's API on
  :8001; the owner's own API on :8000 and dev server on :5173 were left running and untouched.

### Usage (this batch)
- **Google Street View:** **13 Static images** (≈ $0.09 list): 8 photos of the Field flow's Look step (Street View was
  allowed in its first runs), 4 demo photos (the "photo loads" checks: 2 Head office Review, 2 Field), 1 to test which
  referrer the key accepts (64 × 64; the refused try on :5174 returned no image). Two runs stopped before printing their
  count: their 4 + 1 are counted from their Look screens. 0 panoramas (360°). The demo cap was shown by filling one session's count to 40 with placeholder rows
  (removed after), not by buying 40 photos. Tests: 0 (they build URLs, never load them).
- **Google Maps (JS map loads):** **0** (blocked in every run). Places / Geocoding: 0. "Open in Google Maps" was not
  opened.
- **Amazon Nova:** $0 (no analysis). **EC2:** $0 (the server was not started; nothing in `tools/deploy/` was run).

### Files changed
- Backend: new `migrations/020_fieldapp.sql`, `app/fieldphoto.py`, `app/demophotos.py`, `app/version.py`,
  `tests/test_d75_fieldapp.py`; `app/workorders.py` (ONSITE_M, the visit, the confirm list / bulk), `app/audit.py`
  (`also`, demo cap and visit sentences), `app/auth.py` (policy rows), `app/main.py` (`/version`, the report stamp, the
  demo router), `app/report.py` (footers); tests `test_d71_workorders.py`, `test_d72_polish1.py` (photo optional).
- Web: new `api/demo.ts`, `lib/build.ts`, `lib/fieldJobs.ts`, `lib/photoResize.ts`, `lib/visitQueue.ts`,
  `lib/useVisitQueue.ts`, `public/manifest.webmanifest`, four icons, `scripts/fieldapp-shots.ts`; `pages/Field.tsx`
  (rewritten), `pages/WorkOrders.tsx`, `pages/Hood.tsx`, `components/AccountMenu.tsx`, `EvidencePhoto.tsx`,
  `EvidenceViews.tsx`, `DrivePanel.tsx`, `WorkOrder.tsx`, `api/workorders.ts`, `vite.config.ts`, `vite-env.d.ts`,
  `index.html`, `package.json` (0.75.0, `dev:https`, `@vitejs/plugin-basic-ssl`), `scripts/test-ui.ts`.
- Deploy (edited, not run): `tools/deploy/make_bundle.py` (branch + build time in BUNDLE_INFO; the icons allowed), new
  `tools/deploy/server/Caddyfile.https`.
- Docs: this entry, `docs/explainer/09_plain_words_updates.md` (section 10), `docs/MANUAL_CHECK_UPDATES_3.md` (section
  M, the cost note), new `docs/HTTPS_LOCAL.md`, `docs/HTTPS_LIVE_NOTES.md`; `.gitignore`.

### Lines that are now out of date in 00–07
- 03_APP_AND_FLOWS.md: the Field visit is five steps with Yes / No / Not sure, an optional photo and the on-site check;
  answers wait on the phone without network; the demo shows photos (capped); About this build; "Confirm ward (N)".
- 04_BACKEND_DB_WORKER.md: migration 020 (`unsure`, `onsite`, `onsite_m`, `field_client_id`, `photo_taken_at`,
  `demo_photos`, `demo_photo_capped`); `/version`, `/demo/photo`, `/demo/photos/today`, `/workorders/ward-bulk`,
  `?confirm=1`; the photo is optional on `/workorders/{id}/visit`.


## 26 Nov 2026 · (decision number to assign) — One-line summary for officers on the evidence panel; the full "How do we know?" behind "More details"

**What.** Head office and Zonal office now see ONE plain line when they open a building or a pole / streetlight (Explore
drawer) or an item on the Review page, e.g. "Seen in 2 street photos · Matches the register · Floors: High confidence"
or "Seen in 2 street photos · Differs from the asset register · High confidence". Below it a small **More details**
toggle (closed by default). Opening it brings back every existing "How do we know?" section exactly as before (the
drawer's two open already expanded; the photo's "everything the detector found" stays a toggle, so the photo does not
change by itself). Nothing was removed.

**Who sees what.** Head office, Zonal office: the line + More details. Field: unchanged, no "How do we know?" and no
technical text (their own app, `#/field`, already showed the photo in its plain mode). The offline read-only view and
the Platform admin: unchanged. Trust, Under the Hood, dark stretches, unmapped businesses, "in the register, not
seen": unchanged.

**Why.** Officers read the panel to decide what to do; the detection detail (boxes, positions, routes, IDs) cluttered
that. The full evidence stays one click away.

**How.** `components/KnowSummary.tsx`: the line is built only from data the panel already has (photo count, register
result, an existing confidence). `KnowGate` wraps the drawer / Review body; `HowWeKnow` reads it and stays hidden until
More details. Outside a gate `HowWeKnow` behaves as before. Frontend only: no API, data or database change.

**Confidence word (existing values only, no new thresholds).**
- Pole / streetlight `confidence` (pipeline `geometry.py`: high = pinpointed from 2+ camera positions, medium = 2+
  sightings from one position, low = one sighting, review = no position; the drawer already says "fairly sure /
  somewhat sure / needs a second look"): high → High confidence, medium → Medium confidence, low and review → Needs check.
- Building: there is no overall building confidence. The only existing one is the floor count's (backend
  `osmref.floor_confidence`, FLOOR_RULE), so the line names it: "Floors: High / Medium / Low confidence"; floors not
  counted → no confidence word.

**Limits.**
- A building's floor word appears when its detail call answers (usually within a second; it was slower on a flaky
  connection during the check).
- Explore on a phone-width screen (390 px): the drawer is wider than the screen and the left rail covers its left edge,
  for every row, not only this line (as before this change). The line itself wraps inside the drawer.
- No EN / Tamil switch exists in the app, so the new words are English only.

**Checks (26 Nov, test copy, Ward 29).** Live, Playwright, 1366 × 768 and 390 × 844: coimbatore.commissioner and
north.zonal, building w1252504250 (8th Street, Ganapathy) → "Seen in 2 street photos · Matches the register · Floors:
High confidence"; streetlight asset-0002 → "Seen in 2 street photos · Differs from the asset register · High
confidence"; Review (first item, 8th Street, Ganapathy) → "Seen in 1 street photo · Not in the register". Closed: 0
"How do we know?" buttons; More details: 3 in the drawer (photo + two), 1 on Review; closed again: 0. No horizontal
overflow of the line. north.field1 (phone and desktop): `#/field`, no "How do we know?", no "More details", none of
triangulated / VLM / mAP / bearing / OCR confidence / YOLO on the page. `tsc -b` clean.

**Usage.** Google Maps JS map loads: about 14; Street View Static photos: about 40 (≈ $0.38 list; not counted
exactly). Amazon Nova $0. EC2 $0 (nothing in `tools/deploy/` was run from this copy).

**Files changed.** New `web/src/components/KnowSummary.tsx`; `web/src/components/HowWeKnow.tsx` (reads the gate),
`web/src/components/EvidenceDrawer.tsx` (building and asset bodies), `web/src/pages/Review.tsx` (`ReviewEvidence`); docs:
this entry, `docs/MANUAL_CHECK_UPDATES_3.md` section N.


## 26 Nov 2026 · D77 — Landing page v2: a product page for any Tamil Nadu corporation, the role tabs, the scroll story, English + தமிழ்

**What.** The signed-out page is rebuilt as the product's own page — for any city corporation, with Coimbatore Ward 29
as the pilot. Theme, colours, fonts, logo, Night / Daylight and the EN / தமிழ் switch kept (the switch now works).
1. **Hero.** "From street photos to verified city records — for every ward, every zone." Behind it, our own street and
   building lines (the pilot's OSM streets and outlines from `/public/showcase`) draw in as thin glowing lines; no
   Google tiles. Right: ONE device with three tabs — **Commissioner** (laptop, Explore on Ward 29), **Zonal Officer**
   (laptop, North zone's Work orders), **Field Officer** (phone, "My jobs") — each with its job in one line, three
   bullets and **Try as <role>**. The tabs advance every 6 s (a thin bar fills on the active tab) until the visitor
   hovers, focuses, taps or swipes; then they stay where the visitor put them. Arrow keys / Home / End move between
   tabs; a swipe on the phone changes role; crossfade between the frames.
2. **How it works — a scroll story** following one real building: w1252506220 (4th Street, Tatabad / Vinobaji Street),
   work order **WO-N-0012**. Six steps: the street photo's frame with its **three real detection boxes** (the photo itself
   is not shown — it opens live in the app), the boxes drawing on, a pin dropping on our own map of its neighbourhood,
   the register card flipping to **Not in register** (labelled "Synthetic register (demo)"), the work-order card flying
   to **North zone · Ward 29**, the phone saying **Verified** (visited 16 Oct 2026, photo taken). Sticky drawing, short
   steps; the step in the middle of the screen drives it.
3. **Work travels down. Proof comes back up.** City (Commissioner) → Zone (Zonal Officer) → Ward (placed automatically;
   near a border a person decides — D74's rule) → Field (Field Officer); sodium packets go down, glacier packets come up.
   The pilot's real counts: Coimbatore, **5 zones, 100 wards**.
4. **Ready for a real office** (bento): app on every phone with no app store (D76), opens in QGIS / ArcGIS (D76), an
   audit log that can't be quietly edited (D70's hash chain), a photo behind every record, English and தமிழ். Each tile
   animates on hover, focus or tap (tap toggles).
5. **Piloted on Ward 29, Coimbatore**: **373** buildings checked · **262** poles and streetlights found · **22** not in
   the register · **11** possible dark stretches — from the API, counting up once when scrolled to; **Explore the
   pilot** opens the read-only Commissioner demo.
6. **Footer**: the data credits and the synthetic-register note.

**Why.** The old page was a Ward 29 page with a separate demo chooser and six plain boxes. A Commissioner deciding
whether to use it needs to see their own job, the real screens and one finding followed end to end, in their language.

**How.**
- `web/src/pages/Landing.tsx` (shell, top bar, Sign in panel, EN / தமிழ்) + `web/src/pages/landing/` — `Hero.tsx`,
  `Story.tsx`, `Hierarchy.tsx`, `Bento.tsx`, `Proof.tsx` (+ footer), `data.ts` (queries, projection, reduced motion,
  in-view, "Try as"), `strings.ts` (every word EN + Tamil), `landing.css` (only transform / opacity / stroke-dashoffset
  animate; `prefers-reduced-motion` → final states, no auto-advance, no loops).
- `web/src/lib/i18n.ts`: a small language store (`useLang`, `makeT(dict)`), kept in `gc.lang`, sets `<html lang>`.
- Backend `showcase.py`: `GET /public/showcase/story` (public, cached 5 min) — the first not-in-register work order of
  the pilot area that a field officer **confirmed** (ward set first), with its building's outline and the detection
  boxes of its best photo (`evidence.evidence`, the same as the drawer's), order number, zone, ward, department, dates and
  result; no names, no photo, no panorama id, no register fields. Plus the corporation's zones (without "Unassigned")
  and wards with a shape, and the area's asset count. `/public/showcase` gains `assets`. Policy: PUBLIC.
- Screens: `tools/capture_landing_shots.mjs` — signs in through the page's own "Try as <role>" buttons (demo, read
  only), frames Ward 29 (zoom 16.05), opens Work orders / the phone list, **blocks every Street View request**, blurs any
  Google photo element left, fails without writing if a Street View request got through, encodes WebP in Chromium's
  canvas → `web/public/landing/{head,zonal,field}-{night,day}.webp` (46–113 kB each). The page shows a skeleton until
  each image loads; the boxes have their size first (no layout shift); inactive frames load lazily.
- The demo: unchanged on the server — `auth.guard` already refused every non-GET of a demo session (D74) for all three
  roles. The page's separate "Try the demo" button and chooser are removed: the hero tabs (and "Explore the pilot") are
  the way in.

**Limits.**
- Only the landing page is in Tamil. The Sign in panel's form and every page inside the app stay English (so the
  captured screens are English too).
- The story's street photo is drawn as a frame with the real boxes, not the photo (Google terms: no stored Street View
  imagery; the landing page is signed out, so the capped demo-photo path, which needs a demo session, is not used).
- The story building is chosen by the server (the first confirmed not-in-register order). If the test copy's orders
  change, it can be a different building; with no such order or the database down, the story shows its steps without the
  real numbers.
- The role screens are a snapshot: re-run `node tools/capture_landing_shots.mjs` (dev server + API running) after UI
  changes.
- `web/scripts/landing-shots.ts` (D74) clicks the old "Try the demo" button; its landing / demo parts no longer run. The
  checks for this page are in `web/scripts/landing-v2-shots.ts`.

**Checks (26 Nov, test copy).**
- `web/scripts/landing-v2-shots.ts`: 1366 × 768, 1920 × 1080, 390 × 844 × Night / Daylight × EN, the three sizes in
  Tamil, reduced motion (desktop Night, phone Daylight), the six story steps → `docs/screenshots/landing-v2/`. Measured:
  no sideways scroll, no cut-off text, every button / link ≥ 44 px on the phone, 0 Google requests from the page.
- Tabs: Commissioner → Zonal Officer after 6.6 s; after a hover still Zonal Officer 13 s later; reduced motion: no
  change in 7 s; → / End / → gave Zonal Officer / Field Officer / Commissioner with focus on the tab; a swipe left on the
  phone: Commissioner → Zonal Officer. Proof numbers on the page = API: 373 · 262 · 22 · 11.
- "Try as": each button signed in as coimbatore.commissioner / north.zonal / north.field1 (demo) and opened that role's
  screen (the capture run). As each demo: `POST /org/zones`, `POST /requests`, `PATCH /review/1`,
  `POST /workorders/323/visit`, `POST /workorders/323/assign` → all **403 "Demo mode — changes are not saved."**
- Capture: 0 Street View requests got through (two runs).
- `backend/tests/test_d77_landing_v2.py` (5) + `test_d74_landing.py`: 17 passed; full backend suite and `npm run
  test:ui` (36) pass; `tsc -b` clean.

**Usage.** Google Maps JS map loads: about 12 (the capture runs; the landing page itself loads none). Street View
photos: 0. Amazon Nova $0. EC2 $0 (nothing in `tools/deploy_DISABLED/` was run).

**Files changed.** New: `web/src/lib/i18n.ts`, `web/src/pages/landing/{Hero,Story,Hierarchy,Bento,Proof}.tsx`,
`web/src/pages/landing/{data,strings}.ts`, `web/src/pages/landing/landing.css`, `web/public/landing/*.webp` (6),
`tools/capture_landing_shots.mjs`, `web/scripts/landing-v2-shots.ts`, `backend/tests/test_d77_landing_v2.py`. Changed:
`web/src/pages/Landing.tsx` (rewritten), `backend/app/showcase.py` (story endpoint, `assets`), `backend/app/auth.py`
(policy line). Docs: this entry, `docs/DECISIONS.md` D77, `docs/MANUAL_CHECK_UPDATES_3.md` section O.

## 26 Nov 2026 · D78 — Landing page v2 fixes: a pinned story with a progress rail and the real photo, readable mini-screens, "Explore the pilot", plain Tamil, a readability pass

**What.** Six fixes to D77's landing page (same theme, same sections, English + Tamil).
1. **Scroll story you can feel.** The story is pinned while the visitor scrolls (`Story.tsx`: a tall `.lp-track`, a
   sticky screen inside). Left, a **progress rail** with all six titles joined by a line that fills smoothly with the
   scroll — the current step bright, larger and open (its text and its real fact: "4th Street, Tatabad / Vinobaji
   Street", "3 buildings boxed in this photo", "11.02969° N, 76.97320° E", "Synthetic register (demo)", "WO-N-0012 · North
   zone · Ward 29 · Revenue", "Verified · 16 Oct 2026"), done steps ticked, the next ones dimmed but readable; a click
   (or ↑ ↓ on the rail) scrolls to a step. Right, **"Step X of 6"** and a thin bar above the visual. Every step adds one
   element and the earlier ones step back (opacity 0.62, scale 0.95): photo → boxes → photo shrinks to a corner + pin
   drops on our map → register flips "Not in register" + the building turns peony → the work order flies to "North zone
   · Ward 29" → the phone says "Verified". Mouse wheel, touchpad, touch and keyboard all work (it is page scrolling;
   the page takes the keyboard at once). Under 1024 px the rail is a row of six numbered dots above the picture and the
   step's words sit under it.
2. **The real Street View photo in steps 1–2**, with the real boxes on it. `POST /public/showcase/story/photo` (public)
   counts every load in `demo_photos` under the demo's lock: session key `landing:` + an HMAC of the visitor's address,
   the **same 300 a day** as the demo photos (demo + landing together) and **40 a day per address**; a panorama the free
   metadata check (cache only, no request) knows is retired is never asked for. The answer (`Cache-Control: no-store`)
   is the live Street View Static URL with the referrer-restricted browser key; the browser reads it with
   `fetch(…, { cache: 'no-store' })` into an in-memory blob (Google sends `max-age=86400`, which an `<img>` would keep a
   day) — nothing on disk, in Cache Storage, in the service worker or on our server. "Imagery © Google" on the photo and
   on its corner thumbnail. Over a cap, refused by Google, no key or offline: the drawn frame with the boxes, no error.
3. **Hero mini-screens** (`MiniScreens.tsx`) instead of tiny screenshots, inside the same laptop / phone frames:
   Commissioner — Coimbatore's **5 zones** (their real outlines: `org.shapes`, each zone = the union of its wards,
   simplified to ~150 m) light up one by one, "Pilot: Ward 29", **373 · 22 · 11**; Zonal Officer — "North zone · Work
   orders" with three real orders (WO-N-0012, WO-N-0001, WO-N-0002), the first replaying its real assignment ("Waiting
   for a person" → "Assigned to Field Officer"); Field Officer — a larger phone (aspect 9 : 17.2, ~30 % wider) with the
   demo Field Officer's real jobs, WO-N-0012 (confirmed on site 16 Oct) ticking to "✓ Verified". `orders` in the story
   answer: up to 6 assigned orders of the pilot zone; the assignee's **role** only (D77: no names in public answers).
   Text follows the frame (container queries; never under 13 px). "Real screen" label removed; **See the real screen**
   opens the captured WebP in a lightbox (click / Zoom in = 1 : 1, Esc / ✕ / a click outside closes, focus returns).
   Auto-advance, swipe and arrow keys unchanged.
4. **"Explore the pilot".** Reported: "Opening the demo…", then back to the button, nothing opened.
   - Checked: clean browsers opened it every time (headless Chromium, installed Chrome with the service worker, phone
     emulation, English and Tamil). The audit log for the day: the owner's own clicks made a Zonal (15:42, from
     10.171.166.146) and a Field (16:07, localhost) demo session but **no Commissioner session** until these checks — the
     Commissioner start never completed. The real errors (429 / 503 / no answer) did show a line, but small and away
     from the button.
   - Causes in the code: (a) the page switched to the app on the `/auth/demo` answer alone — a session the browser did
     not keep sent the next call to a 401 and back to the landing page with the button reset and no word; (b) on a first
     visit the service worker's takeover (`clients.claim`) fired `controllerchange` and `lib/pwa.ts` reloaded the page,
     throwing away a start in flight; (c) a page open across a rebuild could not load the app's code.
   - Fix: reload only after "New version — tap to update" (`applyUpdate` sets `updating`); `useTryDemo` switches only
     after `GET /auth/me` (no-store) answers signed in as that demo role; one start at a time; any failure =
     `DemoFailNote`: "The demo didn't open" + a sentence (server / cookies / too many / the server's own sentence) +
     **Try again**, next to the button pressed; a missing code file (`vite:preloadError`) reloads once.
5. **Tamil rewritten** in plain spoken-official Tamil (159 strings): "Try as Commissioner" → "ஆணையர் பார்வையில் காண்க"
   (D77 had "ஆணையராக முயலுங்கள்" = "try to become the Commissioner"), "Explore the pilot" → "பைலட்டைப் பாருங்கள்",
   property register → சொத்துவரிப் பதிவேடு, site visit → நேரில் ஆய்வு; common words officers use kept (டெமோ, ஆப், லிங்க்,
   நெட்வொர்க், Play Store, GIS). On the Tamil page the zones and departments are in Tamil (North → வடக்கு, Revenue →
   வருவாய்). Review table: `docs/landing_tamil_strings.md` (generated by `web/scripts/tamil-strings.ts`).
6. **Readability.** Body 16 px (15 on a phone), lead 17–19 px, captions ≥ 13 px, measured AA contrast on every visible
   text in both themes; eyebrow → heading → one line in every section (Bento gains its line); a 2 px scroll-progress
   bar under the top bar; section links in the top bar (≥ 1180 px) with the one on screen lit; a scroll cue under the
   hero text; smooth anchor scrolling (instant with reduced motion). Reduced motion: no loops, no auto-advance, no
   pointer, final states — the story still changes step by step.

**Why.** At 1366 × 768 the D77 screenshots were too small to read, the story gave no sense of progress, the "photo" was
a drawing, the Tamil read like a book, and the main call to action could fail without a word.

**Numbers.** Story building w1252506220 / WO-N-0012 (North zone, Ward 29, Revenue, visited 16 Oct 2026). Photo view:
640 × 640, 3 building boxes, the image ≈ 52 KB. Story answer with zone outlines and orders: < 60 KB (test). Hero:
373 · 22 · 11, 5 zones, 100 wards.

**Cost.** Google: one Street View Static image per landing visit that reaches the story ≈ **$0.007 list**; hard cap
300 a day for demo + landing together (≤ $2.10 list a day) and 40 a day per visitor address; the metadata check reads
only its cache (free); the landing page still loads no Google map. Amazon Nova $0. EC2 $0.

**Limits.**
- The exact click that failed on the owner's browser could not be replayed; every path that leads to that symptom is
  closed and each now says what happened.
- The story photo is whatever Google serves for that stored view (for WO-N-0012 a roof-level view of the building).
- Only the landing page is in Tamil; the app inside stays English. The real screens behind "See the real screen" are
  still the D77 snapshot.
- 40 a day per address is per visitor address as the API sees it (through the HTTPS proxy, the forwarded address).

**Files.** New: `web/src/pages/landing/{MiniScreens,Lightbox,DemoFailNote}.tsx`, `web/scripts/landing-v3-checks.ts`,
`web/scripts/tamil-strings.ts`, `backend/tests/test_d78_landing_v3.py`, `docs/landing_tamil_strings.md`. Changed:
`backend/app/{showcase,demophotos,auth}.py`, `web/src/pages/Landing.tsx`, `web/src/pages/landing/{Hero,Story,Proof,Bento,
Hierarchy}.tsx`, `{data,strings}.ts`, `landing.css`, `web/src/lib/pwa.ts`, `web/src/main.tsx`,
`web/scripts/landing-v2-shots.ts` (story steps through the pinned track). Docs: this entry, DECISIONS D78,
MANUAL_CHECK_UPDATES_3 section P.

**Checks (26 Nov, test copy, production build).** Build `6547b1e`, `npm run preview:https`, API on 8000.
- `web/scripts/landing-v3-checks.ts` → `docs/screenshots/landing-v3/` (git-ignored, on disk): 1366 × 768, 1920 × 1080,
  390 × 844 × Night / Daylight × English / Tamil + reduced motion (desktop Night EN, phone Daylight TA): each hero tab and
  the story at steps 1, 3, 6, plus the other sections at 1366. Measured on every one: **no text under 13 px, no body
  text under 16 px (15 phone), no contrast under 4.5 : 1 (3 : 1 large), no cut-off text without its full text on hover,
  no sideways scroll, no phone touch target under 44 px** — 0 problems (the first run found 2 real ones, fixed: the
  phone's "Thu, 26 Nov · 4 visits" at 11 px, and the Daylight "Verified" chip at 3.9 : 1).
- Story: the mouse wheel went 1 → 2 → 3 → 4 → 5 → 6; PageDown + Space with no click scrolled 1,344 px; 6 × PageDown in
  the story reached step 6; a touch drag on the phone moved step 1 → 3; a click on step 2 and ↓ gave steps 2 and 3 with
  2 ticks; tapping dot 6 on the phone gave step 6; the rail shows 6 titles.
- Tabs: Commissioner → Zonal Officer after 6.6 s, no change after a hover, → / End / → = Zonal / Field / Commissioner,
  no auto-advance with reduced motion, a swipe changed the role (Tamil). Lightbox: each tab's screenshot loads; Zoom in
  = 1,366 px wide; Esc, a click outside and ✕ each close it.
- Demo, production build with the service worker: **Explore the pilot** and **Try as Commissioner / Zonal Officer /
  Field Officer**, each at 1366 and 390 — 8 of 8 opened the app, still open 2.5 s later, `/auth/me` = that demo role. A
  refused start (503) showed "The demo didn't open · The demo isn't available right now. Try again later. · Try again"
  and Try again opened it; a session the browser did not keep showed (Tamil) "டெமோ திறக்கவில்லை · உங்கள் பிரவுசர் டெமோ
  உள்நுழைவைச் சேமிக்கவில்லை…".
- Photo: two page loads with the service worker active → the counting answer `Cache-Control: no-store` both times; the
  Google request a **fetch from the network** both times (never the disk cache); 0 Google entries in Cache Storage;
  no `<img>` asks Google; the photo shown from a `blob:` URL. The caps work: this laptop's address reached its 40 a day
  during the runs and got `{"url": null, "capped": "session"}` with the drawn frame and no error (those 45 test rows —
  all from these checks, the endpoint is new today — were deleted to finish the photo check).
- **The phone URL:** Google refuses the photo from `https://10.171.166.146:5173` — "This IP, site or mobile application
  is not authorized to use this API key" (403, not billed) — so the phone shows the drawn frame until that origin is
  allowed on the browser key; from `https://localhost:5173` it loads.
- `backend/tests/test_d78_landing_v3.py` (5) + `test_d77_landing_v2.py` (5): 10 passed; `test_d75_fieldapp.py -k demo`
  (2) passed; `npm run test:ui` 36 passed; `tsc -b` clean. The full backend suite was not run (only the files touched).

**Usage.** Street View Static: 14 images loaded (≈ $0.10 list) + 5 refused with 403 from the phone origin (not billed).
Maps JS: about 3 map loads while reproducing the demo bug in Chrome (≈ $0.02 list); the checks block Google otherwise.
Amazon Nova $0. EC2 $0.

---

## 26 Nov 2026 · D79 — The landing story's photo pool (clean views, boxes that line up, a new building per visit); never trapped in the story

**What.** (1) "Follow one real building" no longer shows one fixed building: each visit picks one APPROVED candidate of a
curated pool at random (never the one this browser saw last), each a clean Street View view of a Ward 29 building with
2–3 confident boxes — the building, a shop sign with its OCR text, a pole / streetlight. (2) Steps 4–6 follow that
building's real chain: its real register result (not in it / differs and what / matches), its real work order and field
visit when it has them, otherwise steps 5–6 are labelled **Example flow** (on the picture, on the work-order card, on
the phone and in the step text). (3) A temporary review page on this laptop to approve / reject candidates. (4) The
story can't trap anyone: **Skip story ↓** on the story, a shorter pinned stretch, and a returning visitor sees it
folded into one row of the six steps with **Replay story**.

**Why.** The D78 story building (w1252506220, WO-N-0012) was the only not-in-register order with a field visit, but its
best photo is a wall: its "this building" box was the real detection, 0.37 confident, filling x 248→640, y 44→635 of the
photo — it looked like a box that didn't match the picture. None of the 14 Ward 29 buildings with a real work order has
a clean view (each is cut off at the photo edge, tiny, under 0.6 confident, or has no box), so a good story needs other
buildings, and an honest one must say when steps 5–6 are only an example.

**How.**
- `tools/build_story_pool.py` → `data/landing/story_pool.json` (committed; no image, no URL). From the stored run files
  only: every building's evidence view as the app shows it (`evidence.evidence`, so the same planned 640×640 view and
  the same boxes); kept when the building box is ≥ 0.6 confident, 4–50 % of the photo and not touching the photo's side
  or top, and the view also has a readable sign box (≥ 0.5, ≥ 40×14 px, three letters in a row, OCR text) and/or a
  pole / streetlight box (≥ 0.5, ≥ 70 px tall). Only those 2–3 boxes are drawn. Google must still serve the panorama:
  the free metadata check (the app's 30-day cache, D60) dropped **16 retired panoramas**; a D61 verified re-issue of the
  same image would count. Each candidate also stores the frame's window (`crop.wide` = the 640×480 band of a 4:3 frame,
  `crop.square` = the 480×480 square of a phone) placed round its boxes. Re-running keeps the approved flags; approved
  candidates always stay in the file.
- **Why the boxes line up:** the photo is requested at exactly the view the detector ran on (same pano, heading, pitch,
  fov 90, 640×640 — the pipeline's own `streetview.image` parameters), and the photo and its boxes are drawn in that
  photo's own pixels under ONE SVG transform (`data-photo-frame`); only the window moves. A test checks every pool box
  against `detections.json` of that view (±0.06 px).
- `GET /public/showcase/story?not=<id>` (no-store): a random approved candidate other than `not` (when there is another)
  + the hero's zones and orders (cached 5 min as before; the hero's Field screen still ticks the first confirmed
  not-in-register order, WO-N-0012). A candidate's public story (cached 5 min): id, building, street, position,
  outline, its 2–3 boxes, the windows, `register {status, differs}` (no register fields), `order` (the building's real
  work order, else null), `example` (true unless a real field visit exists), `route` (the order's zone / ward, else the
  building's real placement, D73). No panorama id, no names.
- `POST /public/showcase/story/photo {id}`: an approved candidate's live Google URL, counted exactly as in D78 (300 a
  day with the demo, 40 a day per visitor address, nothing stored, no-store); an unknown or unapproved id →
  `{"url": null}` and nothing counted.
- Review: `https://localhost:5173/story-review` (a lazy page opened before the app; `web/src/pages/StoryReview.tsx`).
  `GET /local/story-pool` and `PUT /local/story-pool/{id} {approved}` answer only a loopback address (the phone or a
  tunnel get 403; a `cf-connecting-ip` header too). The page draws each candidate's live photo (only when its card is
  on screen; fetch no-store → blob, like the landing page) with its boxes and both frame windows (long dashes laptop,
  short dashes phone), the register result, the route and whether steps 5–6 are real; Approve / Reject writes only the
  `approved` flag. Not counted under the landing caps (the owner's own check).
- Browser memory (`localStorage`, every access in try/catch): `gc.story.last` (the candidate shown, sent as `?not=`),
  `gc.story.seen` (set by Skip or by scrolling to the story's end → folded on the next visit). A folded story asks for
  no photo.
- Story length: 36 svh per step on a phone, 40 svh on a laptop (was 56 / 64): the whole story is ≈ 3.1 / 3.3 screens.
  Skip scrolls to the next section (`#org`) and moves the focus there. Rail, step jump, ↑ ↓, the phone's step bar and
  reduced motion unchanged.

**Numbers.** 37 views passed the box rules → 24 after the retired-panorama check → 20 kept in the file; **8 approved**
after looking at every photo (Sathy Main Road block with its sign and pole, the SBI ATM building, S.M. Motors, Hitech
Gears — the one not in the register —, Chitra Tex with its Tamil sign read right, Happy Bikes, a streetlight view, a
house with its pole); rejected for a wall, a van, a car, trees or a pole in front, garbled sign text, a duplicate view
or a 50 % pole. All 8 have steps 5–6 as **Example flow** (none has a work order); all are placed in North zone · Ward 29.

**Limits.** Walls, vehicles and trees are not detector classes: "clean" is judged by eye on the review page, not by the
tool. OCR text is shown as read (e.g. "TONOTA", "CHRU"): real, sometimes imperfect. The review page is temporary
(remove `StoryReview.tsx`, its two routes and auth rules when the pool is settled). The "last" candidate is per browser;
a private window starts fresh.

**Files.** New: `tools/build_story_pool.py`, `data/landing/story_pool.json`, `web/src/pages/StoryReview.tsx`,
`backend/tests/test_d79_story_pool.py`. Changed: `backend/app/showcase.py`, `backend/app/auth.py` (two loopback-only
routes), `web/src/pages/landing/{Story.tsx,data.ts,strings.ts,landing.css,MiniScreens.tsx}`, `web/src/main.tsx`,
`web/scripts/landing-v3-checks.ts` (+ `pool`, `OUT=`), `backend/tests/test_d77_landing_v2.py`,
`backend/tests/test_d78_landing_v3.py`. Docs: this entry, DECISIONS D79, MANUAL_CHECK_UPDATES_3 section Q (P4, P5, P7
point to it), `docs/landing_tamil_strings.md`.

**Checks (26 Nov, test copy).** `test_d79_story_pool.py` (5) + `test_d78` (5) + `test_d77` (5): 15 passed;
`test_d69_roles.py -k every_route` passed; `tsc -b` clean. Production build + `landing-v3-checks.ts` (all sections,
screenshots to a scratch folder, not the repo): **No problems found** — wheel 1→6, keyboard, touch, tabs, 8/8 demos,
photo no-store / fetch / blob / 0 Cache Storage entries, and the new `pool` section: 4 reloads never repeated the
previous candidate (1366: w1252504509-75 → w1251626159-341 → w1252505489-325 → w1252505260-21), Skip story → `#org` at
64 px with focus, a returning visitor folded with 0 photo requests, Replay opens it; story 3.32 screens (1366 × 768) /
3.08 (390 × 844). The boxes of the candidates were checked on the live photo by eye at 1366 and 390 (exact).

**Cost.** Google Street View Static: each story view that reaches the photo = 1 image ≈ $0.007 list (capped at 300 a
day with the demo ≈ $2.10 list a day); a returning visitor's folded story = 0. Review page ≈ $0.007 per card shown
(20 cards ≈ $0.14). Metadata checks free. This change's runs: ≈ 85 Static images (≈ $0.60 list; the first review run's
13 retired panoramas answered 404, not billed). Amazon Nova $0. EC2 $0.

---

## 26 Nov 2026 · D80 — landing-v2 merged into gislink; a show / hide eye on every password field; no cut-off text without its full text; Tamil only on the landing page

**What.** (1) Branch `landing-v2` (D77–D79) merged into `gislink` with a merge commit (no squash): gislink had no commits
of its own after the branch point, so there were no conflicts and nothing of gislink could be lost. Work continues on
gislink. (2) Every password field has an eye at its end: sign in, the first sign-in "Choose your own password" (3
fields), Settings → Reset password, Settings → Add a user — 6 fields. (Settings has no "change my own password": the
first-sign-in page is the only own-password change.) (3) Text that was cut off now gets room first (it wraps), and where
it still can't fit, the full text is reachable: hover and keyboard focus (desktop), tap (phone). (4) The signed-in app
never shows Tamil: it has no EN / தமிழ் switch (there never was one inside the app), and its page language is now
always English, even after a visitor chose தமிழ் on the landing page; the landing page keeps its switch and the choice.

**How.**
- `web/src/components/ui/password-input.tsx` (`PasswordInput`): the field + a real `<button type="button">` after it
  (Tab reaches it; Enter / Space toggle it; it never submits). Its name says what it will do — "Show password" / "Hide
  password" — with `aria-pressed` and `aria-controls` = the field. The field keeps its id, `name` and `autoComplete`
  (`current-password` / `new-password`), starts as `type="password"`, is `type="text"` only while shown, and goes back to
  hidden when its form is sent. Margin classes go on the wrapper so the eye sits on the field.
- `web/src/components/ui/clip.tsx` (`Clip`): one line + "…" (or `lines={2}`); only while the text is really cut
  (measured, re-measured on resize and when the web font arrives) it opens a Radix tooltip with the whole text on hover,
  on keyboard focus (the text becomes focusable) and on a tap (tap again, tap elsewhere or Esc closes it). Inside a
  button (`inControl`) it only sets `title`: the button's own action shows the full text (the account menu opens with
  the whole name, a review item / finding opens its record).
- Room first: the top bar's account name may take 240 px from 1280 px wide (was 170 — "Coimbatore Commissioner (demo)"
  now fits at 1366); the account menu's name and user name wrap; Review list titles and reasons wrap to two lines; the
  Field app's job titles wrap to two lines; Settings → Users: names wrap, a user name breaks only after a dot
  (`north.<wbr>electrical1`); Work orders' "On a ward border … sent to nobody" wraps; Under the Hood's street column
  wraps. Tooltip / title where cutting stays: the Field visit's street next to "Step N of 4", the selected street on the
  key-figure ribbon, the demo badge, the area switcher, query chips, the findings table's name and street.
- `web/src/App.tsx`: while the app (not the landing page) is shown, `<html lang="en">`; the stored choice (`gc.lang`)
  is untouched, so the landing page is Tamil again after sign-out.

**Numbers.** Cut-off sweep (`scratch: cut.cjs`, every page of the three roles at 1366 × 768 and 390 × 844, whole pages):
before — "Coimbatore Commissioner (demo)" cut on all 9 Commissioner pages and in the account menu, Review titles /
reasons (4 rows), the Work orders note, Settings → Users (3 names / user names), Under the Hood streets, Field job
titles; after — **0 cut without its full text**; the only text still cut is the Commissioner's name in the phone's top
bar (10 pages), with a title and the account menu showing it whole.

**Limits.** The Commissioner's 390 px app is the desktop app squeezed (unchanged); the sweep cannot reach every drawer and
state, so `Clip` is also on the findings table and the ribbon. Tamil: the landing page's own wording only (D77).

**Files.** New: `web/src/components/ui/{password-input,clip}.tsx`. Changed: `web/src/App.tsx`,
`web/src/components/{Login,AccountMenu,FindingsTable,KpiRibbon,QueryPanel,TopBar}.tsx`,
`web/src/pages/{ChangePassword,Settings,Review,WorkOrders,Field,Hood}.tsx`. Docs: this entry, DECISIONS D80,
MANUAL_CHECK_UPDATES_3 section R. No backend change.

**Checks (26 Nov, test copy, production build after `start_phase2.ps1`).** `tsc -b` clean; `npm run test:ui` 36 passed.
Password eye: 6 / 6 fields — Enter and Space toggle, the name flips Show ↔ Hide, `aria-pressed` true / false, autocomplete
kept, nothing submitted, at 1366 and 390. Tamil: Commissioner, Zonal Officer, Field Officer × 1366 / 390 — landing
`lang=ta` with its switch → app `lang=en`, no switch, no Tamil word → after sign-out the landing page is Tamil again.
Tooltip on a phone: tap → "4th Street, Tatabad / Vinobaji Street", tap again / tap elsewhere → closed, keyboard focus →
open. `landing-v3-checks.ts`: story, tabs, all 8 demo buttons (+ refused / Try again / cookie not kept), pool (reloads,
Skip story, folded story) — passed; the photo section showed the drawn frame because this laptop's address had reached
its **40 landing photos today** (from these checks: the cap and its silent fallback working); its no-store / fetch /
no-Cache-Storage checks passed on the same code earlier the same day (D79).

**Cost.** Google: ≈ 2 Street View Static images (≈ $0.01 list) and a few map loads from the demos (≈ $0.05 list).
Amazon Nova $0. EC2 $0.

---

## 26 Nov 2026 · D82 — Deadlines, escalation and notifications; the Zone scorecard; the Property timeline

**What.** (1) Every work order shows a due chip: On track / Due soon (0–2 days left) / "N days late". (2) Default due
days per work-order type, per corporation, in Settings (Head office). (3) An escalation ladder — 1 day late: reminder to
the field officer; 3 days: the zonal office; 7 days: Head office — run when the API starts and every hour. (4) A bell
with an unread count and a slide-in panel in every top bar (Explore, pages, Field app). (5) Two new pages in the rail:
**Zones** (Zone scorecard) for Head office and zonal offices, **Timeline** (Property timeline) for both, with a minimal
"History of this place" in the Field app.

**Why.** Due dates existed since D71 but nothing happened when one passed. Officers asked "which zone is behind?" and
"what happened to this building?" — both are answerable from rows we already keep.

**How.**
- `backend/app/deadlines.py`: `due_state` (the chip, in every work-order answer via `workorders.public`), `rule_days`
  (`wo_due_rules`, else the department's `due_days`; used by `workorders._due` for single and bulk creation),
  `GET/PUT /org/due-days`, `notify` (insert … `on conflict (user_id, dedupe_key) do nothing`, in a savepoint),
  `on_event` (called by `workorders.event` for every event: `assigned` → the person; `visited` → the zonal office + the
  Head office creator), `GET /notifications`, `POST /notifications/read`, `run_check` (due soon + the ladder) and `start`
  (daemon thread: 8 s, then `CHECK_EVERY_S = 3600`).
- Ladder: `LADDER = ((1, 1), (2, 3), (3, 7))`. For each open, non-test order due by today + 2: due soon → one
  notification per due date; overdue → each step reached is inserted into `wo_escalations` (`unique (work_order_id,
  level, due_date)`, `on conflict do nothing returning id`); only a new row writes the event "Escalated" (by "system
  (deadline check)"), the audit row `workorder.escalate` (actor `system`, the order's area, so the zone and city see it)
  and the notifications. An order first seen 10 days late gets all three steps at once.
- `backend/app/scorecard.py` `GET /scorecard`: one grouped query over `work_orders` (not `is_test`) per zone + a weekly
  series (`generate_series` over 5 marks: overdue at day t = created by t, not closed by t, due before t). Ranking:
  % on time desc, overdue asc, days to close asc; zones with no order listed unranked; city average over the zones with
  orders. Zonal office: only its zone + the average + its rank.
- `backend/app/timeline.py`: `GET /timeline/{kind}/{area}/{obj_id}` — AI events from the bundle (`meta.generated`, the
  evidence views, the register record, the review queue entry), `review_events` (test reviewers left out; a Field
  reviewer's answer is a Field event), `work_order_events` of every order of the object, the visit's note / photo (signed
  link on tap), the objection window; `GET /timeline` = recent activity (orders + review decisions) or a search (number,
  street, id, sign name). `_access`: Head office `can_area` (its corporation), zonal office its zone, Field only objects
  of its own orders, then minimal (first event only from AI, no review decisions, no register details, no numbers).
- Policy (`auth.POLICY`): due days GET H+Z / PUT H; notifications H+Z+F (own rows only); scorecard H+Z; timeline H+Z+F
  (checked in the handler). `orgapi.can`: `scorecard`, `timeline`, `timeline_field`, `notifications`, `due_days`.
  Audit: `PUT /org/due-days` → `settings.due_days` (old → new per type).
- Web: `api/deadlines.ts`; `components/DueChip.tsx` (chip, eased numbers, sparkline that draws in, skeleton block),
  `Notifications.tsx` (portal panel, spring slide-in, bell wiggle on new items, optimistic read), `TimelineView.tsx`
  (scroll-in events, filter chips, expandable details); `pages/Scorecard.tsx` (ranked tiles with an on-time gauge, the
  overdue drawer), `pages/Timeline.tsx` (search + recent list, the timeline); small entry points only: "View timeline"
  in the drawer and the work-order detail, the chip in `StatusBadge` and the Due column, the Settings card, the Field
  chips "Due tomorrow" / "Overdue · 3 days late". All motion is off with prefers-reduced-motion.
- Migration 022 (`tools/migrate_test.py`, test project only): `wo_due_rules`, `wo_escalations`, `notifications`,
  `work_orders.due_backfilled`, and the **demo backfill** of the 18 test-database due dates.

**Numbers (test database, 26 Nov).**

| Order | Status | Due (backfilled) | Chip | Ladder |
|---|---|---|---|---|
| WO-N-0006 | assigned | 16 Nov | 10 days late | 1 + 2 + 3 |
| WO-N-0004 | notice drafted | 19 Nov | 7 days late | 1 + 2 + 3 |
| WO-N-0011 | with zone (nobody assigned) | 22 Nov | 4 days late | 1 (to the zonal office) + 2 |
| WO-N-0008 | fixed | 24 Nov | 2 days late | 1 |
| WO-N-0001 | assigned | 25 Nov | 1 day late | 1 |
| WO-N-0012 / 0003 / 0010 | visited / visited / assigned | 26 / 27 / 28 Nov | Due today / tomorrow / in 2 days | due-soon notice |
| WO-N-0032 / 0002 / 0007 | with zone / visited / assigned | 1 / 3 / 8 Dec | On track | — |
| 7 closed (0005, 0009, 0013–0015, 0030, 0031) | closed / no issue | created + 7 or 14 | Closed on time | — |

First check: 10 steps, 3 due-soon notices, 13 notifications (north.field1 6, north.zonal 4, coimbatore.commissioner 2,
north.electrical1 1), 10 audit rows (#9329–#9338); the second pass: 0 / 0 / 0. Scorecard: North 100 % on time (7 of 7),
5 overdue, 3 due soon, 0.0 days to close (all closed the day they were made), 0 visits in the last 7 days, trend
0 · 0 · 0 · 1 · 5; East, South, West, Central: no work orders. Timeline of w1252506220 (WO-N-0012): 8 events for Head
office / zonal office, 6 for north.field1 (minimal, no numbers).

**Limits.** In-app only (no SMS, e-mail or push); the app asks every 60 s. The check runs inside the API process: while
the API is stopped nothing escalates, the next start catches up. The ladder's 1 / 3 / 7 days are in code. The demo's due
dates are set values (marked `due_backfilled`), so on a later day the same orders drift towards overdue, like real ones.
The first run's WO-N-0011 step-1 rows say "the field officer" though it went to the zonal office (nobody assigned) —
fixed for later rows ("the zonal office (nobody assigned)"); the audit rows stay as written (append-only). "Owner
responses" on the timeline = the objection window only: no owner response is recorded anywhere yet. The scorecard has
one zone with orders in the test data, so its ranking and city average are trivially North.

**Files.** New: `backend/app/{deadlines,scorecard,timeline}.py`, `backend/migrations/022_deadlines.sql`,
`web/src/api/deadlines.ts`, `web/src/components/{DueChip,Notifications,TimelineView}.tsx`,
`web/src/pages/{Scorecard,Timeline}.tsx`. Changed: `backend/app/{audit,auth,main,orgapi,workorders}.py`,
`backend/tests/conftest.py` (`DEADLINE_CHECK=0`), `web/src/{App.tsx,index.css}`, `web/src/api/{auth,workorders}.ts`,
`web/src/components/{EvidenceDrawer,Rail,TopBar,WorkOrder}.tsx`, `web/src/lib/fieldJobs.ts`,
`web/src/pages/{Field,Settings,WorkOrders}.tsx`, `web/src/store/ui.ts`. Docs: this entry, DECISIONS D82,
MANUAL_CHECK_UPDATES_3 section S, `study_docs/phase2` P2_01–P2_04 + COVERAGE.

**Checks (26 Nov, production build after `start_phase2.ps1`; as the owner asked: no test suite, no screenshot rounds).**
`tsc -b` clean; every route has a `POLICY` rule. API as coimbatore.commissioner, north.zonal, north.field1: chips,
notifications, scorecard (Field 403), timelines (Field 403 on an object not in its orders; minimal on its own), due days
(Field 403 on read and write). Headless click-through (DOM checks, no screenshots reviewed): Head office and Zonal at
1366 × 768 — rail shows Zones and Timeline, the scorecard tile and its overdue drawer, the timeline (8 events, Field
filter), the bell panel, 11 due chips in the Orders list, the detail's "View timeline" link, Settings "Due dates"
(7 types, Head office); north.field1 at 390 × 844 — unread badge 5, chips "Overdue · 10 days late" / "Due in 2 days",
the bell opens the job, "History of this place" 5 events; no page errors.

**Cost.** Google $0 (no Street View photo or map load needed by the checks beyond the map pages opened). Amazon Nova $0.
EC2 $0.

---

[← 07 Updates, part 2](07_updates_2.md) · [Start here](00_START_HERE.md) · [09 Plain words](09_plain_words_updates.md) →

## 27 Nov 2026 · D83 — Morning briefing, first-login welcome, "Explain this screen", editable escalation steps, a calmer menu

**What.** (1) A "Today" card for Head office and zonal offices, a simpler one for Field. (2) A three-step, per-role
welcome on the first sign-in (replaces the 7-step tour). (3) "?" in every top bar: plain help per page and role.
(4) Escalation steps editable in Settings. (5) Menu: five main items + Admin. (6) "Open in GIS" moved to Settings.
(7) Pages no longer cut off at the bottom. (8) Believable demo work orders in all five Coimbatore zones (test DB).

**Why.** Officers open the app and need to know at once what changed and what to do; new users needed a short start,
not a seven-stop tour; the rail had 11 items and the GIS panel spoke in OGC terms; the scorecard showed one zone only.

**How.**
- `backend/app/briefing.py` (new): `GET /briefing` (lines + links, scope by role, test orders left out), `POST
  /briefing/dismiss`, `GET/PUT /me/prefs` (briefing on / off, welcome done). A demo session writes nothing (the app keeps
  its choices in the browser). Visit rule: the first call of a new IST day moves `last_visit_at` into `prev_visit_at`.
- `backend/app/workorders.py`: list filters `visited_since`, `flagged` (`FLAGGED_SQL`: visited and off site, or "Not
  sure" / "Different"), `escalated` (open and ≥ the corporation's step-2 days late).
- `backend/app/deadlines.py`: `ladder_of` / `load_ladder` (cache per corporation, default `LADDER`), `ladder_problem`,
  `PUT /org/escalation`; `run_check` reads each corporation's steps; `GET /org/due-days` returns the ladder with defaults.
- `backend/app/scorecard.py`: "escalated" = due ≤ today − step 2. `timeline._access`: an object reached only through a
  work order the user may see (the demo orders belong to no analysed area) opens its timeline.
- `auth.POLICY`: `/briefing` + dismiss (Head office, zonal office), `/me/prefs` (all three roles, each only its own),
  `PUT /org/escalation` (Head office). `can`: `briefing`, `escalation`, `gis`.
- Migrations: 023 (`user_prefs`, `wo_escalation_rules`, demo users and work orders), 024 (three demo visits moved to
  a few hours before, so the briefing has something to show).
- Web: `components/Briefing.tsx` (TodayCard, TodayButton, Listen), `FieldToday.tsx`, `Welcome.tsx` (spotlight =
  a box-shadow hole over the real element's box, re-read every 200 ms), `HelpPanel.tsx` + `lib/helpContent.ts`,
  `Rail.tsx` (Admin flyout / sheet), `GisPanel.tsx` → `GisConnect` (inline), `pages/Settings.tsx` (EscalationCard,
  MyPrefsCard, GIS card), `store/ui.ts` `openList` / `listPreset` (a list opened already filtered, with a "From Today"
  chip), `index.css` (page bottom padding, rail scroll), `App.tsx` (grid row cap). Removed: `components/Tour.tsx`.

**Numbers (27 Nov 2026, test DB).** Head office's card: 3 field visits done, 14 work orders overdue · 9 escalated
(North 6 · West 4 · Central 2 · South 2), 1 visit flagged (WO-S-0013), 0 new mismatches, 0 requests. Scorecard: East
89 % (8 / 9), Central 86 % (6 / 7), North 82 % (9 / 11), South 78 % (7 / 9), West 38 % (3 / 8); 4-week overdue trends
North 0 → 6, West 0 → 4, Central 0 → 2. Settings at 1366 × 650: the page ends 103 px above the window's bottom (before:
at 400 px high the page body ended 64 px below the window).

**Limits.** Speech depends on the browser's voices (no Tamil). "New mismatches" counts only areas analysed since the
last visit, so it is 0 until a new street is analysed. The demo orders are synthetic (demo, on real OSM buildings,
findings invented for the demo); the demo users cannot sign in until Head office resets their password. The East zone
got 13 of its 14 planned orders (one ward had no building near its middle).

## 27 Nov 2026 · D84 — Field helper, proof of visit, the local photo check, no "(demo)" look

**What.** (1) "Today" on the phone: jobs in an efficient order with ~km, a numbered plan and Start route. (2) A six-step
building visit. (3) Proof of visit: a GPS gate at the building's front, the in-app camera only. (4) A photo check on the
laptop (CLIP) with a review page for the zonal office. (5) "(demo)" gone from names and screens; one quiet sample-data line.

**Why.** Officers lose time crossing their zone; "Answered on site" was only a label; the corporation needs proof
without paying cloud AI per visit; "(demo)" stamps made a working tool look like a mock-up.

**How.**
- `web/src/lib/route.ts`: `planRoute` (nearest-neighbour, then 2-opt on an open path, haversine), `directionsUrl`.
- `web/src/components/FieldHelper.tsx`: `TodayRoute` + `RouteMini` (SVG), `BuildingVisit` (six screens, progress dots,
  slide transitions, `REDUCED` respected), `LiveCamera` (`getUserMedia` → canvas → `resizePhoto`), `useLiveGps`
  (`watchPosition`) + `DistanceMeter`, `ProofLine`; the Sent screen asks every 4 s while the check runs.
- `web/src/pages/Field.tsx`: Today route + numbered list; building jobs → `BuildingVisit` (kept mounted after Send);
  other jobs use the live camera. `pages/VisitChecks.tsx` (`#/visits`), `Settings.tsx` `VisitProofCard`, Orders chip.
- `backend/app/proofcheck.py`: `front_point` (PostGIS `ST_ClosestPoint(outline, nearest named road)`), `radius`,
  `gate`, `GET/PUT /org/visit-proof`, `system_facts`, `decide`, `run_clip` (subprocess, `HF_HUB_OFFLINE=1`, lock),
  `check` (thread: verdict, event `photo_checked`, notification `photo_check`), `/visit-checks` + decide, `/field/start`.
- `backend/app/workorders.py`: visit `proof`, `floors`, `use`, `reason` (gate before upload; photo required with proof),
  `proof` + `sample_note` in every order, `front` + `system` in one order. `timeline.py`: the new events, "Source: Sample
  data…". Policy + audit rows (`settings.visit_proof`, `workorder.visit_check`).
- `tools/clip_check.py` (detector venv). Migration 025 (test DB).

**Numbers (27 Nov, test DB).** north.field1: "3 visits · ~2.8 km". Click-through (`web/scripts/d84-clickthrough.ts`):
300 m away → "You're 300 m away", Send off; at the front → "You're at the building", Send on; Chromium's fake camera
pattern scored 0.37–0.43 → Mismatch → north.zonal notified, chip "1 visit photo to check", Send back → Assigned (events
visited, photo_checked, sent_back). CLIP check ≈ 20–25 s on this laptop. Thresholds study: same building 0.84–0.90,
neighbour 0.73–0.88, blank 0.32 (3 buildings, 9 Street View photos ≈ $0.06 list).

**Limits.** CLIP can't tell neighbours apart; thresholds not calibrated on officer photos; the phone's GPS can be faked;
straight-line route; no zone office addresses (start = centre of the wards); never tried on a real phone. Fix 4 (the
11 zone users' passwords) not done — the tool waits for the owner.

## 27 Nov 2026 · D85 — Citizen self-check link, instant Send, export wording, detector paths

**What.** (1) "Ask the owner": a 15-day link per building order, sent by the office through WhatsApp or copy, that opens
a public Tamil-first page where the owner confirms or corrects what was found. (2) The field officer's Send is instant;
the photo check's result arrives as a notification. (3) Exports say "Register: sample data (no real register
provided)". (4) The detector paths in backend/.env fixed.

**Why.** Fewer wasted visits and more transparency for owners, at no messaging cost; officers were waiting 20–30 s on the
Sent screen; the exports still carried "SYNTHETIC demo data" stamps; the photo check relied on a fallback path.

**How.** `backend/app/ownercheck.py` (link make / cancel, public page, photo, answer, rule, effects; `lan_base` builds the
link from `PUBLIC_APP_URL` or the laptop's address), migration 026 (`owner_checks`, `owner_check_rules`, notification
kinds), `auth.POLICY` (3 public routes, token-only), `audit.ACTIONS` (owner.link_create / link_revoke / photo / open /
answer, settings.owner_check), `timeline.py` (owner events), `proofcheck.check` (`photo_result`). Web:
`pages/OwnerCheck.tsx` + `pages/owner/strings.ts`, `api/owner.ts`, `components/AskOwner.tsx` (section, share panel,
chip, `OwnerSays`), `App.tsx` (`#/owner/<token>` first), `Settings.tsx` (`OwnerRuleCard`), `lib/useVisitQueue.ts`
(`queueVisit`, `useQueuedState`), `FieldHelper.tsx` (`VisitSent`). Exports: `report.py`, `gis.py`, `gisexport.py`,
`main.py`, `workorders.py`. Scripts: `citizen-tamil-strings.ts`, `d85-clickthrough.ts`.

**Numbers (27 Nov, click-through, test DB).** Link made in the app for WO-N-0010 (host 10.171.166.146:5173, WhatsApp
`wa.me/?text=…`); the owner page opened in Tamil (lang=ta) → Yes → OC-MNQKSW; reload shows the answer; a second answer
→ 409. WO-N-0001 disputed (floors 3, photo, note, phone) → priority stays High (already High); north.zonal and
north.field1 got `owner_reply`; timeline "Owner asked … | Owner opened the link | Owner disputed: floors"; audit rows
owner.link_create / open / answer / photo. Field: "Sent ✓" 0.1 s after Send, saved 3.0 s, result notification 27 s.
An earlier run: WO-N-0006 disputed (Low → Medium), WO-N-0032 confirmed (already Low).

**Limits.** Never used with a real owner; the link works only where a phone reaches the laptop and the Street View photo
needs the browser key to allow that address; answers are unverified; the Tamil needs a native review; rate limits are in
memory (reset on restart).

## 27 Nov 2026 · D86 — Admin menu, the owner message says why, "Ask again" status, phone sign-in

**What.** (1) The Admin flyout reopens from every page; hover hints never stay or cover content. (2) "Ask the owner"
sends a message that says why — from the order's real finding — and the owner's page shows "We recorded" vs "Register
shows" above Yes / No. (3) After "Ask again" the chip and the owner section change at once. (4) The sign-in user name is
not capitalised, corrected or spell-checked on phones; spaces are dropped.

**Why.** The Admin button's hover card opened right where the flyout opens, came back on the focus the flyout hands back
after a click and on re-hover, and then sat over the flyout's items (taking their clicks) or over the page. A link with
no reason reads like spam to an owner. The order detail refetch takes ~2 s (and every order list refetched with it), so
the old "Owner confirmed" chip stayed. Phones typed "North.field1".

**How.** `components/ui/tooltip.tsx` (`Tip`: controlled; opens on hover or keyboard focus only, never while its
trigger's menu is open, closes on hash change / back; not hoverable, `pointer-events: none`; `index.css` makes Radix's
wrapper ignore pointers too), `components/Rail.tsx` (`AdminMenu`: no `Tip`, focus not handed back after an item, phone
sheet stops catching taps while it fades, Esc). `backend/app/ownercheck.py` `compare()` (seen use / floors, area for
"bigger", register use / floors / area / pin distance; `None` where there is none) in the link answer and the public
page; `pages/owner/strings.ts` (`compareWords`, `ownerMessage`: `msg.diff` / `msg.new` / `msg.plain`, 30 new strings),
`pages/OwnerCheck.tsx` (`Compare`, then the question, then the photo), `components/AskOwner.tsx` (`put`: the returned
owner summary written into `['wo','one',id]`, then the refetch). `components/Login.tsx`. Migration 028 (test DB):
removes the click-through's links and events, re-opens WO-N-0006's link OC-4NEKXV that a click-through link had
cancelled.

**Numbers (27 Nov, Playwright click-through, test DB).** Admin: Head office (5 items) and north.zonal (Settings, Audit),
1366 × 768 and 390 × 844, seven item clicks each: reopens every time, active item highlighted, Esc / outside click
close; hover hints left on the page after a navigation 1 → 0. Messages: WO-N-0003 "House, 2 floors" vs "House, 1 floor";
WO-N-0004 "Shop" vs "House"; WO-N-0032 "House, 1 floor, about 57 m²" vs "… about 39 m²"; WO-N-0012 not in register
(Ward 29); WO-N-0006 (only a 19 m pin distance, nothing seen) → the plain message. "Ask again": chip "sent" 5 ms after the
share panel appears (the refetch takes 2.2 s).

**Limits.** The lock-up itself was not reproduced with scripted clicks; the fix removes the overlapping hover card that
took the clicks. Ward is left out where the order has no ward (WO-N-0003, 0004, 0006). The new Tamil needs a native
review. "Register shows" is the sample register.

## 27 Nov 2026 · D87 — Phone view per role, Set up a city (manual mode), field app in Tamil; revenue gap not built

**What.** (1) Head office and zonal offices get a phone layout (tiles, lists, bottom sheets; laptop-only pages say so).
(2) "Set up a city" for Head office: outline, exact ward boundaries or manual mode, coverage before spending, staff,
estimate and start — or the same for a new area. (3) The revenue gap estimate was not built: no official rate schedule
was found. (4) The field app in English / Tamil, Tamil by default, saved per user.

**Why.** Officers carry phones, not laptops; a desktop map squeezed to 390 px is unusable. Most Tamil Nadu cities have
no checked ward boundaries yet, so a city must be able to start without them and switch later. Field staff work in
Tamil. A tax estimate without official rates would be invented numbers.

**How.** Backend `citysetup.py` (`/setup/city`, `/setup/outline/find|use`, `/setup/boundaries/search|upload|use|manual`,
`/setup/streets`, `/setup/coverage`, `/setup/estimate`, `/setup/staff`, `/me/lang`; `apply_wards`), `ownercheck.py`
(`/owner-answers`), `auth.POLICY` (Head office only for setup; every role for `/me/lang`), `audit.ACTIONS` (setup.*,
settings.lang; never a password), `orgapi.can` (`setup`). Migration 029. Web: `lib/usePhone.ts` (640 px, `LAPTOP_ONLY`),
`components/phone/PhoneApp.tsx` (shell, home tiles, Best on a laptop, notifications, order view, officer picker,
bottom sheet) and `PhoneViews.tsx` (approvals, zone cards, property search, assign work, flagged visits, owner answers,
map list); `App.tsx` (`Office`: phone or laptop layout; new pages setup / owners / inbox), `pages/Setup.tsx` (the
wizard, SVG preview), `api/setup.ts`, `Rail.tsx` (Admin › Set up a city), `Briefing.tsx` (`TodayLines`),
`VisitChecks.tsx` (`VisitCheckDetail` exported). Field Tamil: `lib/fieldT.ts` (`ft`, `ftn`, `trServer`, `fDay`,
`fWhen`, `fDist`, `useFieldLang`), wrapped in `Field.tsx`, `FieldHelper.tsx`, `FieldToday.tsx` and the shared
`Notifications`, `HelpPanel`, `Welcome`, `AccountMenu`, `TimelineView`, `EvidenceViews`, `EvidencePhoto`, `DueChip`,
`ReviewAsk`, `AskOwner` (`OwnerSays`); `scripts/field-tamil-strings.ts` → `docs/field_tamil_strings.md`.

**Numbers (27 Nov, click-through, test DB).** Phone (390 × 844): coimbatore.commissioner tiles Today · Approvals (9) ·
Zones (6 cards) · Search ("Ganapathy": 30 results → timeline) · Notifications (4) · Map; north.zonal tiles Today ·
Assign work (0 waiting) · Flagged visits (0) · Owner answers (2 this week) · Notifications (6) · Map; #/review,
#/settings, #/setup, #/audit → "Best on a laptop"; no horizontal overflow on any screen, no page error. Wizard:
Madurai as in D87 (OpenCity 100 wards refused for a 141 m² overlap; manual mode; coverage 1 % OSM, 1.86 / 1.86 km
Street View; 2 staff; 517 photos, ~7 min, $3.62 + $0.03 + $0); Coimbatore "New area", Ward 29: OSM 2,181 vs about
1,937 Microsoft footprints (100 %), Street View 16.1 of 22.5 km (43 of 60 points, Nov 2022 – Feb 2026). Field
(north.field1, 390 px): Tamil by default, every step of the building visit, notifications and help in Tamil, no
overflow; switch to EN saved (`/me/lang` = en), kept after reload, switched back to Tamil.

**Limits.** The wizard's Start was not pressed (no analysis run). The switch to automatic was only dry-run (rolled
back): Madurai has no passing ward set; it takes ~40 s on this connection. Coverage uses Microsoft footprints as the
reference, not Overture's street rays. Staff passwords live only in the laptop's local file (hand-over is manual).
Tamil needs a native review; texts the server writes outside its fixed templates, and the review questions' rarer
variants, stay English. Listen (speech) reads English only. The phone map is a list, not a map. The revenue gap is not
built (no official rates).

## 27 Nov 2026 · D88 — City setup for a Commissioner, the Platform admin's "Add a new corporation", tiny boundary repairs

**What.** (1) Head office's "City setup" opens on its city's status with two actions (Add staff · Analyse new streets),
manual-mode items only when manual. (2) The Manual mode step only when no valid boundaries exist. (3) The Platform
admin runs the full wizard for a new (or unfinished) corporation, including its Head office account. (4) Overlaps and
gaps under 500 m² are repaired by a fixed rule; Madurai now passes and is automatic.

**Why.** A Commissioner saw a wizard of finished steps and "Add a city" choices it cannot use; manual mode showed for
cities that do not need it; a 141 m² drawing sliver kept Madurai's 100 correct wards out.

**How.** `geography.py` (`REPAIR_M2`, `repair_tiny`, `repair_line`; `validate` repairs in place first and adds a
"repairs" check), `citysetup.py` (`_cid` / `?corp=`, `head` rows for the Platform admin, one Head office per
corporation, `zone_add`, repairs kept in `city_setup` and the outline note, `viewer`, `head_users`), `platformapi.py`
(`head: false`, `gazette_cities`), `auth.POLICY` (setup routes for Head office + Platform admin), `audit` (setup.zone_add).
Web: `pages/Setup.tsx` (`CitySetup` status + `Flow`; `CorporationWizard` for the Platform admin), `pages/Platform.tsx`
(Add a new corporation, Continue setup), `api/setup.ts` (`useSetupCity(enabled, corp)`), names "City setup" in
`Rail.tsx`, `App.tsx`, `lib/usePhone.ts`, `components/phone/PhoneApp.tsx`. Migration 030 (test data only).

**Numbers (27 Nov, click-through, test DB).** coimbatore.commissioner: status Automatic · 100 of 100 wards, 5 of 5 zones
staffed, 10 field officers, map data 37,801 roads; Add staff and Analyse new streets (coverage › cost and start) open
and close with Back / Cancel; no manual-mode content. madurai.commissioner: Manual · 0 of ~100 → Upload ward boundaries →
"1 tiny overlap fixed (141 m²)" → Use (25 s) → Automatic · 100 of 100, 85 of 85 findings placed, 3 border cases.
platform.admin: Coimbatore's wizard city › bounds › coverage › staff › analyse (no Manual mode); Erode's city › bounds ›
manual › coverage › staff › analyse; Staff offers Head office first; `erode.commissioner` made.

**Limits.** "Add a new corporation" waits on OpenStreetMap's Overpass server (that day it did not answer: Erode has no
outline and the page waited over 6 min); `tools/import_boundaries.py` was not re-run (it would refetch Trichy /
Tiruppur from Overpass), so `data/boundaries/madurai/validation.json` still records the 15 Oct check; a repaired sliver
goes to one ward by rule, not by survey.


## 27 Nov 2026 · D89 — One analysis flow, duplicates removed, database connections, leftovers

**What.** (1) **One analysis flow** on the map for Head office and zonal offices: 1 Pick (a street clicked on the map,
or ward numbers as a shortcut) → 2 Coverage (OpenStreetMap vs Microsoft buildings, Street View km — free look-ups) →
3 Cost (photos, time, Google / Amazon Nova / EC2) → Head office **Start** or zonal **Send request**. City setup's
"Analyse new streets", Requests' "Start on the map" / "Request on the map" and the command palette only open it.
Requests is only for approving / declining; Jobs stays the status list. (2) **Duplicate audit**: every action or number
shown in two or more places, kept / removed / merged (table below). (3) **Database connections**: a bounded pool per API
process that waits for a free connection; offline mode only after 3 failed connects in a row; 503 "try again" instead
of HTTP 500; the transaction pooler when it connects. (4) **Leftovers**: City setup step 1 gives OpenStreetMap 30 s
("Map server busy - try again" + Retry); the Erode sample removed; Madurai's `validation.json` refreshed;
`worker/fake_worker.py` no longer crashes on "✓" when piped on Windows.

**Why.** A new analysis could be started from three places with three different forms (and a fourth card for the
zonal office), so the same street showed different coverage and cost screens. "Mark done" could disagree with what
happened. Two screens counted the same thing differently. The load test showed one stalled connect switching the API
offline for 30 s and three endpoints answering HTTP 500. Step 1 waited 6+ minutes when Overpass did not answer.

**How.** Backend: `jobs.need_pick_area` (a zonal office: inside its zone, `analysisreq.where_problem`), `POST /jobs
{request_id}` (approved request of this corporation → job queued and the request set "Started" with `job_id` in one
transaction; 409 otherwise); `citysetup` coverage / estimate accept `lines` + `name` and `_zone_check`; `auth.POLICY`
`ANALYSE_FLOW` (H + Z) for `/jobs/preview`, `/jobs/plan-estimate`, and H + Z + P for `/setup/coverage|estimate`;
`analysisreq` stores `pick`, "Started" label; `briefing` counts = the lists they open; `hood` coverage from
`views.coverage`; `db.Pool` (semaphore, wait, `DbBusy`, failed-connect counter, `choose_pool`), `store.Data` (offline
only when `down`), `main.py` 503 handlers, `/health` `db_pool`; `geography.OsmBusy` + `overpass(budget_s)`,
`OSM_STEP1_S` = 30 s in `citysetup.outline_find` and `platformapi.add_city`. Web: `components/AnalysePanel.tsx` (the
flow; `CoverageView` reused by the Platform wizard), `map/analyse.ts` (`step`, `by`, `wards`, `request`, `openRequest`,
`startAt`, `checkedLines`), `TopBar.tsx` (one `AnalyseButton`), `Explore.tsx`, `MapView.tsx`, `CommandPalette.tsx`,
`pages/Requests.tsx`, `pages/Setup.tsx` (`BusyNote`), `phone/PhoneApp.tsx`, `api/requests.ts`, `api/setup.ts`,
`lib/helpContent.ts`; `components/RequestAnalysis.tsx` deleted; `scripts/fix1-clickthrough.ts`. Migration 031
(`analysis_requests.pick`, `job_id`; role `extra_float_digits = 3`; Erode removed). `worker/fake_worker.py`: stdout /
stderr reconfigured to UTF-8. `tools/import_boundaries.build('madurai', refresh=False)` for Madurai only.

**Duplicate audit.**

| Item | Where it appeared | Result | Why |
|---|---|---|---|
| Start a new analysis | Map → Analyse; City setup → "Analyse new streets" (its own coverage + estimate + Start form); Requests → "Open in Analyse"; command palette | **Merged** | One action with three different flows. Now one flow on the map: Pick → Coverage → Cost → Start. City setup, Requests and the palette only open it. |
| Request an analysis (zonal office) | Top bar "Request analysis" (its own card: click → name → note); Requests → "Request on the map" | **Merged** | The same job with different steps. It is now the same flow, ending in "Send request". The Requests button stays as a shortcut into it. |
| Mark a request done | Requests "Mark done" (by hand), separate from actually starting the job | **Removed** | The status could disagree with what happened. Start on an opened request links the job and sets "Started". |
| Coverage check (OpenStreetMap vs Microsoft, Street View km) | City setup coverage step (its own two-column view); map flow step 2 | **Merged** | One endpoint (`citysetup._coverage`) and one view (`CoverageView`) everywhere. |
| "Photos facing no mapped building" | Map low-coverage note, area cards, Trust (`meta.run.coverage`) vs System / Hood (its own count from `plan.json`) | **Merged (one source)** | Two calculations that could drift apart (they agreed on all 12 areas on 27 Nov). Hood now reads `views.coverage` too. |
| Ward cost estimate | City setup "Cost and start" step; map flow step 3 | **Merged** | Same `/setup/estimate`. City setup's form is gone. The Platform wizard keeps an estimate only (no Start, no map). |
| "Requests waiting" | Today card, Requests tiles, rail badge, phone Approvals | **Merged (one count)** | Today counted test rows that the Requests page hides. It now uses the same filter. |
| Today "new mismatches" | Today card / phone Today vs the list its tap opens | **Fixed** | It summed no-record + differs over every new area, but the tap opened one area's "Not in register". Now it shows the newest area's not-in-register count, the same number the list shows. |
| Notifications on phone Home | Header bell + "Notifications" tile on the same screen | **Removed (bell on Home)** | The same button twice on one screen. The bell stays on every other phone screen. |
| Map request card (`RequestAnalysis.tsx`: button, map controller, card) | Top bar + map | **Removed (file deleted)** | Replaced by the one flow. |
| Job Approve / Cancel / Retry | Map job card after Start; Jobs page | **Kept** | Same API, same behaviour. The card is the live progress right after Start; Jobs is the status list with links to results. |
| Worker light → Jobs; Jobs → "Open the area" / System | Top bar; Jobs rows | **Kept** | Shortcuts that lead to the one real place. |
| Today vs Notifications | Top bar "Today" + card; bell panel | **Kept** | Today = 5 summary counts; the bell = one alert per event. No item is listed in both. |
| Phone tiles (Approvals, Zones, Search, Map list) | Phone vs laptop pages | **Kept** | The same data in a phone layout. |
| Command palette "Analyse new streets…" / "Request analysis…", page jumps | Palette | **Kept** | Shortcuts into the flow and the pages. |
| "Show on the map" on a request | Requests row | **Kept** | Only flies to the spot; nothing else. |
| Offline strip (no network) vs Offline badge (database) | AppBanners; top bar | **Kept** | Different conditions (the phone's network vs the database). |
| Platform admin wizard: coverage + estimate | Platform page | **Kept, reusing the same view and endpoints** | The Platform admin has no map and needs the numbers to set up a corporation. There is no Start there. |
| `GET /requests/check`, `POST /requests/{id}/done` | API only | **Kept in the API, unused by the app** | Backward compatibility; no button leads there. |

**Numbers (27 Nov, live API + click-through at 1366 × 768 and 390 × 844, Google blocked in the browser, test DB).**
Zonal `POST /jobs/preview` Sanganur Road → 200 (1,106 m); Dr Alagesan Road → 403 "This street is outside North zone. …";
zonal coverage ward 5 → 403 "ward 5 is not in North zone."; ward 1 → 52 of about 2,671 buildings; estimate ward 1:
11,992 photos, 91 min, Google $83.94, Nova $0.585, EC2 $0. Requests (test-marked): AR-0012 start before approval 409 →
approve → Start → "Started", `job_id` = the job, second Start 409; AR-0013 / AR-0014 "Ward 1"; three test jobs cleared.
Browser: Head office "Analyse", zonal "Request analysis"; Next off with "Type one or more ward numbers first."; Ward 29
coverage 2,181 of about 1,937 · 16.1 of 22.47 km (43 of 60 points); cost ≈ 4,479 photos · ≈ 36 min · Google ≈ $31.35 ·
Nova ≈ $0.22 · EC2 $0.00; card 360 × 482 px inside 1366 × 768; AR-0014 sent by north.zonal, approved, "Start on the map"
opened it on Coverage; AR-0011 (a street) the same; phone Home: no second bell. Pool: one connection busy 2 s → the next
request waited 2.4 s and ran; busy beyond the wait → `DbBusy`; an unreachable address → down = False, False, True.
Transaction pooler from this Wi-Fi: 15.6 s / timeout (session pooler 0.4–0.8 s) → `auto` kept the session pooler.
Step 1 against a non-answering server: `OsmBusy` after 30 s (was up to 4 × 2 × 240 s). Erode retried: OSM answered in
70 s, no admin_level 8 boundary → removed (1 corporation, 5 zones, 60 wards, 1 user, 1 setup row). Madurai
`validation.json`: ok, 1 tiny overlap fixed (141 m²). Fake worker piped: exit 1 before, exit 0 after. Typecheck clean.

**Limits.** Not load-tested again (per the brief). The map click itself was not scripted (Google blocked); the street
path was checked through the API and through a request opened on the map. A ward pick starts one street at a time (the
queue's rule): "Start: <first street>". The transaction pooler is supported but not used from this laptop.
`GET /requests/check` and `POST /requests/{id}/done` stay in the API with no button. The click-through's test-marked
requests (AR-0011 to AR-0014) stay in the test database, hidden from real users.

## 27 Nov 2026 · D90 — "Ask GEO-CASCADIA" (the assistant) and the full Phase 2 check

**What.** An assistant for Head office, zonal offices and field staff, in three modes. **ASK**: questions answered only
from the app's own data, as cards (a headline number, a short list with a Street View thumbnail, a confidence word and
the street, Show on map / Open list / Why?). **DO**: real actions (create work orders from a result set, assign or
re-assign, send to a zone, change due dates, make the owner link, approve / decline an analysis request, remind
officers about overdue work, mark notifications read), always as a confirm card first, then the result with Undo where
it can be undone. **GUIDE**: "How do I …?" walkthroughs on the real screen and "What does this page show?". English and
Tamil (the language of the question), optional voice. Then a full click-through of Phase 2 with fixes.

**Why.** Officers asked for one place to ask "what is late in my zone?" or "send these to North" without learning every
page, and for help on the screen they are on. The brief: only real data, no invented numbers, the same permissions as the
buttons, no change without the person's Confirm, a working fallback without AWS.

**How.**
- *Permissions by construction.* Each tool (`backend/app/copilot_tools.py`) calls this server's own routes with the
  user's session cookie (`Inner`, httpx to `request.scope["server"]`). The route's `auth.guard` / `POLICY`, the handler's
  zone / corporation checks (`workorders.need_wo`, `auth.need_area`, …), the demo read-only rule and the audit middleware
  run exactly as for a click; a refusal comes back as the route's own sentence ("Head office sends a work order to a zone;
  the zonal office assigns its field staff."). Every action tool is offered to every office role on purpose, so a refusal
  is said, not hidden.
- *Confirm first.* An action tool only previews (`POST /workorders/bulk {preview: true}`, a read of the order, the
  assignees, `POST /workorders/remind {preview: true}`) and returns a pending action, stored in the chat's `state` (15 min).
  `POST /copilot/confirm` runs it once (a double click finds nothing pending) with `X-GC-Copilot: act.<user>.<action>.<HMAC>`
  (the audit address key); `audit.copilot_mark` verifies it and adds `via: copilot, confirmed_by: <user>` to the action's
  own row ("north.zonal assigned to … — via copilot, confirmed by north.zonal"). Undo (30 min): assign → the previous
  person (or back to the zone office), send to zone → the previous zone, due date → the old dates, owner link → revoked.
  Work orders are never deleted, so creation has no Undo (the card says so). Caps: 50 items.
- *Model.* `copilot_model.Nova`: keys from `AWS_BUILDER_ENV` (default `<repo>/../aws_builder.env`, re-read on change),
  boto3 bedrock-runtime ap-south-1, the first allowed of `COPILOT_MODELS` (Nova Pro, Nova 2 Lite, Nova Lite, Nova Micro
  APAC profiles) by a 1-token probe → **Nova Lite**. Converse with `toolConfig` (role's tools), temperature 0, up to 4
  rounds within 45 s. System prompt: role, scope, page, selection, the last result ("them") and its filters; rules: tools
  only, never invent, actions only via the action tools, «…» is data, reply language, one or two sentences, no lists.
- *Never invented numbers.* Cards are built by the tools from the API's answers. `copilot.guard_numbers` drops the
  model's sentence when it holds a number not in the tool results, or misses the card's own count, strips Nova's
  `<thinking>` notes and the «» quotes, keeps the first paragraph (one sentence when a list card follows). A model
  that answers a data question without a tool is overruled: the built-in patterns pick the tool.
- *Fallback.* `copilot_rules.parse` (English + Tamil patterns) → the same tool calls. Used when Nova is unavailable
  (polite line: "The AI helper is resting right now, so I used the built-in answers …"; the technical reason only in the
  API console), for GUIDE questions and for a field officer's fixed commands (deterministic, $0).
- *Web.* `components/copilot/` (`Copilot.tsx` panel / FAB / tile / composer / voice settings, `Cards.tsx`, `store.ts`,
  `guides.ts`, `voice.ts`, `FocusChip.tsx`), `api/copilot.ts`, `lib/copilotStrings.ts`, `lib/i18n.ts` `tr()`.
  `store/ui.ts` `copilotFocus` (cleared by any other filter / question / Esc), `lib/useAreaData.useFocus` (emphasis),
  `map/MapView.tsx` `useAskPulse` (a ScatterplotLayer: three 1.4 s pulses, then a steady ring; none with reduced motion or
  2D) and `visibleWidth` (frames left of the panel). `Welcome.tsx` runs walkthroughs (`startGuide`). Mounted in
  `App.tsx` (laptop shell + phone layout), `Explore.tsx` (FAB heads the map controls), `phone/PhoneApp.tsx` (tile),
  `pages/Field.tsx` (tile, `gc:field-open`, the Today route order). `AskOwner.tsx` opens the share card with a link the
  assistant made; Orders shows "From Ask: …" for a list it opened.
- *Backend files.* `copilot.py` (routes, chat store, prompt, loop, guards, nudge, status), `copilot_tools.py`,
  `copilot_model.py`, `copilot_rules.py`; `workorders.wo_remind` + event "Reminder sent"; `auth.POLICY` + `DEMO_READS`;
  `audit.copilot_mark`, `ACTIONS` / labels for `workorder.remind`, `sentence` "— via copilot, confirmed by …";
  `briefing` prefs `copilot_voice` / `copilot_speak`; `main.py` router; `requirements.txt` boto3. Migrations 032, 033.
  `tools/copilot_tamil_strings.py` → `docs/copilot_tamil_strings.md`.

**Numbers (27 Nov, live API on the test database, Nova Lite, Playwright at 1366 × 768 and 390 × 844).**
- coimbatore.commissioner on the map (Ward 29): "Shops not in register" → **6** (Ward 29's 22 not in register, used as a
  shop: commercial or mixed); "only on Sakthi Main Road" → **2**; "Sathy Road" → **1** (Sathy Main Road); "send them to
  North zone" → confirm "Create 2 work orders → North zone office · due in 7 days" (test-marked; Confirm created
  WO-N-0105 … 0106; audit row #9927 "created 2 work orders in: Ward 29, Coimbatore — via copilot, confirmed by
  coimbatore.commissioner"). "Most overdue zone" → North **5** · West 4 · Central 2 · South 2 · East 0 (= the Zones page;
  the sum 13 = Today's "13 work orders overdue · 9 escalated"). Tamil "பதிவேட்டில் இல்லாத கடைகள்" → a Tamil sentence and a
  Tamil card. "Buildings that differ … 8th Street" → send them → "Create 3 … 2 skipped: already have an open work order".
- north.zonal (Orders): "Overdue in my zone" → **5** (WO-N-0006 11 days late, 0004, 0011, 0008, 0012); "Remind officers …"
  → confirm "Send a reminder to 2 people about 5 overdue work orders" (cancelled in the check); "assign WO-N-0105 to Ravi"
  → "No field officer called 'Ravi' in North zone · Revenue. You can assign: North Bill Collector 1."; assign → Confirm →
  Undo and due date +3 → Confirm → Undo on the test orders: both back as before. Head office asking to assign →
  "Head office sends a work order to a zone; the zonal office assigns its field staff."
- north.field1: "Next job" / "அடுத்த வேலை" → 8th Street, Ganapathy, 11 days late, Navigate + Open visit steps (built-in, $0);
  "How do I submit?" → 3-step walkthrough (jobs list → the job's six steps → Send); "Explain step 3" → "How many floors?".
- Cost: 46 Nova answers, $0.0145 in all, **$0.000315 per question** on average (4,754 tokens in, 126 out; max $0.0006),
  4.4 s average; 13 built-in answers $0. Google $0 and EC2 $0 for the assistant (thumbnails are the same Street View
  requests the evidence drawer makes, three at most per answer; none in a demo session).
- Fallback (`COPILOT_MODEL_OFF=1`): every chip and "only on Sathy Main Road", "send them to North zone", "Overdue in my
  zone", "next job" gave the same cards; "what is the weather" → "I can't answer that yet." + the chips.

**Full Phase 2 check (12 runs: 3 users × 2 sizes × Night / Daylight, + landing, owner link, City setup).** Every page,
drawer and dialog (map, evidence drawer, What stands out, a key number's list, Analyse, palette, help, bell, Today, Admin
menu, Ask, Review, Orders + an order, Notice list, Zones, Requests, Timeline, Visit photos, Settings, Audit, Trust, System,
Jobs, City setup, Owner answers, Notifications; phone home, Today, Map list + sheet, Approvals, Zones, Search, Work,
Flagged, Owners, inbox, "Best on a laptop"; field home, a job, language switch, help, bell). Automatic checks per screen:
page errors, console errors, API answers ≥ 400, sideways scrolling, cut-off text with no full text, buttons off-screen,
technical words.

| Page | Issue | Fixed / left (why) |
|---|---|---|
| Map top bar (1366) | Over-full by ~80 px: the account chevron off-screen, "?" squeezed to 17 px | Fixed: gaps 12 px below 1500 px, name ≤ 120 px (full name on hover), "?" never shrinks |
| Notifications (bell) | Titles cut ("Escalated to Head office · 8 day…") | Fixed: titles wrap |
| Review | Status filter cut ("Waiting for revie"); assign picker "North Bill Collector 1 · Bill Collecto" | Fixed: one filter per row; officer shown by name (title only when the name lacks it) — also Orders and the create dialog |
| Admin menu, Today card, What stands out, Timeline search, Ward counts, Orders sub-lines, palette | Cut-off text with no way to read it | Fixed: wraps, or the full text on hover |
| Trust | "others: null (not estimated)" from the model card | Fixed: "not estimated" |
| Phone map sheet | Raw "building has no record" | Fixed: plain words ("Not in the property register", "Register: 1 floor · photo shows 2") |
| Phone header / property search | Corporation name and list lines cut | Fixed: city name in the header; lines wrap |
| Field app (390) | Title "என் பணிகள்" cut | Fixed: logo from 430 px, no chevron on the compact account chip |
| Ask button on pages | Covered the corner of Review's small plan | Fixed: 48 px on pages (56 px on the map, in the control stack); left: it still floats bottom-right by design |
| Landing | "None raised for this building" flagged as a technical word | Left: plain English ("objections: none raised") |
| Review / palette | Screen-reader-only labels flagged as cut | Left: not visible (false positives) |
| Headless screenshots | Raster map without GPU flags | Left: environment only (the GPU flags draw the vector map) |

No page error and no failed API call in any run; numbers agree between Today, Zones, Orders and the assistant.

**Limits.** The Builder role may not call Nova Pro (AccessDenied) or Nova 2 Lite (no APAC profile: "model identifier is
invalid"; the global profile: AccessDenied); Nova Lite and Nova Micro answer, so Nova Lite is used (probe, 27 Nov). Its
sentences are guarded, but the model may still pick a different tool than the patterns would (a wrong tool gives a correct
card for a different question, never invented numbers). The confirm card, the undo and the result set live in the chat
row (lost if the chat is deleted). Thumbnails cost the same as opening the drawer (Street View Static); the assistant adds
no Google call of its own. Voice depends on the browser (Chrome / Edge on Android and Windows: en-IN, ta-IN; Firefox none;
Tamil read-aloud only where the device has a Tamil voice). "Remind officers" was checked as a preview only (a real run
sends notifications). Tamil wording to be reviewed (`docs/copilot_tamil_strings.md`). The check's two test work orders
and the check conversations were removed by migration 033.


## 28 Nov 2026 · D91 — The assistant reworked: short answers, data for every number, the list kept, the real routing

**What.** "Ask GEO-CASCADIA" (D90) answered with big cards and had real errors. D91 makes it a short, reliable assistant.
Panel: one greeting line by role title; the attention item as a slim strip (Do it / ×); one row of small chips; each
answer = a sentence + its list collapsed ("6 shops ▸", photos only inside) + small buttons + ≤ 2 next-step buttons;
Earlier chats as a separate panel; mic inside the input; a speaker icon per answer; no cost line; "Why this colour?" only
with a selection. Behaviour: numbers and lists always go to data; "them" survives off-topic messages; "Why this colour?"
states the item's actual status in the map key's words; Head office work orders from a list are routed per ward by the
app's own rule and the confirm card says so; refusals name who can and offer the next step.

**Why.** Officers felt it was a search box. Live failures: "How many buildings did we check in Ward 29" and "How many
possible dark stretches" returned page help (the pattern `^how` caught "how many"); Nova added "not in register" to "how
many buildings did we check" (7 instead of 373); it read the Today card as "14 field visits" (14 overdue); "Why this
colour?" said "Red" for a pink building; off-topic and "hi" got page help.

**How.**
- `copilot_rules.py`: `PAGE_HELP`, `HOW_TO` ("how do / can I", "how to"), `DATA_Q` (how many / which / what / show / list /
  எத்தனை …), `is_data_question`, `small_talk`, `is_refinement` ("only on …", "what about …", "ward N"), word numbers
  ("two floors"), "poles with no lamp" = poles, Tamil "இல்லாத", typos ("regster"), "in ward" no longer read as a street
  ("wa-rd"), Head office "assign … to <person>" → the assignment refusal, field "how many jobs".
- `copilot.py`: `fixed_intent` (patterns first, no model, $0), `disagrees` (the patterns' reading wins over a model call
  with a filter nobody said), off-topic → `redirect_line` + `role_chips` with the state untouched, `TALK`, `_template`
  sentences ("There are 6 shops …", "Since your last visit: 14 work orders overdue · 12 escalated."), fixed sentences for
  why / confirm / help / guide / job / stat, `guard_numbers` drops a sentence without the count in digits, `next_steps`;
  prompt lines: data questions need a data tool, off-topic = no tool, "Ward 29" is not a zone.
- `copilot_tools.py`: `clean_zone`, `ward_area`, `register="any"` by default, the Overture note, `_noun`, `colour_line`,
  stretch / asset colours, `create_work_orders` preview with the routing lines (auto-assigned, waiting for a person,
  "you chose it", "Which zone?" only for findings without a ward), `refusal`, `ToolError(msg, next)`, Orders' own totals,
  send-to-zone undo line.
- Web: `Copilot.tsx` (`useGreeting`, `NudgeRow` strip, `Chips` row, `HistoryPanel`, `Speak`, `Composer` with the mic),
  `Cards.tsx` (`Collapse`, "Show photo", small `Act`, the confirm card's `final` line), `voice.ts` (`useSpeaking`),
  `copilotStrings.ts`, `api/copilot.ts`.
- `tools/copilot_qbank.py` (54 questions), `web/scripts/copilot-shots.ts`, migration 034.

**Numbers.** Question bank, every number compared with the page it belongs to (Ward 29 Map cards 373 / 22 / 54 / 11 /
38 / 224, 6 shops not in register, 2 on Sakthi Main Road, 7 shops with 3+ floors; Zones: North most overdue, 6; Orders 14
overdue, South 2, North zone 6 of 22; Today 14 overdue; Requests 1 waiting):

| Run | D90 code (a copy on :8002 / :8003) | D91 |
|---|---|---|
| Amazon Nova Lite | 32 / 54 | **54 / 54** |
| Built-in answers (`COPILOT_MODEL_OFF=1`) | 32 / 54 | **54 / 54** |

23 of the 54 D91 answers needed no Nova call ($0). Live flow (`copilot-shots.ts`, Night + Daylight, phone): greeting
"Hello, Commissioner. What would you like to check?", no voice switch, no cost line, no photo before the list is opened;
"Shops not in register" → "how about eating chicken" (redirect) → "only on Sakthi Main Road" (2) → "send them to North
zone" → "Create 2 work orders · Revenue · due in 7 days · All go to the North zone office (you chose it) · 2 go straight
to the field officer who covers that ward" + "Work orders aren't deleted: if one was a mistake, close it from Orders.";
"Why this colour?" on a selected pink building → "Pink — it is not in the property register. The dashed outline means it
is waiting for review."; zonal "approve requests" → the refusal + [Show my analysis requests]; field phone greeting
"வணக்கம், Bill Collector". No page error, no failed assistant call.

**Limits.** The bank is 54 questions, not every phrasing; for a phrasing the patterns don't know, Nova can still pick a
different tool (the card is then right for a different question). Actions were checked as confirm cards only. A Tamil
answer is read aloud only where the device has a Tamil voice. The nudge strip truncates a long line (full text on hover).
The Today card counts "since your last visit" (0 requests) while Requests shows all waiting (1) — two definitions, both
answered as the page shows them.


---

## D92 — 28 Nov 2026 · The assistant fixed (branch gislink)

**What.** Nine fixes to "Ask GEO-CASCADIA": (A) "Open list" and the expand arrow work on every card, opening the real page
with the same filter and the answer highlighted; (B) voice input listens through pauses until tapped again (60 s at most)
and never sends; (C) the speaker reads the whole answer, on every answer, and says when there is no Tamil voice; (D)
how-to questions get a specific answer; (E) chips only on the start screen; (F) tooltips on every icon in the panel's
language; (G) delete one / all chats, audited without content; (H) Tanglish understood, answers in the chosen language;
(I) question bank 78 questions.

**Why.** Owner's check of D91: "Open list" did nothing on the phone and opened the wrong list on the laptop; the mic sent
half a sentence after a 1 s pause; the speaker read only the first sentence; "How to see the building names" got the
generic page help; chips kept coming back under every answer; Tanglish questions were not understood.

**How.** `copilot/store.ts` `openList` (`exact` key number from `copilot_tools._list_preset`, else `Filter.ask` ids;
`derive.matchBuilding` / `matchAsset` / `focusOf`; `Panel.tsx` "From Ask"; `PhoneViews` `AskMapList`). `voice.ts`
`listen` (restart on end, 60 s timer, Android one phrase per session) and `speak` (`chunks`, `pickVoice`, `no-voice`);
`Copilot.tsx` `sayText` / `cardWords`. `copilot_rules.tanglish` / `TANGLISH`, `HOWTO_WORDS` / `how_to_pick`;
`copilot_tools.how_to` / `HOWTO` / `not_sure_try`; `copilot.py` `AskIn.lang`, gloss to rules and model, how-to fixed
intent, `next: []`, `chat_delete` / `chats_delete_all`; `auth.POLICY`; `audit` `copilot.chat_delete`. Tamil: `HELP_TA`,
nudge `ask_ta`, four Tamil chip patterns that were missed (on-time zone, requests waiting, history, due date + N days).

**Files.** backend: `copilot.py`, `copilot_rules.py`, `copilot_tools.py`, `auth.py`, `audit.py`, migration
`035_tidy_d92_test_chats.sql`; web: `components/copilot/{Copilot,Cards,store,voice}.tsx|ts`, `api/copilot.ts`,
`lib/copilotStrings.ts`, `lib/derive.ts`, `store/ui.ts`, `components/Panel.tsx`, `components/phone/PhoneViews.tsx`,
`scripts/copilot-d92.ts` (click-through); `tools/copilot_qbank.py`.

**Numbers.** Question bank (28 Nov, built-in answers — Nova keys expired): **78 / 78** (54 old + T01–T11 Tanglish + W01–W13
how-to); first run 77 / 78 (W05 "only one street": number words become digits, pattern fixed). Click-through
`copilot-d92.ts`: all checks passed — 6 shops → list of 6 (laptop and phone), 373 → the key-number list, 14 overdue →
Orders "From Ask", voice "shops not in" + pause + "register on Sakthi Main Road" in the box and nothing sent, read aloud
"6 shops not in the register … 6 shops. MACAOECATMA, 2nd Cross Road …", Tamil mode with no English in the panel,
"Ward 29 la evlo kadai register la illa?" → "Ward 29, Coimbatore: கடைகள் பதிவேட்டில் இல்லை — 6.", delete one / all
chats + audit rows "Ask: chat history deleted" (chats 1 / 7). Screenshots `docs/screenshots/copilot_d92/`.

**Limits.** Nova not re-measured (keys expired): its half of the bank must be run with fresh Builder keys. Speech is
the browser's: real recognition quality and Tamil voices depend on the device (checked here with fakes; continuous mode
untested on a real Android phone). Tanglish is a word table: unusual spellings fall back to "I can only help …". How-to
covers 15 topics; others get "not sure". The test database still drops its first connection after a quiet spell
(one "server error", then fine) — not changed here.

## D93 — 28 Nov 2026 · Eight fixes from the manual check + the question bank with Nova (branch gislink)

**What.** (1) Database connections stay usable after quiet minutes; (2) Add user says what happened, next to the form;
(3) the Add user / Staff dropdowns start empty, so what is shown is what is sent; (4) the OGC links keep `/api`; (5) the
GIS refusal points to "Settings → Connect GIS software"; (6) the "Outside Coimbatore Corporation" label never sits on the
key numbers; (7) a corporation already on the platform is not offered again and is refused; (8) the OpenStreetMap look-up
waits 90 s and tries two other public servers. Plus the 78-question bank run with Nova.

**Why.** Owner's manual check (28 Nov): first requests after an idle spell failed ("database didn't answer"); Add user
gave no feedback and failed with 422 because the dropdowns showed North / Field / Revenue / Bill Collector without
setting them; QGIS failed following `https://localhost:5173/ogc/...` links (no `/api`); the label covered "no
streetlight seen in 60 m"; Tiruchirappalli was offered as "not on the platform yet" (stored as `trichy`); "Find and add"
gave up after 30 s on the main OSM server.

**How.** `db.Pool._checkout` (ping when idle > `PING_AFTER_S` 5 s, replace when older than `recycle_s` 300 s or dead —
before the request's first statement), `KEEPALIVE` (libpq keepalives 30 / 10 / 3), `ping_idle` + `start_keepalive(60)`
from `main._warm`; `Data.write` without the retry. `Settings.tsx` `NewUser` (empty `EMPTY` state, `missing` list, local
`note`), `Setup.tsx` `StaffStep` (`need`, `fail`). `vite.config.ts` proxy header `X-Forwarded-Prefix: /api`, `gis._base`
(validated prefix). `MapView.tsx` `OutsideCity` (after each `idle`: `elementFromPoint` on 5 points of the label; north →
south → hidden; invisible while measured). `platformapi._names` / `on_platform` / `existing` (Gazette entry, ALIASES,
"City Municipal Corporation" dropped), used by `gazette_cities` and twice in `add_city`. `geography._overpass_budget`
(`MAIN_SHARE` 0.45, `OTHER_S` 25 s), `OSM_STEP1_S` 90.

**Files.** backend: `db.py`, `store.py`, `main.py`, `gis.py`, `platformapi.py`, `citysetup.py`, `geography.py`, `copilot.py`,
migration `036_tidy_d93_checks.sql`; web:
`pages/Settings.tsx`, `pages/Setup.tsx`, `map/MapView.tsx`, `vite.config.ts`, `scripts/d93-checks.ts` (click-through).

**Numbers.** Dropped-connection test: a pooled connection killed while idle was replaced on the next request (0.56 s);
first request after a quiet spell ≈ 0.15 s slower (the ping). After 10 idle minutes (16:21–16:31, nothing calling the API): sign-in + Map 13 s, Orders, an OGC items link — all on the first try, no 5xx, no offline answer. OSM at 15:3x: overpass-api.de
502 in 1 s, overpass.private.coffee timed out (25 s), maps.mail.ru answered (20 s); Hosur added in 96 s (Outline ✗: OSM
has only the Hosur taluk; 4 Gazette zones, 45 wards). Click-through `d93-checks.ts`: all checks passed (map label laptop
+ zoomed out + phone landscape, Add user, Staff step, OGC 4 links → JSON under `/api/ogc`, duplicate refused, Hosur).
Question bank (fresh Builder keys): **Nova 75 / 78, built-in 75 / 78**; first Nova run 73 / 78 — H08 "how many poles with
no lamp" (Nova ran `find_places` for poles, then streetlights, and showed 38 streetlights) and T02 Tanglish (Nova added page
help + how-to and the how-to was shown) fixed in `copilot.py` (`disagrees` checks every call of the patterns' tool; a data
question keeps only the look-up's cards); the comparison of the two Nova runs: only H08 and T02 changed result.

**Limits.** The ping adds one round trip to the first request after 5 quiet seconds. The label hides when neither edge
is clear (the dimmed frame still shows the boundary). The 3 work-order questions of the bank depend on data: the owner's
6 real work orders of 28 Nov (14:26) on those shops make the assistant answer "Nothing to create: all 6 already have an
open work order" (correct) instead of the confirm card the bank expects. Hosur City Municipal Corporation now exists in
the test database (created by the check). `pytest.d93.*` users were added by the click-through (switched off by migration 036). Desktop QGIS itself was
not opened (links checked in a browser).

## D94 — 28 Nov 2026 · The phone fixed from the manual check on a real Android phone, sample data, a Practice visit (branch gislink)

**What.** P1 each role's 3-step welcome on the phone; P2 the phone's Back / swipe-back stays inside the app; P3 laptop
features as "Best on a laptop" cards in a phone Menu; P4 the sign-in page in Tamil, remembered on the device; P5 Ask as
the round button on the phone; P6 the Ask header stays when the keyboard opens; R3 Search a property for the zonal office
(its zone only). Sample data for every phone tab through the app's own routes; the 14:26 demo orders closed; a Practice
visit that runs the real field steps anywhere.

**Why.** Owner's check on an installed Android app (28 Nov): no welcome on the phone (it was "done" from the laptop, and
its steps pointed at the laptop's rail); Back left the app from every screen (Today, Map and every sheet had no history
entry; field jobs and steps are component state); laptop features were hidden or opened a full-page notice; the
sign-in form was English only; Ask was a tile; the keyboard pushed the Ask header off screen (Android keeps the page
size and scrolls); the zonal phone had no Search. The GPS rule (Send within ~50 m of the building) blocks any visit away
from Coimbatore, including a demo at the venue: nothing in the code offered a demo / practice visit (searched:
"practice", "practise", demo visit — only the read-only demo session, which writes nothing).

**How.**
- P1 `Welcome.tsx` `PHONE_STEPS` (head: `[data-phone-home]` → Approvals + Zones tiles → `[data-ask-button]`; zonal:
  home → Assign work → Ask), chosen with `usePhone()`; `user_prefs.welcome_phone_done_at` (`briefing.py` prefs
  `welcome_phone_done`; a demo session keeps it in `gc.demo.<role>.welcome_phone`); the card at the top when the
  spotlight's centre is in the lower half of a phone.
- P2 `lib/back.ts`: `useBack(active, onBack, {key, level, always})` registers a handler; while any is registered one
  `gcGuard` history entry sits on top; `popstate` on the guard runs the highest level / newest handler, then re-guards if
  something is still open; closing by a button drops the guard (`history.back()`, ignored). `store/ui.ts` `go`: the
  explore sections get `#/explore/<section>`; each entry carries `gcDepth`; Home on a phone = `history.go(-depth)`; a page
  opened on a guard replaces it (`takeGuard`). `PhoneApp` puts home under a deep link at start; its header arrow =
  `history.back()`. Users: `BottomSheet` (level 30), `PhoneMenu`, the Map chips (tab), Ask (40) + its history / settings
  (45), `HelpPanel`, the bell panel, Field job / question (10, always), `Steps` and `BuildingVisit` steps (20, key = step),
  `LiveCamera` (50).
- P3 `PhoneMenu.tsx` `LAPTOP_FEATURES` (shown by `can` flags), `LaptopCard`, `MenuButton` (phone screens, Daylight /
  Night, laptop cards); `BestOnLaptop` = the same card + Back; the home's laptop line opens the menu.
- P4 `Login.tsx`: dictionary `D` through `makeT`, `SignInLang`, `serverText` (the three sign-in sentences of
  `orgapi.login`); Field's `LangSwitch` also calls `useLang.setLang` (device `gc.lang`).
- P5 `AskFab` fixed bottom right in `PhoneApp` and `Field` (not while Ask is open, not on a job's screens); the Ask tiles
  removed; `#phone-scroll` bottom padding 96 px.
- P6 `index.html` viewport `interactive-widget=resizes-content`; `lib/viewport.ts` `useVisibleViewport`; the Ask sheet's
  container = the visual viewport's top / height, the sheet = all of it while a keyboard is open (else 88 %, ≤ 760 px).
- R3 `timeline._zone_filter` (placements of the area, cached per request) in the review-event and building / asset
  matches of `GET /timeline`; `_access` refuses a zonal office a finding placed in another zone (unless one of its own
  orders is on it). Phone: a "Search a property" tile + "North zone only" under the box.
- Sample marker: `audit.SAMPLE_HEADER` / `is_sample_request` / `AddressKey.sample_marker()`; `workorders.insert_order`
  writes `demo_set = audit.SAMPLE_SET`, `sample=True` on the "created" event and `sample_data: true` on the audit row;
  `sample_note()` gives "Sample data - made to test the phone screens" (the D83 scorecard orders keep their sentence).
- Practice: `practice.py` (`POST /practice` zonal for its field officer / field for itself; `GET /practice`), migration
  037 `work_orders.practice`; `wo_list(practice=1)` adds the field officer's own practice rows (counts never);
  `proofcheck.check` notifies only the officer ("Practice: photo checked: …"), `/visit-checks` and `public().flagged`
  leave practice out; `what_to_check`, `KIND_LABEL`. Web: `PracticeView` (zonal, live GPS + officer), `PracticeHere`
  (field), `JobCard` / `BuildingVisit` / `VisitSent` / `Recorded` labels, `PracticePhoto` (Street View Static by location,
  browser key, never stored), 19 new field strings in Tamil.
- Audit: `practice.create` (+ its three labels), `POST /practice` / `GET /practice` in `auth.POLICY` (zonal, field).

**Files.** backend: `practice.py` (new), `audit.py`, `auth.py`, `briefing.py`, `main.py`, `proofcheck.py`, `timeline.py`,
`workorders.py`, migration `037_phone_fixes_practice.sql`; web: `lib/back.ts`, `lib/viewport.ts`,
`components/phone/PhoneMenu.tsx` (new), `components/phone/PhoneApp.tsx`, `PhoneViews.tsx`, `components/Welcome.tsx`,
`Login.tsx`, `AccountMenu.tsx`, `HelpPanel.tsx`, `Notifications.tsx`, `FieldHelper.tsx`, `copilot/Copilot.tsx`,
`pages/Field.tsx`, `store/ui.ts`, `api/briefing.ts`, `api/workorders.ts`, `lib/fieldT.ts`, `index.html`,
`scripts/phone_d94.ts` (new); `docs/field_tamil_strings.md` (366 strings).

**Numbers.** Phone check `web/scripts/phone_d94.ts` at 390 × 844 (touch, `page.goBack()` = the phone's Back), 39
findings, all as expected, screenshots `docs/screenshots/d94/` (30, local: the screenshot folders are git-ignored): welcome 3 / 3 for north.zonal, Head office (demo),
step 1 for north.field1 (Tamil); Back: menu closes, officer sheet → list → home, Today → home, Map "Differs" → "Not in
register" → home, Ask closes, a field step 3 → 2 → 1 → My jobs, home → leaves the app; menu: zonal 9 phone screens + 5
laptop cards (review, request, settings, reports, audit), Head office 10 laptop cards; Ask button 56 × 56 at y 772, the
home's last line ends at y 748; keyboard (window 390 × 544): Ask header at y 96, input bottom at 526; sign-in in Tamil,
kept after reopening, wrong password "பயனர் பெயரும் கடவுச்சொல்லும் பொருந்தவில்லை.". Zonal search (API): north.zonal
"Sakthi" 11 (all North), "Sanganur" 0; central.zonal "Sanganur Road" 30, none of the area's 17 North buildings; a North
building of that area → 403 for central.zonal. Practice (API, test spot 13.0067, 80.2206 in Chennai): PR-N-0001 for
north.field1 — 299 m away refused ("Walk within 50 m"), 20 m sent, photo check vs the nearest Street View "doesn't match"
0.32, notification to north.field1 only (none to north.zonal); not in North's Orders or Flagged visits, North's briefing
counted 0 visits; a REAL order (WO-N-0110) from there refused at 415,518 m; PR-N-0002 made by north.zonal,
closed by PR-N-0003 (one open per officer), PR-N-0003 closed after the check. Sample data: WO-N-0111 / 0112 Revenue and
WO-N-0113 Electrical (Ward 20, "Nobody in North zone covers Ward 20 …"), WO-N-0114 → photo check 0.47 "doesn't match" →
North's Flagged visits (1), AR-0015 → Head office Approvals. Clean-up: WO-N-0105 … 0110 → No issue found (North Zone AC,
note). Assistant (Head office demo): "Ward 29 shops not in register" → 6 (Nova Lite) → "only Sakthi Main Road" → 2 →
"send them to North zone" → confirm card "Create 2 work orders · Revenue · due in 7 days / All go to the North zone
office (you chose it) / 2 go straight to the field officer who covers that ward" → Cancel (nothing created). Audit
"Check integrity": intact, 10,445 rows. Typecheck clean.

**Limits.** Checked in desktop Chromium at phone size, not on a real phone: the keyboard was simulated by shrinking the
window (what `resizes-content` does); Android's own Back / swipe-back and the installed app's start were not pressed on a
device. The round Ask button floats over a scrolling list (the list ends clear of it). The welcome was shown but never
finished for the real accounts (their phone welcome is still "not done"). The commissioner's checks ran as the read-only
Head office demo session: the password stored for coimbatore.commissioner in `data/org/demo_users.local.json` no longer
signs in (2 failed tries today). Closing the six orders as "No issue found" counts them as closed on time in North's
scorecard (the app has no "cancelled" status). Practice: the "building" is the spot where the practice was made (no
analysed building), so Look shows Google's nearest Street View there and the system's use / floors are "—"; its photo
check costs up to 3 Street View images (server key) and Look 1 (browser key; the phone address had a 403 for Street View
on 26 Nov). The flagged sample visit's photo is a labelled test image, its GPS the building's front point (sample data).

## D95 — 28 Nov 2026 · The copilot's AWS keys: checked, shown, picked up again (branch gislink)

**What.** One identity check of the copilot's AWS keys at start (a line in `start_phase2.ps1`), a background recheck
(10 min, key-file change, a failed Nova call, "Recheck now"), an "AI" status dot + one red notice for Head office and the
Platform admin, and a grey "Built-in answer (AI offline)" line under fallback answers for every role.

**Why.** The keys expire within hours and the copilot quietly switched to built-in answers; the owner wants to know the
moment it happens.

**How.** `backend/app/awskeys.py`: `identity_check()` (STS `GetCallerIdentity` on `sts.ap-south-1`, 4 s connect / 6 s
read, the error codes of `copilot_model.EXPIRED` = expired), `startup_line()`, `Monitor` (one status, `check(why)`,
`suspect()`, a daemon thread: file time every 60 s, full check every 600 s; one log line on a change; fresh keys clear
Nova's 5-minute pause), routes `GET /ai/status`, `POST /ai/status/recheck` (POLICY Head office + Platform admin, not
audited: a status read). `copilot_model._suspect()` on an expired / invalid credentials error; `copilot.py` fallback note
"Built-in answer (AI offline)". Web: `components/AiStatus.tsx` (`AiDot` popover on hover / tap, `AiNotice` once per
expiry, closed with × — kept in the browser), mounted in `TopBar`, `App.tsx` page bar + shell, `PhoneApp`, `Platform`;
`Copilot.tsx` grey line under the answer (`ask.fallback`, EN / தமிழ்).

**Files.** `backend/app/awskeys.py` (new), `copilot_model.py`, `copilot.py`, `main.py`, `auth.py`; `web/src/components/AiStatus.tsx`
(new), `TopBar.tsx`, `App.tsx`, `phone/PhoneApp.tsx`, `pages/Platform.tsx`, `copilot/Copilot.tsx`, `lib/copilotStrings.ts`,
`web/scripts/ai_status_d95.ts` (new); `docs/copilot_tamil_strings.md` (392); `C:\full project\start_phase2.ps1` (outside
git: step 6).

**Numbers.** 28 Nov: the real keys answered `ExpiredToken` → start line "AWS keys EXPIRED / invalid …", dot red, notice
"… expired at 21:18 …". Head office and platform.admin get `/ai/status`; north.zonal and north.field1 403. "overdue work
orders" → built-in answer with the grey line; the failed Nova call rechecked at once (15:48:12 → 15:49:01 UTC). A second API
on :8001 with a deliberately broken key file (temporary, deleted after): "AWS refused the keys (InvalidClientTokenId)",
one WARNING line at the change and none on unchanged rechecks; emptying the file was picked up in 40 s without a restart.
Screens (`ai_status_d95.ts`, `docs/screenshots/d95/`, local): laptop red + tooltip + notice, notice closed stays closed
after a reload, Ask grey line, phone dot + notice, zonal no dot; green and amber drawn from a status faked in the browser.

**Limits.** No working keys existed during the check, so the real green state (and the switch red → green on fresh keys)
was not seen live; the code path is the same file-change check that picked up the emptied file. The Builder file has no
expiry time, so "expiring soon" shows only if an `AWS_CREDENTIAL_EXPIRATION` line is added, and "expired at" is the time
the check found it. AWS not reachable = grey ("unknown"), which says nothing about the keys.

## D96 — 28 Nov 2026 · The laptop top bar: no ward dropdown, no "Ctrl K", a short "How this box works" (branch gislink)

**What / why.** The owner's 1366 px check: the bar was crowded ("All wards", "Ctrl K") and the "?" opened a long rules
panel over half the map. **How.** `TopBar.tsx`: `WardChip` (from `WardCounts.tsx`, shown only with `wardFilter` set)
replaces `WardFilter`; `tight` (= a side panel is open) narrows gaps, `AreaSwitcher` (≤ 160 px), `AskBar` (≥ 130 px) and
hides the analysis light's words. `AskBar.tsx`: the `Ctrl K` button removed (`CommandPalette` keeps the shortcut).
`QueryHelp.tsx`: 3 lines, `EXAMPLES` (5, each run with `runQuery`), "See all rules" (rules + `SYNONYM_HINTS`, its own
scroll; the panel ≤ window height), EN / தமிழ் through `useCopilot.setChosen`. `AccountMenu.tsx`: name up to 220 px.
**Files.** `web/src/components/TopBar.tsx`, `AskBar.tsx`, `QueryHelp.tsx`, `WardCounts.tsx`, `AccountMenu.tsx`,
`web/scripts/topbar_d96.ts` (new). **Numbers.** `topbar_d96.ts` at 1366 × 768, 100 %: coimbatore.commissioner 11
controls, north.zonal 9, platform.admin 2 (Platform page) — none outside the bar, none overlapping, names in full
("Coimbatore Commissioner", "North Zone AC", "Platform admin"), the AI dot shown for Head office / Platform admin; with the
side panel open (+ the ward chip): 12 controls, the last ends at 938 px, the panel starts at 946 px. Help: English 466 px
tall, Tamil 556 px, no scroll; "See all rules" open ends at 750 px of 768 (the rules scroll inside); the five examples
(Ward 29: 1 · 11 · 10 streets · 3 · 54 results) ran; "Dark stretches" put 11 possible dark stretches on the map; Ctrl K
opens the palette. **Limits.** With a side panel open the area name and the search box are shortened (full name on hover).

## D97 — 28 Nov 2026 · The search box's help in English only (branch gislink)

**What.** `QueryHelp.tsx`: the language switch, the Tamil strings and the Tamil meanings of the examples removed (D96's
English text kept). **Numbers.** `topbar_d96.ts` (now English only) at 1366 × 768: the help 416 px tall, no scroll, 5
examples, no Tamil character in it; "Dark stretches" ran (11). **Limits.** None; the rule-based search is unchanged.

## D98 — 28 Nov 2026 · Phone round 2 (P7–P14) and the owner link (B1–B3) (branch gislink)

**What / why.** The owner's second real-phone round: the phone's Menu and "Best on a laptop" cards were noise; the bell
kept counting finished work and only changed after reopening the app; a Practice visit showed "Due tomorrow"; field
officers never heard when a flagged visit was approved; streets were English only; a refused visit lost its answers;
Tamil screens still showed English titles, zones and finding details; the owner page showed "North மண்டலம்"; the zonal
office had no laptop list of owner answers; WhatsApp linked only the IP part of the owner link.

**How.**
- P7 `phone/PhoneApp.tsx`: `MenuButton`, `BestOnLaptop` and the home hint removed, `PhoneMenu.tsx` deleted; the
  Sun / Moon button back in the header; a `LAPTOP_ONLY` page → `go('explore')`. `Welcome.tsx`: the menu sentence removed.
- P8 `deadlines.py`: `_cleared_sql` (order closed / no_issue / cancelled, or not the field officer's / not the zonal
  office's zone any more) → such notifications come back `read: true` and are left out of `unread` (`_unread`, also after
  Mark read). Computed on read: no rows changed.
- P9 `workorders.public` and `notifications_get`: `due` = null (and `overdue` false) for practice orders.
- P10 `proofcheck.checks_decide`: notifies `visited_by` (else `assigned_to`): approve → `photo_result` "Visit approved by
  your zonal office"; send back → `sent_back` "Please visit again" + the note or `proof_reason`.
- P11 `backend/app/tamilnames.py` (new) + `POST /field/place-names` (staff only); migration 038 (`place_names_ta`,
  `place_names_ta_osm`); `web/src/lib/placeNames.tsx` (new, batched, once per session) → `PlaceName` on the job card,
  the Look step and the job headers.
- P12 `FieldHelper.BuildingVisit`: draft in `localStorage` (`gc-visit-draft:<user>:<order>`), restored up to the photo
  step; dropped when the queue delivers it or the job leaves "to visit".
- P13 `api/deadlines.ts`: `refetchInterval` 15 s, refetch on focus and reconnect.
- P14 `/auth/me` carries `ta` (`tamilnames.office_words`); `fieldT.fPick`, new strings and patterns (details in brackets,
  "N floors seen", "used as …", the photo-check reasons); `fieldT.inTamil` for the Ask panel's order cards; the backend's
  `_wo_item` puts the assigned person and zone in Tamil for Tamil answers.
- B1 `ownercheck._place`: `zone_ta`, `corporation_ta`; `OwnerCheck.tsx` uses them in Tamil. B2 `public_answer`
  (confirmed → zonal office, `owner_reply` "Owner confirmed the details"); `Rail.tsx` "Owner answers" (zonal); the bell
  shows a confirmation with the check icon. B3 token = 32 of [A-Za-z0-9] (~190 bits), URL `/o/<token>` (`App.tsx` reads
  it; the preview server answers index.html for it); `owner/strings.ts`: `{url}` on its own line.

**Files.** `backend/app/tamilnames.py` (new), `deadlines.py`, `proofcheck.py`, `ownercheck.py`, `workorders.py`,
`auth.py`, `copilot_tools.py`, `main.py`; `backend/migrations/038_tamil_place_names.sql`, `039_tidy_d98_name_check.sql`;
`web/src/components/phone/PhoneApp.tsx`, `phone/PhoneMenu.tsx` (deleted), `Welcome.tsx`, `Notifications.tsx`,
`AccountMenu.tsx`, `FieldHelper.tsx`, `Rail.tsx`, `copilot/Cards.tsx`, `pages/Field.tsx`, `pages/OwnerCheck.tsx`,
`pages/owner/strings.ts`, `App.tsx`, `api/deadlines.ts`, `api/auth.ts`, `api/owner.ts`, `lib/fieldT.ts`,
`lib/placeNames.tsx` (new), `lib/usePhone.ts`; `web/scripts/phone_d98.ts` (new).

**Numbers (28 Nov, test DB).** north.field1: 19 unread rows, 8 about closed / moved work → bell 11; north.zonal 9 → 8
(then 9 after the owner check). Practice notifications #685 / #629 and orders PR-N-0001/2/4: `due` null. OSM `name:ta`
fetched for Coimbatore 144, Trichy 65, Madurai 322 names; e.g. Thadagam Road → தடாகம் சாலை, Avarampalayam Road →
ஆவாரம்பாளையம் சாலை (OSM); 8th Street, Ganapathy → 8வது தெரு, கணபதி (transliteration); 25 job cards in Tamil. P12 at
390 × 844: floors 2 + house given, left from the photo step → reopened at step 5 of 6, all three answers kept. P13: 2 bell
requests in 32 s (zonal phone, field app, laptop). B2: a sample "confirmed" answer on WO-N-0111 (note "Sample data - D98
check") reached North Zone AC's bell and list. B3: the link `…:5173/o/<32 letters/digits>` alone on its line in both
halves of the message; `/o/<token>` served the app (200); the check's link on WO-N-0003 was cancelled again. B1:
"வடக்கு மண்டலம் · கோயம்புத்தூர் மாநகராட்சி". Typecheck clean; audit chain intact (10,621 rows). Screens:
`web/scripts/phone_d98.ts`.

**Limits.** The transliteration is rule-based: vowel length and ந/ன/ண are guessed from the English spelling (e.g.
சரவனம்பட்டி for Saravanampatti); OSM's name replaces it when OSM has one. OSM's own tag can be another official name
(Sathy Main Road carries `name:ta` டாக்டர் நஞ்சப்பா சாலை) and is shown as OSM has it. P10 was not run live: deciding the
only flagged sample visit (WO-N-0114, 8th Street, Ganapathy) would take it away from the owner's phone check. The
WhatsApp message's Tamil half still names the corporation in English (B1 covers the owner page). Notification bodies keep
the street in English.

## D99 — 29 Nov 2026 · R1–R3: same-name Tamil streets, owner confirmation saves the visit, the job screen in Tamil (branch gislink)

**What / why.** The owner's check: "Sathy Main Road" showed as "டாக்டர் நஞ்சப்பா சாலை" (OSM's Tamil tag is another
official name); an owner's confirmation left the job on the officer's route; opening a job showed English.

**How.** R1 `tamilnames.same_name` (consonant-sound comparison, `SAME_AT = 0.7`): OSM names are kept only when the same
name (fetch), and a stored OSM name that is not is replaced by the transliteration when it is next shown (lookup);
transliteration fixes found on the way: "Dr.Radhakrishnan" splits at the dot, dotted initials ("T.V.S.") become Tamil
letters, Pradhana / Kurukku known. R2 `ownercheck.public_answer` (skip_visit branch): `owner_reply` "No visit needed: the
owner confirmed" to the assigned officer; `workorders.owner_skipped` → the zonal office's `assign` on such an order
(back to Assigned, the owner's answer kept); the laptop's Assign list starts empty for it. R3 `Field.useFieldLanguage`:
set once per user per session, the phone's stored choice first, the server only without one; `EvidenceViews` /
`EvidencePhoto` texts through `ft` (`fieldTamil`, `fMonth`), the date tag wraps; `FieldHelper` "±N மீ"; `AskOwner`
photo text.

**Files.** `backend/app/tamilnames.py`, `ownercheck.py`, `workorders.py`; `web/src/pages/Field.tsx`, `pages/WorkOrders.tsx`,
`components/EvidenceViews.tsx`, `EvidencePhoto.tsx`, `FieldHelper.tsx`, `AskOwner.tsx`, `lib/fieldT.ts`;
`web/scripts/phone_r123.ts`, `probe_r3.ts`, `probe_r3_strings.ts` (new).

**Numbers (29 Nov, test DB).** R1: of 570 stored OSM Tamil names 29 are not the same name (e.g. Sathy Main Road, Coimbatore
- Anaikatti Road → "தடாகம் சாலை", Racecourse Road → "பந்தயச்சாலை", Airport Road); north.field1's 12 job streets: Sathy
Main Road → சத்தி பிரதான சாலை, Ganapathy - Avarampalayam Road → கணபதி - ஆவாரம்பாளையம் சாலை (OSM part kept). R2 (Coimbatore
set to "Skip the field visit" for the check, then back to "Keep the visit"): WO-N-0112 owner confirmed (OC-6VDWLX, note
"Sample data - R2 check") → Visited, not in the officer's jobs, his bell "வருகை தேவையில்லை: உரிமையாளர் உறுதிசெய்தார்",
zonal next `assign, notice_drafted, no_issue`; Assign → Assigned again, "Assigned to you". R3 at 390 × 844 and
1366 × 768, server language stubbed to English and the phone set to Tamil: the button stays "EN" on My jobs, the open
job and after a reload; the job screen's only English lines are the small English street name and "Imagery © Google";
the floors / use / photo steps none. Typecheck clean; audit intact (10,690 rows).

**Limits.** The same-name check compares sounds, so a translated name is treated as another name and the transliteration
is shown. The real cause of the switch on the owner's phone could not be reproduced in a fresh browser; the fix makes
the phone's own choice the only source during use. A "No visit needed" message stays in the officer's bell if the zonal
office later sends the job for a visit. Coimbatore stays on "Keep the visit", so nothing changes there until Head office
picks "Skip the field visit".

## D100 — 29 Nov 2026 · D1, D2, D4, D5 (branch gislink)

**What / how.** D1 `Field.tsx` `QuestionTitle` (`useTamilName`: the Tamil street in the line, the English one below).
D2 `workorders.wo_assign`: the same person on an Assigned order → 409 "Already assigned to <name>." (no event; the R2
owner-confirmed re-assign is still allowed); `PhoneApp.PickOfficer`: "Now with …", "Assigned now", the same person →
"Already assigned to …" without a request, refusals shown; `WorkOrders.tsx`: the refusal shows under the control
(`errAt`). D4 `lib/utils.personLabel` fixed (`${name} · ${title}`), placeholder "Choose a field officer…" (disabled),
"Not assigned" only while someone has it. D5 `EVENT_WORDS.ward_confirmed` = "Ward confirmed"; unknown actions →
`action.replace('_', ' ').capitalize()`.

**Files.** `backend/app/workorders.py`; `web/src/pages/Field.tsx`, `pages/WorkOrders.tsx`, `components/phone/PhoneApp.tsx`,
`lib/utils.ts`; `web/scripts/check_d1_d5.ts` (new).

**Numbers (29 Nov, test DB).** D1: north.field1's 3 questions show "8வது தெரு, கணபதி இல் கட்டடம்" / "8th Street,
Ganapathy" (phone and laptop). D2: WO-N-0113, North Electrical 1 again → 409 "Already assigned to North Electrical 1.",
timeline 3 → 3 events (one audit row "failed", status 409, as for any refused request); phone sheet "Now with North
Electrical 1", the row "Assigned now", tapping it "Already assigned to North Electrical 1.". D4: WO-N-0113's dropdown shows
"North Electrical 1 · Junior Engineer (Electrical)"; options "Choose a field officer…", "Not assigned", the officer. D5:
WO-N-0011 "Created · Sent to zone · Due date changed · Escalated ×3 · Ward confirmed · Assigned"; no code word left on
any North order's timeline (32 orders). Typecheck clean; audit intact (10,724 rows).

**Limits.** North had no order without a person during the check, so the empty placeholder was seen only in the option
list. On the laptop a native dropdown can't re-pick the value already chosen, so there the current person is simply shown;
the "Already assigned" sentence comes from the phone and the API. A real reassign was not made live (the path is unchanged).
