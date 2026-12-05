# CCMC Ward 29 property register (MIS) vs our Ward 29 analysis

27 Nov 2026 · analysis only, nothing in either project was changed · scripts in `scripts/`, tables in `out/`

## 1. Data summary

| | MIS (CCMC register) | Our Phase 2 analysis (`export.json`, Ward 29 v3) |
|---|---|---|
| Unit counted | **assessments** (flats and shops counted separately) | **buildings** (OSM outlines) |
| Count | 5,881 | 373 front-row buildings on 10 streets (of 2,183 OSM outlines in the ward) |
| Use | Residential 5,051 · Commercial 448 · Industrial 345 · Office/lodge/theatre/restaurant 34 · Star hotel 2 · Education 1 | Shop 82 · House 107 · Mixed 1 · Other 15 · **Unknown 168** |
| Location | 67 street names (71 raw), no coordinates or door numbers | 10 streets, but only 3 have an OSM name; 7 have Google "most common route name" labels, 3 of them marked "approx." |
| Size | "Plot Area", median 690 (sq ft assumed), 1 record = 0 | Footprint m²; floors measured for 173 (61% exact, 100% within ±1) |
| Zone | ZONE-A 1,271 · ZONE-B 4,499 · ZONE-D 111 (no C) | none |

**Zone is given per street, not per building.** ZONE-A = exactly two streets (P.N.P Road 785, Sathy Road 486). ZONE-D = Bagavath Singh Streets 1–5 (111). Everything else is ZONE-B. This fits a 2022 press description of A = main/bus roads and D = underdeveloped areas (INDICATIVE, see §5).

**"Plot Area" looks like the assessed area of each unit, not the land plot.** On Sathy Road the median record is 48 m² while our median footprint is 180 m², and 31 area values appear 3 or more times (identical flats or shops). This is an inference; it is not stated anywhere in the file.

## 2. Street matching (Part A) — `out/A1_*`, `A2_*`, `A3_*`

Cleaning steps: upper case; dots and hyphens removed; "STREET6" changed to "STREET 6"; GANAPATHYPUDUR changed to GANAPATHY PUDUR; I–V changed to 1–5. This took 71 raw names down to 70. Five probable merges are flagged, not silent: "NUMBER n" read as "STREET n", and ABHAIYA read as APPAIAH. That leaves 67 names. Every match was then checked by hand against our sign OCR text, the OSM tags, and the pipeline's cross-street names.

| Our street (buildings) | Name source | MIS name (assessments) | Fuzzy | Confidence | Evidence |
|---|---|---|---|---|---|
| Sathy Main Road (46) | OSM, NH948 | SATHY ROAD (486) | 100 | **High** | Shop signs read "273 274 Sathy Road Ganapathy" |
| Sakthi Main Road (4) | OSM trunk | SATHY ROAD | 69 | **Medium** | Same trunk road; a sign on it reads "Sathy Road … Ganapathy Bus Stand" |
| Sri Ganapathy Gardens 3rd St (34) | Google, approx. | SRI GANAPATHY GARDENS (69) | 100 | **Medium** | 3 name boards read "GANAPATHY GARDENS"; the MIS name covers the whole layout |
| 2nd Street, Ganapathy Gardens (54) | Google, approx. | SRI GANAPATHY GARDENS | 100 | Low | Cross-street rule says "2nd Street P&T Colony", so P T COLONY or TELEPHONE COLONY are also possible |
| Korathottam Road (40) | Google | KORATHA THOTTAM (103) | 71 | Low | Cross-street rule puts Korathottam Road at the *end* of this road |
| 8th Street, Ganapathy (36) | Google | GANAPATHYPUDUR NUMBER 8 (100) | — | Low | Cross-street rule says "between 7th and 8th Street" |
| 2nd Street, Gandhi Nagar (63) | Google | GANDHI NAGAR (62) | 100 | Low | **Conflict:** a name board on this street reads "MEENATCHI NAGAR" |
| 2nd Cross Road, Gandhi Nagar (36) | Google, approx. | GANDHI NAGAR | 100 | Low | The previous run named the same road "1st Street, P&T Colony" |
| 4th Street, Tatabad / Vinobaji St (31) | Google | — | 62 | None | Tatabad is another locality |
| Ganapathy – Avarampalayam Road (29) | OSM, MDR987 | — | — | None | No MIS street of this name |

