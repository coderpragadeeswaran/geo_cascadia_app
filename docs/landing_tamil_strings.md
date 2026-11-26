# Landing page — English → Tamil strings (for review)

Written for Praga to check and correct the Tamil on the landing page (D78). Generated from
`web/src/pages/landing/strings.ts` by `web/scripts/tamil-strings.ts` — **the .ts file is the source**: corrections
go there (or into the "Correction" column below, and they are copied over), then this file is generated again.

**How the Tamil is written:** plain spoken-official Tamil, the way a Tamil Nadu corporation officer says it — not
literary. Common English words officers use are kept where natural: டெமோ, ஆப், Play Store, லிங்க், அப்டேட், நெட்வொர்க்,
சர்வர், பிரவுசர், cookies, GIS, QGIS / ArcGIS, GeoPackage, Street View, Google, பைலட். Names from the data (streets,
"Coimbatore", order numbers such as WO-N-0012) stay as they are; the five zone names (North → வடக்கு, South → தெற்கு,
East → கிழக்கு, West → மேற்கு, Central → மத்திய) and the departments (Revenue → வருவாய், Engineering – Electrical → மின்
பொறியியல், Town Planning → நகரமைப்பு) are shown in Tamil on the Tamil page.

**Key terms used throughout:** Commissioner = ஆணையர் · Zonal Officer = மண்டல அலுவலர் · Field Officer = களப் பணியாளர் ·
work order = பணி ஆணை · property register = சொத்துவரிப் பதிவேடு · ward = வார்டு · zone = மண்டலம் · site visit =
நேரில் ஆய்வு · verified = சரிபார்க்கப்பட்டது · read only = பார்வைக்கு மட்டும் · "Try as Commissioner" = "ஆணையர்
பார்வையில் காண்க" (not "ஆணையராக முயலுங்கள்", which reads as "try to become the Commissioner").

