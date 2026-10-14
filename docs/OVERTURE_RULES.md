# Overture Maps comparison rules (D68) — fixed before any result was looked at

Overture Maps is open data, not an official register. It never changes our results; it is shown next to them.
Same rules for every area; every number is computed by `tools/overture_compare.py` from the saved files and written to
`data/areas/<slug>/overture.json` (the API reads that file, so the database and offline mode answer the same).

## Building coverage (step 5)
- **Street lines** = the analysed streets (`streets.json` `lines_latlon`).
- **Y** = Overture buildings (theme buildings, type building) whose outline is within **40 m** of a street line (the
  camera plan's reach, `ray_max_range_m` = 40 m).
- **X** = the buildings we analysed (`export.json` buildings).
- An Overture building **was analysed** when it overlaps an analysed building's outline by ≥ 50 % of the smaller of the
  two areas, or the analysed building's point lies inside it.
- A missed one (in Y, not analysed) gets ONE reason, first that applies:
  1. **Overture only** — it overlaps (same 50 % rule) no OpenStreetMap and no Microsoft outline in the app's local copy
     (D53) → the analysis had no outline for it.
  2. **In OSM / Microsoft, no planned photo faced it** — it overlaps such an outline, and no view in the run's photo plan
     (`plan.json`, each view's `footprint`) was aimed at that outline.
  3. **Other** — an outline the plan faced, but the analysis kept no result for it (no usable box, dropped by the
     quality gate, …).
- Display: "We checked X of about Y buildings along these streets (Overture estimate)". "About" because Overture also
  merges machine-detected outlines (Microsoft, Google Open Buildings) that can split or join real buildings.

## Places reference (step 4, only if the gate passes)
- **Gate** (Ward 29): Overture places within **30 m** of an analysed street line (the scope of "Businesses vs
  OpenStreetMap", D58), counted by category. Relevant = shops, offices, services (the categories whose taxonomy is a
  business: shopping / retail, food and drink, professional / business / financial / health / beauty / automotive /
  repair / education-business services; NOT places of worship, schools, parks, public / government buildings, bus stops,
  landmarks, residential). Fewer than about 40 relevant places → the places part stops.
- **Our businesses** = analysed buildings with a name read clearly + businesses read from a sign with no analysed
  building (they have a name; the commercial-use-only buildings of the OSM panel have none).
- **Name**: lower case; every non-letter / digit → space; common words dropped: shop, shops, store, stores, co, company,
  and, the, pvt, private, ltd, limited; spaces removed. Tamil text (more than half Tamil letters) is skipped (not compared:
  Overture names are Latin).
- **Similar name** = `difflib` ratio of the two normalised names ≥ **0.80**, or one contains the other and the shorter
  has ≥ **5** letters.
- **Distance** = metres from the Overture point to our building's outline (0 inside), or to a sign business's point.
- **Outcomes**, in this order, each one-to-one:
  1. **Same business** — similar name and ≤ **40 m**; best first (highest ratio, then nearest).
  2. **Near each other, different name** — of the rest, an Overture place ≤ **15 m** from our business; nearest first.
     Location only: it does not mean the same business.
  3. **Only seen by our camera** — our business with neither.
  4. **Only in Overture** — a relevant Overture place in scope (30 m) with neither.
- A 25-pair list of "same business" matches (or all, if fewer) is given to the owner to check by eye (names, distance,
  category; no photos).

## Amendment 1 (after the gate's category counts, before any matching was run)
The "not a business" pattern dropped two kinds of businesses by word match: "hardware_home_and_garden_store" (matched
"garden") and "specialty_school" (matched "school": coaching, tuition, driving schools — the OpenStreetMap panel counts
training / driving / language schools as businesses). Both are now relevant: a place is judged on its most specific
label (basic category, else taxonomy primary, else hierarchy), so a parent "school" in the hierarchy no longer drops a
specialty school. Nothing else changed.

## Amendments 2–4 (14 Oct, AFTER the first results were seen; the owner's review)
Rule values live in `data/overture/config.json` (read by `tools/overture_compare.py` and the API). Same for every area.

- **Amendment 2 — coverage = buildings visible from the street.** Y is no longer every outline within 40 m: every 3 m
  along each analysed street line, a ray goes out to each side, perpendicular and at ±35° (the camera plan's
  `oblique_deg`), up to 40 m (`ray_max_range_m`); an Overture building is in Y when it is the FIRST outline a ray hits
  (every Overture outline in the downloaded box blocks). X = the visible ones that were analysed (the 50 % overlap rule
  above), so X + missed = Y; the missed reasons are unchanged and apply to the visible set. The first figure (all
  outlines within 40 m) is still shown as a smaller line: "N buildings within 40 m, including those behind the front
  row".
- **Amendment 3 — no generic containment.** "One contains the other" counts only when the shorter normalised name has at
  least one word that is not on the generic list (`generic_words` in the config: trader(s), studio, shop, store(s),
  enterprise(s), service(s), centre / center, agency / agencies, works, mart, hotel, bakery, motors, moto, & co and
  similar). Changed after seeing the first results, because three of the 15 "same business" pairs rested only on a
  generic word: "traders" ⊂ "Adithya Traders", "studio" ⊂ "Mask Tattoo Studio", "moto service" ⊂ "… Moto Services …".
- **Amendment 4 — display and recall.** "Near each other, different name" is shown only as a count (worded "an Overture
  place at this building with a different name (often another shop in the same building)"), never in the drawer or the
  reports' column. Recall check: every relevant Overture place in scope that is not a "same business" match, split by
  where its point lies — inside one of our analysed outlines (or an Overture outline matched to one) / inside any other
  Overture outline / in no outline.
