# Wrong "this building" box: experiment results (Part 2, 8 Oct 2026). Nothing in the repo was changed.

## Set-up
- 80 building photos (still-served panoramas only; Part 1 restored none), stratified, seed 20261007; the owner's two examples
  forced in. Split dev 41 / test 39 BEFORE any method ran (sample_frozen.json). Labelled by viewing each review image
  (LABELLING.md): test half 29 box / 4 none / 6 can't tell; dev 31 / 4 / 6. labels.csv.
- Today's rule (M0) rebuilt from the saved run files reproduces the pipeline's choice for 694 of 694 building / box pairs
  (all 9 areas).
- Parameters chosen on dev only (objective correct - 3 x wrong); the test half was scored once (evaluate.py).
- "correct" = right box, or "none" when no box shows it; "WRONG" = claimed a box that isn't the building's;
  % of the n judgeable items (box or none labels). can't-tell labels left out.

## Test half (n = 33 judgeable), frozen dev parameters
| method | correct | WRONG | can't tell (abstain) | said none | gets a box |
|---|---|---|---|---|---|
| M0 today | 75.8% | 24.2% | 0 | 0 | 100% |
| M1 first hit (columns) | 87.9% | 12.1% | 0 | 6.1% | 93.9% |
| M2 angular overlap | 81.8% | 15.2% | 0 | 3.0% | 97.0% |
| M3 occlusion-aware visible span | 84.8% | 12.1% | 0 | 6.1% | 93.9% |
| M4 width check | 63.6% | 33.3% | 0 | 6.1% | 93.9% |
| M5 ground-contact distance | 45.5% | 30.3% | 0 | 36.4% | 63.6% |
| M6 height check | 33.3% | 27.3% | 0 | 45.5% | 54.5% |
| M7 one box per building (Hungarian) | 84.8% | 12.1% | 0 | 3.0% | 97.0% |
| M8 multi-view agreement | 48.5% | 6.1% | 39.4% | 15.2% | 45.5% |
| M9 linked signs | 45.5% | 12.1% | 51.5% | 0 | 48.5% |
| M10 photo aim prior | 51.5% | 15.2% | 42.4% | 0 | 57.6% |
| M11 monocular depth (Depth Anything V2 metric outdoor small) | 15.2% | 15.2% | 0 | 72.7% | 27.3% |
| M14 visibility gate + M3 | 84.8% | 15.2% | 0 | 0 | 100% |
| M3 + M1 | 81.8% | 9.1% | 0 | 15.2% | 84.8% |
| M3 + M5 | 63.6% | 0.0% | 0 | 48.5% | 51.5% |
| **M3 + M9** | **87.9%** | **6.1%** | 0 | 12.1% | **87.9%** |
| M3 + M7 | 81.8% | 9.1% | 0 | 15.2% | 84.8% |
| M3 + M8 | 81.8% | 9.1% | 0 | 15.2% | 84.8% |
| M3 + M6 | 63.6% | 0.0% | 0 | 48.5% | 51.5% |
| M3 + M11 | 84.8% | 15.2% | 0 | 0 | 100% |
| M3+M1+M5+M7+M9 | 69.7% | 0.0% | 0 | 42.4% | 57.6% |
| all geometric M1–M10 (dev's best: 80 / 0 / 69) | 78.8% | 9.1% | 0 | 15.2% | 84.8% |
| all incl. depth | 75.8% | 9.1% | 0 | 18.2% | 81.8% |
| + M13 abstain margin + M14 gate + M7 veto | 78.8% | 9.1% | 0 | 15.2% | 84.8% (dev chose margin 0: no gain) |
| M12 Nova Lite tie-break | not tested (no AWS credentials; owner: skip). Protocol ready: M12_PROTOCOL.md |

Test n is small: one item = 3.0 points. Dev's top combination did not hold up (0% wrong on dev, 9.1% on test) — overfit.
By stratum (test): strata_test.md. Today's errors concentrate in single-camera (38% wrong), row / attached (36%), corners
(50%, n = 6), small-in-front-of-big (29%).

## Gate 1 what-if (reporting only; the production position rule re-run with each method's box choices)
| area | today | all geometric | M3 | M3 + M9 |
|---|---|---|---|---|
| Ward 29 camera-derived (n, median, ≤ 3.5 m) | 260, 2.80 m, 60.4% | 219, 2.59 m, 64.4% | 247, 2.74 m, 64.0% | 246, 2.61 m, 64.2% |
| Trichy | 49, 3.64 m, 46.9% * | 43, 4.64 m, 46.5% | 44, 3.87 m, 47.7% | 45, 3.50 m, 48.9% |
\* Trust shows 49.0% for Trichy (one building differs in this rebuild); Ward 29 reproduces Trust exactly.
Most of the change is buildings leaving the camera-derived set (they fall to the map's front-wall centre), and the score
uses the same OSM wall as the reference, so this is indicative only, not accuracy.

## M14 (proposed and tested): visibility gate — say "none" when the target is barely visible from the camera (fewer than
N visible pixel columns after occlusion by nearer outlines). Alone + M3 it did not reduce wrong boxes (15.2%).
Not tested and why: a "facade texture / colour match between views" method (needs feature matching on photos, i.e. many more
paid photos); OCR name ↔ Places name matching per box beyond M9's existing links (needs new Places calls).

## Costs
Street View (Google): 80 photos for the review images (+ M11 ran on those same photos, no new fetch). Amazon Nova (AWS): 0.
Raw photos deleted after use; review images (photo + numbered boxes + map) kept in ./review until the owner has looked.
