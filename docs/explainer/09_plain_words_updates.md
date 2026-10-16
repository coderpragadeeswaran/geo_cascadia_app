# GEO-CASCADIA explainer · 09 — What changed after the 11 Oct review, in plain words

**What's in this file**
- Everything added after the 11 Oct review (D67 to D75), explained without formulas: what each part does, one real
  example from Ward 29, where its data comes from, and **who owns an error** when something is wrong.
- The detailed log, with every number, check and file, is [08 Updates, part 3](08_updates_3.md).

**Who can own an error** (used in every section below)
- **The model** — the detector, the sign reader or the cloud AI saw something wrong in a photo.
- **Our rules** — a rule we wrote (a distance, a matching rule, a routing rule) gave a wrong answer.
- **OpenStreetMap (OSM)** — a road, building outline or shop point in the open map is missing or wrong.
- **Overture** — an Overture Maps building outline is missing, split or wrong.
- **OpenCity** — a ward boundary in the OpenCity ward map is wrong.
- **Google** — Street View has no photo, an old photo, or one that no longer exists.
- **The register** — the property / streetlight register is wrong (in this project it is **synthetic demo data**).
- **The phone** — the field person's phone reports a wrong location or has a wrong clock (D75).

---

## 1. The sign → building study (D67)

**What it does.** Nothing changed in the app. We tested four other ways of deciding which building a shop sign belongs
to, against today's way, on 110 signs checked by eye. One new way did a little better on the test signs, but within
noise, so the owner kept today's way.

**Ward 29 example.** The "SAVITHA DRY CLEANER" sign: the study confirmed its link is correct; what looks wrong there is
which photo is shown as the best one (a separate issue).

**Data.** The saved photos and boxes of the Ward 29 and Trichy runs.

**Who owns an error.** A sign linked to the wrong building: **our rules** (how a sign is matched to a building) or **OSM**
(two touching buildings drawn as one).

## 2. Sign-in and roles (D69, D72)

**What it does.** Everyone signs in. A city has three kinds of office:
- **Head office** (the Commissioner) sees the whole city: findings, review, work orders, new analyses, settings.
- **Zonal office** sees only its zone: findings, review, and it gives work to its field staff.
- **Field** staff (bill collectors, electrical engineers) see only the visits given to them, on their phone.
Each city sees only itself: Coimbatore never sees Trichy.

**Ward 29 example.** The North Zone office sees Ward 29 (it is in North zone); the South Zone office sees no area at all;
North Bill Collector 1 sees only their own visits, such as "8th Street, Ganapathy · Building not in the property register".

**Data.** The accounts and zones kept by the app; the zone list from the Tamil Nadu Gazette (2021).

**Who owns an error.** Someone seeing too much or too little: **our rules**. A wrong zone for a ward: **OpenCity** or the
Gazette list.

## 3. The audit log (D70)

**What it does.** Every action is written down with who did it and when: sign-ins, opening a building, every review
answer, report downloads, work orders, settings, and every refused attempt. Each line is locked to the one before it, so
editing or removing a line afterwards is detected by "Check log integrity".

**Ward 29 example.** "north.zonal opened: Building on 8th Street, Ganapathy, Ward 29, Coimbatore" — and if South Zone
tries to open a Ward 29 building, the line "… — refused" appears for both North and South.

**Data.** The app's own record of what people do. Passwords, owner names and addresses are never written.

**Who owns an error.** A missing or wrong line: **our rules** (the app decides what is logged).

## 4. Work orders (D71, D72, D73)

**What it does.** A finding becomes a job for a department: Revenue (a building not in the register, or different from
it), Electrical (a dark stretch, a pole not in the register), Town Planning. Head office sends it to a zone; the zonal
office gives it to a field person; the field person visits, answers one question and takes a photo; Revenue then drafts a
notice (with 15 days to object), Electrical marks it fixed. Department names and the 15 days are placeholders to confirm
with the corporation.

**Ward 29 example.** WO-N-0004: "Used as shop / business, register says house" on 8th Street, Ganapathy; the bill
collector confirmed it on site, and notice RN-N-2026-0001 was drafted, objections by 30 Oct 2026.

