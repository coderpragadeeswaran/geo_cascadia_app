# Manual check — updates after the 11 Oct review (test copy)

Covers everything logged in `docs/explainer/08_updates_3.md` on branch **fieldapp** (from landing; D67's docs on it too):
- **D67** — sign-link study (no app change, docs only; since D74 also on branch `landing`)
- **D68** — Overture coverage score + "fresh run" fix (Overture Places matching later removed)
- **D69** — sign-in and roles: Head office / Zonal office / Field
- **D70** — audit log, "Show test activity", top-bar fix (+ the log's own "audit rows marked as test" row, added with D71)
- **D71** — work orders, field visits, the Revenue notice list, the "Open work orders" map layer; removed-feature words
- **D72** — each office sees only its own city / zone; Head office → zone → Field; departments; the 4-step Field visit;
  the account menu; readability; the rename `commissioner` → `coimbatore.commissioner` (section J; rows in 0, A, B, E, F, I
  changed for it)
- **D73** — exact city / zone / ward geography (Coimbatore and Trichy wards, Gazette zones), automatic placement and
  routing, the fixed page top bar, the Zonal empty-map fix, strong passwords, the Platform admin's "Add a city" (section K;
  rows in 0, A, E, F, I, J changed for it, marked "changed by D73")
- **D74** — the landing page, "Try the demo" (read only), the reset → own password, Zonal "Request analysis", the ward
  border rule, zones in Settings, polish (section L; rows in 0 and A changed for it, marked "changed by D74")
- **D75** — the field app on the phone (5 steps, Yes / No / Not sure, on site / off site, own photo, waiting answers,
  installable), HTTPS (local; live prepared only), the version stamp, demo photos with caps, one "Confirm ward (N)" list
  (section M; rows in 0, I, J and L changed for it, marked "changed by D75")
- **D77** — the landing page v2: role tabs with the real screens and "Try as <role>", the scroll story, the
  organisation flow, capabilities, the pilot numbers, English + தமிழ் (section O; branch **landing-v2**)

Fill the **Result** column: `OK`, or `PROBLEM: <what you saw>`. Paste the filled file back.

---

## 0. Before you start

1. In `C:\projects - Copy\geo-cascadia-app`, check the branch:
   `git branch --show-current` → must say **fieldapp** (changed by D75; D75 needs migration 020, already applied on the
   test project). (Before D75: **landing**, changed by D74.) It contains D67 (docs) + D68 + D69 (roles) + D70
   (audit) + D71 (work orders) + D72 (polish1) + D73 (geo-admin) + D74 (landing). D74 needs migration 019 (already
   applied on the test project, with the border data). If an API or `npm run dev` from an earlier session is still
   running, stop it first (Ctrl+C in its terminal), so the app runs the new code: D73 needs the database migration 018
   (already applied on the test project, with the boundaries, placements and demo data loaded) and the new API.
2. Start the app (two terminals):
   ```powershell
   cd "C:\projects - Copy\geo-cascadia-app"
   backend\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
   ```
   ```powershell
   cd "C:\projects - Copy\geo-cascadia-app\web"
   npm run dev
   ```
3. Open `http://localhost:5173` in Chrome, at normal window size (1366 × 768 is the target).
4. Demo passwords are in `data\org\demo_users.local.json` (never paste them anywhere).
5. Demo users (user name → name shown in the app): `coimbatore.commissioner` → Coimbatore Commissioner (demo), Head
   office (renamed from `commissioner` in D72; the old name no longer signs in) · `north.zonal` → North Zone AC (demo),
   Zonal office, North · `south.zonal` → South Zone AC (demo), Zonal office, South · `north.field1` → North Bill
   Collector 1 (demo), Field, Revenue, North · `north.electrical1` → North Electrical 1 (demo), Field, Engineering –
   Electrical, North (new in D72) · `trichy.commissioner` → Tiruchirappalli Commissioner (demo) ·
   `tiruppur.commissioner` → Tiruppur Commissioner (demo) · `platform.admin` → Platform admin (demo) (new in D73) ·
   `salem.commissioner` → Salem Commissioner (demo), Head office of Salem, made by "Add a city" (D73): its password in the
   file is a TEMPORARY one; signing in asks for a new one (K22).

**Cost while checking** (each kept separately):
- **Google Street View:** each evidence photo you open = 1 Street View Static image (≈ $0.007 list price); each
  **Live 360°** = 1 dynamic Street View panorama (≈ $0.014 list). Each page load with the map = 1 Maps JavaScript map
  load (≈ $0.007 list; Google bills it under Maps, not Street View). About 20 photos + 2 Live 360° + 10 map loads for this
  whole check ≈ $0.24 list; the D60 billing note shows ₹0 billed so far under the monthly free allowance.
  Section I adds about 6 map loads, 2 evidence photos and 1 Live 360° (optional) ≈ $0.07 list. The D71 screenshots
  used about 26 Maps JS map loads (≈ $0.18 list) and no Street View photo. Section J (D72) adds about 8 map loads and
  2 evidence photos (the Field visit's step 1) ≈ $0.07 list; its "Navigate" opens Google Maps' own website in a new tab
  (not billed to the app). The D72 screenshots used 20 Maps JS map loads (≈ $0.14 list) and no Street View photo,
  Places or Geocoding request. Section K (D73) adds about 10 map loads ≈ $0.07 list and no Street View photo; the D73
  reproduction and screenshots used 24 Maps JS map loads (≈ $0.17 list), 0 Street View, Places or Geocoding.
  Section L (D74) adds about 8 map loads ≈ $0.06 list and **no** Street View photo (the demo loads none; the landing page
  loads no Google map at all). The D74 screenshots used 18 Maps JS map loads (≈ $0.13 list), 0 Street View, Places or
  Geocoding requests. **Since D75 the demo loads Street View photos** (each counted on the server; at most 40 per demo
  session, 300 a day). Section M (D75) adds about 6 map loads (≈ $0.04) and about 6 Street View photos (M4, M21, M22, the
  phone in M16; ≈ $0.04 list); the optional M24 buys up to 40 demo photos (≈ $0.28 list). "Open in Google Maps" opens
  Google's own site (not billed to the app). The D75 build and screenshots used **13** Street View Static images
  (≈ $0.09 list), **0** Maps JS map loads, 0 Places / Geocoding.
  **Since D78 the landing page loads ONE Street View image per visit** (the story's photo, step 1): counted on the
  server under the same 300-a-day cap (demo + landing together; 40 a day per visitor address), ≈ $0.007 list each, so at
  most ≈ $2.10 list a day for demo + landing together. Section P adds about 4–6 images (≈ $0.04 list). The D78 build and
  checks used **14** Street View Static images (≈ $0.10 list; 5 more were refused with 403 from the phone origin,
  not billed) and about 3 Maps JS map loads (≈ $0.02 list). On the phone URL the photo needs `https://10.171.166.146:5173/*`
  allowed on the browser key (until then: the drawn frame).
- **OpenStreetMap / OpenCity (free public servers):** K19 ("Add a city") asks them for one city; nothing is billed.
- **Amazon Nova:** $0. Nothing in this check calls the cloud model (no new analysis is started).
- **EC2:** $0. Everything runs on the laptop; the AWS server is not used (D75's live HTTPS is notes only).

---

## A. Login and roles

| # | Do | Expected | Result |
|---|---|---|---|
| A1 | Open the app signed out (changed by D74) | The landing page (L1); **Sign in** at the top right opens the sign-in panel | |
| A2 | Sign in with a **wrong password** for `north.zonal`, 3 times | "That user name and password don't match." each time; no crash (after 5 wrong tries in 15 min: "Too many failed sign-ins. Try again in N minutes.") | |
| A3 | Sign in as **coimbatore.commissioner** (changed by D72) | Top right: a **CC** badge + **Coimbatore Commissioner (demo)**; click it: a panel with the name, `coimbatore.commissioner`, Role "Head office · Commissioner", Zone "Whole corporation", Corporation "Coimbatore City Municipal Corporation", **Sign out** | |
| A4 | As coimbatore.commissioner, look at the rail (changed by D72) | Explore, Review, Orders, Hood, Trust, **Jobs**, **Settings**, **Audit**; at the bottom Tour and Daylight only (no initials / sign-out item) | |
| A5 | As coimbatore.commissioner, open the area switcher | The **7 Coimbatore** areas (Ward 29, Coimbatore; Sanganur Road; Rathinapuri (Sanganoor) Main Road; 3rd Street, Sridevi Nagar; Kattabomman Street Extention; Unnamed road near 5th Street; Unnamed road between Bharathiar Road and Sankara Linganar Street); **no** Trichy / Tiruppur / Madurai | |
| A6 | As coimbatore.commissioner, open **Settings** (changed by D73) | Areas and zones with "How the zone was decided": Ward 29, 3rd Street Sridevi Nagar, Kattabomman Street Extention, Unnamed road near 5th Street, Unnamed road between Bharathiar Road … = **North**, Rathinapuri (Sanganoor) Main Road and Sanganur Road = **Central**, each "**Automatic** from the ward boundaries · N% of its streets"; Users list with **Department** and **Wards covered** columns | |
| A7 | Account menu → **Sign out**, sign in as **north.zonal** | Top right: **NZ** badge + **North Zone AC (demo)**; its panel says Zonal office · Zonal Assistant Commissioner, Zone North | |
| A8 | As north.zonal, rail (changed by D73) | Explore, Review, Orders, **Settings**, **Audit**; **no Hood, Trust or Jobs**; no "Analyse" button on the map | |
| A9 | As north.zonal, Review → open any item | An **"Assign to"** box listing the North Field staff: **North Bill Collector 1 (demo) · Bill Collector** and **North Electrical 1 (demo) · Junior Engineer (Electrical)** (D72) | |
| A10 | As north.zonal, assign one more item (e.g. a P1 "Not in the register" item) to North Bill Collector 1 (demo) | Saved; the item shows the assignee | |
| A11 | As north.zonal, type `#/jobs` at the end of the address (changed by D72) | "**Jobs**" · "**This page is for Head office.**" · Back to the map — no "403", no "server answered", not a blank page | |
| A12 | Sign out, sign in as **north.field1** (changed by D72) | The address becomes **`#/field`**; "My work": site visits first, then "Questions from your zonal office": **only assigned items**: 188 (8th Street, Ganapathy), 189 and 190 (4th Street, Tatabad / Vinobaji Street) + the one from A10 | |
| A13 | As north.field1, open one item | Photo, the question, Yes / No / Not sure. **No owner name** anywhere (e.g. no "Owner 0012") | |
| A14 | As north.field1, look for other pages | Its own page only: **no rail**, no map tools, Hood, Trust, Jobs, Audit or reports; the header has ?, the theme switch and the account badge (D72) | |
| A15 | As north.field1, press **Not sure** with the note "gate locked" | Saved as "Not sure" ("Not sure sends it back to your zonal office with your note"); stored note "Not sure: gate locked" | |
| A16 | Right after A15 (same item), press **Undo** | Back to waiting | |
| A17 | Phone size: Chrome DevTools → toggle device → 390×844 | Field list readable, buttons tappable, nothing cut off | |
| A18 | Sign in as **south.zonal** | No areas at all (South has none yet); the API answers Ward 29 with "Not allowed: This area is outside your zone." | |
| A19 | Sign in as **trichy.commissioner** | Sees **only** "Unseen street: Bharathidasan Salai, Tiruchirappalli", not Ward 29 | |
| A20 | Back as coimbatore.commissioner → Review → open the item from A15 → History | Decisions show **North Bill Collector 1 (demo)** (the signed-in user's name, not a typed name) | |

---

## B. Main numbers unchanged

Sign in as **coimbatore.commissioner**, area **Ward 29**.

| # | Do | Expected | Result |
|---|---|---|---|
| B1 | Look at the key-number ribbon | **373 · 22 · 54 · 11 · 168**; More → waiting for review **221** (minus anything you decided in A) | |
| B2 | Ask: "Show commercial buildings with more than two visible floors that do not have a matching property record" | **1 building** (sri abiraami jewellery) | |
| B3 | Ask: "Show streets where no streetlight is detected within 60 m" | **11 stretches**, "Fix first" order, top = Sathy Main Road (High) | |
| B4 | Ask: "Display only low-confidence floor-count predictions and create a review queue" | **3 items** + "**Send 3 to Review**" | |
| B5 | Ask: "Chart of unmatched buildings by street" → click the Korathottam Road bar (2) | Chart of 22 (top bar: 2nd Street, Ganapathy Gardens (approx.), 4); map zooms to Korathottam Road | |

---

## C. Overture coverage (D68)

| # | Do | Expected | Result |
|---|---|---|---|
| C1 | Explore → **What stands out** / area card | "**373 checked · about 770 visible from these streets (Overture estimate)**" | |
| C2 | Its "How do we know?" | "Of the 373 buildings we checked, 360 are among the 770 … **13** have an Overture outline that the street test never reaches first …"; "The other 410 visible Overture buildings were not checked"; "1,161 buildings within 40 m, including those behind the front row" | |
| C3 | Layers → turn on **"Buildings not analysed (Overture)"**, zoom to 8th Street, Ganapathy | Extra outlines appear in front-row gaps between our buildings (Ward 29 total 410) | |
| C4 | Layers → turn on **"Behind the front row (Overture)"** | Faint outlines **behind** the street-front buildings (380) | |
| C5 | Both layers off by default after a page reload | Yes, both off | |
| C6 | Under the Hood → **Coverage** | Ward 29 373 of ~770; missed split (Overture only 79 / in OSM but no planned photo faced it 331 / other 0) | |
| C7 | Sign in as **tiruppur.commissioner** → Hood → Coverage | **1 of about 80**; all 79 missed are "Overture only" (OSM had no outlines) | |
| C8 | Under the Hood → **Signs read** | One line only: "**26 businesses listed in Overture sit inside buildings we analysed, but we did not read their sign.**" | |
| C9 | Overture Places is **gone**: open the building **OpticCity** (Sathy Main Road, w1252504711) | No "Also in Overture Places" line | |
| C10 | Ask bar: type "Businesses not in Overture" | (changed by D71) "**I understood only part of this question.**" · Ignored: ‘**not in overture**’ · "Comparing businesses with Overture Places was taken out of the app (15 Oct): too few real matches. Nothing is shown for this question." **No** "Show the 83 …" button; nothing on the map or in a list | |
| C11 | Trust page | **No** Overture Places panel | |
| C12 | Map footer | Includes "**© Overture Maps Foundation**" | |

---

## D. Fresh-run fix (D68 step 1)

| # | Do | Expected | Result |
|---|---|---|---|
| D1 | Ward 29 → Under the Hood → **Time and cost** | "**Took 9.8 min on a GPU.**", **no** "resumed run, not representative" badge | |
| D2 | Same panel, cost lines | Street View photos (Google) about **$9.40** and Cloud AI (Amazon Nova Lite, AWS) about **$0.061** — separate lines | |
| D3 | Trichy (as trichy.commissioner) → Time and cost | Still marked "resumed run, not representative" (it really was resumed) | |

---

## E. Reports

Sign in as **coimbatore.commissioner**, Ward 29.

| # | Do | Expected | Result |
|---|---|---|---|
| E1 | What stands out → Download report → **PDF** (changed by D73) | Opens (**20 pages**: one more, "By zone and ward"); page 1 "At a glance": **373** buildings checked · **22** not in the register · **54** differ · **11** possible dark stretches · **221** review items · **131** businesses not on OpenStreetMap; and "373 checked · about 770 visible from these streets (Overture estimate)." | |
| E2 | Same PDF, sources | "© Overture Maps Foundation" listed; **no** Overture Places column | |
| E3 | Download **Excel** | Opens; About sheet row "Buildings checked (Overture estimate)" = "373 checked · about 770 visible …"; no "Overture Places" column on any sheet | |
| E4 | Sign in as **north.field1**, open `http://localhost:8000/areas/ward29/report.pdf` in the browser | 403: "Not allowed: Field users can't download reports." | |

---

## F. Audit log (D70)

| # | Do | Expected | Result |
|---|---|---|---|
| F1 | As coimbatore.commissioner, rail → **Audit** | "AUDIT · HEAD OFFICE", title "**Who did what, when**", lead names **Coimbatore City Municipal Corporation**; card "The log" with **Export CSV** and **Check log integrity**; columns Time · Who · What · Result; newest first | |
| F2 | Find your own actions from sections A–E | Sign-ins ("coimbatore.commissioner signed in"; rows from before D72 keep "commissioner signed in"); the 3 failed ones from A2 ("**Sign-in failed for north.zonal**", result **Failed**); the assignment from A10 ("north.zonal assigned to North Bill Collector 1 (demo): review item …"); A15–A16 ("north.field1 sent back: review item …", "north.field1 undid a decision on: review item …"); report downloads E1–E3 ("coimbatore.commissioner downloaded the PDF report of: Ward 29, Coimbatore"); refused attempts marked **Refused**: A11 ("north.zonal tried to open Jobs — refused"), A18 if the app asked for Ward 29 ("south.zonal tried to … Ward 29, Coimbatore — refused"), E4 ("north.field1 tried to download the PDF report of: Ward 29, Coimbatore — refused") | |
| F3 | Each row's wording | Plain words, e.g. "north.zonal opened: Building on 8th Street, Ganapathy, Ward 29, Coimbatore"; Who = user name, then "Zonal office · North" (Head office: "Head office · whole corporation"); a grey line with the action and number, e.g. "Opened an object · #379"; time | |
| F4 | Filter **Person** = "north.field1 · Field" | Only north.field1's rows | |
| F5 | Filter **Result** = **Refused** | Only "tried to … — refused" rows, badge "REFUSED"; the export button now says "Export CSV (filtered)" | |
| F6 | Filter **From** = today, then **To** = a day before From | Today's rows only; then "No entries match these filters."; **Clear** resets every filter | |
| F7 | **Export CSV** | A file `audit_ccmc_<date>_<time>.csv` downloads; a new row "coimbatore.commissioner exported the audit log (CSV)" appears | |
| F8 | Open the CSV in Excel, search for a password, "Owner 0", or a long token-like string | None found; "client address hash" is a 16-character code, never an address; "test activity" column empty | |
| F9 | **Check log integrity** | "**Intact: N entries checked.** Every entry still matches its hash and links to the one before it." and "The whole log is checked (one chain for every corporation). **Latest chain hash** xxxxxxxxxxxxxxxx… — note it down to compare later." (N counts every entry, test ones included) | |
| F10 | Footer under the table (coimbatore.commissioner) | "1–50 of N entries · **M test entries hidden**" | |
| F11 | Tick **Show test activity** (coimbatore.commissioner) | The pytest.* users' rows appear, each with "· test activity" in its grey line; the entry count rises by M; "test activity shown"; Export CSV now includes them with "test activity" = yes | |
| F12 | Sign in as **north.zonal** → Audit | "AUDIT · ZONAL OFFICE", lead says "**North zone**"; only rows whose person OR area is North (north.zonal, north.field1, and anyone's action on Ward 29 — e.g. south.zonal's refused Ward 29 attempt does appear, because Ward 29 is in North); nothing about Trichy; **no** "Show test activity" box | |
| F13 | As north.zonal, open `http://localhost:8000/audit?test=true` | 403: "Not allowed: only Head office can show test activity." | |
| F14 | As coimbatore.commissioner, on a row "opened: Building on 8th Street, Ganapathy…", click **Open** | Explore opens with that building's drawer; a new row "coimbatore.commissioner opened: Building on 8th Street, Ganapathy, Ward 29, Coimbatore" appears | |
| F15 | Open a building drawer → **Live 360°** (1 dynamic Street View, see cost) | A row "opened: Evidence photo of building on …"; pans and hovers on the map add **no** rows | |
| F16 | Sign in as **north.field1** → add `#/audit` to the address | The address goes back to `#/field`, "My work" (Field has no Audit page; D72); opening `http://localhost:8000/audit` gives 403 "Not allowed: Field users can't open the Audit log." and a row "north.field1 tried to open the Audit log — refused" | |
| F17 | As north.zonal, Explore → **What stands out** (side panel open) (changed by D72) | The account badge **NZ** stays at the top right of the map (the name is dropped while the panel is open); clicking it opens the full panel (North Zone AC (demo), Zonal office, North, Sign out), inside the window. On the other pages it sits in the fixed top bar (K1) | |

---

## G. Offline (optional, 2 min)

| # | Do | Expected | Result |
|---|---|---|---|
| G1 | Stop the API terminal (Ctrl+C). Without reloading, click something; then reload the page | Before reload: banner "The app's server isn't answering. What is on screen stays; new data loads once it is back." After reload: "The app's server isn't answering, so nothing can be shown yet…"; no crash | |
| G2 | Start the API again, reload | Sign-in works again | |

---

## I. Work orders and the notice list (D71)

Ward 29 has 9 demo work orders (WO-N-0001 … WO-N-0009): since D72 sent to North zone and assigned by North Zone AC
(demo); the Revenue ones (0001–0006) to North Bill Collector 1 (demo), the Electrical ones (0007–0009) to North
Electrical 1 (demo). Steps marked (changes data) create or change orders: they are written to the audit log like any
action.

| # | Do | Expected | Result |
|---|---|---|---|
| I1 | Sign in as **coimbatore.commissioner**; look at the rail | A new item **Orders** (clipboard) between Review and Hood | |
| I2 | Rail → **Orders** (changed by D73) | (changed by D75) "WORK ORDERS · HEAD OFFICE", title **Work orders**; tiles **18 All · 0 No zone yet · 2 With zone · 4 Assigned · 3 Visited · 1 Notice · 1 Fixed · 1 Closed · 6 No issue · 1 Overdue · 2 No person**, and above them the **Confirm ward (2)** list (M26); By department **Revenue · 14, Engineering – Electrical · 4, Town Planning · 0**; By zone **North 18** (WO-N-0012…0015 and 0030…0032 were made in D75; 0013, 0014, 0015, 0030, 0031 closed "No issue found") | |
| I3 | Same page, first rows of the list | **WO-N-0006** "Register pin about 19 m from the building", 8th Street, Ganapathy, Revenue, Low, **ASSIGNED + OVERDUE**, due **12 Oct 2026** in red; then WO-N-0001 "Building not in the property register", High, Assigned, due 22 Oct 2026 | |
| I4 | Click the **Overdue** tile; then **Department** = Engineering – Electrical; then **Clear** | Only WO-N-0006; then only WO-N-0007, 0008, 0009; Clear brings back all 9 | |
| I5 | Click **WO-N-0004** | Detail on the right: "Used as shop / business, register says house", Revenue, Finding "Used differently than recorded", Priority **High** from review priority 2; What to check; a small plan with the pink building; Zone "North · sent by North Zone AC (demo)"; Assigned to "North Bill Collector 1 (demo) · Bill Collector, by North Zone AC (demo)"; Field visit: Confirmed, North Bill Collector 1 (demo), Location "not recorded (optional)"; Notice **RN-N-2026-0001**, objection by **30 Oct 2026** (15 days); Next step **Close**; Timeline **Created → Sent to zone (to North zone) → Assigned → Field visit recorded (result: confirmed) → Notice drafted** (changed by D72) | |
| I6 | In I5, **Show the field photo** | A generated photo that says "DEMO field photo · WO-N-0004 · generated, not taken on site" (a private, 10-minute link) | |
| I7 | In I5, **Open on the map** | Explore opens with that building's drawer; its **Work order** section shows WO-N-0004 · NOTICE DRAFTED | |
| I8 | Sign in as **north.zonal** → Orders (changed by D73) | "WORK ORDERS · ZONAL OFFICE"; Zone shows **North** (no zone filter); the same 11 orders | |
| I9 | As north.zonal, Explore → key number **22 Not in register** → **Create work orders for these 22** (changed by D73) | Preview: "**19** new work orders of 22: Revenue 19 · due <today + 7 days>"; "By ward: North zone 19. **19** go automatically to the field person covering their ward; **0** will wait …"; "Skipped: **3** already have an open work order" (WO-N-0001, WO-N-0002, WO-N-0010); "Assign all to" first option "**Automatic: by ward**", then only North Bill Collector 1 (demo); press **Cancel** — nothing is created | |
| I10 | As north.zonal, Explore → key number **11 Possible dark stretches** | Each stretch card has **+ Work order**, except Sathy Main Road 660 m (shows **WO-N-0007 · ASSIGNED**) and the Ganapathy - Avarampalayam Road stretch (**WO-N-0008 · FIXED**) | |
| I11 | (changes data) As north.zonal, pick any building marked "Not in the register" without an order (e.g. from I9's list) → drawer → **Work order** → **Create work order** → Department Revenue, Assign to "**Automatic (who covers Ward 29)**", due date as offered → **Create** (changed by D73) | The Orders page opens on a new **WO-N-0012** (or the next number), Assigned to North Bill Collector 1 (demo), Routing "**AUTO: WARD 29 · REVENUE**"; timeline Created → Sent to zone → Assigned (by "automatic (ward + department)") | |
| I12 | Open the same building again → **Create work order** | Not offered: the section shows the open order (one open order per object) | |
| I13 | Sign in as **north.field1** (changed by D73) | (changed by D75) "**My jobs**"; "**3 jobs to visit**": 8th Street, Ganapathy "Register pin about 19 m from the building" with a red **Overdue** chip; 8th Street, Ganapathy "Building not in the property register" (WO-N-0001) and 4th Street, Tatabad / Vinobaji Street (WO-N-0010) with **To visit** (+ I11's order if made); **Nearest / Oldest**; "Done" lists the others with **Sent** / their status; the questions below. No work-order numbers on the phone | |
| I14 | As north.field1, open the overdue one (WO-N-0006) (changed by D72) | (changed by D75) "**Step 1 of 4 · Look**": "Is this building here?", the street and the finding, the photo with the building outlined (1 Street View image), **Open in Google Maps**, the small plan, **Answer** (details in section M) | |
| I15 | Go to step 4 without a photo (changed by D72) | (changed by D75) Replaced: nothing but the answer is required now (the photo and the note are optional): see M6–M8 | |
| I16 | (changes data) Step 2 **Yes, it's here** → step 3 take / add any photo → step 4 **Submit visit** (changed by D72) | (changed by D75) Replaced by M8 (answer, optional photo, Send → "Sent" + "Answered on site ✓ / off site") | |
| I17 | As north.field1, look for any owner name, or open `http://localhost:8000/workorders/notices` | No "Owner …" anywhere; the address answers 403 "Not allowed: Field users can't open the notice list." | |
| I18 | Phone size (DevTools 390×844) on the Field list and an order | Readable, buttons tappable, nothing cut off | |
| I19 | Sign in as **north.zonal** → Orders → **Notice list** | Banner "**Draft — for officer review. Register data is synthetic (demo).**"; Ready to draft · **2** (3 if I16 was done): **RN-N-2026-0002 (proposed) · WO-N-0002**, new (not in the register), 2nd Street, Gandhi Nagar, "Building not in the property register", objection **30 Oct 2026**; **RN-N-2026-0003 · WO-N-0003**, assessment **7/213**, 4th Street, Tatabad / Vinobaji Street, "2 floors seen, 1 in the register" | |
| I20 | **Drafted** | RN-N-2026-0001 · WO-N-0004, assessment 3/323, 8th Street, Ganapathy, objection 30 Oct 2026 | |
| I21 | **PDF** and **Excel** | Files `notice_list_ccmc_north_ready_<date>.pdf / .xlsx`; first line "Draft — for officer review. Register data is synthetic (demo)."; the same rows; Evidence links open the order in the app; no owner column | |
| I22 | (changes data) **Draft notices** → "Yes, draft" | "Drafted 2 notices dated <today>; objection by <today + 15 days>"; they move to Drafted with their numbers; WO-N-0002 / 0003 now "Notice drafted" | |
| I23 | Orders → WO-N-0008 (Fixed) | Next step **Close**; there is no "Draft notice" for Electrical; Assigned to **North Electrical 1 (demo)** by North Zone AC (demo) (D72) | |
| I24 | Explore → Layers → **Open work orders** (off by default) → zoom to 8th Street, Ganapathy | Pink dots (Revenue) with a **red ring** on WO-N-0006 (overdue), orange (Electrical) on Sathy Main Road; a click on a dot opens the order | |
| I25 | Rail → **Audit** (coimbatore.commissioner), Action = "Work order: create" / "Notices: download" / "Work order: field visit" / "Work order: sent to zone" (D72) | Plain rows, e.g. "north.zonal created work order: WO-N-0001 (Building on 8th Street, Ganapathy), Ward 29, Coimbatore", "north.field1 recorded the field visit (confirmed) for: …", "north.zonal downloaded the notice list (Excel): North zone"; your actions from I11–I22 appear | |
| I26 | Audit → Action = "audit rows marked as test" (coimbatore.commissioner) | One row: "**system** marked 88 audit rows as test (trigger paused for one statement)"; as north.zonal it is not shown | |
| I27 | Audit → **Check log integrity** | "Intact: N entries checked." | |
| I28 | Open `data\org\departments.json` | Revenue (7 days), Engineering – Electrical (14 days), Town Planning (optional); "CONFIRM THEM WITH THE CORPORATION" in the note | |

---

## J. Own city / zone, the chain, departments, the Field visit, polish (D72)

Use a normal Chrome window (1366 × 768) and, for the Field rows, DevTools' device mode at 390 × 844. Steps marked
(changes data) create or change records; they are written to the audit log like any action.

| # | Do | Expected | Result |
|---|---|---|---|
| J1 | Sign in as **coimbatore.commissioner** (in a window where someone else was signed in before) | The map flies to **Coimbatore**: the whole corporation (a square box) framed, Ward 29 glowing inside; everything outside the box dimmed, a thin outline and the label **"OUTSIDE COIMBATORE CORPORATION ↑"** above its top edge; key numbers of Ward 29 (373 · 22 · 54 · 11 · 168) | |
| J2 | Zoom out twice | Neighbouring towns (Tiruppur, Palakkad …) dimmed, Coimbatore clear; no area of another corporation anywhere | |
| J3 | **Analyse** → click on the map **outside** the box (e.g. near Tiruppur) | The card at the bottom: "**This street is outside Coimbatore Corporation.**" with **Leave**; no street is looked up | |
| J4 | Sign out → sign in as **tiruppur.commissioner** | The map opens on **Tiruppur** (its box, Uthukuli Road glowing), "Outside Tiruppur Corporation"; the area switcher lists **only** Uthukuli Road, Tiruppur; **Jobs** lists only Tiruppur analyses | |
| J5 | Sign out → sign in as **north.zonal** (changed by D73) | The map opens framed on **North zone's real outline** ("OUTSIDE NORTH ZONE ↑", the rest dimmed), its analysed areas glowing (Ward 29 and the 4 North streets) — not an empty map, also when another user was signed in before in the same window (K5) | |
| J6 | Sign out → sign in as **south.zonal** (changed by D73) | **South zone's outline** framed and the card **"No analysed areas in South zone yet"** ("When Head office analyses a street in South zone, or places an analysed area in it, it appears here with its findings."); the area switcher says **"No areas yet"** | |
| J7 | As **north.zonal**, rail and addresses `#/hood`, `#/trust`, `#/jobs`, `#/settings` (changed by D73) | Rail: Explore, Review, Orders, **Settings**, Audit (+ Tour, Daylight). `#/hood`, `#/trust`, `#/jobs`: the page name and "**This page is for Head office.**" + Back to the map; `#/settings` opens **North zone · field staff** (K14); no number like 403 anywhere | |
| J8 | As **north.zonal**, open a building drawer → **How do we know?** | No links to Under the Hood or Trust (Head office still has them) | |
| J9 | As north.zonal, **?** (Tour) | **5 steps** (numbers → a building → Review → Work orders → done); no Analyse, Jobs or Trust step. As coimbatore.commissioner: **8 steps** (adds Analyse, Jobs, Trust) | |
| J10 | **Account menu** (top right, any page): click the badge | Panel: name, user name, Role (+ title), Zone (Head office: "Whole corporation"), Corporation, **Sign out**; Field users also see their Department. With Explore's **What stands out** open the badge stays (name hidden) and the panel fits in the window | |
| J11 | The rail's bottom | Only Tour and Daylight / Night; no initials item that turns into "sign out" on hover | |
| J12 | As coimbatore.commissioner → **Settings** → Users (changed by D73) | A **Department** column: North Bill Collector 1 (demo) = **Revenue**, North Electrical 1 (demo) = **Electrical**; a **Wards covered** column: "Wards 29, 30" / "Ward 29"; other roles "—"; no file name anywhere on the page | |
| J13 | Settings → **Add a user** | A separate section with labelled fields on three rows (Full name, User name, Password / Role, Zone, Department / Title) and **Add user**; with Role = Field and Department = Engineering – Electrical the titles are Junior Engineer (Electrical), Assistant Engineer (Electrical), Electrical Inspector (placeholders, to confirm with the corporation) | |
| J14 | Open any drop-down (Settings › Department, Audit › **Role**) in **Night**, then in **Daylight** | The list is readable in both: dark list with light text at Night, light list with dark text in Daylight; never light grey on white | |
| J15 | As coimbatore.commissioner → **Orders** → **WO-N-0007** | Zone "North · sent by Coimbatore Commissioner (demo)"; Assigned to "North Electrical 1 (demo) · Junior Engineer (Electrical), by North Zone AC (demo)"; Next step **Send to another zone** (a zone list + Send) and the due date — **no "Assign to"** for Head office; timeline Created → Sent to zone → Assigned | |
| J16 | (changes data) As coimbatore.commissioner, Explore → a dark stretch without an order (key number **11 Possible dark stretches** → a card with "+ Work order") → **+ Work order** (changed by D73) | The form shows Department **Engineering – Electrical**, **Send to zone = "North (Ward 29: automatic)"**, the due date and "This finding lies in Ward 29: the order goes to the Engineering – Electrical field person who covers it …"; **Create and send** → the order is **Assigned to North Electrical 1 (demo)**, Routing "AUTO: WARD 29 · ENGINEERING – ELECTRICAL" (a stretch in Ward 30, e.g. Sathy Main Road 660 m if free, would be "With zone office" + needs a person) | |
| J17 | (changes data) Sign in as **north.zonal** → Orders → the order from J16 → **Assign to** (changed by D73) | Only **North Electrical 1 (demo)** is offered ("Assign to Engineering – Electrical field staff of North zone"); choosing "Not assigned" then North Electrical 1 again → Routing "**chosen by North Zone AC (demo)**" | |
| J18 | As north.zonal, Orders → WO-N-0001 (Revenue) → **Assign to** | Only **North Bill Collector 1 (demo)** is offered (the Electrical user is not) | |
| J19 | Sign in as **north.electrical1** on the phone (390 × 844) | (changed by D75) Address `#/field`; a 3-step "How it works" sheet opens once (**Your jobs → Four short steps → No signal?**); "North Electrical 1 (demo) · Engineering – Electrical"; title **My jobs**; the job **Sathy Main Road** (WO-N-0007) (+ J17's order if made); Done: WO-N-0008, WO-N-0009 | |
| J20 | As north.electrical1, open Sathy Main Road → Next | (changed by D75) Step 1 · Look: "**Is this stretch dark at night?**", "A stretch of road: the plan shows where it runs." (no photo); **Answer** → **Yes / No / Not sure** | |
| J21 | Sign in as **north.field1** on the phone → open "8th Street, Ganapathy · Building not in the property register" (WO-N-0001) | (changed by D75) "**Step 1 of 4 · Look**": the question in large type, the street and the finding, the photo with the **orange outline** ("Orange outline = this building"; 1 Street View image), **Open in Google Maps**, the small plan; **Answer** at the bottom; every button ≥ 44 px | |
| J22 | Step 1 → **Where am I?** on http://localhost | (changed by D75) Replaced: there is no "Where am I?" any more; the location is asked when answering (M3, M7, M16) | |
| J23 | Step 1 → **Navigate** | (changed by D75) **Open in Google Maps** opens Google Maps in a new tab with walking directions to the building | |
| J24 | **Next** → step 2 → **Different** | (changed by D75) Replaced: the answers are **Yes / No / Not sure** (no "Different" quick choices) | |
| J25 | Anywhere in the four steps | No "How do we know?", no percentages, no box letters (B1, S1 …), no "Live 360°", no angles or model names | |
| J26 | Step 3 → the big **Take a photo** button | (changed by D75) Step 3 · Add → the big **Take a photo** button: the phone camera (a file picker on the laptop); after a photo: the preview, **Retake** and **Remove**; a **Note** box; "Both are optional" | |
| J27 | Go to step 4 without a photo | (changed by D75) Replaced: only the answer is required; Confirm shows "None" for a missing photo / note | |
| J28 | (changes data) Step 2 **Yes, it's here** → step 3 a photo → step 4 **Submit visit** | (changed by D75) Replaced by M8 | |
| J29 | The same Field flow at a normal desktop width | (changed by D75) The same five steps, centred, readable | |
| J30 | As coimbatore.commissioner → Under the Hood → Ward 29 → **05 · Signs read** | The last bar's label "**also found on Google Maps**" sits **after** its short bar (not half on the orange); the numbers ("2,031 crops", "148 buildings") on one line each | |
| J31 | Under the Hood → **Compare all 7** | Title "**All 7 runs, side by side**"; in each card "373" with "+ 9 seen only by camera" on a small line under it, the photo dates on one line, nothing outside a card | |
| J32 | Try to sign in as **`commissioner`** (the old name) | "That user name and password don't match." (the user is now `coimbatore.commissioner`) | |
| J33 | As coimbatore.commissioner → Audit → Action = **System note** | Three rows: "system renamed the demo user commissioner to coimbatore.commissioner (Coimbatore Commissioner (demo)); earlier log rows keep the old name" (#1835), "system created the demo user north.electrical1 …" (#1836), "system re-routed the 9 Ward 29 demo work orders through North zone …" (#1837); older rows still say "commissioner …" | |
| J34 | Audit → **Check log integrity** | "Intact: N entries checked." | |
| J35 | Open `data\org\departments.json` and the D72 entry in `docs\explainer\08_updates_3.md` | Department names and the Field titles marked as placeholders to **confirm with the corporation**; D72 lists the strings changed (item 7) and the role × page table (item 3) | |

---

## K. Exact geography, routing, the three fixes, Add a city (D73)

Normal Chrome window (1366 × 768). Steps marked (changes data) create or change records; they are written to the audit
log like any action. K19 adds a real corporation: do it only for a city that is not on the platform yet (Salem already is).

| # | Do | Expected | Result |
|---|---|---|---|
| K1 | As coimbatore.commissioner open **Audit**, scroll to the bottom; then Orders, Settings, Jobs, Hood, Trust, Review, each scrolled down | A **fixed top bar** stays at the top (page name in small capitals + "Coimbatore City Municipal Corporation" on the left, the **CC** account badge on the right); the page scrolls **below** the bar; no text or table ever slides under the badge | |
| K2 | The same in **Daylight** | Same; the bar has the page colour and a thin line under it | |
| K3 | As north.zonal, any page | The bar says e.g. "WORK ORDERS · North zone · Coimbatore City Municipal Corporation" | |
| K4 | A fresh Chrome profile (or a guest window): sign in as **north.zonal** | The map opens framed on **North zone's outline** (dimmed outside, "OUTSIDE NORTH ZONE ↑"), the North areas glowing, key numbers of Ward 29 | |
| K5 | In ONE window: sign in as coimbatore.commissioner, open **Settings**, Account menu → **Sign out**, sign in as **north.zonal** (no reload) | The same first screen as K4 (North zone framed, on Explore) — not Coimbatore at city zoom with nothing on it, not "Settings · This page is …" (the D72 bug) | |
| K6 | In Settings → **Add a user**, type a password `weakpass` | Under the field, in red: "The password needs at least 10 characters, an uppercase letter, a digit and a special character (such as ! # @ -)."; **Add user** refuses | |
| K7 | Type a password containing the user name (user name `north.field2`, password `North.field2!x`) | "The password can't be or contain the user name." | |
| K8 | Layers → **Boundaries** → **Zones** on, zoom out to the whole city | Five softly coloured zones with "NORTH ZONE", "EAST ZONE", "SOUTH ZONE", "WEST ZONE", "CENTRAL ZONE" labels inside the corporation outline | |
| K9 | Layers → **Wards** on, zoom to Ward 29 | Ward outlines with labels "W 29", "W 30", …; Ward 29's outline matches the area; both layers off again after a reload? (no: they stay as you left them in this browser) | |
| K10 | Explore (Ward 29) → **What stands out** → scroll to **By zone and ward** | "This area is in North zone: automatic from the ward boundaries (100% of its streets)."; rows **Ward 29 · North 373 · 22 · 54 · 10** and **Ward 30 · North 0 · 0 · 0 · 1**; the sentence about how findings are placed | |
| K11 | Top bar → **All wards** → **Ward 30** | Key numbers **0 · 0 · 0 · 1** (one dark stretch), the Overture / camera-only small lines hidden, Ward 30's outline in orange on the map, only its pole / streetlight / business markers left; then **Ward 29**: **373 · 22 · 54 · 10**; the × clears it (back to 373 · 22 · 54 · 11) | |
| K12 | Orders (north.zonal): find **WO-N-0010** | Row "Building not in the property register · 4th Street, Tatabad / Vinobaji Street · Ward 29", Assigned to North Bill Collector 1 (demo) with an orange tag "**AUTO: WARD 29 · REVENUE**"; the detail has rows **Ward** (Ward 29) and **Routing** (the same tag) | |
| K13 | Orders → tile **No person** (1) → WO-N-0011 | Only WO-N-0011 "Pole not in the asset register · Sathy Main Road · Ward 30", With zone office; Routing "**Needs a person.** Nobody in North zone covers Ward 30 for Engineering – Electrical. Choose a person, or give someone Ward 30 in Settings." | |
| K14 | As north.zonal → **Settings** | "SETTINGS · ZONAL OFFICE", "North zone · field staff": only North Bill Collector 1 (demo) (Revenue, **Wards 29, 30**) and North Electrical 1 (demo) (Electrical, **Ward 29**); no areas, roles or passwords | |
| K15 | (changes data) K14 → North Electrical 1's wards button → tick **30** → **Save** | "North Electrical 1 (demo) now covers Wards 29, 30. …"; Orders → WO-N-0011 is still "Needs a person" (the rule runs when an order is made or sent to a zone); assign it by hand → Routing "chosen by North Zone AC (demo)". Put the wards back to **29** afterwards | |
| K16 | Orders → **Ward** filter = Ward 29 | Only orders of Ward 29 (WO-N-0010 and the others made in D73; the older demo orders carry no ward) | |
| K17 | As coimbatore.commissioner → Explore → **Analyse** → click inside the old square but outside the city's real edge (e.g. the far south-west corner of the map's clear area, near Madukkarai) | "This street is outside Coimbatore Corporation." — the dimmed area now follows the real ward outline, not a square | |
| K18 | Sign in as **platform.admin** | Only "Corporations" (no rail, no map): 5 corporations — Coimbatore "Union of its wards · 258 km²", Madurai "Approximate outline", Tiruchirappalli "Union of its wards · 150 km²", Tiruppur "Approximate outline", **Salem** "None", added by platform.admin; the database size line; "Add a city" | |
| K19 | (changes data, optional) Add a city not on the platform, e.g. **Erode** + a commissioner name → **Add the city** (wait up to a few minutes) | A checklist line ("Outline … · Zones ✓ (Gazette) · Wards … → …"), four rows (Outline, Zones: 4 zones / 60 wards from the Gazette, Wards: what was tried, Head office user), the temporary password **shown once**, and "Map data: public servers (slower first time)" with the command and "Database … MB of the free 500 MB; the import stops above 325 MB." | |
| K20 | As platform.admin open `http://localhost:8000/areas` and `http://localhost:8000/workorders` | 403 both ("Not allowed: …"); the Platform admin sees no findings, reviews or orders | |
| K21 | Audit (coimbatore.commissioner) → Action = "System note" | Rows #3646 "system placed every finding of 11 areas in its ward …", #3650–3652 (platform.admin created, the demo wards); "Work order: create" rows for WO-N-0010 / 0011 show the routing rule | |
| K22 | Sign in as **salem.commissioner** (its temporary password from the local file) | "**Choose your own password**": temporary password, new password twice, the rule; nothing else opens until it is saved (the map of Salem then shows no outline: Analyse stays off there) | |
| K23 | Open `data\boundaries\README.md` and `data\boundaries\coimbatore\README.md` | Source, URL, date and licence ("Public Domain per OpenCity, source Esri India Living Atlas; licence to be confirmed"); the five checks with Coimbatore all pass, Madurai's overlap of 141 m² | |
| K24 | Ward 29 → What stands out → Download report → **Excel** | A sheet "**By zone and ward**": North / all wards 373 …, North / Ward 29 373 …, North / Ward 30 0 … | |

---

## L. Landing page, demo, Zonal requests, the border rule, zones, polish (D74)

Normal Chrome window (1366 × 768) unless a row says phone (DevTools → toggle device → 390 × 844). Steps marked (changes
data) create or change records; they are written to the audit log like any action. Sign in through **Sign in** at the top
right of the landing page.

| # | Do | Expected | Result |
|---|---|---|---|
| L1 | Open `http://localhost:5173` signed out | A landing page, not the sign-in form: GEO·CASCADIA, "Street View → verified building, streetlight and sign records for city corporations", six numbers **373 · 22 · 54 · 11 · 168 · 221**, a drawing of Ward 29 (dashed sodium outline, coloured buildings, indigo dark stretches) with a key, "How it works" in six steps, the Data credits (Google, OpenStreetMap, Overture, OpenCity) and "registers are synthetic" | |
| L2 | Compare L1's numbers with `http://localhost:8000/public/showcase` | The same six values (they come from the API) | |
| L3 | Top bar → **தமிழ்** | "Tamil coming soon" for a moment; the page stays in English | |
| L4 | Top bar → the sun / moon button | Daylight / Night; the page stays readable | |
| L5 | Top right → **Sign in** | A panel over the drawing (top right) with User name, Password, Sign in; × or Esc closes it. Sign in as coimbatore.commissioner works as before | |
| L6 | Phone (390 × 844): the landing page, scroll to the bottom | Drawing on top, numbers in 3 columns, full-width buttons, the six steps as a list, credits; nothing cut off, no sideways scroll | |
| L7 | Signed out → **Try the demo** | (changed by D75) A panel "Try the demo": "The real app on Ward 29, read only: nothing you do is saved. Street View photos load live, up to 40 per visit." and three choices: Head office · Zonal office · North · Field · North | |
| L8 | Choose **Head office** | The app opens on Explore (Ward 29, Coimbatore) with an orange **DEMO** badge, "Head office · read only" and **Exit demo** at the top right (no account menu); the rail as for Head office | |
| L9 | In the Head office demo: Settings → any **Switch off** | Message "**Demo mode — changes are not saved.**" (no number like 403); nothing changes | |
| L10 | Head office demo: Review → any item; Explore → open a building | (changed by D75) The evidence **photo loads** (1 Street View image, counted for the demo); under it "**Sign in to open the 360° view**" instead of a **Live 360°** button | |
| L11 | Head office demo: **Analyse** → click a street | "Demo mode — changes are not saved." in the Analyse card; no street is looked up on Google | |
| L12 | **Exit demo** | Back on the landing page | |
| L13 | Try the demo → **Zonal office · North** → **Request analysis** → click Ganapathy - Avarampalayam Road → **Send to Head office** | The card shows the street and "Ward 29 · North zone"; Send says "Demo mode — changes are not saved." | |
| L14 | Phone: Try the demo → **Field · North** → open "8th Street, Ganapathy" | (changed by D75) "**My jobs**" with the DEMO badge and **Exit** in the header; Look shows the photo (counted for the demo); Send says "Demo mode — changes are not saved." | |
| L15 | As coimbatore.commissioner → Audit → Action = **Demo session** | One row per demo you started ("coimbatore.commissioner started a demo session (read only, Head office view)", "north.zonal … Zonal office (North) view" …); **no** "refused" rows for L9–L13 and no sign-out rows from the demo | |
| L16 | (changes data) As coimbatore.commissioner → Settings → Users → **Reset password** of a user you made (not a demo account), e.g. a new Field user from J13 | A popover with the password rule; a weak one is refused in red; a strong one → "New password set for …; they choose their own password the next time they sign in." | |
| L17 | Sign in as that user with the reset password | "**Choose your own password**" before anything else; after saving, the app opens normally | |
| L18 | Settings → **Reset password** of North Bill Collector 1 (demo) (just open it, Cancel) | It says it is a demo account and is never asked to change its password | |
| L19 | Sign in as **north.zonal** → top bar **Request analysis** | Instruction "Click the street you want analysed. It must be inside your zone."; crosshair cursor | |
| L20 | Click a street outside North zone (e.g. near Gandhipuram, south of the zone outline) | "**This street is outside North zone. Its own zone office, or Head office, can ask for it.**" | |
| L21 | (changes data) Click Sakthi Main Road (inside Ward 29), add a note, **Send to Head office** | "Sent to Head office · AR-000N"; Esc / × closes; rail → **Analysis requests** lists it as **Requested** | |
| L22 | Sign in as **coimbatore.commissioner** | The rail item **Requests** carries a badge with the number waiting (1 after L21) | |
| L23 | Rail → **Analysis requests** | Tiles All / Waiting / Approved / Declined / Done; L21's request with the note, "Requested by North Zone AC (demo)"; also AR-0001 and AR-0005 (Ganapathy - Avarampalayam Road, approved during the build) | |
| L24 | (changes data) On L21's request: **Approve** | Status Approved; buttons **Open in Analyse** and **Mark done**; the badge goes away; Jobs shows no new analysis | |
| L25 | **Open in Analyse** | Explore in Analyse mode, centred on that street; nothing is started until you click and confirm as usual (don't, to spend nothing) | |
| L26 | (changes data) Back on Analysis requests → **Mark done** | Status Done, "done by Coimbatore Commissioner (demo)"; as north.zonal the request shows Done | |
| L27 | Audit → Action = "Analysis request" / "Analysis request: decision" / "Analysis request: done" | Plain rows for L21, L24, L26 | |
| L28 | As **trichy.commissioner** → Analysis requests | None of Coimbatore's requests | |
| L29 | As **north.zonal** → Orders → tile **No person** → **WO-N-0011** | Ward "Ward 30 · placed there; a person confirms it (below)"; Routing "**Needs a person.** On the Ward 29 / Ward 30 border — confirm ward: it lies within 15 m of the ward border…"; Next step box "On the Ward 29 / Ward 30 border — confirm ward" with buttons **Ward 29** and **Ward 30** | |
| L30 | (changes data) Click **Ward 30** | The box goes; Ward "Ward 30 · confirmed by North Zone AC (demo), …"; Routing "Needs a person. Nobody in North zone covers Ward 30 for Engineering – Electrical…" (nobody covers it); timeline "ward confirmed"; Audit row "north.zonal confirmed Ward 30 for: …" | |
| L31 | Orders → **WO-N-0007** (gap60-001, Sathy Main Road) | Still Assigned to North Electrical 1 (demo): an order that already had a person keeps it | |
| L32 | As coimbatore.commissioner → Explore → **What stands out** → By zone and ward | The ward rows unchanged (**Ward 29 · North 373 · 22 · 54 · 10**, **Ward 30 · North 0 · 0 · 0 · 1**) and the line "**81 findings need a person to confirm their ward**: 58 lie close to another ward and 23 have an approximate position (read from a sign)…" | |
| L33 | Settings → **Zones** | North / East / South / West / Central zone with their number of areas, a pencil each, "Unassigned … kept", **Add a zone** | |
| L34 | (changes data, optional) Add "Test zone", rename it, then put it back by renaming to something you will recognise | "Added Test zone zone…", "Renamed: … zone."; adding "North" again → "There is already a zone called North."; Audit rows "added the zone …", "renamed a zone to … (was …)" | |
| L35 | Settings → **Areas and zones** | No "Unassigned · N" badge while every area has a zone; move one area to "Unassigned" (changes data) → the badge "Unassigned · 1" and "no zone yet" on its row; move it back | |
| L36 | Settings, Night and Daylight: read the whole page | No file name, no `.json`, no "bcrypt", no zone id like `ccmc_north` | |
| L37 | As north.zonal: rail, then `#/hood` and `#/trust` | No Hood / Trust on the rail; both addresses: "This page is for Head office." + Back to the map | |
| L38 | Tour (?) as north.zonal, then as coimbatore.commissioner | "1 of 5" and "1 of 8" | |
| L39 | Under the Hood → **Compare all 7** → scroll to the bars | Area names readable on up to two lines (e.g. "Unnamed road between Bharathiar Road and Sankara…"), nothing spilling out of a box | |
| L40 | Under the Hood, Ward 29, every section | No text outside its box or over a bar | |
| L41 | Open any drop-down on Settings, Orders, Audit and Analysis requests, in Night and in Daylight | The list readable in both | |
| L42 | Ward 29 → Download report → **PDF** | 20 pages; page 1 "At a glance" leads with 373 · 22 · 54 · 11 · 221 · 131 and the "373 checked · about 770 visible…" line; "By zone and ward" on page 5 | |
| L43 | `git show landing:docs/explainer/08_updates_3.md` → the D67 entry, and `studies\sign-link-v2\` | D67 is on this branch (first entry), the study folder exists | |
| L44 | Open `docs\explainer\09_plain_words_updates.md` | Plain words, a Ward 29 example per part, the data source and who owns an error; "Still to do" A / B / C | |
| L45 | `git status` / `git ls-files just.txt` | `just.txt` is gone and never committed; `.gitignore` lists `.env*`, `*.local.json`, `just.txt` | |

## M. The field app on the phone, HTTPS, the version stamp, demo photos, Confirm ward (D75)

Restart the API and `npm run dev` first (0.1–0.2; migration 020 is already applied). Phone rows: Chrome DevTools → toggle
device → **390 × 844** (and 360 × 800 where a row says so), unless the row says **real phone** (then follow
`docs/HTTPS_LOCAL.md`). Steps marked (changes data) record answers or decisions; they are written to the audit log.

| # | Do | Expected | Result |
|---|---|---|---|
| M1 | Phone 390 × 844: sign in as **north.field1** | Title **My jobs**; "**3 jobs to visit**"; big cards with an icon, the street, what to check and a chip: **Overdue** (red, 8th Street, Ganapathy, "Register pin about 19 m …"), **To visit** (8th Street, Ganapathy · 4th Street, Tatabad / Vinobaji Street); **Nearest / Oldest**; "Done" below with **Sent** chips (e.g. 4th Street "Answered on site", 2nd Street, Gandhi Nagar "Answered off site") | |
| M2 | The same at **360 × 800**, then **Daylight** | Nothing cut off, no sideways scroll, every button easy to tap (≥ 44 px); readable in both modes | |
| M3 | Tap **Nearest** (on http://localhost) | "Location needs the app’s secure (https) address. Showing the oldest first." (on a real phone over https: the browser asks for the location, then distances like "120 m" on the cards) | |
| M4 | Open **8th Street, Ganapathy · Building not in the property register** (WO-N-0001) | "**Step 1 of 4 · Look**", "Is this building here?", the street + finding, the photo with the **orange outline** (1 Street View image), **Open in Google Maps**, the small plan, **Answer**. No "How do we know?", no WO number, no address like `#/…` | |
| M5 | **Open in Google Maps** | A new tab: Google Maps walking directions to the building | |
| M6 | **Answer** → | Three big buttons **Yes / No / Not sure**; "Answering checks where you are." Tap **Not sure** → "Step 3 of 4 · Add": "Both are optional", **Take a photo**, **Note** | |
| M7 | **Take a photo** → pick any large photo from the laptop (e.g. 4000 × 3000 from a phone) → add a note → **Next** | The photo appears (it is made smaller on the device first); "Step 4 of 4 · Confirm": Place, Answer **Not sure**, Location "Location needs the app’s secure (https) address." + "It is saved as answered off site.", the photo, the note, each with **Change** | |
| M8 | (changes data) **Send** | "**Sent**", "**Answered off site**" (no location on http), "8th Street, Ganapathy: your answer is with your zonal office."; **Back to my jobs** → it is under Done with **Sent** | |
| M9 | Sign in as **north.zonal** → **Orders** → WO-N-0001 | Field visit: Result **Not sure**; **On site: Answered off site · no location from the phone**; Photo taken (the photo's time, if it had one); **Show the field photo** → your photo, at most 1280 px wide | |
| M10 | Orders → **WO-N-0012**, then **WO-N-0013** | WO-N-0012: Result Confirmed, "**Answered on site ✓** · 0 m from it when answering (on site = within 50 m)", a photo; WO-N-0013 (closed "No issue found" after the visit): Result Not found, "**Answered off site** · 281 m from it when answering"; in the list "on site" under **Visited** (WO-N-0012) and "off site" under **No issue found** (WO-N-0013) | |
| M11 | WO-N-0001 → Timeline | "Field visit recorded … answer: not sure · off site (no location)" | |
| M12 | **Audit** → Action = "Work order: field visit" | "north.field1 recorded the field visit (not sure) for: WO-N-0001 … — answered off site (no location)", and the D75 rows "… (yes) for: WO-N-0012 … — answered on site (0 m)", "… (no) for: WO-N-0013 … — answered off site (281 m away)" | |
| M13 | As **south.zonal** (another zone) open `http://localhost:8000/workorders/<WO-N-0001's id>/photo` (the id is in the Orders address, `#/workorders/<id>`) | Refused: `{"detail":"Not allowed: This work order is outside your zone."}` (the photo is only for its zone office, Head office and the person who took it) | |
| M14 | (changes data) As **north.field1** (phone) open the overdue job → Answer **Yes** → Next → DevTools **Network → Offline** → **Send** | "**Waiting to send**": "No signal right now. Your answer is kept on this phone …"; **Back to my jobs**: a strip "**Waiting to send (1)** · Send now" under the header and the chip "Waiting to send" on the card | |
| M15 | DevTools Network → **No throttling** (back online); wait up to 15 s | The strip goes by itself; the job moves to Done (**Sent**); as north.zonal the order is Visited, answered off site; Audit has **one** field-visit row for it | |
| M16 | **Real phone** (docs/HTTPS_LOCAL.md: `npm run dev:https`, the key referrer added, the warning accepted): sign in as north.field1, open WO-N-0010, **Answer → No** | The browser asks "**Allow location?**" → Allow; **Take a photo** opens the **camera**; after Send: "Answered off site" **with a distance** (you are not in Ward 29) — not "no location". Optional: try **Block** on another device → "no location" | |
| M17 | **Real phone**: Chrome ⋮ → **Add to home screen / Install app** | An icon "**My jobs**" (orange hexagon); it opens straight into the app without an address bar | |
| M18 | Laptop: Chrome DevTools → **Application → Manifest** | Name "GEO-CASCADIA field app", short name "My jobs", start `/#/field`, 3 icons, no errors | |
| M19 | Sign in as **coimbatore.commissioner** → account menu (top right) → **About this build** | Small lines: "App: 0.75.0 · <hash> (fieldapp) · built …", "Server: 0.75.0 · <same hash> (fieldapp) · built …", "Data: this area’s analysis of **2026-10-08**" (Ward 29). The hash = `git rev-parse --short HEAD` | |
| M20 | Open `http://localhost:8000/version` (signed out) and `…/version?area=ward29` (signed in as coimbatore.commissioner, same browser) | `{"version":"0.75.0","hash":"…","branch":"fieldapp",…,"data_snapshot":null}`; with the area: `"data_snapshot":"2026-10-08"` | |
| M21 | Ward 29 → Download report → **PDF**, then **Excel** | Every PDF page's footer ends "… · build 0.75.0 · <hash> (fieldapp) · data 2026-10-08"; Excel → About sheet: a row **Build** with the same line | |
| M22 | Signed out → **Try the demo → Head office** → **Review** → the first item | The evidence **photo loads** (1 Street View image, counted for the demo); under it "**Sign in to open the 360° view**"; no Live 360° button | |
| M23 | Exit → Try the demo → **Field · North** (phone) → a job | The photo loads; **Send** at the end says "Demo mode — changes are not saved." | |
| M24 | (optional, costs up to 40 photos ≈ $0.28) In one Head office demo, open Review items with J until 40 different photos have loaded | The 41st photo box: "**Demo photo limit reached — sign in for full access.**" (no error text) | |
| M25 | Sign in as **coimbatore.commissioner** → **Under the Hood** → Ward 29 → **Time and cost** | A line "Demo (“Try the demo”) today: **N of 300** Street View photos in M demo sessions … (at most 40 per session; the day resets at midnight India time). Counted on the server when a photo is served; no photo is stored." — N grew by the photos of M22–M24 | |
| M26 | Audit → Action = "**Demo: photo limit reached**" | One row per demo session that met a cap (the D75 build: "coimbatore.commissioner reached the demo photo limit for one session; further photos show “Demo photo limit reached”"), never one per photo | |
| M27 | Sign in as **north.zonal** → **Orders** | At the top: "**Confirm ward (2)** · On a ward border, or an approximate position: sent to nobody until a ward is chosen." with **WO-N-0032** (Sathy Main Road, "Outline about 57 m², register 39 m²") and **WO-N-0011** (if L30 is not done yet), each with **Ward 29 / Ward 30** buttons and a checkbox | |
| M28 | (changes data) Tick **both** → the bar "**Same ward for 2 selected orders: Ward 29 · Ward 30**" → **Ward 30** (if L30 is done, only WO-N-0032 is listed: use its row's **Ward 29** button instead) | "Ward 30 confirmed for 2 work orders."; the list goes; WO-N-0032 → Assigned to North Bill Collector 1 (demo), **auto: Ward 30 · Revenue**; WO-N-0011 → "Needs a person. Nobody in North zone covers Ward 30 for Engineering – Electrical…" | |
| M29 | Audit → Action = "Work order: ward confirmed" | **One row per order**: "north.zonal confirmed Ward 30 for: WO-N-0032 … (one of 2 confirmed together)" and the same for WO-N-0011; the D75 build's rows for WO-N-0030 / 0031 ("confirmed Ward 29 … (one of 2 confirmed together)") | |
| M30 | As north.field1 (phone), go through every screen of M1–M8 in **Daylight** | No "How do we know?", no percentages, no WO numbers, no owner names, no `#/…` addresses | |
| M31 | Audit → Action = "System note" | #6761 "system undid a field visit recorded on WO-N-0010 by the D75 screenshot script by mistake …"; #6806 "system removed 14 work orders the D75 screenshot script created by mistake (WO-N-0016 to WO-N-0029 …)"; **Check log integrity** → intact | |
| M32 | Open `docs\HTTPS_LOCAL.md`, `docs\HTTPS_LIVE_NOTES.md`, `tools\deploy\server\Caddyfile.https` | Local steps (dev:https, the key referrer, the phone, mkcert); live notes say **prepared, NOT done**: ports 80 + 443, the referrer `https://65-1-253-18.sslip.io/*`, install / rollback, a check table; the live site is still `http://65.1.253.18/` | |
| M33 | `docs\explainer\08_updates_3.md` (D75) and `09_plain_words_updates.md` (section 10) | D75 with items 1–7, the data changes said plainly (new orders, the two undone script mistakes, the deleted screenshots), usage per service; section 10 in plain words with a Ward 29 example | |

---

## N. One-line summary for officers on the evidence panel (26 Nov)

Restart `npm run dev` first. Ward 29. Phone rows: Chrome DevTools → toggle device → **390 × 844**.

| # | Do | Expected | Result |
|---|---|---|---|
| N1 | Sign in as **coimbatore.commissioner**; Explore; click building **w1252504250** (Residential on 8th Street, Ganapathy) | Under "What we saw", one line: **Seen in 2 street photos · Matches the register · Floors: High confidence**; below it **More details ⌄**; no "How do we know?" button anywhere in the panel | |
| N2 | Click **More details** | It reads **Fewer details ⌃**; a grey note "Full evidence: the “How do we know?” sections are shown again."; the "How do we know?" under What we saw is already open with the same text as before (use route, floors, frontage, position, map position, ID); the register section's "How do we know?" open too; the photo's "How do we know? (everything the detector found)" is back, closed | |
| N3 | Click **Fewer details**; then click another building | The sections hide again; the new building starts closed | |
| N4 | Click the streetlight **asset-0002** | **Seen in 2 street photos · Differs from the asset register · High confidence**; More details closed | |
| N5 | Sign in as **north.zonal**; repeat N1 and N4 | Same lines as N1 and N4 | |
| N6 | As north.zonal open **Review**; first item (Building on 8th Street, Ganapathy) | Under the photo: **Seen in 1 street photo · Not in the register** and More details; the photo's "How do we know?" hidden until More details | |
| N7 | Phone 390 × 844, as north.zonal, open the building of N1 | The line wraps inside the panel, no sideways scroll of the line (the whole panel's left edge sits under the left rail, as before this change) | |
| N8 | Phone 390 × 844, sign in as **north.field1**; open a job | My jobs; the photo with only the orange outline; no "How do we know?", no "More details", no technical words | |
| N9 | Open **Trust** and **Under the Hood** as coimbatore.commissioner | Unchanged: their "How do we know?" sections show as before (no summary line) | |

Cost of this section: about 4 map loads and 6 Street View photos (≈ $0.07 list). Amazon Nova $0, EC2 $0.

---

## O. Landing page v2 (D77, 26 Nov)

Branch **landing-v2**. Signed out (Exit demo / sign out first). Laptop rows at 1366 × 768; phone rows on the phone at
`https://10.171.166.146:5173` or Chrome DevTools → **390 × 844**.

| # | Do | Expected | Result |
|---|---|---|---|
| O1 | Open the app signed out; don't move the mouse | Hero: "From street photos to verified city records / for every ward, every zone." Behind it, thin orange street lines and grey building outlines draw in (no Google map). Right: tabs **Commissioner · Zonal Officer · Field Officer** with a laptop showing the Commissioner's map of Ward 29 | |
| O2 | Wait about 12 s | The tab changes to Zonal Officer (Work orders screen), then Field Officer (a phone with "3 jobs to visit"); a thin orange bar fills on the active tab; the frames fade into each other | |
| O3 | Move the mouse over the device | The bar stops; nothing changes any more until you click a tab | |
| O4 | Click a tab, then press → ← Home End | The tab moves with each key; the screen, the line ("See your whole city" / "Assign work in your zone" / "Visit, photograph, close") and the three ticks change with it | |
| O5 | Field Officer tab → **Try as Field Officer** | The phone app "My jobs" as North Bill Collector 1 (demo), DEMO badge; nothing you do is saved | |
| O6 | Exit; **Try as Zonal Officer**; Work orders → open **WO-N-0006** → try to assign or change anything | Either no change button is offered, or the change is refused: "Demo mode — changes are not saved." Nothing changes | |
| O7 | Exit; **Try as Commissioner**; Settings → add a zone | "Demo mode — changes are not saved." | |
| O8 | Back on the landing page, scroll slowly through **How it works** | One building (w1252506220): 1 a photo frame "Street View photo" with three boxes, 2 the boxes draw on ("This building"), 3 a map with a pin dropping, 4 a card flips to **Not in register** with "Synthetic register (demo)", 5 **WO-N-0012** flies to **North zone · Ward 29**, 6 a phone says **Verified** · 16 Oct 2026. The left text and "Step n of 6" follow the scroll | |
| O9 | Scroll on: **Work travels down. Proof comes back up.** | "Coimbatore: 5 zones, 100 wards"; City → Zone · 5 → Ward · 100 → Field; orange dots move right (down the chain), blue dots move left | |
| O10 | **Ready for a real office**: hover (laptop) or tap (phone) each tile | App: an icon lands on the home screen, "Installed"; GIS: three layers fan out with names; audit: rows link up in orange; photo: a box draws on the first photo; language: "Verified" flips to "சரிபார்க்கப்பட்டது" | |
| O11 | **Piloted on Ward 29, Coimbatore** | 373 · 262 · 22 · 11 count up once (Buildings checked · Poles and streetlights found · Not in the register · Possible dark stretches); **Explore the pilot** opens the Commissioner demo | |
| O12 | Click **தமிழ்** at the top | Every word on the page in Tamil (tabs ஆணையர் · மண்டல அலுவலர் · களப் பணியாளர்); no text cut off; reload: still Tamil. **EN** switches back | |
| O13 | Moon / sun button | Daylight: the page and the device's screen switch to the light versions | |
| O14 | Phone 390 × 844: scroll the whole page; swipe left on the device | No sideways scroll; the swipe changes the role; every button easy to tap; the story drawing stays at the top while the steps scroll under it | |
| O15 | Windows: Settings → Accessibility → Visual effects → Animation effects **off**; reload | Nothing moves by itself: the tabs don't advance, lines and numbers appear at once, the story still changes step by step | |
| O16 | 1920 × 1080 (or Ctrl + − to 70 %) | The page is centred with wide margins; nothing stretched | |

Cost of this section: 3–4 map loads from the demos (≈ $0.03 list); Street View photos only if you open a photo in a demo
(capped, 40 per session). Amazon Nova $0, EC2 $0.

---

## P. Landing page v2 fixes (D78, 26 Nov)

Open `https://localhost:5173` signed out (laptop) and `https://10.171.166.146:5173` (phone). Production build
(`npm run preview:https`) + API on 8000.

| # | Do | Expected | Result |
|---|---|---|---|
| P1 | Look at the top of the page, then scroll slowly to the bottom | A thin orange bar under the top bar grows with the scroll; on a wide screen the links **How it works · Zones & wards · Features · Pilot** sit in the top bar and the one on screen is underlined | |
| P2 | Click **How it works** in the top bar (or "Scroll to see how it works" under the hero text) | The page glides to the story | |
| P3 | Scroll into the story with the mouse wheel / touchpad | The screen stays pinned; left: all six steps (**A street photo · Boxes on what matters · A pin on your map · Checked against the register · Work goes to the right zone · Verified on site**) joined by a line that fills as you scroll; the current one big and bright with its text, done ones ticked, next ones dimmed but readable; right: **Step 1 of 6** and a thin bar | |
| P4 | (Replaced by section **Q**, D79: the story now shows a random building of the pool.) Step 1 (laptop URL; on the phone URL only once `https://10.171.166.146:5173/*` is allowed on the browser key) | The **real Street View photo** of building w1252506220 (4th Street, Tatabad / Vinobaji Street) with "The real Street View photo" and **Imagery © Google**; an orange line sweeps across once | |
| P5 | (Replaced by **Q1**, D79) Step 2 | The real boxes draw on the photo: **This building** (orange) and two white **Building** boxes | |
| P6 | Step 3 | The photo shrinks to the bottom-left corner (still "© Google"); our map of the street appears and a pin drops on the building | |
| P7 | (Replaced by **Q4–Q5**, D79) Steps 4, 5, 6 | 4: "Property register · Not in register · Synthetic register (demo)", the building turns pink; 5: **WO-N-0012** flies to **North zone · Ward 29**, the register card steps back; 6: the phone says **Verified · Site visit · photo taken · 16 Oct 2026**, the work order steps back | |
| P8 | Click **Checked against the register** in the left list; then press ↓ | The page scrolls to step 4; ↓ moves to step 5 | |
| P9 | Reload, don't click anything, press **PageDown** / **Space** a few times | The page scrolls from the first key press; inside the story the steps change | |
| P10 | Phone: scroll the story with your finger | A row of six numbered dots replaces the list (the line fills, done dots ticked); the current step's words sit under the picture; tapping dot **6** jumps to Verified | |
| P11 | DevTools → Network, reload, scroll to step 1 | One `POST /api/public/showcase/story/photo` (Response header **Cache-Control: no-store**) and one `streetview?size=640x640&pano=…` of type **fetch** (not img). Reload: both again (never "(disk cache)"). Application → Cache Storage: no google entry | |
| P12 | DevTools → Network → block `maps.googleapis.com`, reload, step 1 | The drawn frame with the boxes, "Street View photo frame" — no error text | |
| P13 | Hero, **Commissioner** tab | A laptop showing Coimbatore's **5 zones** lighting up one by one (North, East, South, West, Central), **Pilot: Ward 29** marked, and **373 Buildings checked · 22 Not in the register · 11 Possible dark stretches** — readable without zooming | |
| P14 | **Zonal Officer** tab | "North zone · Work orders": **WO-N-0012**, **WO-N-0001**, **WO-N-0002** (Revenue, Not in register, their streets); the first goes from "Waiting for a person" to **Assigned to Field Officer** with a pointer click | |
| P15 | **Field Officer** tab | A bigger phone, "My jobs": Not in register (4th Street, Tatabad…), Not in register (8th Street, Ganapathy), Not in register (2nd Street, Gandhi Nagar), Extra floor; the first ticks to **✓ Verified** | |
| P16 | On each tab click **See the real screen** | The real screenshot opens large; **Zoom in** (or click the picture) shows it 1:1 (scroll around); Esc, ✕ or a click outside closes it | |
| P17 | Leave the hero alone 6 s; then hover it | The tabs advance every 6 s; after a hover they stop. ← → / Home / End move between tabs; on the phone a swipe changes the role | |
| P18 | Scroll to **Proof** → **Explore the pilot** (laptop and phone, first visit in a fresh browser profile too) | "Opening the demo…", then the Commissioner's map (DEMO badge) — it stays open | |
| P19 | Sign out, then **Try as Commissioner**, **Try as Zonal Officer**, **Try as Field Officer** in turn | Each opens its demo (Head office map · Zonal office map · My jobs) | |
| P20 | DevTools → Network → right-click `auth/demo` → Block request URL; click **Explore the pilot** | A pink box next to the button: **The demo didn't open** + a sentence + **Try again**; unblock, click **Try again** → the demo opens | |
| P21 | Click **தமிழ்** | Plain Tamil everywhere: the buttons say **ஆணையர் பார்வையில் காண்க**, **மண்டல அலுவலர் பார்வையில் காண்க**, **களப் பணியாளர் பார்வையில் காண்க**, **பைலட்டைப் பாருங்கள்**; zones say **வடக்கு மண்டலம்**; nothing cut off | |
| P22 | Open `docs\landing_tamil_strings.md` | Every landing string English → Tamil (159) with an empty "Correction" column; mark corrections there | |
| P23 | Daylight (sun button), then Windows **Animation effects off** + reload | Daylight: everything readable; reduced motion: nothing moves by itself, the story still changes step by step, the photo and boxes still appear | |
| P24 | 1366 × 768 and 1920 × 1080 | Hero: the **Try as** button visible without scrolling at 1366 × 768; story fits on one screen; no text smaller than a caption | |

Cost of this section: about 4–6 Street View Static images (P4–P11 and a few reloads; ≈ $0.007 list each, counted under
the demo's 300-a-day cap) + 3–4 map loads from the demos (≈ $0.03 list). Amazon Nova $0, EC2 $0.

---

## Q. The landing story's photo pool; Skip story; the folded story (D79, 26 Nov)

Open `https://localhost:5173` signed out in a **fresh browser profile** (or DevTools → Application → Local storage →
clear `gc.story.last` / `gc.story.seen`). Production build (`npm run preview:https`) + API on 8000. The 8 approved
candidates: w1252505489-325, w1252505120-75, w1247744907-100, w1252504509-75, w1252503923-75, w1251626159-341,
w1236978271-130, w1252505260-21 (the `data-candidate` of `<section id="how">` in DevTools shows which one you got).

| # | Do | Expected | Result |
|---|---|---|---|
| Q1 | Scroll to **How it works**, step 1 then step 2 | The real Street View photo (Imagery © Google) of one Ward 29 building, then 2–3 boxes drawn **exactly on** the building ("This building", orange), a shop sign ("Shop sign “…”" with the text read from it) and/or a pole / streetlight; no box covers half the picture | |
| Q2 | Read the rail's step 2 line | "Found: This building NN% · Shop sign “…” NN% · Pole NN%" | |
| Q3 | Reload 4 times, each time checking step 2 | A different building each time it changes; never the same one twice in a row | |
| Q4 | Step 4 | The building's real register result: **Not in register** (Hitech Gears, w1252503923-75), or **Matches register** for the others; "Synthetic register (demo)" | |
| Q5 | Steps 5 and 6 | "Work order (example) · None raised for this building · would go to North zone · Ward 29", an **Example flow** chip on the picture (laptop), the phone with **Example flow** and a dashed tick; the step text starts "Example flow — no real …" | |
| Q6 | At step 3 click **Skip story ↓** (next to "Step 3 of 6") | The page jumps to "Built for how a corporation works"; Tab moves on from there | |
| Q7 | Scroll the whole story with the mouse wheel | About three screens from step 1 to 6 (shorter than before); scrolling on past it is smooth | |
| Q8 | Reload | **How it works** is folded: "You have seen this story. The six steps:" with the six step names in one row and **Replay story**; DevTools → Network: no `story/photo` request | |
| Q9 | Click **Replay story** | The story opens at step 1 and works as before | |
| Q10 | Phone (`https://10.171.166.146:5173`): Q6, Q8, Q9 | Same; folded row reads "Photo › Boxes › Pin › Register › Order › Verified" | |
| Q11 | Laptop only: open `https://localhost:5173/story-review` | "Story pool review": 20 cards, **8 approved of 20**; each card the live photo with its boxes and two dashed windows (long dashes = laptop frame, short = phone), the register result, "Steps 5–6: Example flow (no real work order)" | |
| Q12 | On the review page click **Reject** on one approved card, reload the landing page a few times, then **Approve** it again | "7 approved of 20"; that building never appears on the landing page while rejected; back to 8 | |
| Q13 | Phone: open `https://10.171.166.146:5173/story-review` | The page says the story review is only open on this laptop (403); nothing changes | |
| Q14 | **தமிழ்**, story steps 2, 4, 5 | Tamil labels: "இந்தக் கட்டடம்", "கடைப் பலகை “…”", "பதிவுடன் பொருந்துகிறது", "பணி ஆணை (உதாரணம்)", "உதாரண நடைமுறை" | |

Cost of this section: about 8–12 Street View Static images on the landing page (≈ $0.007 list each, counted under the
300-a-day cap) + up to 20 on the review page (≈ $0.14 list, not counted under the caps). Amazon Nova $0, EC2 $0.

---


## R. Password eye, no cut-off text, Tamil only on the landing page (D80, 26 Nov, branch gislink)

Production build (`start_phase2.ps1`). Laptop `https://localhost:5173` at 1366 × 768; phone `https://10.171.166.146:5173`.

| # | Do | Expected | Result |
|---|---|---|---|
| R1 | Landing page → **Sign in**, type a password, click the eye at the end of the Password field | The password shows as text; the eye becomes a crossed eye; a screen reader says "Hide password"; click again → dots, "Show password" | |
| R2 | Tab from the Password field, press **Enter**, then **Space** | Focus lands on the eye; Enter shows, Space hides; the form is **not** sent | |
| R3 | Let the browser fill in a saved password (or save one at sign-in) | Autofill still fills the Password field; sign-in works | |
| R4 | Sign in as a user with a temporary password (e.g. a test user you add in R5 with **Add a user**; switch it off afterwards) | "Choose your own password": all 3 fields have the eye; after **Save the new password** the fields are hidden again | |
| R5 | coimbatore.commissioner → **Settings** → Users → **Reset password** on north.field1; then **Add a user** form | Both password fields have the eye (Cancel: nothing changes) | |
| R6 | coimbatore.commissioner at 1366 × 768: look at the top right | "**Coimbatore Commissioner (demo)**" in full; open it → name, user name, "Head office · Commissioner" all whole, nothing cut | |
| R7 | Phone, same user: top right | The name may end in "…"; tap it → the account menu shows the whole name | |
| R8 | **Settings** → Users | "Coimbatore Commissioner (demo)", "north.electrical1", "coimbatore.commissioner" whole (wrapping onto a second line where needed) | |
| R9 | **Review** (Commissioner and north.zonal) | Titles such as "Building on 4th Street, Tatabad / Vinobaji Street" and reasons "Not in the register · Seen from one camera position only" whole, on two lines if needed | |
| R10 | Phone as north.field1 → **My jobs** → the 4th Street, Tatabad job | Job titles whole; on the "Step 1 of 4 · Look" line the street ends in "…": tap it → a small box with "4th Street, Tatabad / Vinobaji Street"; tap again or elsewhere → it closes | |
| R11 | Phone as coimbatore.commissioner → **Work orders** | "On a ward border, or an approximate position: sent to nobody until a ward is chosen." whole | |
| R12 | Landing page → **தமிழ்** → Sign in (each of: coimbatore.commissioner, north.zonal, north.field1) | The app is all English, with **no** EN / தமிழ் switch anywhere | |
| R13 | Sign out | The landing page is Tamil again, with its switch | |
| R14 | Landing page → **Try as Commissioner / Zonal Officer / Field Officer**, **Explore the pilot** | Each opens its read-only demo, as before | |

Cost of this section: R14 = 3–4 map loads (≈ $0.03 list); a Street View photo only if one is opened (≈ $0.007 each).
Amazon Nova $0, EC2 $0.

---


## S. Deadlines, escalation, the bell, Zone scorecard, Property timeline (D82, 26 Nov, branch gislink)

Production build (`start_phase2.ps1`). Laptop `https://localhost:5173` at 1366 × 768; phone `https://10.171.166.146:5173`.
Dates below are for 26 Nov 2026; on a later day the same orders are more days late.

| # | Do | Expected | Result |
|---|---|---|---|
| S1 | coimbatore.commissioner → **Orders** | Due column: WO-N-0006 "10 days late", WO-N-0004 "7 days late", WO-N-0011 "4 days late", WO-N-0008 "2 days late", WO-N-0001 "1 day late" (red chips); WO-N-0012 "Due today", WO-N-0003 "Due tomorrow", WO-N-0010 "Due in 2 days" (orange); WO-N-0032, 0002, 0007 "On track" | |
| S2 | Open WO-N-0006 | Next to its status a red "10 days late" chip; Due row: "16 Nov 2026 · 10 days late · escalated to head office"; Timeline shows "Escalated" three times (reminder to the field officer, to the zonal office, to Head office) by "system (deadline check)", and "Due date changed" by "system (demo backfill)" | |
| S3 | Top bar → the **bell** | Red badge **2**; panel slides in from the right: "Escalated to Head office · 10 days late" (WO-N-0006) and "· 7 days late" (WO-N-0004); tap one → its work order opens and the badge drops by 1 | |
| S4 | Bell → **Mark all read** | Badge disappears at once; reopen: "Nothing new — all good ✓", the two under "Earlier" | |
| S5 | Rail → **Zones** | "How the zones are doing": city strip (100 % closed on time, 5.0 overdue per zone, 0.0 days to close); one ranked tile "1st · North zone" with a gauge counting up to 100 %, Overdue 5, Due soon 3, a sparkline; below "No work orders yet": East, South, West, Central | |
| S6 | Click the North tile | A drawer "North zone · overdue" with 5 orders, most late first (WO-N-0006 … WO-N-0001); click one → its work order; Esc closes the drawer | |
| S7 | Rail → **Timeline** | Left: "Recent activity" list; right: "Pick a property on the left" | |
| S8 | Open w1252506220 (search "4th Street, Tatabad" or WO-N-0012) | 8 events, oldest first: Found in Street View photos · Not in the register · Put in the review queue · Work order WO-N-0012 created · Sent to North zone · Assigned to North Bill Collector 1 (demo) · Field visit: Yes, it's there · Due date changed; chips All 8 / AI 3 / Office 4 / Field 1 | |
| S9 | Tap "Field visit: Yes, it's there" → **Show field photo** | Details expand (on site, note if any); the field photo loads | |
| S10 | On the map open any building (e.g. w1252504250) → bottom of the drawer **View timeline** | The Timeline page opens on it: "Found in Street View photos: house, 2 floors" and "Matches the register" | |
| S11 | **Settings** → "Due dates" | 7 types with their days (the 5 Revenue types 7, the 2 Electrical types 14), each marked "default"; set "Not in the property register" to 5 → **Save due dates** → "Saved…"; Audit page shows "changed the default due days (not in register 7 → 5 days)"; set it back to 7 and save | |
| S12 | north.zonal → bell | 4 unread: "Escalated to you · 4 days late" (WO-N-0011), "Overdue · 4 days late" (WO-N-0011, nobody assigned), "Escalated to you · 10 / 7 days late" | |
| S13 | north.zonal → **Zones** | "How your zone is doing": the North tile and "Your zone and the city average" (same as the city: North is the only zone with orders) | |
| S14 | north.zonal → **Settings** | No "Due dates" card (Head office only) | |
| S15 | Phone as north.field1 → **My jobs** | Bell with a red badge (5 on 26 Nov: one of the 6 was read during the D82 checks); chips "Overdue · 10 days late", "Overdue · 7 days late", "Overdue · 1 day late", "Due today", "Due tomorrow", "Due in 2 days"; no work-order numbers anywhere | |
| S16 | Phone: bell → tap "Overdue · 10 days late" | The job opens (8th Street, Ganapathy) | |
| S17 | In the job → **History of this place** | Opens a short list: Found in Street View photos, Work order created, Sent to North zone, Assigned to North Bill Collector 1 (demo), the three escalation steps, Due date changed — no numbers, no register details | |
| S18 | Any browser signed in as north.field1: open `https://localhost:5173/api/scorecard` (or the API `/scorecard`) | "The zone scorecard is for Head office and zonal offices." (403) | |
| S19 | Restart the API (`start_phase2.ps1`), wait 10 s, open the bell again | No new duplicate notifications; Audit page: no new "escalated" rows for the same orders | |
| S20 | Turn on reduce motion (Windows: Settings → Accessibility → Visual effects → Animation effects off), reload Zones and Timeline | Numbers and lines appear at once, no slide / rise animations | |

Cost of this section: Google — the map loads behind Explore and the drawer in S10 (≈ $0.01–0.02 list), one Street View
photo if the drawer's photo loads (≈ $0.007). Amazon Nova $0, EC2 $0.

---

## T. Morning briefing, welcome, "?" help, escalation steps, menu, GIS in Settings, page scroll (D83, 27 Nov, branch gislink)

Production build (`start_phase2.ps1`), laptop `https://localhost:5173` at 1366 × 768, phone 390 × 844. Numbers are for
27 Nov 2026. To see the welcome again: help panel › Replay welcome.

| # | Do | Expected | Result |
|---|---|---|---|
| T1 | First sign-in as coimbatore.commissioner | After ~2 s "Welcome · 1 of 3 — Your city map" over the map; Next → "Work orders and zones" with Orders + Zones lit in the rail; Next → "Help is always in “?”" around the ? button; Got it | |
| T2 | Sign out, sign in again (or another browser) | No welcome | |
| T3 | Same session, map | "Today" card under the key numbers: 3 field visits done · 14 work orders overdue · 9 escalated (North 6 · West 4 · Central 2 · South 2) · 1 visit flagged · 0 new mismatches · 0 requests | |
| T4 | Tap "14 work orders overdue" | Orders opens with "From Today: 14 work orders overdue · 9 escalated" and only overdue orders; Show all clears it | |
| T5 | Tap "1 visit flagged" (reopen Today first) | Orders shows only WO-S-0013 | |
| T6 | Today card → Listen | The card is read aloud in English; Stop ends it | |
| T7 | Close the card (×), reload | It stays closed today; the sun "Today" button in the top bar opens it | |
| T8 | Rail | Map · Review · Orders · Zones · Requests · Admin; no Timeline; hover shows a tooltip | |
| T9 | Admin | Flyout: Settings, Audit, Trust, System, Jobs; System opens the old Under the Hood page titled "System" | |
| T10 | ? on any page (e.g. Zones) | Panel slides in from the right: what it shows, colours, what you can do, a tip; Esc closes | |
| T11 | Zones | East 89 % 1st, Central 86 %, North 82 %, South 78 %, West 38 % 5th; sparklines rise for North, West, Central | |
| T12 | Settings › "When late work moves up" → step 2 = 1 | Red "Each step must come later than the one before." and Save disabled; Undo changes | |
| T13 | Set 2 / 4 / 8 → Save steps, then "Back to 1 / 3 / 7" → Save | "Saved…"; Audit shows "changed the escalation steps (days late: 1/3/7 → 2/4/8)" and back | |
| T14 | Settings › "Connect GIS software" | One sentence, the address with Copy address, Create key, the key list; "How to connect" opens QGIS / ArcGIS steps and the GeoPackage | |
| T15 | Account menu | No "Open in GIS" | |
| T16 | Settings at a short window (browser zoomed to 150 %) | Scrolls to "Add a user" with space below it; nothing cut | |
| T17 | north.zonal first sign-in | Welcome: Your zone → Assign work (Orders lit) → ?; Today card: 6 overdue · 4 escalated; Admin = Settings, Audit | |
| T18 | north.zonal → Settings | Field staff, "Just for you" (Today on / off); no escalation or GIS card | |
| T19 | Phone, north.field1 first sign-in | Welcome: Today’s jobs → Open a job and visit → ?; then "Today: 3 jobs · 1 due soon · 2 overdue" above the list | |
| T20 | Phone: account menu → Today card Off | The card disappears; On brings it back | |
| T21 | Settings › Just for you → Today card off (commissioner) | The Today button and the card disappear | |

Cost of this section: Google — the map loads behind the map pages (≈ $0.01–0.02 list); no Street View photo is needed.
Amazon Nova $0, EC2 $0.

---

## U. Field helper, proof of visit, the photo check, no "(demo)" (D84, 27 Nov, branch gislink)

Phone (390 × 844) as north.field1 unless said; the laptop's https address.

| # | Do | Expected | Result |
|---|---|---|---|
| U1 | My jobs | "Today" card: "3 visits · ~2.8 km", a plan with numbered stops, Start route; the cards below carry the same numbers | |
| U2 | Start route | Google Maps opens with the stops in that order | |
| U3 | Turn location off, reload | The route still shows, "Shortest order from the centre of your wards" | |
| U4 | Open the stop-1 building job | "Look for this building": the street photo, use / floors, Navigate; progress dots | |
| U5 | I'm here → Can't find it | Four reasons; Next stays off until one is chosen | |
| U6 | Back → This is the building → Next | Big − 2 + stepper; Next → four tiles Shop / House / Mixed / Other | |
| U7 | Photo step → Open camera | The camera opens inside the app (no gallery choice); the shutter takes the photo; Retake works | |
| U8 | Far from the building (or emulate a position 300 m away) | "You're 300 m away", red bar; Send disabled on the last step | |
| U9 | At the building | "You're at the building", Send on → Sent → "Checking the photo…" → Verified ✓ or "Your zonal office will check the photo" | |
| U10 | north.zonal, after a flagged visit | Bell: "Photo doesn't match this building - please check"; Orders title shows "1 visit photo to check" | |
| U11 | Open it | Officer photo and street photo side by side; Officer said / Floors / Use / Location; Approve, Send back | |
| U12 | Send back with a note | The visit leaves the list; the order is Assigned again; north.field1's bell: "Please visit again" | |
| U13 | coimbatore.commissioner → Settings › "How close a visit must be" → 80 → Save | "Saved: within 80 m."; Audit "changed how close a field visit must be (50 → 80)"; set back to 50 | |
| U14 | Account names everywhere (top bar, orders, timeline) | No "(demo)" | |
| U15 | A building → More details | "Register: Sample data (no real register provided)"; no "synthetic register (demo)" tag | |
| U16 | Trust | The lead says "Register: sample data (no real register provided)." | |
| U17 | Orders → a West-zone order (e.g. WO-W-0001) | Row "Source: Sample data - no street analysis for this zone yet"; also on its timeline | |
| U18 | Landing → Try as Field | Badge "Read only", button "Exit" | |

Cost of this section: Google — each photo check fetches 1–3 Street View Static photos (≈ $0.007 each list), the Look
step shows the building's photo as before; Amazon Nova $0 (the check is local); EC2 $0.

---

## V. Citizen self-check link, instant Send, export wording (D85, 27 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| V1 | north.zonal → Orders → WO-N-0032 (already confirmed in the click-through) → "Ask again" ("Ask the owner" on an order never asked) | A panel: the message in Tamil then English with the link (https://10.171.166.146:5173/#/owner/…), Copy message, Copy link only, a number field, Open in WhatsApp | |
| V2 | Open in WhatsApp (no number) | WhatsApp (web) opens with the text, asking for a contact | |
| V3 | Close the panel | Owner: "Sent" chip, dots Sent ● Opened ○ Answer ○, New link, Cancel link | |
| V4 | Open the link on a phone on the same Wi-Fi | The page is in Tamil; street, வார்டு 29 · North மண்டலம்; the photo (or "இப்போது புகைப்படத்தைக் காட்ட முடியவில்லை."), "நாங்கள் கண்டது"; English switch works | |
| V5 | ஆம், சரி | நன்றி + a reference OC-…; reload shows "உங்கள் பதில்" with the same number | |
| V6 | Back on the order | "Owner confirmed"; priority one step lower; timeline "Owner opened the link", "Owner confirmed" | |
| V7 | coimbatore.commissioner → Settings › "When an owner confirms" → Skip the field visit, then back | "Saved."; Audit "changed what an owner's confirmation does" | |
| V8 | A second order: link → Something is wrong → Number of floors (3) + a photo + note + phone → Send | Thank-you screen; the order: "Owner disputed", what / floors / note / phone, "Show the owner's photo"; priority up | |
| V9 | north.zonal and north.field1 bells | "Owner says something is wrong" | |
| V10 | north.field1 → that job → Look | "Owner says: floors · 3 floors …" card | |
| V11 | north.field1 → a building visit → Send | "Sent ✓" at once, "Saving…" → "Saved with your zonal office"; ~30 s later the bell: "Photo checked: …" | |
| V12 | Cancel link on an open link; open it | The page: "இந்த லிங்க் இப்போது செயலில் இல்லை" | |
| V13 | Download a PDF and Excel report (Ward 29) | "Register: sample data (no real register provided)" once (sources / Source row); no "SYNTHETIC demo data", no boxed stamp | |
| V14 | Read docs\citizen_tamil_strings.md | 81 strings, Correction column empty | |

Cost of this section: Google — one Street View Static photo per owner page load (≈ $0.007 list, counted under the
landing caps) and the photo check's 1–3 per visit; Amazon Nova $0; EC2 $0.

---

## W. Admin menu, the owner message says why, "Ask again", phone sign-in (D86, 27 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| W1 | coimbatore.commissioner (laptop): Admin → System, then Admin → Audit, then Admin → Settings / Trust / Jobs | The flyout opens every time; the page's item is highlighted (sodium); no "Admin · …" hover card anywhere; nothing left over the page after each click | |
| W2 | Hover Review on the rail, then move away; click Review | The hint shows on hover and goes when the pointer leaves; after the click no hint stays on the page | |
| W3 | Admin open → Esc; Admin open → click on the map | Closes both times | |
| W4 | north.zonal: the same at 1366 × 768 and on a phone (390 wide: the sheet from the bottom, ✕ / tap outside) | Admin = Settings · Audit; reopens from either page | |
| W5 | coimbatore.commissioner → WO-N-0003 → Ask the owner | The message: "… street survey recorded your property at 4th Street, Tatabad / Vinobaji Street as: House, 2 floors. Our property register shows: House, 1 floor. Please confirm or correct within 15 days: <link>" (Tamil first) | |
| W6 | WO-N-0012 → Ask the owner | "… recorded a building at 4th Street, Tatabad / Vinobaji Street, Ward 29 that we could not find in our property register. Please confirm the details: <link>" | |
| W7 | Open W5's link on a phone | At the top: "நாங்கள் பதிவு செய்தது: வீடு · 2 தளங்கள்" vs "பதிவேட்டில் உள்ளது: வீடு · 1 தளம்", "Register: sample data" line, then Yes / No, the photo below; English: "We recorded: House · 2 floors" / "Register shows: House · 1 floor" | |
| W8 | WO-N-0032 (owner confirmed) → Ask again | The chip changes to "Sent" at once (no refresh) and the section shows Sent ● Opened ○ | |
| W9 | Phone: sign in, type " North.field1 " in User name | The keyboard does not capitalise or correct; spaces are dropped; sign-in works | |
| W10 | Read docs\citizen_tamil_strings.md | 110 strings; 30 marked **new** (comparison, use words, the three messages) | |

Cost of this section: Google — one Street View Static photo per owner page load (≈ $0.007 list, counted under the
landing caps); Amazon Nova $0; EC2 $0.

---

## X. Phone view per role, Set up a city, field app in Tamil (D87, 27 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| X1 | Phone (or a window < 640 px): coimbatore.commissioner | Home tiles: Today · Approvals · Zones · Search a property · Notifications · Map; no desktop map, no rail | |
| X2 | Approvals → a waiting request | A bottom sheet: Approve / Decline + note; escalated work listed below | |
| X3 | Zones | One card per zone, swipe sideways; dots show which; city average last | |
| X4 | Search a property → "Ganapathy" → a result | Its timeline, big text | |
| X5 | Map | Area list, a small plan, "Not in register / Differs" chips; tap a building → bottom sheet with "View timeline" | |
| X6 | Open #/review, #/settings, #/setup on the phone | "Best on a laptop 💻" with a reason and "Back to home" | |
| X7 | Phone: north.zonal → Assign work → an order → a field officer | "Assigned to …" toast; the order leaves the list | |
| X8 | Flagged visits / Owner answers | Officer photo vs street photo with Approve / Send back; owner answers newest first (WO-N-0001 disputed) | |
| X9 | Laptop: madurai.commissioner → Admin › Set up a city | Card "Manual mode · 0 of ~100 wards mapped" + "Upload ward boundaries"; 6 steps | |
| X10 | Step 2 | OpenCity “Madurai Wards Map” 100 wards · 5 zones, overlaps ✗ (wards 14 and 33, 141 m²), "Not used"; "Continue in manual mode" | |
| X11 | Step 4: streets Therkku Masi Veethi + Mela Masi Veethi → Check coverage | Buildings ~1 % (3 of about 313); Street View ~1.86 of 1.86 km; "Free look-ups only" | |
| X12 | Step 5: a CSV `name,role,zone,department` | People read, then "N added" with user names (madurai.north.…) and no password on screen | |
| X13 | Step 6: Estimate (do not Start) | ~517 photos, ~7 min, Google ≈ $3.62 (cap warning), Amazon Nova ≈ $0.03, EC2 $0 | |
| X14 | coimbatore.commissioner → Set up a city | Opens on "New area" (steps 4–6); Ward 29 coverage ≈ 100 % buildings, ~16 of 22 km Street View | |
| X15 | Phone: north.field1 | Field app in Tamil (என் பணிகள்); "EN" switches to English and stays after reload; "தமிழ்" switches back | |
| X16 | Field: open a building job and go through the steps | Every step in Tamil; nothing cut off at 390 px | |
| X17 | Read docs\field_tamil_strings.md | 348 strings in groups, Correction column empty | |

Cost of this section: Google — coverage checks use free Street View metadata only ($0); an owner page or field job
shows Street View Static photos as before; Amazon Nova $0 (no analysis started); EC2 $0.

---

## Y. City setup for a Commissioner, the Platform admin's wizard, tiny boundary repairs (D88, 27 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| Y1 | coimbatore.commissioner → Admin › City setup | Title "Coimbatore City Municipal Corporation", the line "You manage … only. New cities are added by the platform admin.", three status tiles (Automatic · 100 of 100, 5 of 5 zones staffed, map data), two actions; nothing about manual mode | |
| Y2 | Add staff → Cancel; Analyse new streets (**changed by D89**: see Z5) | Add staff: its own short flow, Cancel returns to the status. Analyse new streets: opens the map's Analyse card on Pick | |
| Y3 | madurai.commissioner → City setup | Automatic · 100 of 100 wards, "1 tiny overlap fixed (141 m²)" | |
| Y4 | Admin › Audit (Head office) | A "Setup: boundaries used" row by madurai.commissioner, 27 Nov, with "1 tiny overlap fixed (141 m²)" | |
| Y5 | Madurai's work order or finding on Vadakku Masi Veethi | Its ward is set; Central zone | |
| Y6 | platform.admin → Add a new corporation | Steps City › Boundaries › Coverage › Staff › Cost estimate (**changed by D89**: no Start; Manual mode appears only after the city turns out to have no valid boundaries) | |
| Y7 | platform.admin → Continue setup on Coimbatore | No Manual mode step | |
| Y8 | platform.admin → Corporations (**changed by D89**) | Erode is no longer listed (removed by migration 031: OpenStreetMap has no Erode corporation boundary) | |

Cost of this section: Google $0 (Street View metadata only if a coverage check is run); Amazon Nova $0; EC2 $0.

---

## Z. One analysis flow, duplicates removed, database connections, leftovers (D89, 27 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| Z1 | coimbatore.commissioner → Map → top bar **Analyse** | A card on the right: "Analyse", steps 1 Pick · 2 Coverage · 3 Cost; "On the map" chosen; "Next: coverage" is off with the hint "Click a street on the map first." | |
| Z2 | Click Sanganur Road west of the analysed stretch (near 11.0358, 76.9548) | "Sanganur Road · 1,106 m · highlighted on the map"; orange end dots; Next turns on | |
| Z3 | Next: coverage | "Buildings on the map: X of about Y" and "Street View: a of b km" with bars; "Free look-ups only: no photo was bought." | |
| Z4 | Next: cost | Street View photos ≈ N · Time; Google / Amazon Nova / EC2 (website only) $0.00 on separate lines; Cost cap $2.00; **Start analysis** (do not press) → Esc closes the card | |
| Z5 | Admin › City setup → **Analyse new streets** | The map opens with the same card on Pick (no separate form) | |
| Z6 | In the card: **Ward numbers** → type `29` → Next → Next | Coverage "Ward 29: 2,181 of about 1,937 · 16.1 of 22.47 km"; Cost ≈ 4,479 photos, ≈ 36 min, Google ≈ $31.35, Amazon Nova ≈ $0.22, EC2 $0.00; button "Start: …" with "One street at a time" (do not press) | |
| Z7 | north.zonal → Map | The top bar has **Request analysis** (no "Analyse") | |
| Z8 | Request analysis → Ward numbers `5` → Next | Coverage refuses: "ward 5 is not in North zone." | |
| Z9 | Ward numbers `1` → Next → Next → note → **Send request** | "Sent to Head office · AR-…"; "Open Requests" / "Pick another"; no Start button anywhere | |
| Z10 | coimbatore.commissioner → Requests | The new request shows "Ward 1", "1 ward, every drivable street", North zone; buttons Approve / Decline only (no "Mark done", no "Open in Analyse") | |
| Z11 | Approve it | The row shows **Start on the map**; click it → the map card opens already on Coverage, header "Analyse · AR-…" (Esc to leave without starting) | |
| Z12 | Today card (Head office) | Line "N analysis requests waiting" equals the Requests page's "Waiting" tile; "N new buildings not in the register" equals the "Not in register" number its Show opens | |
| Z13 | Phone (390 × 844), coimbatore.commissioner home | The Notifications tile is there and the header has no bell; open Approvals → the bell is back | |
| Z14 | System (Under the hood) for Trichy | "33% of camera photos face no mapped building" — the same share as Trust's coverage list for Trichy (one source) | |
| Z15 | `http://127.0.0.1:8000/health` | `db_pool`: `{"pooler": "session", "size": 8, "wait_s": 10.0}`, `offline: false` | |
| Z16 | platform.admin → Add a new corporation → type a city → Find and add while offline (Wi-Fi off) | Within about 30 s: "Map server busy - try again …" with a **Retry** button (nothing added) | |
| Z17 | `data\boundaries\madurai\validation.json` | `"checked": "2026-11-27"`, `"ok": true`, a "repairs" check "1 tiny overlap fixed (141 m²)" | |

Cost of this section: Google — the coverage check and the cost estimate use free Street View metadata only ($0);
picking a street loads the Google map as usual; Amazon Nova $0 (nothing was started); EC2 $0. Pressing Start in Z4 or
Z6 would buy Street View photos (≈ $0.007 each) and Nova calls — the checks say not to press it.

---

## AA. "Ask GEO-CASCADIA" — the assistant; full Phase 2 check fixes (D90, 27 Nov, branch gislink)

Needs migrations 032 + 033 (already applied on the test project) and fresh Builder keys in `C:\full project\projects - Copy\aws_builder.env` (without them the built-in answers are used: rows AA19–AA20 say what to expect).

| # | Do | Expected | Result |
|---|---|---|---|
| AA1 | coimbatore.commissioner → Map (Ward 29) | A round sodium **Ask** button heads the bottom-right map controls, with a pink badge **9** (escalated work); nothing else changed on the map | |
| AA2 | Click Ask | A panel slides in from the right (400 px, the map stays usable on the left): a line "9 work orders escalated — which zone?" with **Do it** / **Not now**, "Hello, Coimbatore. …" and three suggestions: Shops not in register · Most overdue zone · Today's summary | |
| AA3 | Tap **Shops not in register** | Typing dots, then one sentence and a card: **6** "Shops not in register" · Ward 29, Coimbatore; rows with a small Street View photo for the first three, "Needs a check", the street; **Show on map**, **Open list**, **Make work orders for these**, **Why?**; under it "Cost: Nova $0.0003… · Google $0 · EC2 $0" | |
| AA4 | Tap the first row, then **Why?** | The row opens: the evidence photo with its box, "Not in the property register", Show on map / Open. Why?: the source (street-photo analysis vs the property register, sample data) and "Looked at 22 records." | |
| AA5 | **Show on map** | The map flies to the six shops (left of the panel); a sodium ring pulses three times on each, then stays; a chip "6 · Shops not in register ×" at the top; × (or Esc) clears it | |
| AA6 | Type `only on Sakthi Main Road` | **2** "Shops not in register on Sakthi Main Road" (sri abiraami jewellery, hindustan) | |
| AA7 | Type `send them to North zone` | A confirm card "Create 2 work orders → North zone office · due in 7 days", "Departments: Revenue", the two rows → North Bill Collector 1, "This can't be undone here.", **Confirm** / **Cancel**; press **Cancel** → "Cancelled — nothing was changed", Orders unchanged | |
| AA8 | Type `Most overdue zone` | "North zone has the most overdue work": North 5 · West 4 · Central 2 · South 2 · East 0 (each row opens Orders filtered); the same numbers as the **Zones** page | |
| AA9 | Type `பதிவேட்டில் இல்லாத கடைகள்` | The answer and the card are in Tamil ("கடைகள் பதிவேட்டில் இல்லை"), buttons in Tamil (வரைபடத்தில் காட்டு …) | |
| AA10 | Type `How do I create a work order?` | The panel closes; a spotlight "Step 1 of 4 · Pick what to act on" on the key numbers row; Next → the drawer's Create work order (or the panel), → a list's "Create work orders for these", → Orders in the rail; Close at any step | |
| AA11 | Orders page → Ask → `What does this page show?` | The Orders "?" help as a card ("Every work order in your city …") + "Open the full help" | |
| AA12 | north.zonal → Orders → Ask | Badge **5**; chips Overdue in my zone · Owner answers this week · Remind officers about overdue work | |
| AA13 | **Overdue in my zone** | **5** Overdue work orders · North zone: WO-N-0006 (8th Street, Ganapathy, 11 days late), WO-N-0004, WO-N-0011, WO-N-0008, WO-N-0012; **Open list** → Orders with "From Ask: Overdue work orders" and the Overdue tile on | |
| AA14 | Ask `Remind officers about the overdue work orders in my zone` | Confirm card "Send a reminder to 2 people about 5 overdue work orders" (North Bill Collector 1, North Electrical 1) — Cancel unless you want the two officers to get "Reminder: overdue" | |
| AA15 | Open WO-N-0012 → Ask `assign this to Ravi` | "No field officer called 'Ravi' in North zone · Revenue. You can assign: North Bill Collector 1." — nothing else | |
| AA16 | coimbatore.commissioner → open any work order → Ask `assign this to North Bill Collector 1` | "Head office sends a work order to a zone; the zonal office assigns its field staff." | |
| AA17 | north.field1 on the phone (390 × 844) | My jobs: an **Ask** tile under Today ("1 job late — open the next one?" badge); the title "என் பணிகள்" is whole | |
| AA18 | Tap Ask → **அடுத்த வேலை** (Next job) | Bottom sheet; "அடுத்து: …" and a card with the street, the due chip, **வழிகாட்டு** (opens Google Maps directions) and **பார்வைப் படிகளைத் திற** (opens the job's steps); cost line "$0 (built-in answer)" | |
| AA19 | Type `How do I submit?` | A 3-step walkthrough on the real screen: the jobs list → the job opens ("Six short steps …") → Send | |
| AA20 | Without valid Builder keys (or the API started with `COPILOT_MODEL_OFF=1`): coimbatore.commissioner → Ask → Shops not in register | The same card, plus the line "The AI helper is resting right now, so I used the built-in answers …"; `what is the weather` → "I can't answer that yet." + the chips | |
| AA21 | Ask button → the sliders icon | "Speak your question (microphone)" and "Read answers aloud", both off; switch the mic on → a mic button and EN / தமி beside the input (Chrome / Edge); Firefox: "This browser can't listen to speech." | |
| AA22 | Ask → the clock icon (Earlier chats) | This user's chats of the last 30 days (newest first); **+** starts a new chat | |
| AA23 | Admin › Audit after a confirmed assignment through Ask | The row reads "… assigned to … — via copilot, confirmed by north.zonal" | |
| AA24 | Phone (390 × 844), coimbatore.commissioner home | An "Ask GEO-CASCADIA" tile under Today with the badge; the header says "Coimbatore" (not a cut corporation name) | |
| AA25 | Full-check fixes at 1366 × 768: Map top bar | The account chip's chevron is inside the window; the "?" is a full round button | |
| AA26 | Bell → the list | Titles wrap ("Escalated to Head office · 8 days late"), nothing cut | |
| AA27 | Review | The four filters one per row ("Waiting for review" whole); Assign to shows "North Bill Collector 1" (no cut title) | |
| AA28 | Admin › Trust → the position card's Uncertainty | "… 2-camera results and others: not estimated" (no "null") | |
| AA29 | Phone → Map → Not in register → tap MACAOECATMA | The sheet says "Not in the property register" (not "building has no record") | |

Cost of this section: Amazon Nova ≈ $0.0003 per question typed or tapped (Nova Lite, about 4,750 tokens in and 126 out),
≈ $0.01 for the whole section; built-in answers (walkthroughs, page help, the field officer's next job / steps, the
fallback) $0. Google: the assistant calls nothing itself; the answer thumbnails are the evidence drawer's own Street
View requests (three at most per answer, ≈ $0.007 list each; none in a demo session). EC2 $0.

---

## AB. The assistant reworked: short answers, data for every number, the list kept (D91, 28 Nov, branch gislink)

Laptop 1366 × 768, signed in as `coimbatore.commissioner` on the map (Ward 29), unless the row says otherwise.

| # | Do | Expected | Result |
|---|---|---|---|
| AB1 | Press **Ask** | One line "Hello, Commissioner. What would you like to check?"; the attention item as one slim strip (Do it / ×); small chips in one row above the input; no voice switch in the header | |
| AB2 | Sign in as `north.zonal`, press Ask | "Hello, Zonal Officer. …" (never "Hello, North" / a city name) | |
| AB3 | Type "How many buildings did we check in Ward 29" | "We checked 373 buildings …" (or "373 buildings checked in Ward 29, Coimbatore.") + "About 770 buildings are visible from these streets (Overture estimate)."; never the page help | |
| AB4 | Type "How many possible dark stretches" | 11, a collapsed row "11 dark stretches ▸" | |
| AB5 | Type "Shops not in register" | One sentence with 6; a row "6 shops ▸"; no photo yet; small Show on map / Open list; no cost line. *(D92: no "Make work orders for these" / "Only on …" buttons any more, see AC4)* | |
| AB6 | Tap "6 shops ▸", then tap it again | The six rows open (thumbnails for the first three), then close | |
| AB7 | Type "how about eating chicken" | "I can only help with this app's work: buildings, streetlights and work orders. Try: “Shops not in register”" *(D92: the suggestion is in the sentence, no chips)* | |
| AB8 | Type "only on Sakthi Main Road" | 2 shops on Sakthi Main Road (the list was kept) | |
| AB9 | Type "send them to North zone" | Confirm card "Create 2 work orders · Revenue · due in 7 days": "All go to the North zone office (you chose it)", "2 go straight to the field officer who covers that ward (the ward rule)", "Only the zonal office assigns or changes the field officer", rows "Sakthi Main Road → North Bill Collector 1", "Work orders aren't deleted: if one was a mistake, close it from Orders." Press **Cancel** | |
| AB10 | New chat → "Shops not in register" → "make work orders for these" | Confirm card: "Each goes to the zone office of its own ward: North 6" (no "Ward 29 zone", no "Which zone?"). Cancel | |
| AB11 | Open a building from the answer (row → Open), press Ask again | Chip "Why this colour?" is there (and not there when nothing is selected) | |
| AB12 | Tap "Why this colour?" on a grey / pink / light-blue building | "Grey — it matches the register …" / "Pink — it is not in the property register …" / "Light blue — … differs …", the same colour as the map key; the photo only after "Show photo" | |
| AB13 | Tap the speaker icon beside an answer, then again | It reads that answer aloud, then stops (no icon in a browser without speech) | |
| AB14 | Tap the mic inside the input, say "overdue work orders" | *(D92: the words go into the box and are NOT sent; see AC9–AC11)* Press Enter: the answer says 14 overdue (Orders page: 14) | |
| AB15 | Tap the history icon | "Chat history" *(D92 name; was "Earlier chats")* slides over the chat with a Back arrow; Back (or Esc) returns to the same conversation | |
| AB16 | Type "Today's summary" | "Since your last visit: 14 work orders overdue · 12 escalated." (the Today card's own numbers) | |
| AB17 | As `north.zonal`: "approve requests" | "Only Head office can approve or decline analysis requests. Want to see which of yours are waiting?" *(D92: no button under it)* | |
| AB18 | As `north.zonal`: "Shops not in register" → "send them to South zone" | "You can only create work orders in North zone. Head office sends work to other zones." (no confirm card) | |
| AB19 | As `coimbatore.commissioner`: "Assign WO-N-0010 to Ravi" | "Only the zonal office assigns a field officer. Head office sends the work order to a zone." | |
| AB20 | Phone 390 × 844 as `north.field1`: Ask tile → "show me the zone scorecard" | "The zone scorecard is for the zonal and Head offices. I can help with your jobs." *(D92: no "Next job" chip under it)* | |
| AB21 | Same phone: "how many jobs do I have" | "You have 3 jobs to visit, 1 late. Next: …" | |
| AB22 | Tamil: "பதிவேட்டில் இல்லாத கடைகள்" | A Tamil sentence with 6 | |
| AB23 | `backend\.venv\Scripts\python tools\copilot_qbank.py` (API on :8000) | "after: 54/54 passed" (or the failing rows listed); then tidy its chats like migration 034 | |

Cost of this section: Amazon Nova ≈ $0.0003 per question that reaches the model (Nova Lite; walkthroughs, page help,
"why this colour", narrowing, "send them …", refusals and small talk now use no model, $0), ≈ $0.01 for the section;
one question-bank run ≈ 31 model questions ≈ $0.01. Google: the assistant calls nothing itself; thumbnails appear only
when a list is opened (three at most, the evidence drawer's own Street View requests, ≈ $0.007 list each). EC2 $0.

---

## AC. The assistant fixed: Open list, voice, read aloud, how-to, chips, delete chats, Tanglish (D92, 28 Nov, branch gislink)

Laptop 1366 × 768, signed in as `coimbatore.commissioner` on the map (Ward 29), unless the row says otherwise.

| # | Do | Expected | Result |
|---|---|---|---|
| AC1 | Ask "Shops not in register", press **Open list** | The Ask panel closes; the map's right panel says "FROM ASK · Shops not in the register", **6 buildings** (not the 22 not in the register); the 6 are highlighted on the map | |
| AC2 | Ask "How many buildings did we check in Ward 29", tap "373 buildings ▸" | The first **10** rows open, then "Show all 373 ↗"; tap it: the map list "373 buildings checked" (the key number's own list) | |
| AC3 | Ask "How many work orders are overdue?", press **Open list** | Work orders opens with "From Ask: Overdue work orders" and 14 rows (Overdue tile 14) | |
| AC4 | After any answer look under it and above the input | No suggestion chips; only the answer's own buttons (Show on map, Open list, Why?, Confirm / Cancel, Undo …). Chips are on the empty start screen only (New chat shows them again) | |
| AC5 | Ask "Which zone has the most overdue work?", open "5 zones ▸", press **Open**; ask "Today's summary", open "Details ▸", tap "14 work orders overdue …" | Zones opens; then Work orders "From Ask: …" with the overdue list | |
| AC6 | Phone 390 × 844: Ask tile → "Shops not in register" → **Open list** | The phone's Map list: "From Ask: Shops not in the register · 6", a mini map with the 6 dots, the 6 shops; "Show all" goes back to the normal list | |
| AC7 | Phone: "Possible dark stretches" → **Open list** | 11 stretches, longest first (600 m Sathy Main Road) | |
| AC8 | Hover each icon in the Ask header and input | + "New chat" · clock "Chat history" · gear "Settings" · × "Close" · mic "Speak" · speaker "Read aloud" · EN "Language: English" | |
| AC9 | Tap the mic, say "shops not in register", wait 3 s silent, say "on Sakthi Main Road" | "Listening… tap the mic when you finish" + seconds left stay on through the pause; the words appear in the box | |
| AC10 | Tap the mic again | Listening stops; the text stays in the box, editable; nothing is sent until Enter / Send | |
| AC11 | Tap the mic and say nothing | It stops by itself after 60 s; nothing is sent | |
| AC12 | Ask "Shops not in register", tap the speaker | It reads the sentence **and** "6 shops" and the first three shops (name, street); tap again = stops | |
| AC13 | Ask "What does this page show?", tap its speaker | It reads the page help text (what the page shows and what you can do) | |
| AC14 | Ask "How to see the building names" | "Tap a building on the map: its panel shows the shop name read from the sign, on the “Sign” line." + 4 short steps; never "Here's what this page shows" | |
| AC15 | Ask "How do I see the overdue work orders?", "How can I download a report?", "How do I see the history of a building?" (as `north.zonal`) | Work orders → "Overdue"; "What stands out" → "Report"; "View timeline" — one specific answer each | |
| AC16 | Ask "How do I fly to the moon?" | "I'm not sure about that. Try: “How do I see the building names?”" (one suggestion, no help dump) | |
| AC17 | Press **EN** beside the mic | It becomes **தமிழ்**: title, greeting, chips, placeholder, tooltips all in Tamil; Settings shows தமிழ் chosen | |
| AC18 | In Tamil mode type "Ward 29 la evlo kadai register la illa?" | A Tamil sentence with **6** (no English, no Tanglish) | |
| AC19 | In English mode type "overdue evlo irukku" | "14 overdue work orders in …" (English) | |
| AC20 | Phone `north.field1`: "adutha velai enna" | The next job (Tamil or English, whichever the panel is set to) | |
| AC21 | Tamil mode on a laptop with no Tamil voice: tap a speaker | "இந்தச் சாதனத்தில் தமிழ்க் குரல் இல்லை" (Tamil voice not available on this device) under the answer; Settings says the same | |
| AC22 | As `north.zonal`: Chat history → trash on one chat → **Delete** | That chat disappears ("Delete this chat?" Delete / Keep first) | |
| AC23 | Chat history → **Delete all chats** → **Delete** | "Delete all your chats? This can't be undone." then the list is empty | |
| AC24 | As `coimbatore.commissioner`: Admin → Audit, filter action "Ask: chat history deleted" | Rows by north.zonal with only a count (chats 1 / 7), no message text | |
| AC25 | `backend\.venv\Scripts\python tools\copilot_qbank.py --label builtin` with `COPILOT_MODEL_OFF=1` (or expired keys); again with fresh Builder keys | "builtin: 78/78 passed" (28 Nov); the Nova run waits for fresh keys; tidy like migration 035 | |
| AC26 | `cd web` · `npx tsx scripts/copilot-d92.ts` | "all checks passed" (laptop, voice, tamil, history, phone) | |

Cost of this section: Amazon Nova ≈ $0.0003 per question that reaches the model (how-to, Tanglish read by the patterns,
walkthroughs, page help and refusals use no model, $0); ≈ $0.005 for the section with working keys, $0 while the keys are
expired (built-in answers). Google: only the list thumbnails when a list is opened (three at most, ≈ $0.007 a list);
voice (listening and reading) is the browser's own, $0. EC2 $0.

---

## AD. Manual-check fixes: idle database, Add user, OGC links, map label, duplicate city, OpenStreetMap wait, question bank with Nova (D93, 28 Nov, branch gislink)

Laptop 1366 × 768, signed in as `coimbatore.commissioner`, unless the row says otherwise.

| # | Do | Expected | Result |
|---|---|---|---|
| AD1 | Start with `start_phase2.ps1`, sign in, then leave the app untouched for **10 minutes**; open Map, then Orders | Both load on the first try: no "The database didn’t answer", no offline note | |
| AD2 | After another 10 quiet minutes open `https://localhost:5173/api/ogc/collections/buildings/items?limit=1&key=<your key>` | JSON with 1 feature on the first try | |
| AD3 | Settings → **Add a user**, look at the form before touching it | Role "Choose a role…", Zone "Choose a zone…", Department "Choose a role first", Title "Choose a role first"; **Add user** greyed; "Still needed: full name, user name, password, role." | |
| AD4 | Full name "North Bill Collector 3", user name `north.field9`, a strong password, Role Field | The note now says "Still needed: zone, department."; Title asks for a department first | |
| AD5 | Pick Zone North, Department Revenue, Title Bill Collector, press **Add user** (without re-picking anything) | Next to the button: "User added: North Bill Collector 3 (north.field9). Give them the password yourself…"; the form is empty again; the user is in the list above | |
| AD6 | Add `north.field9` again (Role Zonal office, Zone North, a title) | Next to the button, in red: "That user name is taken." Nothing is added | |
| AD7 | As `platform.admin`: Continue setup on a corporation → **Staff** step | Each row: Full name, "Choose a role…", "Choose a zone…", department "—"; "Add 0 people" greyed with "Still needed: full name, role." | |
| AD8 | Fill a name, Role Field | "Still needed: zone, department." The row is added only when both are chosen | |
| AD9 | Settings → Connect GIS software → create a key, open the QGIS address in the browser; follow the "data" link, then `buildings` → "items" | Every page is JSON and every link starts `https://localhost:5173/api/ogc/…` (never `/ogc/…` without `/api`) | |
| AD10 | In QGIS: Layer → Add WFS / OGC API – Features, URL = the QGIS address | The 8 collections are listed; `buildings` loads | |
| AD11 | Open `https://localhost:5173/api/ogc/collections` in a private window (no key, not signed in) | "Use a GIS access key (in the app: Settings → Connect GIS software) or sign in." | |
| AD12 | As `north.zonal`: Admin → Settings | The "Connect GIS software" card is there (zonal offices may hold keys) | |
| AD13 | Map, zoom out to the whole of Coimbatore (zoom about 11.7), then zoom in and out | "OUTSIDE COIMBATORE CORPORATION ↑ / ↓" never sits on the key numbers (e.g. "no streetlight seen in 60 m" under Possible dark stretches): at the top edge when clear, else at the bottom edge, else hidden | |
| AD14 | Phone turned sideways (landscape) on the Map | The label sits clear of the numbers and buttons (phone upright shows the Map as a list, no label) | |
| AD15 | As `platform.admin` → **Add a new corporation** | "Not on the platform yet:" does **not** list Tiruchirappalli, Coimbatore, Madurai, Salem, Tiruppur or Hosur | |
| AD16 | Type "Trichy" → **Find and add** | "Tiruchirappalli City Municipal Corporation is already on the platform. Open it from the list instead of adding it again." Nothing added | |
| AD17 | Type a new city from the list (e.g. Karur) → **Find and add** | "Looking it up (up to two minutes)…", then the checklist (Hosur on 28 Nov: added in 96 s, Outline "Not found" — OSM has only the Hosur taluk —, 4 Gazette zones). If every OpenStreetMap server is down: "Map server busy - try again. None of the public OpenStreetMap servers answered within 90 seconds; nothing was added." + Retry | |
| AD18 | `backend\.venv\Scripts\python tools\copilot_qbank.py --label nova` (API on :8000, fresh Builder keys) | "nova: 75/78 (H06, H24, Z09 answer "Nothing to create: all 6 already have an open work order" while the 28 Nov orders are open) passed" | |
| AD19 | `cd web` · `npx tsx scripts/d93-checks.ts` (then `… d93-checks.ts idle` after 10 quiet minutes) | "all checks passed" | |

Cost of this section: Amazon Nova ≈ $0.0003 per question that reaches the model, ≈ $0.02 for the 78-question bank (AD18);
Google: the Map's own loads only (Dynamic Maps, a few loads ≈ $0.03), no Street View; OpenStreetMap servers are free;
EC2 $0.

---

## AE. The phone fixed: welcome, Back, Best on a laptop, sign-in in Tamil, Ask, keyboard, zonal search, sample data, Practice visit (D94, 28 Nov, branch gislink)

On the **real Android phone**, installed app, at `https://10.171.166.146:5173` (same Wi-Fi as the laptop), after
`start_phase2.ps1`. Users as the row says. The phone welcome is still "not done" for coimbatore.commissioner, north.zonal
and north.field1: do AE1–AE3 first, on the first sign-in.

| # | Do | Expected | Result |
|---|---|---|---|
| AE1 | Sign in as `north.zonal`, wait 3 s | Welcome · 1 of 3 "Your zone today" over the tiles → Next: 2 of 3 "Assign work" on the Assign work tile → Next: 3 of 3 "Ask, any time", the card at the top, the round Ask button lit; the text fits the screen; Got it | |
| AE2 | Sign out, sign in again as `north.zonal` | No welcome (done on the phone); on the laptop the laptop welcome is not affected | |
| AE3 | Sign in as `coimbatore.commissioner`, then `north.field1` | Commissioner: "Your city today" → "Approvals and zones" (both tiles lit) → "Ask, any time". Field: "Today's jobs" → "Open a job and visit" → "?" (in Tamil when the app is in Tamil) | |
| AE4 | `north.zonal`: Assign work → tap Kattabomman Street Extention (WO-N-0111) → the "Assign to" sheet opens → press the phone's **Back** | The sheet closes, the list stays; Back again → Home; Back on Home → the app closes (only here) | |
| AE5 | Today → Back; Map → "Differs" chip → Back → Back (D98: no Menu any more) | Today → Home; Differs → back on "Not in register" → Home | |
| AE6 | Swipe back from the left edge instead of the Back button on any screen | Same as Back: one screen back, never out of the app except on Home | |
| AE7 | `north.field1`: open a job → I'm here → This is the building → Next → Back, Back, Back | Floors → "Is this the building?" → "Look for this building" → My jobs; the camera, when open, closes first | |
| AE8 | Open a notification of a work order from the bell, then Back | The order → Home (not out of the app) | |
| AE9 | ~~`coimbatore.commissioner`: ≡ Menu~~ **Replaced by D98 (no Menu, no laptop cards): see AH1.** | "On this phone" (Home, Today, Approvals, Zones, Search a property, Notifications, Map), "Switch to Daylight", then **Best on a laptop** cards: Review queue, Analyse a street, City setup, Settings, Reports, GIS link, Audit log, Trust, System, Jobs — each with one line | |
| AE10 | ~~`north.zonal`: ≡ Menu~~ **Replaced by D98 (no Menu, no laptop cards): see AH1.** | Laptop cards: Review queue, Request analysis, Settings, Reports, Audit log | |
| AE11 | ~~Open `https://10.171.166.146:5173/#/review` on the phone (signed in)~~ **Replaced by D98 (no Menu, no laptop cards): see AH2.** | The "Review queue · Best on a laptop" card, one line why, **Back** (to Home) | |
| AE12 | Sign out; on the sign-in page tap **தமிழ்** (inside the form) | Title "உள்நுழைக", labels பயனர் பெயர் / கடவுச்சொல், button உள்நுழைக | |
| AE13 | Close the app completely, open it again | The sign-in page is still in Tamil; a wrong password says "பயனர் பெயரும் கடவுச்சொல்லும் பொருந்தவில்லை." | |
| AE14 | As `north.field1` switch the field app to English, sign out | The sign-in page is in English (the last choice on this phone) | |
| AE15 | Home of Commissioner, `north.zonal`, `north.field1` | Ask is the round orange button bottom right (no Ask tile); scrolled to the end, the last tile / line is above it; it is not on a field job's step screens (their bottom bar is free) | |
| AE16 | Ask → tap the input box (keyboard opens) → type a question | "Ask GEO-CASCADIA" header stays at the top; only the chat shrinks; the input sits just above the keyboard | |
| AE17 | `north.zonal`: Search a property → "Sakthi" | 11 found · "North zone only"; tap one → its timeline | |
| AE18 | Search "Sanganur" | 0 found (Sanganur Road is a Central area); as `central.zonal` on a laptop, "Sanganur Road" shows only Central buildings (30 results) | |
| AE19 | `north.zonal`: Assign work | 3 sample orders waiting: WO-N-0111, WO-N-0112 (Revenue), WO-N-0113 (Electrical, possible dark stretch), "Sample data - made to test the phone screens" on each | |
| AE20 | Flagged visits | WO-N-0114, 8th Street, Ganapathy, "Doesn't match", North Bill Collector 1, 28 Nov 20:02 (a labelled test photo vs the street photo) | |
| AE21 | Owner answers | WO-N-0001 Something is wrong (floors, "It has 3 floors, the top one is new.", photo) and WO-N-0032 Confirmed | |
| AE22 | `coimbatore.commissioner`: Approvals | AR-0015 Shivamayam Street, North zone · Ward 10, "Sample data - made to test the phone screens (Approvals)."; Escalated work: 12 (North, West, Central, South) | |
| AE23 | `north.field1`: My jobs | 3 jobs to visit (WO-N-0006, WO-N-0010, WO-N-0032) | |
| AE24 | Laptop, `coimbatore.commissioner`, Ask: "Ward 29 shops not in register" → "only Sakthi Main Road" → "send them to North zone" | 6 → 2 → confirm card "Create 2 work orders · Revenue · due in 7 days", "All go to the North zone office (you chose it)"; press **Cancel** (a created order has no Undo: it would be closed from Orders) | |
| AE25 | Orders, search WO-N-0105 … WO-N-0110 | All six "No issue found", note "Made by mistake through the assistant on 28 Nov 2026 (demo clean-up) …" | |
| AE26 | `north.zonal` on the phone: Practice visit → choose North Bill Collector 1 → **Make a practice visit here** | "PR-N-000x is on North Bill Collector 1's phone, at the top of My jobs, labelled Practice." | |
| AE27 | `north.field1` (standing where AE26 was made): My jobs | A "Practice visit" card with PRACTICE at the top; not counted in "N jobs to visit" or Today | |
| AE28 | Open it: Navigate, Look (nearest Street View), I'm here, This is the building, floors, use, live camera, Send — once 100 m away, once within 50 m | 100 m: Send stays off ("You're 100 m away"); within 50 m: Sent ✓ "Practice saved. Nothing goes to your zonal office."; then a message "Practice: photo checked: …" | |
| AE29 | `north.field1`: My jobs → **Practice a visit here** (anywhere, e.g. at the venue) | A new practice opens at once at this spot; the previous open practice is closed | |
| AE30 | `north.zonal`: Orders, Flagged visits, Today; Zones | No practice visit anywhere; numbers unchanged by it | |
| AE31 | `north.field1` at the venue: open a REAL job (e.g. WO-N-0006) and try to send | Send stays off: "You're … km away" (the rule is not relaxed for real orders) | |
| AE32 | Laptop: Admin → Audit → **Check integrity** | Intact (10,445 rows on 28 Nov 20:xx, more after these checks) | |

Cost of this section: Google Street View — a practice Look photo 1 Static image (browser key) and its photo check up to 3
(server key), ≈ $0.007 each, so ≈ $0.03 per practice visit; the sample visit's check 1–3 images; the phone has no Google
map (Dynamic Maps $0). Amazon Nova ≈ $0.0003–0.0004 per assistant question that reaches the model (AE16, AE24 ≈ $0.002).
EC2 $0.

---

## AF. The copilot's AWS keys: start line, AI dot, notice, built-in line (D95, 28 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| AF1 | Run `start_phase2.ps1` with the current (expired) keys | A red line "AWS keys EXPIRED / invalid: copilot will use built-in answers. Put fresh keys in aws_builder.env and restart." and the app starts | |
| AF2 | Laptop, `coimbatore.commissioner`, map | Red "AI" dot in the top bar; one notice "Copilot AI is offline: AWS keys expired at HH:MM. Copilot is using built-in answers."; × closes it and it stays closed | |
| AF3 | Hover the dot | "Copilot AI · AI offline: built-in answers", "AWS refused the keys (ExpiredToken).", "Checked HH:MM · every 10 min", **Recheck now** | |
| AF4 | Ask "overdue work orders" (any role, also `north.field1`) | The answer, then a grey line "Built-in answer (AI offline)" (Tamil panel: "உள்ளமைந்த பதில் (AI இணைப்பில் இல்லை)") | |
| AF5 | `north.zonal`, `north.field1`, an owner link | No AI dot, no notice | |
| AF6 | Paste fresh Builder keys into `aws_builder.env` (no restart), wait ≤ 1 min or press Recheck now | The dot turns green: "Nova working · The AWS keys work"; the next answer has no grey line | |
| AF7 | Run `start_phase2.ps1` again | Green "AWS keys OK (expiry time not in the file)" | |
| AF8 | Phone, `coimbatore.commissioner` / `platform.admin` | The dot in the header (phone) / the Platform page's top bar | |

Cost of this section: AWS STS GetCallerIdentity is free; Amazon Nova ≈ $0.0003 per question that reaches the model once
the keys work (AF6); Google $0; EC2 $0.

---

## AG. The laptop top bar and "How this box works" (D96, 28 Nov, branch gislink)

Laptop 1366 × 768, browser zoom 100 %.

| # | Do | Expected | Result |
|---|---|---|---|
| AG1 | `coimbatore.commissioner`, Map | Top bar: Ward 29, Coimbatore · search box (no "Ctrl K") · ? · Analyse · Analysis off · 3D · layers · AI · ? · bell · "Coimbatore Commissioner" in full; no "All wards"; nothing cut or overlapping | |
| AG2 | Press Ctrl K | The command palette opens | |
| AG3 | Click the "?" in the search box | "How this box works": 3 lines, 5 examples, "See all rules"; fits on the screen without scrolling | |
| AG4 | Click "Dark stretches" | The box says "Dark stretches"; 11 possible dark stretches on the map and in the panel | |
| AG5 | "?" → See all rules | Always English (no EN / தமிழ் switch, no Tamil meanings — D97); the rules open and scroll inside; the panel stays on the screen | |
| AG6 | What stands out → By zone and ward → Ward 29 | A "Ward 29 ×" chip in the top bar; the map and numbers show Ward 29 only; × shows all wards again; with the panel open nothing hides under it | |
| AG7 | `north.zonal` and `platform.admin` | The whole bar fits; the names in full ("North Zone AC", "Platform admin"); no AI dot for the zonal office | |

Cost of this section: $0 (rule-based questions, no Google photos, no Nova).

---

## AH. Phone round 2 and the owner link (D98, 28 Nov, branch gislink)

On the **real Android phone** (installed app, `https://10.171.166.146:5173`) unless the row says laptop (1366 × 768).

| # | Do | Expected | Result |
|---|---|---|---|
| AH1 | `north.zonal` on the phone: Home | No ≡ Menu, no "Best on a laptop" line; the Sun / Moon button is in the top bar and switches Daylight / Night | |
| AH2 | Open `https://10.171.166.146:5173/#/review` on the phone (signed in) | The phone goes to Home (no "Best on a laptop" card) | |
| AH3 | `north.field1` bell (field app) and `north.zonal` Notifications tile | Counts only messages about open work (on 28 Nov: field 11, not 19; zonal 9). "Mark all read" still clears them | |
| AH4 | Laptop as `north.zonal`, phone as `north.field1`, both open; on the laptop assign a North job to North Bill Collector 1 | Within about 15 s the phone's bell number goes up, without closing the app | |
| AH5 | Make a Practice visit and send it; open the bell | "Practice: photo checked …" with no "Due tomorrow" chip; the practice card in My jobs shows no due date | |
| AH6 | `north.zonal`: Flagged visits → WO-N-0114 (8th Street, Ganapathy) → Approve (or Send back with a note) | `north.field1` gets "Visit approved by your zonal office" (or "Please visit again" with your note as the reason) | |
| AH7 | `north.field1`, field app in தமிழ் | Job cards: the street in Tamil, large, English small below (e.g. 8வது தெரு, கணபதி / 8th Street, Ganapathy; Thadagam Road → தடாகம் சாலை) | |
| AH8 | Open a building job, answer "This is the building", floors, use, then Back to My jobs; open it again | It opens at the photo step; floors and use are still as given; only the photo is needed | |
| AH9 | Same, but send from too far so the visit is refused; open the job again | The answers are still there; take the photo again and send | |
| AH10 | Field app in தமிழ்: the line above "jobs to visit", the account menu; a job "Building not in the property register (house, 2 floors seen)" | "வடக்கு வரி வசூலர் 1 · வருவாய்"; role, title, zone, department, corporation in Tamil; "(வீடு, 2 தளங்கள் காணப்பட்டன)" | |
| AH11 | `north.zonal` phone: Ask in தமிழ் for the zone's work orders | The order lines' finding details in Tamil; the assigned officer as "வடக்கு வரி வசூலர் 1" | |
| AH12 | Laptop, `north.zonal`: left rail → Owners | "Owner answers": confirmed and disputed answers (e.g. WO-N-0111 confirmed, WO-N-0114 disputed); each opens its work order | |
| AH13 | Send an owner link, answer "Yes, correct" on the owner page | The zonal office's bell: "Owner confirmed the details" (green tick) | |
| AH14 | Laptop: a building order → Ask the owner → Open in WhatsApp → send to your own phone | In WhatsApp the whole link `https://10.171.166.146:5173/o/…` is one link, on its own line; tapping it opens the owner page | |
| AH15 | Open that owner link, switch to தமிழ் | "வடக்கு மண்டலம் · கோயம்புத்தூர் மாநகராட்சி" (no English zone / corporation) | |

Cost of this section: about 2 Street View Static photos on the owner page and the job's Look step (≈ $0.014 list), no
Nova (the Ask answer is built-in while the AWS keys are expired), OpenStreetMap Tamil names free (once per city).

---

## AI. Same-name Tamil streets, owner confirmation saves the visit, the job screen in Tamil (D99, 29 Nov, branch gislink)

On the **real Android phone** (`https://10.171.166.146:5173`) unless the row says laptop.

| # | Do | Expected | Result |
|---|---|---|---|
| AI1 | `north.field1`, field app in தமிழ்: My jobs | "Sathy Main Road" shows as சத்தி பிரதான சாலை (English below), not டாக்டர் நஞ்சப்பா சாலை; the other streets as before | |
| AI2 | Laptop, `coimbatore.commissioner`: Settings › When an owner confirms → "Skip the field visit" | Saved | |
| AI3 | Laptop, `north.zonal`: a North building order assigned to North Bill Collector 1 → Ask the owner; on the owner page answer "Yes, correct" | The order is Visited; on the phone the job is no longer in "jobs to visit"; the bell: "வருகை தேவையில்லை: உரிமையாளர் உறுதிசெய்தார்" | |
| AI4 | Laptop, `north.zonal`: that order → Assign to North Bill Collector 1 | Back to Assigned; the phone gets "Assigned to you" and the job is in the route again | |
| AI5 | Settings › back to "Keep the visit, lower priority"; confirm another order as owner | The job stays on the route (as before), priority one step lower | |
| AI6 | Field app in தமிழ்: open a job, go through Look, floors, use, photo; then close and reopen the app | Everything in Tamil (only the shop-sign text, the small English street name and "Imagery © Google" stay as they are); the button keeps showing "EN" | |

Cost of this section: about 3 Street View Static photos (≈ $0.02 list); no Nova.

---

## AJ. Questions in Tamil, assigning the same person, the assign dropdown, timeline words (D100, 29 Nov, branch gislink)

| # | Do | Expected | Result |
|---|---|---|---|
| AJ1 | Phone, `north.field1`, field app in தமிழ்: scroll to "Questions from your zonal office" | Each row: the line with the street in Tamil (e.g. 8வது தெரு, கணபதி இல் கட்டடம்), the English street small below | |
| AJ2 | Phone, `north.zonal`: WO-N-0113 → Assign a field officer | The sheet says "Now with North Electrical 1"; his row says "Assigned now"; tapping it: "Already assigned to North Electrical 1." | |
| AJ3 | Laptop, `north.zonal`: WO-N-0113 → Next step | The dropdown shows "North Electrical 1 · Junior Engineer (Electrical)" (no "·" alone); open it: "Choose a field officer…", "Not assigned", the officer | |
| AJ4 | Laptop: an order with nobody yet → Next step | The dropdown shows "Choose a field officer…"; choosing a person assigns him (timeline "Assigned") | |
| AJ5 | Laptop: WO-N-0011 → Timeline | "Ward confirmed · … Coimbatore Commissioner" — no "ward_confirmed" | |

Cost of this section: $0 (no Street View photo needed, no Nova).

---

## H. Not visible in the app (check the docs only)

| # | Do | Expected | Result |
|---|---|---|---|
| H1 | Open `docs\explainer\08_updates_3.md` (branch polish1) | Entries D68, D69, D70, D71, **D72** (D67 is mentioned as being on branch sign-link-v2); `07_updates_2.md` unchanged | |
| H2 | Run `git show sign-link-v2:docs/explainer/08_updates_3.md` and read the D67 entry | "S1 not applied; S0 kept"; S0 accuracy **23 of 31 (74%, Ward 29 test), 14 of 19 (74%, Trichy)**; savitha link correct, the Best-photo box choice is the separate issue | |
| H3 | `docs\DECISIONS.md`, last entries | D70: audit log (append-only, hash chain), what is logged, the Audit page, test activity hidden by default, + the "log records its own change" line; **D71**: work orders, departments, statuses, notice list, removed-feature words | |
| H4 | `docs\explainer\08_updates_3.md`, D70 entry end and D71 entry | "The log records its own change" (row #797, 88 rows, 08:08:00–08:09:17, trigger paused for one statement); D71 with the demo table, the notice-list example and the limits | |
| H5 | `docs\DECISIONS.md` last entry and `docs\explainer\08_updates_3.md` D72 | D72: own city / zone, Head office → zone → Field, departments, the 4-step Field visit, account menu, readability, the rename; the earlier entries say `coimbatore.commissioner` (with "then `commissioner`" where they describe old rows) | |
| H6 | `docs\DECISIONS.md` last entry and `docs\explainer\08_updates_3.md` D73; `docs\studies\ward_boundaries_check.md` | D73: the sources per city with the checks, the Gazette lists, placement and routing rules, Salem's result, the gaps rule changed after the Trichy result (said so), the limits | |

---

## Summary to send back

- Total checks: ___ OK · ___ PROBLEM
- Problems (copy the rows):
