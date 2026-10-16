# Sign → building linking (D67 study): protocol, fixed before the sample was drawn and before any method ran

Saved run files and the run's own building outlines only. Geometric rules and thresholds only: **no model is trained,
fine-tuned or validated on Street View images** (Google Maps Platform Terms 3.2.3(c)(vii)); the photos are used only so a
person (and an AI first pass) can label by eye. No Places, no Geocoding, no AWS / Nova.

## Population ("signs whose link matters")
A sign crop (detector class `signboard`) whose text was READ:
- OCR tier 2 with `best_conf >= cfg.ocr_min_conf` (0.55), text = `best`; or tier 3, text = the cloud model's `business_name`;
- `textmatch.name_kind(text)` in {name, business_word, tamil} — the texts that can become a building's name or, by D32,
  its use.

Forced in (Ward 29): the savitha dry cleaner Sign photo crop (`OLbIiTTs_0bBWaK3HMPB0w_352.8_0_2495.jpg`, put in TEST so no
parameter is tuned on it) and the 20 crops of the current Ward 29 spot-check (`sign_spotcheck.json`, seed 2026; split at
random like the rest; some are not read signs).

## Strata (geometry facts only, no method output)
Per crop, from the photo's per-column first-outline map (boxpick.first_hits = M3's map) and the photo's boxes:
- **above**: a building box overlaps ≥ 50 % of the sign's columns and the sign's vertical centre is above the top of every
  such box; or no building box overlaps it and the centre is in the top 35 % of a level photo.
- **corner**: the outline the photo was aimed at (`footprint_faced`) lies within 12 m of two analysed street lines whose
  directions differ by ≥ 45°.
- **attached**: the columns of the sign box ± 40 px see ≥ 2 different outlines, and two of them are < 2.0 m apart (amendment 1).
- **detached**: otherwise.
Primary stratum = the first that applies in the order above > corner > attached > detached.
- **cameras**: several = the same normalised text (`textmatch.loose`, ≥ 4 letters) is read from ≥ 2 distinct cameras
  within 60 m of each other in the run; else one.
Sampling cell = primary stratum × cameras (8 cells). Ward 29: 59 random + the 21 forced = 80; Trichy (unseen city): 30.
Allocation: at least 6 per non-empty cell (the whole cell if smaller), the rest proportional to cell size, seed 20261014.
A reserve list (next draws per cell, same seed) replaces an item only if Google no longer serves its photo (fixed now).

## Split
Ward 29: dev / test ≈ 50 / 50 within each cell (seed 20261014), savitha forced to test. Trichy: a separate held-out set
(no tuning on it). Saved to `sample_frozen.json` before any method runs.

## Review image (one per sign)
The stored photo (Street View Static, stored pano / heading / pitch / fov, 640 × 640) with every detector box drawn and
numbered (B = building, S = sign, P = pole / lamp) and THE sign box highlighted; beside it a small plan: the camera, the
photo's field of view, the two lines of sight through the sign box's left and right edges, and the candidate outlines
numbered 1…k (left to right as seen from the camera). Candidates = outlines seen in the sign's columns ± 40 px, every
outline the sign's centre and ±4° rays cross (≤ 40 m), and the outline the photo was aimed at — the same set for every
method. No method's choice is shown, and the aimed outline is not marked.

## Labels (labels.csv)
`label` = the candidate number the sign belongs to (the building whose shop / premises the sign advertises — normally the
building whose wall or frontage the sign is fixed to or stands in front of), `other` (it belongs to a building that is not
a numbered candidate), or `cant_tell`. Also `not_shop_sign` (yes/no) and confidence high / medium. The first pass is
written by Claude Code ("AI first pass") viewing each review image once; the owner then corrects by eye.

## Methods (S0 – S4)
All run per crop on the frozen sample, and on every crop for the change counts.
- **S0** today's rule (D44, `signlink.link_signs`, margin 4°), rebuilt; must reproduce `sign_links.json` exactly.
- **S1 containment**: building boxes in the same photo whose area covers ≥ `t_contain` of the sign box's area; the
  smallest such box; its outline = the outline whose visible columns (M3 map) best overlap the box's columns (IoU, M3's
  frozen 0.4 minimum). Does not apply when no box contains the sign or no outline reaches 0.4.
- **S2 column ownership**: over the sign box's own columns (M3's 4 px columns), the outline that is first seen in most of
  them; applies when its share of the sign's columns is ≥ `t_own`.
- **S3 multi-view**: crops in the run with the same normalised text (as for "cameras"), from ≥ 2 distinct cameras within
  60 m; each crop's ray = `signlink.box_bearing`. Ray pairs ≥ 20° apart whose crossing lies 2–40 m in front of both
  cameras; the point = least-squares crossing of all such rays. The outline whose road-facing wall (D51,
  `frontwall.road_facing_edge` against the analysed street lines; else the whole outline boundary) is nearest the point
  wins, if ≤ `d_max`.
- **S4 combined**: the outlines given by S1 / S2 / S3 (those that apply). If ≥ `min_agree` apply and all agree → that
  outline. If they disagree, or fewer than `min_agree` apply → keep S0's link and flag "sign's building uncertain".
- S1 / S2 / S3 alone: where they do not apply, S0's link is kept (no flag).