`{role}`, `{n}`, `{area}` … are filled in by the page (a role name, a number, the pilot's name).

## Top bar

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `nav.signin` | Sign in | உள்நுழைய | |
| `nav.lang` | Language | மொழி | |
| `nav.toNight` | Switch to dark theme | இருண்ட நிறத்துக்கு மாற்று | |
| `nav.toDay` | Switch to light theme | வெளிச்ச நிறத்துக்கு மாற்று | |
| `nav.close` | Close | மூடு | |
| `nav.home` | GEO·CASCADIA home | GEO·CASCADIA முகப்பு | |
| `nav.sections` | Sections | பகுதிகள் | |
| `nav.how` | How it works | எப்படி வேலை செய்கிறது | |
| `nav.org` | Zones & wards | மண்டலம், வார்டு | |
| `nav.features` | Features | வசதிகள் | |
| `nav.proof` | Pilot | பைலட் | |

## Hero (first screen)

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `hero.eyebrow` | For every Tamil Nadu city corporation | தமிழ்நாட்டின் எல்லா மாநகராட்சிகளுக்கும் | |
| `hero.title1` | From street photos to verified city records | தெருப் படங்களிலிருந்து சரிபார்த்த நகரப் பதிவுகள் | |
| `hero.title2` | for every ward, every zone. | ஒவ்வொரு வார்டுக்கும், ஒவ்வொரு மண்டலத்துக்கும். | |
| `hero.sub` | Finds the buildings, streetlights and shops your registers are missing — and sends the right officer to check. | பதிவேட்டில் இல்லாத கட்டடங்கள், தெருவிளக்குகள், கடைகளைக் கண்டுபிடித்து, சரிபார்க்க உரிய அலுவலருக்கு அனுப்புகிறது. | |
| `hero.pick` | Pick a role to see what that officer sees | ஒரு பதவியைத் தேர்ந்தெடுத்து, அந்த அலுவலர் பார்ப்பதைப் பாருங்கள் | |
| `hero.scroll` | Scroll to see how it works | எப்படி வேலை செய்கிறது என்று பார்க்க கீழே செல்லுங்கள் | |
| `hero.readonly` | Read-only demo on real pilot data. Nothing you do is saved. | உண்மையான பைலட் தரவில் பார்வைக்கு மட்டும் டெமோ. நீங்கள் செய்யும் எதுவும் சேமிக்கப்படாது. | |
| `hero.roles` | Roles | பதவிகள் | |
| `hero.swipe` | Swipe to change role | பதவியை மாற்ற தள்ளுங்கள் | |

## Roles

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `role.head` | Commissioner | ஆணையர் | |
| `role.zonal` | Zonal Officer | மண்டல அலுவலர் | |
| `role.field` | Field Officer | களப் பணியாளர் | |

## Each role’s job

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `job.head` | See your whole city | முழு நகரமும் ஒரே பார்வையில் | |
| `job.zonal` | Assign work in your zone | மண்டலத்தில் பணி ஒதுக்கீடு | |
| `job.field` | Visit, photograph, close | நேரில் சென்று, படம் எடுத்து, முடித்தல் | |

## Three things each role does

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `b.head.1` | Every ward’s findings on one map | எல்லா வார்டுகளின் கண்டுபிடிப்புகளும் ஒரே வரைபடத்தில் | |
| `b.head.2` | Approve analyses, track every work order | ஆய்வுக்கு ஒப்புதல், ஒவ்வொரு பணி ஆணையின் நிலையும் கண்முன் | |
| `b.head.3` | Reports for the council and your GIS team | மாமன்றத்துக்கும் GIS குழுவுக்கும் அறிக்கைகள் | |
| `b.zonal.1` | Review what the system is unsure of | சந்தேகமானவற்றை நீங்களே சரிபார்க்கலாம் | |
| `b.zonal.2` | Send work orders to your field staff | களப் பணியாளர்களுக்கு பணி ஆணை அனுப்பலாம் | |
| `b.zonal.3` | Request an analysis of any street in your zone | மண்டலத்தின் எந்தத் தெருவுக்கும் ஆய்வு கேட்கலாம் | |
| `b.field.1` | Your site visits, with due dates | உங்கள் கள ஆய்வுகள், கடைசி தேதியுடன் | |
| `b.field.2` | On-site check and your own photo | அந்த இடத்திலேயே சரிபார்ப்பு, நீங்கள் எடுக்கும் படம் | |
| `b.field.3` | Works on a weak network — answers send later | நெட்வொர்க் குறைவாக இருந்தாலும் வேலை செய்யும் — பதில் பின்னர் அனுப்பப்படும் | |

## “Try as <role>”

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `try` | Try as {role} | {role} பார்வையில் காண்க | |
| `try.busy` | Opening the demo… | டெமோ திறக்கிறது… | |

## Real screens (lightbox)

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `shot.see` | See the real screen | உண்மையான திரையைப் பார்க்க | |
| `shot.alt.head` | The Commissioner’s real screen: Ward 29 on the map, every building coloured by its finding, the key numbers above | ஆணையரின் உண்மையான திரை: வரைபடத்தில் வார்டு 29, ஒவ்வொரு கட்டடமும் அதன் கண்டுபிடிப்பின் நிறத்தில், மேலே முக்கிய எண்ணிக்கைகள் | |
| `shot.alt.zonal` | The Zonal Officer’s real screen: North zone’s work orders with their status and assigned staff | மண்டல அலுவலரின் உண்மையான திரை: வடக்கு மண்டலப் பணி ஆணைகள், அவற்றின் நிலை, ஒதுக்கப்பட்ட பணியாளர் | |
| `shot.alt.field` | The Field Officer’s real screen: today’s site visits with street, finding and due date | களப் பணியாளரின் உண்மையான திரை: இன்றைய கள ஆய்வுகள் — தெரு, கண்டுபிடிப்பு, கடைசி தேதி | |

## Lightbox buttons

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `lb.zoom` | Zoom in | பெரிதாக்கு | |
| `lb.fit` | Fit to screen | திரைக்கு ஏற்ப | |

## When a demo can’t open

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `fail.title` | The demo didn’t open | டெமோ திறக்கவில்லை | |
| `fail.server` | The server didn’t answer. Check your connection and try again. | சர்வரிடமிருந்து பதில் வரவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும். | |
| `fail.cookie` | Your browser didn’t keep the demo sign-in. Allow cookies for this site, then try again. | உங்கள் பிரவுசர் டெமோ உள்நுழைவைச் சேமிக்கவில்லை. இந்தத் தளத்துக்கு cookies அனுமதித்து மீண்டும் முயற்சிக்கவும். | |
| `fail.limit` | Many demos were opened from this connection. Try again in a few minutes. | இந்த இணைப்பிலிருந்து நிறைய டெமோக்கள் திறக்கப்பட்டுள்ளன. சில நிமிடங்கள் கழித்து முயற்சிக்கவும். | |
| `fail.other` | Something went wrong. Try again. | ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும். | |
| `fail.retry` | Try again | மீண்டும் முயற்சி | |

## Hero mini-screens

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `mini.allZones` | {n} zones | {n} மண்டலங்கள் | |
| `mini.pilot` | Pilot: {area} | பைலட்: {area} | |
| `mini.zonalTitle` | {zone} zone · Work orders | {zone} மண்டலம் · பணி ஆணைகள் | |
| `mini.waiting` | Waiting for a person | ஆள் ஒதுக்க வேண்டும் | |
| `mini.assigned` | Assigned | ஒதுக்கப்பட்டது | |
| `mini.assignedField` | Assigned to Field Officer | களப் பணியாளருக்கு ஒதுக்கப்பட்டது | |
| `mini.due` | Due {d} | கடைசி தேதி {d} | |
| `mini.myJobs` | My jobs | என் பணிகள் | |
| `mini.jobs` | {n} visits | {n} ஆய்வுகள் | |

## Work-order kinds (mini-screens)

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `kind.not_in_register` | Not in register | பதிவேட்டில் இல்லை | |
| `kind.extra_floor` | Extra floor | கூடுதல் தளம் | |
| `kind.use_change` | Different use | பயன்பாடு வேறு | |
| `kind.bigger_area` | Bigger than recorded | பதிவை விடப் பெரியது | |
| `kind.wrong_pin` | Wrong map pin | வரைபடக் குறி தவறு | |
| `kind.dark_stretch` | Dark stretch | இருட்டான பகுதி | |
| `kind.asset_not_in_register` | Pole or light not in register | பதிவேட்டில் இல்லாத கம்பம் / விளக்கு | |

## How it works (story)

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `story.eyebrow` | How it works | எப்படி வேலை செய்கிறது | |
| `story.title` | Follow one real building | ஒரு உண்மையான கட்டடத்தின் பயணம் | |
| `story.intro` | Building {id} on {street} — from a street photo to the register check and what happens next. Scroll through the six steps, or skip them. | கட்டடம் {id} ({street}) — தெருப் படத்திலிருந்து பதிவேட்டுச் சரிபார்ப்பு வரை, அதன் பின் நடப்பது வரை. ஆறு படிகளையும் கீழே சென்று பாருங்கள், அல்லது தவிர்க்கலாம். | |
| `story.introNoData` | One building from the pilot — from a street photo to a closed work order. | பைலட்டிலிருந்து ஒரு கட்டடம் — தெருப் படத்திலிருந்து முடிக்கப்பட்ட பணி ஆணை வரை. | |
| `story.steps` | The six steps | ஆறு படிகள் | |
| `story.done` | done | முடிந்தது | |
| `story.skip` | Skip story | கதையைத் தவிர் | |
| `story.skipLabel` | Skip the story and go to the next section | கதையைத் தவிர்த்து அடுத்த பகுதிக்குச் செல் | |
| `story.replay` | Replay story | கதையை மீண்டும் காண் | |
| `story.seenNote` | You have seen this story. The six steps: | இந்தக் கதையை ஏற்கெனவே பார்த்துள்ளீர்கள். ஆறு படிகள்: | |

## Story steps

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `s1.s` | Photo | படம் | |
| `s2.s` | Boxes | கட்டம் | |
| `s3.s` | Pin | குறி | |
| `s4.s` | Register | பதிவேடு | |
| `s5.s` | Order | பணி ஆணை | |
| `s6.s` | Verified | சரிபார்ப்பு | |
| `s1.t` | A street photo | தெருப் படம் | |
| `s1.d` | Street View photos already cover every street. No survey van, no new hardware. | எல்லாத் தெருக்களிலும் Street View படங்கள் ஏற்கெனவே உள்ளன. சர்வே வண்டியோ புதிய கருவியோ தேவையில்லை. | |
| `s2.t` | Boxes on what matters | முக்கியமானவற்றுக்குக் கட்டம் | |
| `s2.d` | Small built-in models draw a box round every building, pole, streetlight and shop sign. | ஒவ்வொரு கட்டடம், கம்பம், தெருவிளக்கு, கடைப் பலகையைச் சுற்றியும் கணினியே கட்டம் போடுகிறது. | |
| `s3.t` | A pin on your map | வரைபடத்தில் குறி | |
| `s3.d` | The cameras that saw it place it on the city’s own building map. | அதைப் படம் பிடித்த கேமராக்களைக் கொண்டு, நகரக் கட்டட வரைபடத்தில் அதன் இடம் குறிக்கப்படுகிறது. | |
| `s4.t` | Checked against the register | பதிவேட்டுடன் சரிபார்ப்பு | |
| `s4.d` | Compared with the property register. This one is not in it. | சொத்துவரிப் பதிவேட்டுடன் ஒப்பிடப்படுகிறது. இந்தக் கட்டடம் அதில் இல்லை. | |
| `s4.d.discrepancy` | Compared with the property register. This one is in it, but something differs. | சொத்துவரிப் பதிவேட்டுடன் ஒப்பிடப்படுகிறது. இந்தக் கட்டடம் அதில் உள்ளது, ஆனால் ஒரு விவரம் வேறுபடுகிறது. | |
| `s4.d.matched` | Compared with the property register. This one matches it — nothing to fix. | சொத்துவரிப் பதிவேட்டுடன் ஒப்பிடப்படுகிறது. இந்தக் கட்டடம் பதிவுடன் பொருந்துகிறது — சரிசெய்ய எதுவும் இல்லை. | |
| `s5.t` | Work goes to the right zone | உரிய மண்டலத்துக்குப் பணி | |
| `s5.d` | A work order is raised and routed to its zone and ward. | பணி ஆணை உருவாகி, அதன் மண்டலத்துக்கும் வார்டுக்கும் தானாகச் செல்கிறது. | |
| `s6.t` | Verified on site | நேரில் சரிபார்க்கப்பட்டது | |
| `s6.d` | A field officer visits, takes a photo and closes it. | களப் பணியாளர் நேரில் சென்று, படம் எடுத்து, பணியை முடிக்கிறார். | |
| `s5.d.ex` | Example flow — no real work order for this building. When a building is not in the register or differs, an order is raised and routed to its zone and ward. | உதாரண நடைமுறை — இந்தக் கட்டடத்துக்கு உண்மையான பணி ஆணை இல்லை. பதிவேட்டில் இல்லாத அல்லது வேறுபடும் கட்டடத்துக்குப் பணி ஆணை உருவாகி, அதன் மண்டலம், வார்டுக்குச் செல்கிறது. | |
| `s6.d.ex` | Example flow — no real site visit for this building. A field officer visits, takes a photo and closes the order. | உதாரண நடைமுறை — இந்தக் கட்டடத்துக்கு உண்மையான நேரடி ஆய்வு இல்லை. களப் பணியாளர் நேரில் சென்று, படம் எடுத்து, பணியை முடிக்கிறார். | |

## Story pictures

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `v.photo` | Street View photo frame | Street View படச் சட்டம் | |
| `v.photoLive` | The real Street View photo | உண்மையான Street View படம் | |
| `v.photoNote` | The photo itself opens live in the app (© Google) | படம் ஆப்பில் நேரடியாகத் திறக்கும் (© Google) | |
| `v.attrib` | Imagery © Google | படம் © Google | |
| `v.boxes` | {n} buildings boxed in this photo | இந்தப் படத்தில் {n} கட்டடங்களுக்குக் கட்டம் | |
| `v.building` | Building | கட்டடம் | |
| `v.thisOne` | This building | இந்தக் கட்டடம் | |
| `v.register` | Property register | சொத்துவரிப் பதிவேடு | |
| `v.searching` | Searching… | தேடுகிறது… | |
| `v.notIn` | Not in register | பதிவேட்டில் இல்லை | |
| `v.synthetic` | Synthetic register (demo) | மாதிரிப் பதிவேடு (டெமோ) | |
| `v.wo` | Work order | பணி ஆணை | |
| `v.woKind` | Not in the property register | சொத்துவரிப் பதிவேட்டில் இல்லை | |
| `v.zone` | {zone} zone | {zone} மண்டலம் | |
| `v.ward` | Ward {n} | வார்டு {n} | |
| `v.verified` | Verified | சரிபார்க்கப்பட்டது | |
| `v.visit` | Site visit · photo taken | நேரில் ஆய்வு · படம் எடுக்கப்பட்டது | |
| `v.step` | Step {n} of 6 | படி {n} / 6 | |
| `v.sign` | Shop sign | கடைப் பலகை | |
| `v.signText` | Shop sign “{text}” | கடைப் பலகை “{text}” | |
| `v.pole` | Pole | கம்பம் | |
| `v.light` | Streetlight | தெருவிளக்கு | |
| `v.found` | Found: {list} | கண்டறிந்தவை: {list} | |
| `v.sure` | {what} {pct}% sure | {what} {pct}% உறுதி | |
| `v.differs` | Differs from register | பதிவிலிருந்து வேறுபடுகிறது | |
| `v.matches` | Matches register | பதிவுடன் பொருந்துகிறது | |
| `v.diff.extra_floor` | More floors than recorded | பதிவை விடக் கூடுதல் தளம் | |
| `v.diff.use_change` | Used differently than recorded | பதிவில் உள்ள பயன்பாடு வேறு | |
| `v.diff.area_understated` | Bigger than recorded | பதிவை விடப் பெரியது | |
| `v.diff.location_shift` | Map pin in a different place | வரைபடக் குறி வேறு இடத்தில் | |
| `v.example` | Example flow | உதாரண நடைமுறை | |
| `v.exampleNote` | Example flow — not real data for this building | உதாரண நடைமுறை — இந்தக் கட்டடத்தின் உண்மைத் தரவு அல்ல | |
| `v.woExample` | Work order (example) | பணி ஆணை (உதாரணம்) | |
| `v.woNone` | None raised for this building | இந்தக் கட்டடத்துக்கு உருவாக்கப்படவில்லை | |
| `v.wouldGo` | would go to {where} | {where} செல்லும் | |
| `v.visitEx` | Example: site visit · photo | உதாரணம்: நேரடி ஆய்வு · படம் | |
| `v.result.not_found` | Not found on site | நேரில் காணப்படவில்லை | |
| `v.result.unsure` | Unsure on site | நேரில் உறுதியாகவில்லை | |
| `v.notVisited` | Not visited yet | இன்னும் ஆய்வு செய்யப்படவில்லை | |

## City → Zone → Ward → Field

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `h.eyebrow` | Built for how a corporation works | மாநகராட்சி நடைமுறைக்கு ஏற்றபடி | |
| `h.title` | Work travels down. Proof comes back up. | பணி கீழே செல்கிறது. ஆதாரம் மேலே வருகிறது. | |
| `h.sub` | The same chain as in {city}: {zones} zones, {wards} wards — and it fits any corporation’s zones and wards. | {city} மாநகராட்சியில் உள்ள அதே அமைப்பு: {zones} மண்டலங்கள், {wards} வார்டுகள். எந்த மாநகராட்சிக்கும் பொருந்தும். | |
| `h.subNoData` | City, zone, ward, field — it fits any corporation’s zones and wards. | நகரம், மண்டலம், வார்டு, களம் — எந்த மாநகராட்சிக்கும் பொருந்தும். | |
| `h.city` | City | நகரம் | |
| `h.city.who` | Commissioner | ஆணையர் | |
| `h.city.does` | Sets priorities, sees every zone | முன்னுரிமை முடிவு, எல்லா மண்டலங்களின் நிலையும் | |
| `h.zone` | Zone | மண்டலம் | |
| `h.zone.who` | Zonal Officer | மண்டல அலுவலர் | |
| `h.zone.does` | Reviews findings, assigns staff | கண்டுபிடிப்புகளைச் சரிபார்த்து, பணியாளர்களை ஒதுக்குகிறார் | |
| `h.ward` | Ward | வார்டு | |
| `h.ward.who` | Placed automatically | தானாக வார்டு ஒதுக்கீடு | |
| `h.ward.does` | Near a ward border, a person decides | வார்டு எல்லை அருகில் இருந்தால், அலுவலரே முடிவு செய்வார் | |
| `h.field` | Field | களம் | |
| `h.field.who` | Field Officer | களப் பணியாளர் | |
| `h.field.does` | Visits, photographs, closes | நேரில் சென்று, படம் எடுத்து, முடிக்கிறார் | |
| `h.down` | Work order | பணி ஆணை | |
| `h.up` | Photo + result | படம் + முடிவு | |

## What comes with it

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `c.eyebrow` | What comes with it | கூடவே கிடைப்பவை | |
| `c.title` | Ready for a real office | அலுவலகப் பயன்பாட்டுக்குத் தயார் | |
| `c.sub` | Tap or hover a card to see it work. | ஒவ்வொரு அட்டையையும் தொட்டு அது எப்படி இயங்குகிறது என்று பாருங்கள். | |
| `c.app.t` | An app on every phone — no app store | ஒவ்வொரு போனிலும் ஆப் — Play Store தேவையில்லை | |
| `c.app.d` | Field staff open a link and tap “Install”. It updates itself and keeps working on a weak network. | களப் பணியாளர்கள் ஒரு லிங்கைத் திறந்து “Install” தொட்டால் போதும். தானே அப்டேட் ஆகும், நெட்வொர்க் குறைவாக இருந்தாலும் வேலை செய்யும். | |
| `c.app.cta` | Install app | ஆப்பை நிறுவுக | |
| `c.app.icon` | Installed | நிறுவப்பட்டது | |
| `c.gis.t` | Opens in QGIS and ArcGIS | QGIS, ArcGIS-இல் நேரடியாகத் திறக்கும் | |
| `c.gis.d` | A live GIS link and a GeoPackage download, with a personal access key for each person. | நேரடி GIS லிங்க், GeoPackage பதிவிறக்கம் — ஒவ்வொருவருக்கும் தனி அணுகல் சாவி. | |
| `c.gis.l1` | Buildings | கட்டடங்கள் | |
| `c.gis.l2` | Streetlights | தெருவிளக்குகள் | |
| `c.gis.l3` | Work orders | பணி ஆணைகள் | |
| `c.audit.t` | An audit log that can’t be quietly edited | யாரும் மறைவாக மாற்ற முடியாத தணிக்கைப் பதிவு | |
| `c.audit.d` | Who did what, and when. Each entry is chained to the one before, so a change shows. | யார், என்ன, எப்போது செய்தார் என்று பதிவாகும். ஒவ்வொரு பதிவும் முந்தையதுடன் இணைந்திருப்பதால், மாற்றினால் உடனே தெரியும். | |
| `c.audit.r1` | Work order assigned | பணி ஆணை ஒதுக்கப்பட்டது | |
| `c.audit.r2` | Finding approved | கண்டுபிடிப்பு ஏற்கப்பட்டது | |
| `c.audit.r3` | Site visit recorded | நேரில் ஆய்வு பதிவானது | |
| `c.photo.t` | A photo behind every record | ஒவ்வொரு பதிவுக்கும் படச் சான்று | |
| `c.photo.d` | Every finding keeps the street photo it came from, and every visit adds the officer’s own. | ஒவ்வொரு கண்டுபிடிப்புடனும் அதன் தெருப் படம் இருக்கும்; நேரில் ஆய்வு செய்யும் அலுவலர் எடுத்த படமும் சேரும். | |
| `c.lang.t` | English and தமிழ் | English மற்றும் தமிழ் | |
| `c.lang.d` | Switch language at the top of this page. Map place names already show in both. | இந்தப் பக்கத்தின் மேலே மொழியை மாற்றலாம். வரைபடத்தில் இடப் பெயர்கள் ஏற்கெனவே இரண்டு மொழியிலும் தெரியும். | |
| `c.tap` | Tap to see it | பார்க்கத் தொடுங்கள் | |

## Pilot numbers

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `p.eyebrow` | Proof | ஆதாரம் | |
| `p.title` | Piloted on {area} | {area}-இல் பைலட் | |
| `p.sub` | Open the pilot as the Commissioner — read only, nothing is saved. | ஆணையர் பார்வையில் பைலட்டைத் திறந்து பாருங்கள் — பார்வைக்கு மட்டும், எதுவும் சேமிக்கப்படாது. | |
| `p.buildings` | Buildings checked | சரிபார்த்த கட்டடங்கள் | |
| `p.assets` | Poles and streetlights found | கண்டறிந்த கம்பங்கள், தெருவிளக்குகள் | |
| `p.notIn` | Not in the register | பதிவேட்டில் இல்லாதவை | |
| `p.dark` | Possible dark stretches | இருட்டாக இருக்கக்கூடிய பகுதிகள் | |
| `p.explore` | Explore the pilot | பைலட்டைப் பாருங்கள் | |
| `p.note` | Live from the app’s database. The registers are synthetic demo data. | ஆப்பின் தரவுத்தளத்திலிருந்து நேரடியாக. பதிவேடுகள் மாதிரி (டெமோ) தரவு. | |
| `p.error` | The pilot numbers can’t be loaded right now. | பைலட் எண்ணிக்கைகளை இப்போது காட்ட முடியவில்லை. | |

## Footer

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `f.tag` | Street survey for city corporations | மாநகராட்சிகளுக்கான தெரு ஆய்வு | |
| `f.data` | Data | தரவு | |
| `f.sv` | Street View imagery © Google | Street View படங்கள் © Google | |
| `f.osm` | Streets and buildings © OpenStreetMap contributors (ODbL) | தெருக்கள், கட்டடங்கள் © OpenStreetMap பங்களிப்பாளர்கள் (ODbL) | |
| `f.overture` | Building outlines © Overture Maps Foundation | கட்டட வரைபடங்கள் © Overture Maps Foundation | |
| `f.wards` | Ward boundaries: OpenCity, Coimbatore Wards Map 2024 | வார்டு எல்லைகள்: OpenCity, Coimbatore Wards Map 2024 | |
| `f.synthetic` | The property and streetlight registers are synthetic demo data. Prototype. | சொத்துவரி, தெருவிளக்குப் பதிவேடுகள் மாதிரி (டெமோ) தரவு. இது முன்மாதிரி. | |
| `f.top` | Back to top | மேலே செல்ல | |


194 strings.
