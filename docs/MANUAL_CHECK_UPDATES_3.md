# Manual check — updates after the 11 Oct review (test copy)

Covers everything logged in `docs/explainer/08_updates_3.md` on branch **workorders**, plus D67 (docs only, branch
`sign-link-v2`):
- **D67** — sign-link study (no app change, docs only; its entry is on branch `sign-link-v2`)
- **D68** — Overture coverage score + "fresh run" fix (Overture Places matching later removed)
- **D69** — sign-in and roles: Head office / Zonal office / Field
- **D70** — audit log, "Show test activity", top-bar fix (+ the log's own "audit rows marked as test" row, added with D71)
- **D71** — work orders, field visits, the Revenue notice list, the "Open work orders" map layer; removed-feature words

Fill the **Result** column: `OK`, or `PROBLEM: <what you saw>`. Paste the filled file back.

---

## 0. Before you start

1. In `C:\projects - Copy\geo-cascadia-app`, check the branch:
   `git branch --show-current` → must say **workorders**. It contains D68 + D69 (roles) + D70 (audit) + D71 (work orders).
   If an API or `npm run dev` from an earlier session is still running, stop it first (Ctrl+C in its terminal), so the
   app runs the new code: D71 needs the database migration 016 (already applied on the test project) and the new API.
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
5. Demo users (user name → name shown in the app): `commissioner` → CCMC Commissioner (demo), Head office ·
   `north.zonal` → North Zone AC (demo), Zonal office, North · `south.zonal` → South Zone AC (demo), Zonal office, South ·
   `north.field1` → North Bill Collector 1 (demo), Field, North · `trichy.commissioner` → Tiruchirappalli Commissioner
   (demo) · `tiruppur.commissioner` → Tiruppur Commissioner (demo).

**Cost while checking** (each kept separately):
- **Google Street View:** each evidence photo you open = 1 Street View Static image (≈ $0.007 list price); each
  **Live 360°** = 1 dynamic Street View panorama (≈ $0.014 list). Each page load with the map = 1 Maps JavaScript map
  load (≈ $0.007 list; Google bills it under Maps, not Street View). About 20 photos + 2 Live 360° + 10 map loads for this
  whole check ≈ $0.24 list; the D60 billing note shows ₹0 billed so far under the monthly free allowance.
  Section I adds about 6 map loads, 2 evidence photos and 1 Live 360° (optional) ≈ $0.07 list. The D71 screenshots
  used about 26 Maps JS map loads (≈ $0.18 list) and no Street View photo.
- **Amazon Nova:** $0. Nothing in this check calls the cloud model (no new analysis is started).
- **EC2:** $0. Everything runs on the laptop; the AWS server is not used.

---

## A. Login and roles

| # | Do | Expected | Result |
|---|---|---|---|
| A1 | Open the app signed out | Sign-in page in the dark Night Survey style; nothing else visible | |
| A2 | Sign in with a **wrong password** for `north.zonal`, 3 times | "That user name and password don't match." each time; no crash (after 5 wrong tries in 15 min: "Too many failed sign-ins. Try again in N minutes.") | |
| A3 | Sign in as **commissioner** | Top bar, two lines: **CCMC Commissioner (demo)** / **Head office**; hover: "Signed in as CCMC Commissioner (demo) · Head office · Coimbatore City Municipal Corporation"; Sign out icon next to it | |
| A4 | As commissioner, look at the rail | Explore, Review, Hood, Trust, **Jobs**, **Settings**, **Audit**; at the bottom "CC · Head", Tour, Daylight | |
| A5 | As commissioner, open the area switcher | The **7 Coimbatore** areas (Ward 29, Coimbatore; Sanganur Road; Rathinapuri (Sanganoor) Main Road; 3rd Street, Sridevi Nagar; Kattabomman Street Extention; Unnamed road near 5th Street; Unnamed road between Bharathiar Road and Sankara Linganar Street); **no** Trichy / Tiruppur / Madurai | |
| A6 | As commissioner, open **Settings** | Areas and zones: Ward 29 = **North**; the other 6 Coimbatore areas = **Unassigned**; Users list | |
| A7 | Sign out, sign in as **north.zonal** | Top bar: **North Zone AC (demo)** / **Zonal office · North** | |
| A8 | As north.zonal, rail | Explore, Review, Hood, Trust, **Audit**; **no Jobs, no Settings**; no "Analyse" button on the map | |
| A9 | As north.zonal, Review → open any item | An **"Assign to"** box listing **North Bill Collector 1 (demo) · Bill Collector** ("Field staff of North zone…") | |
| A10 | As north.zonal, assign one more item (e.g. a P1 "Not in the register" item) to North Bill Collector 1 (demo) | Saved; the item shows the assignee | |
| A11 | As north.zonal, type `#/jobs` at the end of the address | "**Jobs isn't open to you**" · "Not allowed: Only Head office can see and start analyses (Jobs)." · "The server answered 403." — not a blank page | |
| A12 | Sign out, sign in as **north.field1** | "My review items": **only assigned items**: 188 (8th Street, Ganapathy), 189 and 190 (4th Street, Tatabad / Vinobaji Street) + the one from A10 | |
| A13 | As north.field1, open one item | Photo, the question, Yes / No / Not sure. **No owner name** anywhere (e.g. no "Owner 0012") | |
| A14 | As north.field1, look for other pages | Its own page only: **no rail**, no map tools, Hood, Trust, Jobs, Audit or reports | |
| A15 | As north.field1, press **Not sure** with the note "gate locked" | Saved as "Not sure" ("Not sure sends it back to your zonal office with your note"); stored note "Not sure: gate locked" | |
| A16 | Right after A15 (same item), press **Undo** | Back to waiting | |
| A17 | Phone size: Chrome DevTools → toggle device → 390×844 | Field list readable, buttons tappable, nothing cut off | |
| A18 | Sign in as **south.zonal** | No areas at all (South has none yet); the API answers Ward 29 with "Not allowed: This area is outside your zone." | |
| A19 | Sign in as **trichy.commissioner** | Sees **only** "Unseen street: Bharathidasan Salai, Tiruchirappalli", not Ward 29 | |
| A20 | Back as commissioner → Review → open the item from A15 → History | Decisions show **North Bill Collector 1 (demo)** (the signed-in user's name, not a typed name) | |

---

## B. Main numbers unchanged

Sign in as **commissioner**, area **Ward 29**.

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

Sign in as **commissioner**, Ward 29.

| # | Do | Expected | Result |
|---|---|---|---|
| E1 | What stands out → Download report → **PDF** | Opens (19 pages); page 1 "At a glance": **373** buildings checked · **22** not in the register · **54** differ · **11** possible dark stretches · **221** review items · **131** businesses not on OpenStreetMap; and "373 checked · about 770 visible from these streets (Overture estimate)." | |
| E2 | Same PDF, sources | "© Overture Maps Foundation" listed; **no** Overture Places column | |
| E3 | Download **Excel** | Opens; About sheet row "Buildings checked (Overture estimate)" = "373 checked · about 770 visible …"; no "Overture Places" column on any sheet | |
| E4 | Sign in as **north.field1**, open `http://localhost:8000/areas/ward29/report.pdf` in the browser | 403: "Not allowed: Field users can't download reports." | |

---

## F. Audit log (D70)

| # | Do | Expected | Result |
|---|---|---|---|
| F1 | As commissioner, rail → **Audit** | "AUDIT · HEAD OFFICE", title "**Who did what, when**", lead names **Coimbatore City Municipal Corporation**; card "The log" with **Export CSV** and **Check log integrity**; columns Time · Who · What · Result; newest first | |
| F2 | Find your own actions from sections A–E | Sign-ins ("commissioner signed in"); the 3 failed ones from A2 ("**Sign-in failed for north.zonal**", result **Failed**); the assignment from A10 ("north.zonal assigned to North Bill Collector 1 (demo): review item …"); A15–A16 ("north.field1 sent back: review item …", "north.field1 undid a decision on: review item …"); report downloads E1–E3 ("commissioner downloaded the PDF report of: Ward 29, Coimbatore"); refused attempts marked **Refused**: A11 ("north.zonal tried to open Jobs — refused"), A18 if the app asked for Ward 29 ("south.zonal tried to … Ward 29, Coimbatore — refused"), E4 ("north.field1 tried to download the PDF report of: Ward 29, Coimbatore — refused") | |
| F3 | Each row's wording | Plain words, e.g. "north.zonal opened: Building on 8th Street, Ganapathy, Ward 29, Coimbatore"; Who = user name, then "Zonal office · North" (Head office: "Head office · whole corporation"); a grey line with the action and number, e.g. "Opened an object · #379"; time | |
| F4 | Filter **Person** = "north.field1 · Field" | Only north.field1's rows | |
| F5 | Filter **Result** = **Refused** | Only "tried to … — refused" rows, badge "REFUSED"; the export button now says "Export CSV (filtered)" | |
| F6 | Filter **From** = today, then **To** = a day before From | Today's rows only; then "No entries match these filters."; **Clear** resets every filter | |
| F7 | **Export CSV** | A file `audit_ccmc_<date>_<time>.csv` downloads; a new row "commissioner exported the audit log (CSV)" appears | |
| F8 | Open the CSV in Excel, search for a password, "Owner 0", or a long token-like string | None found; "client address hash" is a 16-character code, never an address; "test activity" column empty | |
| F9 | **Check log integrity** | "**Intact: N entries checked.** Every entry still matches its hash and links to the one before it." and "The whole log is checked (one chain for every corporation). **Latest chain hash** xxxxxxxxxxxxxxxx… — note it down to compare later." (N counts every entry, test ones included) | |
| F10 | Footer under the table (commissioner) | "1–50 of N entries · **M test entries hidden**" | |
| F11 | Tick **Show test activity** (commissioner) | The pytest.* users' rows appear, each with "· test activity" in its grey line; the entry count rises by M; "test activity shown"; Export CSV now includes them with "test activity" = yes | |
| F12 | Sign in as **north.zonal** → Audit | "AUDIT · ZONAL OFFICE", lead says "**North zone**"; only rows whose person OR area is North (north.zonal, north.field1, and anyone's action on Ward 29 — e.g. south.zonal's refused Ward 29 attempt does appear, because Ward 29 is in North); nothing about Trichy; **no** "Show test activity" box | |
| F13 | As north.zonal, open `http://localhost:8000/audit?test=true` | 403: "Not allowed: only Head office can show test activity." | |
| F14 | As commissioner, on a row "opened: Building on 8th Street, Ganapathy…", click **Open** | Explore opens with that building's drawer; a new row "commissioner opened: Building on 8th Street, Ganapathy, Ward 29, Coimbatore" appears | |
| F15 | Open a building drawer → **Live 360°** (1 dynamic Street View, see cost) | A row "opened: Evidence photo of building on …"; pans and hovers on the map add **no** rows | |
| F16 | Sign in as **north.field1** → add `#/audit` to the address | Only "My review items" (Field has no Audit page); opening `http://localhost:8000/audit` gives 403 "Not allowed: Field users can't open the Audit log." and a row "north.field1 tried to open the Audit log — refused" | |
| F17 | As north.zonal, Explore → **What stands out** (side panel open) | Top bar still shows **North Zone AC (demo)** / **Zonal office · North** (not "Sig…"); hover: "Signed in as North Zone AC (demo) · Zonal office · North" | |

---

## G. Offline (optional, 2 min)

| # | Do | Expected | Result |
|---|---|---|---|
| G1 | Stop the API terminal (Ctrl+C). Without reloading, click something; then reload the page | Before reload: banner "The app's server isn't answering. What is on screen stays; new data loads once it is back." After reload: "The app's server isn't answering, so nothing can be shown yet…"; no crash | |
| G2 | Start the API again, reload | Sign-in works again | |

---

## I. Work orders and the notice list (D71)

Ward 29 has 9 demo work orders (WO-N-0001 … WO-N-0009), all assigned to North Bill Collector 1 (demo). Steps marked
(changes data) create or change orders: they are written to the audit log like any action.

| # | Do | Expected | Result |
|---|---|---|---|
| I1 | Sign in as **commissioner**; look at the rail | A new item **Orders** (clipboard) between Review and Hood | |
| I2 | Rail → **Orders** | "WORK ORDERS · HEAD OFFICE", title **Work orders**; tiles **9 All · 0 Open · 3 Assigned · 2 Visited · 1 Notice drafted · 1 Fixed · 1 Closed · 1 No issue found · 1 Overdue** (red edge); By department **Revenue · 6, Engineering – Electrical · 3, Town Planning · 0**; By zone **North 9** | |
| I3 | Same page, first rows of the list | **WO-N-0006** "Register pin about 19 m from the building", 8th Street, Ganapathy, Revenue, Low, **ASSIGNED + OVERDUE**, due **12 Oct 2026** in red; then WO-N-0001 "Building not in the property register", High, Assigned, due 22 Oct 2026 | |
| I4 | Click the **Overdue** tile; then **Department** = Engineering – Electrical; then **Clear** | Only WO-N-0006; then only WO-N-0007, 0008, 0009; Clear brings back all 9 | |
| I5 | Click **WO-N-0004** | Detail on the right: "Used as shop / business, register says house", Revenue, Finding "Used differently than recorded", Priority **High** from review priority 2; What to check; a small plan with the pink building; Field visit: Confirmed, North Bill Collector 1 (demo), GPS "not recorded (optional)"; Notice **RN-N-2026-0001**, objection by **30 Oct 2026** (15 days); Next step **Close**; Timeline **Created → Assigned → Field visit recorded (result: confirmed) → Notice drafted** | |
| I6 | In I5, **Show the field photo** | A generated photo that says "DEMO field photo · WO-N-0004 · generated, not taken on site" (a private, 10-minute link) | |
| I7 | In I5, **Open on the map** | Explore opens with that building's drawer; its **Work order** section shows WO-N-0004 · NOTICE DRAFTED | |
| I8 | Sign in as **north.zonal** → Orders | "WORK ORDERS · ZONAL OFFICE"; Zone shows **North** (no zone filter); the same 9 orders | |
| I9 | As north.zonal, Explore → key number **22 Not in register** → **Create work orders for these 22** | Preview: "**20** new work orders of 22: Revenue 20 · due 22 Oct 2026"; "Skipped: **2** already have an open work order" (WO-N-0001, WO-N-0002); "Assign all to (optional)"; press **Cancel** — nothing is created | |
| I10 | As north.zonal, Explore → key number **11 Possible dark stretches** | Each stretch card has **+ Work order**, except Sathy Main Road 660 m (shows **WO-N-0007 · ASSIGNED**) and the Ganapathy - Avarampalayam Road stretch (**WO-N-0008 · FIXED**) | |
| I11 | (changes data) Pick any building marked "Not in the register" without an order (e.g. from I9's list) → drawer → **Work order** → **Create work order** → Department Revenue, Assign to North Bill Collector 1 (demo), due date as offered → **Create** | The Orders page opens on a new **WO-N-0010** (or the next number), Assigned; timeline Created + Assigned | |
| I12 | Open the same building again → **Create work order** | Not offered: the section shows the open order (one open order per object) | |
| I13 | Sign in as **north.field1** | "MY WORK"; "**3 site visits to do**" (WO-N-0006 TO VISIT + OVERDUE, WO-N-0001, WO-N-0007; + I11's order if made); the other orders listed with their status; review items below | |
| I14 | As north.field1, open **WO-N-0006** | Number, OVERDUE, title, "What to check" ("Is the register's location for this property wrong?…"), the evidence photo (1 Street View image), a small plan, the form: Confirmed / Not found / Different, note, **Add photo (required)**, **Add my location** | |
| I15 | Choose **Confirmed**, press **Mark visited** without a photo | "**A photo is required to mark it Visited.**" — nothing saved | |
| I16 | (changes data) Add any photo (JPEG/PNG), note "checked", **Mark visited** | "You recorded: **Confirmed**"; back on the list it shows VISITED. "Add my location" on http://localhost says a location only where the browser allows it (optional) | |
| I17 | As north.field1, look for any owner name, or open `http://localhost:8000/workorders/notices` | No "Owner …" anywhere; the address answers 403 "Not allowed: Field users can't open the notice list." | |
| I18 | Phone size (DevTools 390×844) on the Field list and an order | Readable, buttons tappable, nothing cut off | |
| I19 | Sign in as **north.zonal** → Orders → **Notice list** | Banner "**Draft — for officer review. Register data is synthetic (demo).**"; Ready to draft · **2** (3 if I16 was done): **RN-N-2026-0002 (proposed) · WO-N-0002**, new (not in the register), 2nd Street, Gandhi Nagar, "Building not in the property register", objection **30 Oct 2026**; **RN-N-2026-0003 · WO-N-0003**, assessment **7/213**, 4th Street, Tatabad / Vinobaji Street, "2 floors seen, 1 in the register" | |
| I20 | **Drafted** | RN-N-2026-0001 · WO-N-0004, assessment 3/323, 8th Street, Ganapathy, objection 30 Oct 2026 | |
| I21 | **PDF** and **Excel** | Files `notice_list_ccmc_north_ready_<date>.pdf / .xlsx`; first line "Draft — for officer review. Register data is synthetic (demo)."; the same rows; Evidence links open the order in the app; no owner column | |
| I22 | (changes data) **Draft notices** → "Yes, draft" | "Drafted 2 notices dated <today>; objection by <today + 15 days>"; they move to Drafted with their numbers; WO-N-0002 / 0003 now "Notice drafted" | |
| I23 | Orders → WO-N-0008 (Fixed) | Next step **Close**; there is no "Draft notice" for Electrical | |
| I24 | Explore → Layers → **Open work orders** (off by default) → zoom to 8th Street, Ganapathy | Pink dots (Revenue) with a **red ring** on WO-N-0006 (overdue), orange (Electrical) on Sathy Main Road; a click on a dot opens the order | |
| I25 | Rail → **Audit** (commissioner), Action = "Work order: create" / "Notices: download" / "Work order: field visit" | Plain rows, e.g. "north.zonal created work order: WO-N-0001 (Building on 8th Street, Ganapathy), Ward 29, Coimbatore", "north.field1 recorded the field visit (confirmed) for: …", "north.zonal downloaded the notice list (Excel): North zone"; your actions from I11–I22 appear | |
| I26 | Audit → Action = "audit rows marked as test" (commissioner) | One row: "**system** marked 88 audit rows as test (trigger paused for one statement)"; as north.zonal it is not shown | |
| I27 | Audit → **Check log integrity** | "Intact: N entries checked." | |
| I28 | Open `data\org\departments.json` | Revenue (7 days), Engineering – Electrical (14 days), Town Planning (optional); "CONFIRM THEM WITH THE CORPORATION" in the note | |

---

## H. Not visible in the app (check the docs only)

| # | Do | Expected | Result |
|---|---|---|---|
| H1 | Open `docs\explainer\08_updates_3.md` (branch workorders) | Entries D68, D69, D70, D71 (D67 is mentioned as being on branch sign-link-v2); `07_updates_2.md` unchanged | |
| H2 | Run `git show sign-link-v2:docs/explainer/08_updates_3.md` and read the D67 entry | "S1 not applied; S0 kept"; S0 accuracy **23 of 31 (74%, Ward 29 test), 14 of 19 (74%, Trichy)**; savitha link correct, the Best-photo box choice is the separate issue | |
| H3 | `docs\DECISIONS.md`, last entries | D70: audit log (append-only, hash chain), what is logged, the Audit page, test activity hidden by default, + the "log records its own change" line; **D71**: work orders, departments, statuses, notice list, removed-feature words | |
| H4 | `docs\explainer\08_updates_3.md`, D70 entry end and D71 entry | "The log records its own change" (row #797, 88 rows, 08:08:00–08:09:17, trigger paused for one statement); D71 with the demo table, the notice-list example and the limits | |

---

## Summary to send back

- Total checks: ___ OK · ___ PROBLEM
- Problems (copy the rows):