Grids (dev only): `t_contain` ∈ {0.5, 0.6, 0.7, 0.8, 0.9}; `t_own` ∈ {0.5, 0.6, 0.7, 0.8, 1.0}; `d_max` ∈ {2, 3, 5, 8} m;
`min_agree` ∈ {1, 2} (S4 uses each component's dev choice). Fixed, not tuned: 20° (owner), 60 m grouping, 2–40 m crossing
(`cfg.ray_max_range_m`), M3's 4 px columns and 0.4.
Objective on dev: right − 3 × wrong (as in the M3 study); ties → fewer links changed from S0 on all Ward 29 crops, then
the stricter value. Test scored once; Trichy scored once, separately.

## Scoring
Per method and item: **right** (its outline = the label; no outline and label `other` also right), **wrong** (otherwise),
**can't-tell-kept** (label `cant_tell`: not scored, counted), **uncertain-flagged** (S4 flagged it: not counted as right or
wrong; reported also with its kept S0 link judged). Overall and per stratum, with n.

## Decision rule (stated before scoring)
Adopt the best method only if, on the Ward 29 TEST half AND on Trichy, it has more right AND no more wrong than S0
(counts, same items). Otherwise recommend keeping S0, plainly.

## Costs and clean-up
Street View Static photos: one per sampled sign at its stored view, at most 150, counted (`photos_fetched.json`); list
price $0.007 each. The raw photos and the review images that contain them are deleted once the owner has checked the
labels; labels.csv, the sample and the results are kept.

## Amendment 1 (before any method ran and before any label; after seeing only the stratum sizes)
- The first draw (attached = two seen outlines < 1.0 m apart; ≥ 3 per cell) put 42 of the 59 random Ward 29 items in
  "detached, one camera". OSM draws Ward 29's row buildings with small gaps (outlines seen in a sign's columns: median
  1.8 m apart; < 1 m 80, < 2 m 125 of 218 signs that see ≥ 2 outlines). Changed: **attached = < 2.0 m**, and **≥ 6 per
  cell**. The first draw was discarded (never labelled, never used).
- Fact noted: only 23 of 498 normalised Ward 29 sign texts are read from ≥ 2 cameras, so S3 can apply to few signs.

## Owner check of the labels (15 Oct, before any method was scored)
- All 110 labels confirmed by the owner by eye; 0 changed (`owner_label` = ok on every row of labels.csv). This includes
  savitha (#073, labelled w1252504945).

## Frozen parameters (15 Oct; chosen on the 41 Ward 29 DEV rows only, written here BEFORE test or Trichy was scored)
Objective right − 3 × wrong; ties → fewer links changed from S0 on all 2,031 Ward 29 crops, then the stricter value
(`score.py tune` → `params_frozen.json`, the whole dev grid kept there).
- S1: `t_contain` = 0.9 (0.6–0.9 tie at 26 right / 4 wrong; 0.9 changes fewest links)
- S2: `t_own` = 1.0 (every value 28 right / 2 wrong, = S0; 1.0 changes fewest links)
- S3: `d_max` = 2 (2 / 3 / 5 m: 28 / 2 and 0 links changed; 8 m: 27 / 3)
- S4: `min_agree` = 2 (17 right / 0 wrong / 13 flagged; 1: 22 / 3 / 5 flagged)
- Dev S0 for reference: 28 right / 2 wrong / 11 can't tell (n 41).

## Results (15 Oct; test and Trichy each scored once with the frozen parameters; `score.py score` → results.json)
| method | Ward 29 TEST (n 39, 8 can't tell) right / wrong | Trichy (n 30, 11 can't tell) right / wrong |
|---|---|---|
| S0 | 23 / 8 | 14 / 5 |
| S1 (t_contain 0.9) | 25 / 6 | 15 / 4 |
| S2 (t_own 1.0) | 24 / 7 | 14 / 5 |
| S3 (d_max 2 m) | 23 / 8 | 12 / 7 |
| S4 (min_agree 2) | 16 / 3, 12 flagged | 9 / 0, 10 flagged |
Decision rule: S1 is the only method with more right AND no more wrong than S0 on both → by the rule, adopt S1.
Caution (not part of the rule): on DEV S1 was worse than S0 (26 / 4 vs 28 / 2); over all 80 Ward 29 rows S1 and S0 tie
(51 / 10 each). The gain is 2 + 1 items.

## Clean-up (15 Oct)
`photos/` (97 Street View Static photos) and `review/` (110 review images that contain them) deleted after the owner's
label check. Kept: labels.csv, sample_frozen.json, items.json, params_frozen.json, results.json, impact.json, the code.

## Owner decision (15 Oct): S1 NOT applied — S0 kept (the frozen rule is overridden)
**Decision: S1 not applied; S0 kept. The frozen rule said adopt, and we overrode it.** Reasons:
- S1's gain on test / Trichy (+2 / +1 right, −2 / −1 wrong) is within noise at n = 31 / 19 scored items;
- on DEV S1 was worse (26 / 4 vs S0 28 / 2);
- across all 80 Ward 29 rows S1 ties S0 (51 right / 10 wrong each);
- S1 brings no gain on attached shop rows (test 3 / 2 and Trichy 3 / 3, the same as S0), the problem the study targeted;
- applying it would move 211 Ward 29 links (75 read signs) without evidence of improvement.
Recorded as well:
- S0's human-checked sign → building accuracy (labels checked by the owner): **Ward 29 test 23 of 31 (74%), Trichy
  14 of 19 (74%)** (right / scored; can't-tell items excluded).
- Savitha (#073): today's link (w1252504945) is correct, confirmed by every method (S0–S4 all pick it; S4 flags it) and
  by the owner's label. The visible error in that example is the Best-photo box choice (it boxes the shuttered front
  part), not the sign link. That is a separate box-choice issue, outside this study.
