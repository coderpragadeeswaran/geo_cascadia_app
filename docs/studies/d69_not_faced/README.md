# D69 study: Ward 29 buildings "in OSM, but no planned photo faced it" (15 of 331, seed 69)

A study only: nothing in the app changed. Pool: the 331 Overture buildings visible from Ward 29's streets that overlap
an OpenStreetMap / Microsoft outline that no planned photo was aimed at. 15 were drawn with `random.Random(69)` from the
pool sorted by id. Each gets the first rule that applies (rules written in `tools/study_not_faced.py` before any sample
was looked at): 1 Overture splits one OSM building · 2 reached by a cross-street ray · 3 gap between camera stops
(nearest camera > 10 m along its street) · 4 set back (> 10 m) but met first by a perpendicular ray · 5 other.

## Split

- Overture splits one OSM building: **3**
- reached by a cross-street ray: **0**
- gap between camera stops: **7**
- set back but first-hit: **2**
- other: **3**

## The 15

| # | Overture id | reason | nearest street | m from street | street rays meeting it first | nearest camera along street | plan |
|---|---|---|---|---|---|---|---|
| 1 | `10a4e2cd-5723…` | gap between camera stops | (unnamed residential #907980850) | 19.2 | 5 | 12.4 m | [plan](10a4e2cd-5723-4688-81d9-003f0962c346.svg) |
| 2 | `29d95d8b-12eb…` | Overture splits one OSM building | Sathy Main Road | 21.2 | 1 | 1.1 m | [plan](29d95d8b-12eb-4651-9300-30d8ee77be72.svg) |
| 3 | `4ca2461c-425c…` | set back but first-hit | (unnamed residential #907980850) | 37.6 | 1 | 5.6 m | [plan](4ca2461c-425c-498d-b5cf-b0a483a388ac.svg) |
| 4 | `20dce558-ec53…` | gap between camera stops | (unnamed residential #592678586) | 1.7 | 16 | 24.3 m | [plan](20dce558-ec53-4d06-8c97-551121bb6ca3.svg) |
| 5 | `f263d3e6-28bb…` | gap between camera stops | Sathy Main Road | 18.8 | 4 | 11.4 m | [plan](f263d3e6-28bb-459a-af4b-b8c276655fd9.svg) |
| 6 | `9147c1a5-dec7…` | other | Ganapathy - Avarampalayam Road | 28.1 | 1 | 8.7 m | [plan](9147c1a5-dec7-4bcf-ad3a-df30ca28e542.svg) |
| 7 | `89ba3c61-ef63…` | gap between camera stops | (unnamed residential #592678586) | 13.9 | 4 | 42.2 m | [plan](89ba3c61-ef63-4ce6-a5c7-279be257d300.svg) |
| 8 | `de732956-7511…` | other | Ganapathy - Avarampalayam Road | 14.4 | 3 | 5.4 m | [plan](de732956-7511-4d8a-ae84-6ee31b0398a9.svg) |
| 9 | `a85f4a72-0d4e…` | gap between camera stops | (unnamed residential #907980850) | 1.5 | 12 | 16.8 m | [plan](a85f4a72-0d4e-4885-87b0-1565265459ec.svg) |
| 10 | `b9701da9-f696…` | Overture splits one OSM building | (unnamed residential #134792909) | 13.3 | 13 | 4.6 m | [plan](b9701da9-f696-4051-815e-afcbd618877a.svg) |
| 11 | `adc7e8e7-e3b5…` | set back but first-hit | Sathy Main Road | 27.3 | 3 | 6.7 m | [plan](adc7e8e7-e3b5-49b6-9183-9eee900d799b.svg) |
| 12 | `e697203b-527c…` | Overture splits one OSM building | (unnamed residential #134792909) | 18.7 | 1 | 116.0 m | [plan](e697203b-527c-4786-9847-18141008220d.svg) |
| 13 | `b1b85de0-e7a3…` | gap between camera stops | (unnamed residential #134792909) | 21.7 | 1 | 66.1 m | [plan](b1b85de0-e7a3-4451-b194-fd5b548aeed0.svg) |
| 14 | `d22daeb4-d8a0…` | other | (unnamed residential #134792895) | 16.7 | 1 | 2.2 m | [plan](d22daeb4-d8a0-45af-9400-26792d63bb82.svg) |
| 15 | `8825aba3-0497…` | gap between camera stops | (unnamed residential #134792895) | 23.0 | 1 | 12.5 m | [plan](8825aba3-0497-4200-8970-99b36f3fbe8f.svg) |

## What the plans show (by eye, beyond the five rules)

- 9 of the 15 are met first by only 1–3 of the street rays: they sit behind the front row and are "visible"
  only through a narrow gap between two Overture outlines. A camera standing at a photo position, aiming at the
  front buildings, would not normally show them. So part of the 331 is the visible-from-the-street estimate being
  generous, not the camera plan missing a building in plain view.
- The "gap" cases with many rays (e.g. #4, #9) are front-row buildings between two camera stops 17–24 m apart.
- The three "split" cases: Overture's outline is a piece of a larger OSM / Microsoft building, or the reverse.