- **Usable (High or Medium): 3 of our streets (84 buildings) against 2 MIS names (555 assessments, 9% of the register).**
- Unmatched on the MIS side: 62 of 67 names (5,061 assessments). That includes Kattabomman Street (591) and Ganapathy Pudur Streets 1–7 and 9 (about 1,475 with their "NUMBER" variants); none of our analysed streets runs along them.
- Open question: P.N.P Road (785 assessments, ZONE-A, so a main road) may be our Ganapathy–Avarampalayam Road. There is no name evidence for this, so it is not matched; CCMC could confirm it in one line.
- The fuzzy score alone is misleading: "GANAPATHY" scores 100 against five different streets.

## 3. Street-level comparison (Part B) — `out/B1_street_comparison.csv`

How to read this table: MIS counts **assessments** (units) on the whole street. We count **front-row buildings** on the stretch we analysed. "Shop share" leaves out buildings whose use is unknown. All rows are ranked by gap, because only 6 street groups could be matched at all, so a top 10 isn't possible.

| Rank | Street group | Conf. | MIS assessments (res / non-res) | MIS area sq ft | Zone | Our buildings (shop / house / other / unknown) | Signs read | Our shop share vs MIS non-res share | Flag |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Sathy Road | High / Med | 486 (350 / 136) | 537,874 | A | 50 (34 / 1 / 1 / 14) | 44 | 94% vs 28% (+66 pts) | Share gap only; MIS has 4× more non-res units than shops we saw |
| 2 | Ganapathy Pudur St 8 | Low | 100 (86 / 14) | 110,830 | B | 36 (7 / 10 / 1 / 18) | 8 | 39% vs 14% (+25) | — |
| 3 | Ganapathy Gardens 2nd St | Low | 69 (62 / 7) | 122,410 | B | 54 (8 / 16 / 3 / 27) | 24 | 30% vs 10% (+20) | **8 shops seen vs 7 non-res assessments** |
| 4 | Gandhi Nagar (2 streets) | Low | 62 (55 / 7) | 80,294 | B | 99 (14 / 49 / 0 / 36) | 30 | 22% vs 11% (+11) | **14 shops vs 7 non-res**; but 99 buildings vs 62 assessments, so the MIS street covers less ground (match doubtful) |
| 5 | Koratha Thottam | Low | 103 (83 / 20) | 88,241 | B | 40 (4 / 10 / 0 / 26) | 9 | 29% vs 19% (+9) | — |
| 6 | Sri Ganapathy Gardens 3rd St | Medium | 69 (62 / 7) | 122,410 | B | 34 (3 / 11 / 4 / 16) | 4 | 17% vs 10% (+7) | — |

Reading:
- **On the two usable matches there is no sign of missing commercial assessments.** Sathy Road's +66 point share gap comes from sampling: we see only the frontage, which is almost all shops, while MIS includes every flat behind it. In absolute numbers MIS already lists 136 non-residential units against the 34 shops we saw.
- The only "more shops than commercial assessments" flags (Gandhi Nagar, Ganapathy Gardens 2nd St) sit on **Low** matches, and the excess is small (+7 and +1). They are leads to check on site, not findings.
- Rows 3 and 6 share the same MIS street (69 assessments), yet our two streets hold 88 buildings between them. MIS "SRI GANAPATHY GARDENS" probably does not cover both streets.

## 4. Plot-area matching feasibility (Part C) — `out/C1_area_matching_feasibility.csv`

Method: within each matched group, every MIS record is compared with every one of our buildings. Two comparisons were run (record area against footprint, and against footprint × floors), each at ±10% and ±20%. The "random" column repeats the test against the same number of buildings drawn at random from anywhere in the ward (300 draws).

| Group (MIS records / our buildings) | Test | Exactly one candidate | Same with random buildings | Ambiguous (2+) | None | True 1-to-1 pairs |
|---|---|---|---|---|---|---|
| Sathy Road (486 / 50) | footprint ±10% | 123 | 92 | 225 | 138 | **0** |
| Sathy Road | footprint × floors ±10% | 128 | 86 | 106 | 252 | **1** |
| Sri Ganapathy Gardens (69 / 34) | footprint ±10% | 1 | 8 | 62 | 6 | 0 |
| Sri Ganapathy Gardens | footprint × floors ±10% | 33 | 22 | 15 | 21 | **1** |
| All 4 Low groups, all 4 tests | | 0–38 per test | 0.1–29 | — | — | **0–2 per test** |