**Data.** The findings of the analysis, the (synthetic) register, the field visit and its photo.

**Who owns an error.** A job that should not exist: **the model** (it misread the building) or **the register** (the
record was wrong). A job sent to the wrong person: **our rules**.

## 5. How much of the street did we check? Overture coverage (D68, D69)

**What it does.** Overture Maps combines several open building maps. We count how many buildings can be seen from the
analysed streets and how many of those we actually checked.

**Ward 29 example.** "373 checked · about 770 visible from these streets (Overture estimate)". Of the 410 visible ones we
did not check, 79 are not in OSM at all, and 331 are in OSM but no planned photo faced them.

**Data.** Overture Maps (release 2026-09-23.1), compared with our analysed buildings.

**Who owns an error.** "About 770" too high or too low: **Overture** (split or missing outlines) or **our rules** (the
"visible from the street" estimate). A building missed in plain view: **our rules** (where the camera stops were
planned) or **Google** (no photo there).

## 6. City, zone and ward geography (D73)

**What it does.** Each city's real outline, its zones and its wards come from exact boundary maps. Every finding is placed
in the ward that holds it; a work order then goes to the field person who covers that ward for its department.

**Ward 29 example.** All 373 buildings fall in Ward 29 (North zone). 30 findings fall in Ward 30, all on Sathy Main Road,
which is the border between the two wards. WO-N-0010 ("Building not in the property register", 4th Street) went
automatically to North Bill Collector 1, who covers Ward 29 for Revenue.

**Data.** OpenCity "Coimbatore Wards Map 2024" (wards and the city outline), the Tamil Nadu Gazette 2021 (which ward is in
which zone), OSM for Trichy.

**Who owns an error.** A finding in the wrong ward: **OpenCity** (the boundary) or **the model** (the finding's position).
A wrong zone: the Gazette list (**our rules** if we read it wrong).

## 7. The ward border rule (D74)

**What it does.** A finding very close to the line between two wards (within 15 m), or one whose position is only
approximate (a shop read from a sign), is not sent to anyone automatically. Its work order waits, and the zonal officer
picks the right ward with one click. That choice is logged. The counts per ward do not change.

**Ward 29 example.** WO-N-0011, a pole not in the asset register on Sathy Main Road: it now says "On the Ward 29 / Ward 30
border — confirm ward", with two buttons, Ward 29 and Ward 30. In Ward 29's area 81 findings are in this situation (58
near the border, 23 shops with approximate positions).

**Data.** The ward boundaries (OpenCity) and the finding's position.

**Who owns an error.** A finding sent to the wrong ward after a person chose: the **person's choice** (it is logged). A
finding not flagged although it is near the border: **OpenCity** (the boundary) or **the model** (its position).

## 8. The landing page and the demo (D74)

**What it does.** Signed out, the app opens on a front page: what the project does, Ward 29's real numbers, how it works,
and the data credits. **Sign in** opens a small panel. **Try the demo** opens the real app as Head office, the North zonal
office or a North field person, **read only**: nothing can be changed ("Demo mode — changes are not saved."), and no Street
View photo is loaded (so the demo costs nothing in photos). Tamil is coming; the switch is already there.

**Ward 29 example.** The front page shows 373 buildings checked · 22 not in the register · 54 differ · 11 possible dark
stretches · 168 use not known · 221 waiting for review — read live from the app, not typed in.

**Data.** The stored Ward 29 results; the drawing uses OSM streets and buildings and the OpenCity ward outline.

**Who owns an error.** A wrong number on the front page: **our rules** (it is the same count as inside the app). Something
changed during a demo: **our rules** (the demo must refuse every change).

## 9. Request an analysis (D74)

**What it does.** A zonal office can ask Head office to analyse a new street in its own zone: it clicks the street on the
map and adds a note. Head office approves or declines it, runs the analysis itself with the usual Analyse step, and marks
the request done. Approving alone starts nothing and costs nothing. A street outside the zone or the city is refused.

