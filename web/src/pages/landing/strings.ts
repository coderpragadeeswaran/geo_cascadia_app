/** D77 → D78: every word on the landing page, English + தமிழ் (lib/i18n.ts). Numbers, IDs and street names come from the
 *  API and are never typed here. D78: the Tamil is rewritten in the plain spoken-official Tamil a Tamil Nadu corporation
 *  officer uses (common English words such as டெமோ, ஆப், GIS kept where officers say them); the full table for review
 *  is docs/landing_tamil_strings.md (keep the two in step). */
import { makeT, useLang } from '@/lib/i18n'

const S = {
  // top bar
  'nav.signin': { en: 'Sign in', ta: 'உள்நுழைய' },
  'nav.lang': { en: 'Language', ta: 'மொழி' },
  'nav.toNight': { en: 'Switch to dark theme', ta: 'இருண்ட நிறத்துக்கு மாற்று' },
  'nav.toDay': { en: 'Switch to light theme', ta: 'வெளிச்ச நிறத்துக்கு மாற்று' },
  'nav.close': { en: 'Close', ta: 'மூடு' },
  'nav.home': { en: 'GEO·CASCADIA home', ta: 'GEO·CASCADIA முகப்பு' },
  'nav.sections': { en: 'Sections', ta: 'பகுதிகள்' },
  'nav.how': { en: 'How it works', ta: 'எப்படி வேலை செய்கிறது' },
  'nav.org': { en: 'Zones & wards', ta: 'மண்டலம், வார்டு' },
  'nav.features': { en: 'Features', ta: 'வசதிகள்' },
  'nav.proof': { en: 'Pilot', ta: 'பைலட்' },

  // hero
  'hero.eyebrow': { en: 'For every Tamil Nadu city corporation', ta: 'தமிழ்நாட்டின் எல்லா மாநகராட்சிகளுக்கும்' },
  'hero.title1': { en: 'From street photos to verified city records', ta: 'தெருப் படங்களிலிருந்து சரிபார்த்த நகரப் பதிவுகள்' },
  'hero.title2': { en: 'for every ward, every zone.', ta: 'ஒவ்வொரு வார்டுக்கும், ஒவ்வொரு மண்டலத்துக்கும்.' },
  'hero.sub': {
    en: 'Finds the buildings, streetlights and shops your registers are missing — and sends the right officer to check.',
    ta: 'பதிவேட்டில் இல்லாத கட்டடங்கள், தெருவிளக்குகள், கடைகளைக் கண்டுபிடித்து, சரிபார்க்க உரிய அலுவலருக்கு அனுப்புகிறது.',
  },
  'hero.pick': { en: 'Pick a role to see what that officer sees', ta: 'ஒரு பதவியைத் தேர்ந்தெடுத்து, அந்த அலுவலர் பார்ப்பதைப் பாருங்கள்' },
  'hero.scroll': { en: 'Scroll to see how it works', ta: 'எப்படி வேலை செய்கிறது என்று பார்க்க கீழே செல்லுங்கள்' },
  'hero.readonly': { en: 'Read-only demo on real pilot data. Nothing you do is saved.', ta: 'உண்மையான பைலட் தரவில் பார்வைக்கு மட்டும் டெமோ. நீங்கள் செய்யும் எதுவும் சேமிக்கப்படாது.' },
  'hero.roles': { en: 'Roles', ta: 'பதவிகள்' },
  'hero.swipe': { en: 'Swipe to change role', ta: 'பதவியை மாற்ற தள்ளுங்கள்' },

  'role.head': { en: 'Commissioner', ta: 'ஆணையர்' },
  'role.zonal': { en: 'Zonal Officer', ta: 'மண்டல அலுவலர்' },
  'role.field': { en: 'Field Officer', ta: 'களப் பணியாளர்' },
  'job.head': { en: 'See your whole city', ta: 'முழு நகரமும் ஒரே பார்வையில்' },
  'job.zonal': { en: 'Assign work in your zone', ta: 'மண்டலத்தில் பணி ஒதுக்கீடு' },
  'job.field': { en: 'Visit, photograph, close', ta: 'நேரில் சென்று, படம் எடுத்து, முடித்தல்' },
  'b.head.1': { en: 'Every ward’s findings on one map', ta: 'எல்லா வார்டுகளின் கண்டுபிடிப்புகளும் ஒரே வரைபடத்தில்' },
  'b.head.2': { en: 'Approve analyses, track every work order', ta: 'ஆய்வுக்கு ஒப்புதல், ஒவ்வொரு பணி ஆணையின் நிலையும் கண்முன்' },
  'b.head.3': { en: 'Reports for the council and your GIS team', ta: 'மாமன்றத்துக்கும் GIS குழுவுக்கும் அறிக்கைகள்' },
  'b.zonal.1': { en: 'Review what the system is unsure of', ta: 'சந்தேகமானவற்றை நீங்களே சரிபார்க்கலாம்' },
  'b.zonal.2': { en: 'Send work orders to your field staff', ta: 'களப் பணியாளர்களுக்கு பணி ஆணை அனுப்பலாம்' },
  'b.zonal.3': { en: 'Request an analysis of any street in your zone', ta: 'மண்டலத்தின் எந்தத் தெருவுக்கும் ஆய்வு கேட்கலாம்' },
  'b.field.1': { en: 'Your site visits, with due dates', ta: 'உங்கள் கள ஆய்வுகள், கடைசி தேதியுடன்' },
  'b.field.2': { en: 'On-site check and your own photo', ta: 'அந்த இடத்திலேயே சரிபார்ப்பு, நீங்கள் எடுக்கும் படம்' },
  'b.field.3': { en: 'Works on a weak network — answers send later', ta: 'நெட்வொர்க் குறைவாக இருந்தாலும் வேலை செய்யும் — பதில் பின்னர் அனுப்பப்படும்' },
  'try': { en: 'Try as {role}', ta: '{role} பார்வையில் காண்க' },
  'try.busy': { en: 'Opening the demo…', ta: 'டெமோ திறக்கிறது…' },
  'shot.see': { en: 'See the real screen', ta: 'உண்மையான திரையைப் பார்க்க' },
  'shot.alt.head': {
    en: 'The Commissioner’s real screen: Ward 29 on the map, every building coloured by its finding, the key numbers above',
    ta: 'ஆணையரின் உண்மையான திரை: வரைபடத்தில் வார்டு 29, ஒவ்வொரு கட்டடமும் அதன் கண்டுபிடிப்பின் நிறத்தில், மேலே முக்கிய எண்ணிக்கைகள்',
  },
  'shot.alt.zonal': {
    en: 'The Zonal Officer’s real screen: North zone’s work orders with their status and assigned staff',
    ta: 'மண்டல அலுவலரின் உண்மையான திரை: வடக்கு மண்டலப் பணி ஆணைகள், அவற்றின் நிலை, ஒதுக்கப்பட்ட பணியாளர்',
  },
  'shot.alt.field': {
    en: 'The Field Officer’s real screen: today’s site visits with street, finding and due date',
    ta: 'களப் பணியாளரின் உண்மையான திரை: இன்றைய கள ஆய்வுகள் — தெரு, கண்டுபிடிப்பு, கடைசி தேதி',
  },
  'lb.zoom': { en: 'Zoom in', ta: 'பெரிதாக்கு' },
  'lb.fit': { en: 'Fit to screen', ta: 'திரைக்கு ஏற்ப' },

  // demo can't open (D78)
  'fail.title': { en: 'The demo didn’t open', ta: 'டெமோ திறக்கவில்லை' },
  'fail.server': { en: 'The server didn’t answer. Check your connection and try again.', ta: 'சர்வரிடமிருந்து பதில் வரவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.' },
  'fail.cookie': {
    en: 'Your browser didn’t keep the demo sign-in. Allow cookies for this site, then try again.',
    ta: 'உங்கள் பிரவுசர் டெமோ உள்நுழைவைச் சேமிக்கவில்லை. இந்தத் தளத்துக்கு cookies அனுமதித்து மீண்டும் முயற்சிக்கவும்.',
  },
  'fail.limit': { en: 'Many demos were opened from this connection. Try again in a few minutes.', ta: 'இந்த இணைப்பிலிருந்து நிறைய டெமோக்கள் திறக்கப்பட்டுள்ளன. சில நிமிடங்கள் கழித்து முயற்சிக்கவும்.' },
  'fail.other': { en: 'Something went wrong. Try again.', ta: 'ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும்.' },
  'fail.retry': { en: 'Try again', ta: 'மீண்டும் முயற்சி' },

  // hero mini-screens (D78)
  'mini.allZones': { en: '{n} zones', ta: '{n} மண்டலங்கள்' },
  'mini.pilot': { en: 'Pilot: {area}', ta: 'பைலட்: {area}' },
  'mini.zonalTitle': { en: '{zone} zone · Work orders', ta: '{zone} மண்டலம் · பணி ஆணைகள்' },
  'mini.waiting': { en: 'Waiting for a person', ta: 'ஆள் ஒதுக்க வேண்டும்' },
  'mini.assigned': { en: 'Assigned', ta: 'ஒதுக்கப்பட்டது' },
  'mini.assignedField': { en: 'Assigned to Field Officer', ta: 'களப் பணியாளருக்கு ஒதுக்கப்பட்டது' },
  'mini.due': { en: 'Due {d}', ta: 'கடைசி தேதி {d}' },
  'mini.myJobs': { en: 'My jobs', ta: 'என் பணிகள்' },
  'mini.jobs': { en: '{n} visits', ta: '{n} ஆய்வுகள்' },
  'kind.not_in_register': { en: 'Not in register', ta: 'பதிவேட்டில் இல்லை' },
  'kind.extra_floor': { en: 'Extra floor', ta: 'கூடுதல் தளம்' },
  'kind.use_change': { en: 'Different use', ta: 'பயன்பாடு வேறு' },
  'kind.bigger_area': { en: 'Bigger than recorded', ta: 'பதிவை விடப் பெரியது' },
  'kind.wrong_pin': { en: 'Wrong map pin', ta: 'வரைபடக் குறி தவறு' },
  'kind.dark_stretch': { en: 'Dark stretch', ta: 'இருட்டான பகுதி' },
  'kind.asset_not_in_register': { en: 'Pole or light not in register', ta: 'பதிவேட்டில் இல்லாத கம்பம் / விளக்கு' },

  // story
  'story.eyebrow': { en: 'How it works', ta: 'எப்படி வேலை செய்கிறது' },
  'story.title': { en: 'Follow one real building', ta: 'ஒரு உண்மையான கட்டடத்தின் பயணம்' },
  'story.intro': {
    en: 'Building {id} on {street} — from a street photo to the register check and what happens next. Scroll through the six steps, or skip them.',
    ta: 'கட்டடம் {id} ({street}) — தெருப் படத்திலிருந்து பதிவேட்டுச் சரிபார்ப்பு வரை, அதன் பின் நடப்பது வரை. ஆறு படிகளையும் கீழே சென்று பாருங்கள், அல்லது தவிர்க்கலாம்.',
  },
  'story.introNoData': {
    en: 'One building from the pilot — from a street photo to a closed work order.',
    ta: 'பைலட்டிலிருந்து ஒரு கட்டடம் — தெருப் படத்திலிருந்து முடிக்கப்பட்ட பணி ஆணை வரை.',
  },
  'story.steps': { en: 'The six steps', ta: 'ஆறு படிகள்' },
  'story.done': { en: 'done', ta: 'முடிந்தது' },
  // D79: never trapped in the story
  'story.skip': { en: 'Skip story', ta: 'கதையைத் தவிர்' },
  'story.skipLabel': { en: 'Skip the story and go to the next section', ta: 'கதையைத் தவிர்த்து அடுத்த பகுதிக்குச் செல்' },
  'story.replay': { en: 'Replay story', ta: 'கதையை மீண்டும் காண்' },
  's1.s': { en: 'Photo', ta: 'படம்' }, 's2.s': { en: 'Boxes', ta: 'கட்டம்' }, 's3.s': { en: 'Pin', ta: 'குறி' },
  's4.s': { en: 'Register', ta: 'பதிவேடு' }, 's5.s': { en: 'Order', ta: 'பணி ஆணை' }, 's6.s': { en: 'Verified', ta: 'சரிபார்ப்பு' },
  'story.seenNote': { en: 'You have seen this story. The six steps:', ta: 'இந்தக் கதையை ஏற்கெனவே பார்த்துள்ளீர்கள். ஆறு படிகள்:' },
  's1.t': { en: 'A street photo', ta: 'தெருப் படம்' },
  's1.d': { en: 'Street View photos already cover every street. No survey van, no new hardware.', ta: 'எல்லாத் தெருக்களிலும் Street View படங்கள் ஏற்கெனவே உள்ளன. சர்வே வண்டியோ புதிய கருவியோ தேவையில்லை.' },
  's2.t': { en: 'Boxes on what matters', ta: 'முக்கியமானவற்றுக்குக் கட்டம்' },
  's2.d': { en: 'Small built-in models draw a box round every building, pole, streetlight and shop sign.', ta: 'ஒவ்வொரு கட்டடம், கம்பம், தெருவிளக்கு, கடைப் பலகையைச் சுற்றியும் கணினியே கட்டம் போடுகிறது.' },
  's3.t': { en: 'A pin on your map', ta: 'வரைபடத்தில் குறி' },
  's3.d': { en: 'The cameras that saw it place it on the city’s own building map.', ta: 'அதைப் படம் பிடித்த கேமராக்களைக் கொண்டு, நகரக் கட்டட வரைபடத்தில் அதன் இடம் குறிக்கப்படுகிறது.' },
  's4.t': { en: 'Checked against the register', ta: 'பதிவேட்டுடன் சரிபார்ப்பு' },
  's4.d': { en: 'Compared with the property register. This one is not in it.', ta: 'சொத்துவரிப் பதிவேட்டுடன் ஒப்பிடப்படுகிறது. இந்தக் கட்டடம் அதில் இல்லை.' },
  's4.d.discrepancy': { en: 'Compared with the property register. This one is in it, but something differs.', ta: 'சொத்துவரிப் பதிவேட்டுடன் ஒப்பிடப்படுகிறது. இந்தக் கட்டடம் அதில் உள்ளது, ஆனால் ஒரு விவரம் வேறுபடுகிறது.' },
  's4.d.matched': { en: 'Compared with the property register. This one matches it — nothing to fix.', ta: 'சொத்துவரிப் பதிவேட்டுடன் ஒப்பிடப்படுகிறது. இந்தக் கட்டடம் பதிவுடன் பொருந்துகிறது — சரிசெய்ய எதுவும் இல்லை.' },
  's5.t': { en: 'Work goes to the right zone', ta: 'உரிய மண்டலத்துக்குப் பணி' },
  's5.d': { en: 'A work order is raised and routed to its zone and ward.', ta: 'பணி ஆணை உருவாகி, அதன் மண்டலத்துக்கும் வார்டுக்கும் தானாகச் செல்கிறது.' },
  's6.t': { en: 'Verified on site', ta: 'நேரில் சரிபார்க்கப்பட்டது' },
  's6.d': { en: 'A field officer visits, takes a photo and closes it.', ta: 'களப் பணியாளர் நேரில் சென்று, படம் எடுத்து, பணியை முடிக்கிறார்.' },
  // D79: steps 5–6 when this building has no real work order / field visit: an example of the flow, labelled so
  's5.d.ex': { en: 'Example flow — no real work order for this building. When a building is not in the register or differs, an order is raised and routed to its zone and ward.', ta: 'உதாரண நடைமுறை — இந்தக் கட்டடத்துக்கு உண்மையான பணி ஆணை இல்லை. பதிவேட்டில் இல்லாத அல்லது வேறுபடும் கட்டடத்துக்குப் பணி ஆணை உருவாகி, அதன் மண்டலம், வார்டுக்குச் செல்கிறது.' },
  's6.d.ex': { en: 'Example flow — no real site visit for this building. A field officer visits, takes a photo and closes the order.', ta: 'உதாரண நடைமுறை — இந்தக் கட்டடத்துக்கு உண்மையான நேரடி ஆய்வு இல்லை. களப் பணியாளர் நேரில் சென்று, படம் எடுத்து, பணியை முடிக்கிறார்.' },
  'v.photo': { en: 'Street View photo frame', ta: 'Street View படச் சட்டம்' },
  'v.photoLive': { en: 'The real Street View photo', ta: 'உண்மையான Street View படம்' },
  'v.photoNote': { en: 'The photo itself opens live in the app (© Google)', ta: 'படம் ஆப்பில் நேரடியாகத் திறக்கும் (© Google)' },
  'v.attrib': { en: 'Imagery © Google', ta: 'படம் © Google' },
  'v.boxes': { en: '{n} buildings boxed in this photo', ta: 'இந்தப் படத்தில் {n} கட்டடங்களுக்குக் கட்டம்' },
  'v.building': { en: 'Building', ta: 'கட்டடம்' },
  'v.thisOne': { en: 'This building', ta: 'இந்தக் கட்டடம்' },
  'v.register': { en: 'Property register', ta: 'சொத்துவரிப் பதிவேடு' },
  'v.searching': { en: 'Searching…', ta: 'தேடுகிறது…' },
  'v.notIn': { en: 'Not in register', ta: 'பதிவேட்டில் இல்லை' },
  'v.synthetic': { en: 'Synthetic register (demo)', ta: 'மாதிரிப் பதிவேடு (டெமோ)' },
  'v.wo': { en: 'Work order', ta: 'பணி ஆணை' },
  'v.woKind': { en: 'Not in the property register', ta: 'சொத்துவரிப் பதிவேட்டில் இல்லை' },
  'v.zone': { en: '{zone} zone', ta: '{zone} மண்டலம்' },
  'v.ward': { en: 'Ward {n}', ta: 'வார்டு {n}' },
  'v.verified': { en: 'Verified', ta: 'சரிபார்க்கப்பட்டது' },
  'v.visit': { en: 'Site visit · photo taken', ta: 'நேரில் ஆய்வு · படம் எடுக்கப்பட்டது' },
  'v.step': { en: 'Step {n} of 6', ta: 'படி {n} / 6' },
  // D79: the story pool — each candidate's own boxes, register result and (real or example) steps 5–6
  'v.sign': { en: 'Shop sign', ta: 'கடைப் பலகை' },
  'v.signText': { en: 'Shop sign “{text}”', ta: 'கடைப் பலகை “{text}”' },
  'v.pole': { en: 'Pole', ta: 'கம்பம்' },
  'v.light': { en: 'Streetlight', ta: 'தெருவிளக்கு' },
  'v.found': { en: 'Found: {list}', ta: 'கண்டறிந்தவை: {list}' },
  'v.sure': { en: '{what} {pct}% sure', ta: '{what} {pct}% உறுதி' },
  'v.differs': { en: 'Differs from register', ta: 'பதிவிலிருந்து வேறுபடுகிறது' },
  'v.matches': { en: 'Matches register', ta: 'பதிவுடன் பொருந்துகிறது' },
  'v.diff.extra_floor': { en: 'More floors than recorded', ta: 'பதிவை விடக் கூடுதல் தளம்' },
  'v.diff.use_change': { en: 'Used differently than recorded', ta: 'பதிவில் உள்ள பயன்பாடு வேறு' },
  'v.diff.area_understated': { en: 'Bigger than recorded', ta: 'பதிவை விடப் பெரியது' },
  'v.diff.location_shift': { en: 'Map pin in a different place', ta: 'வரைபடக் குறி வேறு இடத்தில்' },
  'v.example': { en: 'Example flow', ta: 'உதாரண நடைமுறை' },
  'v.exampleNote': { en: 'Example flow — not real data for this building', ta: 'உதாரண நடைமுறை — இந்தக் கட்டடத்தின் உண்மைத் தரவு அல்ல' },
  'v.woExample': { en: 'Work order (example)', ta: 'பணி ஆணை (உதாரணம்)' },
  'v.woNone': { en: 'None raised for this building', ta: 'இந்தக் கட்டடத்துக்கு உருவாக்கப்படவில்லை' },
  'v.wouldGo': { en: 'would go to {where}', ta: '{where} செல்லும்' },
  'v.visitEx': { en: 'Example: site visit · photo', ta: 'உதாரணம்: நேரடி ஆய்வு · படம்' },
  'v.result.not_found': { en: 'Not found on site', ta: 'நேரில் காணப்படவில்லை' },
  'v.result.unsure': { en: 'Unsure on site', ta: 'நேரில் உறுதியாகவில்லை' },
  'v.notVisited': { en: 'Not visited yet', ta: 'இன்னும் ஆய்வு செய்யப்படவில்லை' },

  // hierarchy
  'h.eyebrow': { en: 'Built for how a corporation works', ta: 'மாநகராட்சி நடைமுறைக்கு ஏற்றபடி' },
  'h.title': { en: 'Work travels down. Proof comes back up.', ta: 'பணி கீழே செல்கிறது. ஆதாரம் மேலே வருகிறது.' },
  'h.sub': {
    en: 'The same chain as in {city}: {zones} zones, {wards} wards — and it fits any corporation’s zones and wards.',
    ta: '{city} மாநகராட்சியில் உள்ள அதே அமைப்பு: {zones} மண்டலங்கள், {wards} வார்டுகள். எந்த மாநகராட்சிக்கும் பொருந்தும்.',
  },
  'h.subNoData': { en: 'City, zone, ward, field — it fits any corporation’s zones and wards.', ta: 'நகரம், மண்டலம், வார்டு, களம் — எந்த மாநகராட்சிக்கும் பொருந்தும்.' },
  'h.city': { en: 'City', ta: 'நகரம்' },
  'h.city.who': { en: 'Commissioner', ta: 'ஆணையர்' },
  'h.city.does': { en: 'Sets priorities, sees every zone', ta: 'முன்னுரிமை முடிவு, எல்லா மண்டலங்களின் நிலையும்' },
  'h.zone': { en: 'Zone', ta: 'மண்டலம்' },
  'h.zone.who': { en: 'Zonal Officer', ta: 'மண்டல அலுவலர்' },
  'h.zone.does': { en: 'Reviews findings, assigns staff', ta: 'கண்டுபிடிப்புகளைச் சரிபார்த்து, பணியாளர்களை ஒதுக்குகிறார்' },
  'h.ward': { en: 'Ward', ta: 'வார்டு' },
  'h.ward.who': { en: 'Placed automatically', ta: 'தானாக வார்டு ஒதுக்கீடு' },
  'h.ward.does': { en: 'Near a ward border, a person decides', ta: 'வார்டு எல்லை அருகில் இருந்தால், அலுவலரே முடிவு செய்வார்' },
  'h.field': { en: 'Field', ta: 'களம்' },
  'h.field.who': { en: 'Field Officer', ta: 'களப் பணியாளர்' },
  'h.field.does': { en: 'Visits, photographs, closes', ta: 'நேரில் சென்று, படம் எடுத்து, முடிக்கிறார்' },
  'h.down': { en: 'Work order', ta: 'பணி ஆணை' },
  'h.up': { en: 'Photo + result', ta: 'படம் + முடிவு' },

  // bento
  'c.eyebrow': { en: 'What comes with it', ta: 'கூடவே கிடைப்பவை' },
  'c.title': { en: 'Ready for a real office', ta: 'அலுவலகப் பயன்பாட்டுக்குத் தயார்' },
  'c.sub': { en: 'Tap or hover a card to see it work.', ta: 'ஒவ்வொரு அட்டையையும் தொட்டு அது எப்படி இயங்குகிறது என்று பாருங்கள்.' },
  'c.app.t': { en: 'An app on every phone — no app store', ta: 'ஒவ்வொரு போனிலும் ஆப் — Play Store தேவையில்லை' },
  'c.app.d': { en: 'Field staff open a link and tap “Install”. It updates itself and keeps working on a weak network.', ta: 'களப் பணியாளர்கள் ஒரு லிங்கைத் திறந்து “Install” தொட்டால் போதும். தானே அப்டேட் ஆகும், நெட்வொர்க் குறைவாக இருந்தாலும் வேலை செய்யும்.' },
  'c.app.cta': { en: 'Install app', ta: 'ஆப்பை நிறுவுக' },
  'c.app.icon': { en: 'Installed', ta: 'நிறுவப்பட்டது' },
  'c.gis.t': { en: 'Opens in QGIS and ArcGIS', ta: 'QGIS, ArcGIS-இல் நேரடியாகத் திறக்கும்' },
  'c.gis.d': { en: 'A live GIS link and a GeoPackage download, with a personal access key for each person.', ta: 'நேரடி GIS லிங்க், GeoPackage பதிவிறக்கம் — ஒவ்வொருவருக்கும் தனி அணுகல் சாவி.' },
  'c.gis.l1': { en: 'Buildings', ta: 'கட்டடங்கள்' },
  'c.gis.l2': { en: 'Streetlights', ta: 'தெருவிளக்குகள்' },
  'c.gis.l3': { en: 'Work orders', ta: 'பணி ஆணைகள்' },
  'c.audit.t': { en: 'An audit log that can’t be quietly edited', ta: 'யாரும் மறைவாக மாற்ற முடியாத தணிக்கைப் பதிவு' },
  'c.audit.d': { en: 'Who did what, and when. Each entry is chained to the one before, so a change shows.', ta: 'யார், என்ன, எப்போது செய்தார் என்று பதிவாகும். ஒவ்வொரு பதிவும் முந்தையதுடன் இணைந்திருப்பதால், மாற்றினால் உடனே தெரியும்.' },
  'c.audit.r1': { en: 'Work order assigned', ta: 'பணி ஆணை ஒதுக்கப்பட்டது' },
  'c.audit.r2': { en: 'Finding approved', ta: 'கண்டுபிடிப்பு ஏற்கப்பட்டது' },
  'c.audit.r3': { en: 'Site visit recorded', ta: 'நேரில் ஆய்வு பதிவானது' },
  'c.photo.t': { en: 'A photo behind every record', ta: 'ஒவ்வொரு பதிவுக்கும் படச் சான்று' },
  'c.photo.d': { en: 'Every finding keeps the street photo it came from, and every visit adds the officer’s own.', ta: 'ஒவ்வொரு கண்டுபிடிப்புடனும் அதன் தெருப் படம் இருக்கும்; நேரில் ஆய்வு செய்யும் அலுவலர் எடுத்த படமும் சேரும்.' },
  'c.lang.t': { en: 'English and தமிழ்', ta: 'English மற்றும் தமிழ்' },
  'c.lang.d': { en: 'Switch language at the top of this page. Map place names already show in both.', ta: 'இந்தப் பக்கத்தின் மேலே மொழியை மாற்றலாம். வரைபடத்தில் இடப் பெயர்கள் ஏற்கெனவே இரண்டு மொழியிலும் தெரியும்.' },
  'c.tap': { en: 'Tap to see it', ta: 'பார்க்கத் தொடுங்கள்' },

  // proof
  'p.eyebrow': { en: 'Proof', ta: 'ஆதாரம்' },
  'p.title': { en: 'Piloted on {area}', ta: '{area}-இல் பைலட்' },
  'p.sub': { en: 'Open the pilot as the Commissioner — read only, nothing is saved.', ta: 'ஆணையர் பார்வையில் பைலட்டைத் திறந்து பாருங்கள் — பார்வைக்கு மட்டும், எதுவும் சேமிக்கப்படாது.' },
  'p.buildings': { en: 'Buildings checked', ta: 'சரிபார்த்த கட்டடங்கள்' },
  'p.assets': { en: 'Poles and streetlights found', ta: 'கண்டறிந்த கம்பங்கள், தெருவிளக்குகள்' },
  'p.notIn': { en: 'Not in the register', ta: 'பதிவேட்டில் இல்லாதவை' },
  'p.dark': { en: 'Possible dark stretches', ta: 'இருட்டாக இருக்கக்கூடிய பகுதிகள்' },
  'p.explore': { en: 'Explore the pilot', ta: 'பைலட்டைப் பாருங்கள்' },
  'p.note': { en: 'Live from the app’s database. The registers are synthetic demo data.', ta: 'ஆப்பின் தரவுத்தளத்திலிருந்து நேரடியாக. பதிவேடுகள் மாதிரி (டெமோ) தரவு.' },
  'p.error': { en: 'The pilot numbers can’t be loaded right now.', ta: 'பைலட் எண்ணிக்கைகளை இப்போது காட்ட முடியவில்லை.' },

  // footer
  'f.tag': { en: 'Street survey for city corporations', ta: 'மாநகராட்சிகளுக்கான தெரு ஆய்வு' },
  'f.data': { en: 'Data', ta: 'தரவு' },
  'f.sv': { en: 'Street View imagery © Google', ta: 'Street View படங்கள் © Google' },
  'f.osm': { en: 'Streets and buildings © OpenStreetMap contributors (ODbL)', ta: 'தெருக்கள், கட்டடங்கள் © OpenStreetMap பங்களிப்பாளர்கள் (ODbL)' },
  'f.overture': { en: 'Building outlines © Overture Maps Foundation', ta: 'கட்டட வரைபடங்கள் © Overture Maps Foundation' },
  'f.wards': { en: 'Ward boundaries: OpenCity, Coimbatore Wards Map 2024', ta: 'வார்டு எல்லைகள்: OpenCity, Coimbatore Wards Map 2024' },
  'f.synthetic': { en: 'The property and streetlight registers are synthetic demo data. Prototype.', ta: 'சொத்துவரி, தெருவிளக்குப் பதிவேடுகள் மாதிரி (டெமோ) தரவு. இது முன்மாதிரி.' },
  'f.top': { en: 'Back to top', ta: 'மேலே செல்ல' },
} as const

export const useT = makeT(S)

/** D78: the pilot's zone and department names come from the API in English; on the Tamil page the usual Tamil name */
const ZONE_TA: Record<string, string> = { North: 'வடக்கு', South: 'தெற்கு', East: 'கிழக்கு', West: 'மேற்கு', Central: 'மத்திய' }
const DEPT_TA: [RegExp, string][] = [[/revenue/i, 'வருவாய்'], [/electrical/i, 'மின் பொறியியல்'], [/town planning/i, 'நகரமைப்பு']]
export function useNames() {
  const lang = useLang((s) => s.lang)
  return {
    zone: (z: string | null | undefined) => (z ? (lang === 'ta' ? ZONE_TA[z] ?? z : z) : ''),
    dept: (d: string | null | undefined) => (d ? (lang === 'ta' ? DEPT_TA.find(([r]) => r.test(d))?.[1] ?? d : d) : ''),
  }
}
export type Key = keyof typeof S
/** D78: the whole table (docs/landing_tamil_strings.md is written from it) */
export const STRINGS = S