**Verdict: no.** Building-level matching by area is not reliable. At most 1–2 record↔building pairs per street are unique both ways. "Exactly one candidate" is usually the same building claimed by many records, and the rate is close to what random buildings give. Records are units, not buildings (median 48 m² against 180 m² footprints on Sathy Road), and many share identical areas. Matching one record to one building needs door numbers or coordinates from CCMC.

## 5. Tax rates found (Part D) — `out/D1_tax_rates_found.csv`

1. **Gazette No. 218 (11 Apr 2022) is Greater Chennai's notice, not Coimbatore's.** The government site refused connections from this laptop, so the file came through the fetch tool. Pages 1–3 are English text and pages 4–6 are the same notice in Tamil (checked by eye). It contains Chennai increase factors (for example residential up to 600 sq ft ×1.5 in the core city and ×1.25 in added areas; commercial ×2.5 / ×2) and a floor rate of 12.40% of annual value per half-year. It has **no rupee-per-sq-ft table, and nothing for Coimbatore.** These figures are recorded as OFFICIAL but not applicable.
2. **Coimbatore, INDICATIVE only (Constro Facilitator):**
   - 13 Apr 2022: the council's *proposed* increases were residential +25% (under 600 sq ft), +50% (601–1,200), +75% (1,201–1,800), +100% (over 1,800); industry and education +75%; commercial +100%. These are percentage increases on the old tax; the base rate is not given.
   - 1 Aug 2022: zone-based tax (A highest to D lowest) for buildings approved after 1 Jul 2022, with a base "starting from 2.20" per sq ft. No currency, period or per-zone table is given.