**Ward 29 example.** AR-0001: North Zone AC asked for Ganapathy - Avarampalayam Road (Ward 29) with the note "New shops on
this stretch since the last survey"; Coimbatore Commissioner approved it.

**Data.** The street's name from OSM; the zone and city outlines (OpenCity).

**Who owns an error.** A wrong street name: **OSM** (a lane with no name there shows as "Unnamed road"). A request refused
although the street is in the zone: **OpenCity** (the zone outline) or **our rules**.

## 10. The field app on the phone, HTTPS, the version stamp, demo photos (D75)

**What it does.**
- **The field app** is a short phone flow: a list of my jobs (nearest or oldest first), then for one job its photo and
  one plain question, three big answers (**Yes / No / Not sure**), an optional note and photo from the phone's camera,
  and a last check before **Send**. No work-order numbers, owner names or technical text.
- **On site or off site.** When the person answers, the phone gives its location. If it is within **50 m** of the
  building (or pole, or dark stretch), the answer is marked **"Answered on site ✓"**; farther, or with no location, it
  is **"Answered off site"** and still saved. The zonal office and Head office see this on the work order and in the
  audit log. It is a flag for the office, not a refusal.
- **The person's own photo** is made small on the phone (at most 1280 pixels, 400 KB) and kept privately; only the
  zone office, Head office and the person who took it can open it. Its hidden details (where the phone was, which
  phone) are removed; only the time it was taken is kept. It is not a Google photo, so keeping it is allowed.
- **No signal?** The answer waits on the phone ("Waiting to send (1)") and goes by itself when the network is back.
- **The app can be added to the phone's home screen** ("My jobs").
- **HTTPS.** The phone gives its location only to a secure (https) address. On the laptop, `npm run dev:https` serves
  the app securely on the Wi-Fi so a phone can use it (docs/HTTPS_LOCAL.md). For the live server everything is
  written down and ready, but not switched on (docs/HTTPS_LIVE_NOTES.md).
- **Version stamp.** The account menu has "About this build" (version, code version, when it was built, the date of the
  area's data); every PDF page and the Excel file carry the same line. If the code version can't be read, the app
  refuses to build or start instead of saying "unknown".
- **Demo photos.** The demo now shows Street View photos, counted by the server: at most 40 per demo visit and 300 a day
  for all demo visits together (the day starts at midnight India time). After that the photo box says "Demo photo limit
  reached — sign in for full access." The 360° view stays off in the demo. Head office sees today's demo count in Under
  the Hood.
- **Confirm ward** is now one list for the zonal office, "Confirm ward (N)", with a ward button on each row and "same
  ward for the selected ones". Each choice is written in the audit log.

**Ward 29 example.** WO-N-0012, "Building not in the property register" on 4th Street, Tatabad / Vinobaji Street: North
Bill Collector 1 answered **Yes**, standing at the building — "Answered on site ✓ (0 m)". WO-N-0013 on 2nd Street, Gandhi
Nagar was answered **No** from 281 m away — "Answered off site". On Sathy Main Road, WO-N-0030 and WO-N-0031 (on the
Ward 29 / Ward 30 border) were given Ward 29 together in one click.

**Data.** The phone's location and photo, the building outlines and dark-stretch lines (OpenStreetMap, the analysis),
the ward boundaries (OpenCity), Google Street View (live, never stored).

**Who owns an error.** "Off site" although the person stood there: **the phone** (a poor location fix, indoors or under
trees) or **our rules** (the 50 m distance). A wrong photo time: **the phone's clock**. A demo photo missing: **our
rules** (the caps) or **Google** (no photo there).

---

## Still to do

- **A.** Done in D75 for the laptop (field app, HTTPS on the Wi-Fi, version stamp). Still to do: switch on HTTPS on the
  live server (prepared) and try the field app on a real phone.
- **B.** **Tamil / English** throughout (the switch is already on the front page), and a link to the corporation's
  **OGC GIS** service (map layers other GIS tools can read).
- **C.** An **AI agent** that answers questions or prepares work, only if time allows.

[← 08 Updates, part 3](08_updates_3.md) · [Start here](00_START_HERE.md)