3. **OFFICIAL (ccmc.gov.in):** tax is collected half-yearly; vacant land tax is 60 paise per sq ft. Neither is a building rate.
4. **No official or reputable zone × usage per-sq-ft table was found** for 2022, 2024 or 2025. The Rs 2.00–4.50 per sq ft per month figure on calculator sites was rejected (not official, and its zone names don't match A–D). The Hindu, Times of India and New Indian Express block this tool's crawler, so their articles could not be checked.

## 6. Revenue estimate (Part E) — not possible in rupees

There is no usable Coimbatore rate per sq ft by zone and usage, so **no rupee figure is given.** What can be prepared is the built-up area that a rate would multiply (`out/E1_builtup_area_flagged_streets.csv`):

| Group | Shop/mixed buildings | Floors measured / low-conf / unknown | Built-up area, lower bound |
|---|---|---|---|
| Sathy Road | 34 | 26 / 1 / 7 | ~171,800 sq ft (15,965 m²) |
| Gandhi Nagar (Low) | 14 | 6 / 0 / 8 | ~42,900 sq ft |
| Ganapathy Gardens 2nd St (Low) | 8 | 3 / 0 / 5 | ~28,200 sq ft |

Built-up area = OSM footprint × detected floors. Buildings with unknown floors are counted as 1 floor (hence "lower bound"). Measured floors are within ±1 floor for all 33 checked buildings, and exactly right for 61%.

Formula for when CCMC's basic street rates (BSR) arrive: half-yearly tax ≈ built-up sq ft × BSR(zone, usage), then the age rebate and CCMC's tax percentage, then cesses. Possible gap per building = tax at the commercial BSR − tax at the residential BSR. This should only be applied where a building is confirmed commercial and its assessment is confirmed residential, which needs the building-level link from §4.

## 7. Recommendation

**Solid enough to show (website and presentation):**
- What the register contains: 5,881 assessments, 86% residential, zone set per street (A = Sathy Road and P.N.P Road; D = Bagavath Singh Streets 1–5).
- "Our results line up with the register on Sathy Road." This is a High-confidence match: MIS lists 136 non-residential units there, and we saw 34 shops in 36 buildings of known use.
- The honest limits, which are a strong slide in their own right: names match for only 3 of our 10 streets, and area alone cannot link a record to a building (at most 1–2 unique pairs per street).

**Not solid (do not show as findings):**
- Any "missing commercial assessments" or revenue-gap claim. Every such flag comes from a Low-confidence match and amounts to +1 to +7 buildings.
- Any rupee estimate, because there is no Coimbatore rate table.
- Building-level pairing by area.

**What would unlock it:** ask FarmwiseAI or CCMC for (1) door numbers or geocodes for the assessments, or a ward street map with MIS street names; (2) CCMC's street-to-zone list and its basic street rates by usage, from the 2022 council resolution and later revisions. With (1) the comparison works per building; with (2) the revenue estimate can be computed using the formula in §6.

---

## 8. Street names – round 2 (27 Nov 2026) — `out/street_names.csv`, `out/B4_street_comparison_round2.csv`

**Sources, kept independent.**

| Source | What it is | Calls / cost |
|---|---|---|
| Google | Reverse geocoding at 25 / 50 / 75 % along each street: route name plus area names. The old pipeline label counts as Google too. | 24 calls (21 + 3), Geocoding API list price US$5 per 1,000 → **≈ US$0.12**, probably inside the free monthly allowance. No Street View. |
| OCR signs | Text our OCR already read on boards along the street | $0 |
| OSM | Crossing roads, named features, `addr:*` tags (Overpass, free) | $0 |
| Overture places | Release 2026-11-18, 985 places with addresses, mostly Meta and Microsoft (public S3, free). An address only counts if its **nearest road is this street**. | $0 |

Nova and EC2 cost $0.

The nearest-road filter decided two streets. The "Ganapathy Pudhur 3rd Street" and "8th Street" addresses first seen near our roads turned out to sit on the parallel road, so they do not name ours.

**Rule.** A street is CONFIRMED only when ≥ 2 independent sources give the same MIS name and no source names a different MIS street for it. Otherwise it is NEEDS CHECK.

**Result: 4 of 10 streets are now matched.** Together they cover 1,340 of 5,881 assessments (23%), up from 9% in round 1.

| Our street | MIS name | Status | Evidence |
|---|---|---|---|
| Sathy Main Road | SATHY ROAD (486) | High (round 1) | OSM name and NH948; signs read "Sathy Road Ganapathy" |
| Sakthi Main Road | SATHY ROAD | High / Medium (round 1) | Same NH948 ref in OSM; a sign reads "Sathy Road … Ganapathy Bus Stand" |
| Ganapathy – Avarampalayam Road | **P.N.P ROAD (785)** | **CONFIRMED (new)** | Google route "PN Palayam Road" at 2 of 3 points. Overture "1, PN Palayam Rd", "Pn Palayam Road", "P.N.Palayam", "… P.N palayam" on this road. MIS ZONE-A fits a main road. The road also goes by "Avarampalayam Road" (4 Overture addresses). |
| Sri Ganapathy Gardens 3rd St | SRI GANAPATHY GARDENS (69) | **CONFIRMED (upgraded)** | Google route and area "Ganapathy Gardens"; OCR "GANAPATHY GARDENS" on 5 boards; Overture "Sri Ganapathy Gardens 1st St". Caveat: one end is "Atthanoor Amman Kovil Street" on Google. |

**NEEDS CHECK — 6 streets, 260 buildings. Please check each one on the map.**

| Our street (label) | Leading MIS candidate | Why not confirmed | Map |
|---|---|---|---|
| way 29810143 "2nd Street, Ganapathy Gardens" (672 m) | none | Google's route changes along it: Atthanoor Amman Kovil St, then Sri Ganapathy Gardens 3rd St, then Avaram Palayam Rd | [map](https://www.google.com/maps/@11.031939,76.982296,18z) |
| way 206801340 "2nd Street, Gandhi Nagar" (548 m) | GANDHI NAGAR | Area "Gandhi Nagar" is agreed (Google and Overture), but the street-level names conflict: Teachers Colony (Google), MEENATCHI NAGAR (2 boards), Kattabomman St (Overture, 3 m) | [map](https://www.google.com/maps/@11.036088,76.982474,18z) |
| way 907980850 "Korathottam Road" (462 m) | KORATHA THOTTAM | Google "Korathottam Road" ×2; Overture "Venkatachalapathy Nagar Koorai Thootam" (different spelling, plus a second MIS name) | [map](https://www.google.com/maps/@11.033922,76.984446,18z) |
| way 134792895 "8th Street, Ganapathy" (441 m) | GANAPATHYPUDUR NUMBER 8 | Google is the only source; the Foursquare "8th Street" place belongs to the neighbouring road | [map](https://www.google.com/maps/@11.031342,76.973270,18z) |
| way 134792909 "4th Street, Tatabad" (398 m) | GANAPATHY PUDUR STREET 4 | Google says "4th Street" (Tatabad). The 3rd Street addresses (3 Overture, 1 OSM) sit on the parallel road, which supports "4th" but is not a second independent name. | [map](https://www.google.com/maps/@11.029841,76.973537,18z) |
| way 66068589 "2nd Cross Road, Gandhi Nagar" (394 m) | GANDHI NAGAR | Google gives 3 different routes along it; Overture "Mariammankoil Street" (0 m) | [map](https://www.google.com/maps/@11.035509,76.981866,18z) |

Pattern behind most NEEDS CHECK cases: an MIS "street" is often a *nagar* or layout, and one of our roads can cross 2–4 of them. A clean road ↔ MIS-name link won't exist for those roads, even once the names are known.

### Updated comparison

The cautions are unchanged. MIS counts assessments (units) on the whole street; we count front-row buildings on the stretch we analysed; "use unknown" is excluded from the share. Gaps are flagged only on CONFIRMED or High matches.

| Rank | Street | Status | MIS assessments: res / com / ind / other | MIS area sq ft · zone | Our buildings: shop+mixed / house / other / unknown · signs read | Our shop share vs MIS non-res share | Count check |
|---|---|---|---|---|---|---|---|
| 1 | Sathy Road | High | 486: 350 / 107 / 8 / 21 | 537,874 · A | 50: 34 / 1 / 1 / 14 · 44 | 94% vs 28% (+66) | 34 shops ≤ 136 non-res: consistent |
| 2 | P.N.P Road | CONFIRMED | 785: 587 / 75 / 120 / 3 | 1,292,011 · A | 29: 9 / 5 / 5 / 10 · 23 | 47% vs 25% (+22) | 9 shops ≤ 198 non-res: consistent |
| 3 | Sri Ganapathy Gardens | CONFIRMED | 69: 62 / 6 / 1 / 0 | 122,410 · B | 34: 3 / 11 / 4 / 16 · 4 | 17% vs 10% (+7) | 3 shops ≤ 7 non-res: consistent |
| – | lead: Ganapathy Pudur St 4 | NEEDS CHECK | 259: 235 / 17 / 7 / 0 | 165,544 · B | 31: 4 / 5 / 1 / 21 · 6 | 40% vs 9% (+31) | not flagged |
| – | lead: Ganapathypudur No. 8 | NEEDS CHECK | 100: 86 / 4 / 10 / 0 | 110,830 · B | 36: 7 / 10 / 1 / 18 · 8 | 39% vs 14% (+25) | not flagged |
| – | lead: Gandhi Nagar (2 roads) | NEEDS CHECK | 62: 55 / 2 / 5 / 0 | 80,294 · B | 99: 14 / 49 / 0 / 36 · 30 | 22% vs 11% (+11) | not flagged (14 > 7, but 99 buildings vs 62 assessments: the name fits only part of these roads) |
| – | lead: Koratha Thottam | NEEDS CHECK | 103: 83 / 5 / 15 / 0 | 88,241 · B | 40: 4 / 10 / 0 / 26 · 9 | 29% vs 19% (+9) | not flagged |

### Verdict (round 2)

**There is still no real, defensible gap.** All three confirmed or high-confidence streets are *consistent in counts*: the register already lists more non-residential assessments than the shops we saw (Sathy Road 136 vs 34; P.N.P Road 198 vs 9; Sri Ganapathy Gardens 7 vs 3). The positive share gaps (+66, +22, +7 points) come from what each side covers: we photograph the frontage, which is mostly shops, while MIS lists every unit behind it. They are not evidence of under-assessment.

The one "more shops than non-residential assessments" case (Gandhi Nagar, 14 vs 7) sits on a NEEDS CHECK name, and it is probably a coverage effect anyway (99 buildings against 62 assessments).

**Safe to present:** "On the 4 streets we can name with confidence (23% of the register), our observations agree with the register." Also present the name-matching method itself: four independent sources, the nearest-road filter, and P.N.P Road = PN Palayam Road found from Google and Overture together.

**What would change the verdict:** the 6 map checks above. More useful still is a building-level link from door numbers or geocodes; this round has not changed the §4 finding that area alone cannot provide one.
