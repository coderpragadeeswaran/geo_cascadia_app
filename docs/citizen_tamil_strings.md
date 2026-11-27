# Owner self-check page — English → Tamil strings (for review)

Written for Praga to check and correct the Tamil of the citizen self-check link (D85): the owner's page (Tamil by
default, English switch) and the message an office sends with the link. Generated from
`web/src/pages/owner/strings.ts` by `web/scripts/citizen-tamil-strings.ts` — **the .ts file is the source**:
corrections go there (or into the "Correction" column below, and they are copied over), then this file is generated again.

**How the Tamil is written:** the same plain spoken-official Tamil as the landing page (docs/landing_tamil_strings.md),
written for a property owner rather than an officer: polite plural (சொல்லுங்கள், பாருங்கள்), short sentences, no
office jargon. Common words people use are kept: லிங்க். Names from the data (street, corporation, zone) stay as the
data has them; the corporation name in the message is the English name from the database.

**Key terms used throughout:** property = சொத்து · property register = சொத்துவரிப் பதிவேடு · street photo = தெருப்
புகைப்படம் · floor = தளம் · shop = கடை · house = வீடு · reference number = குறிப்பு எண் · zone office = மண்டல அலுவலகம் ·
corporation = மாநகராட்சி.

`{n}`, `{zone}`, `{s}`, `{d}`, `{what}`, `{corp}`, `{street}`, `{url}`, `{place}`, `{seen}`, `{reg}`, `{bldg}` are filled
in by the page. **D86:** the message now says why, from the order's real finding — `msg.diff` (a difference: `{seen}` and
`{reg}` are built from the `u.*` / `cmp.*` words, comma-separated), `msg.new` (not in the register; `{bldg}` is a
`bldg.*` phrase) or `msg.plain` (nothing to compare). Rows marked **new** are the D86 additions to review.

## Top bar

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `top.title` | Property check | சொத்து சரிபார்ப்பு | |
| `top.lang` | தமிழ் | English | |
| `top.langLabel` | Switch to Tamil | ஆங்கிலத்துக்கு மாற்று | |
| `top.toNight` | Switch to dark theme | இருண்ட நிறத்துக்கு மாற்று | |
| `top.toDay` | Switch to light theme | வெளிச்ச நிறத்துக்கு மாற்று | |

## The property

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `intro` | The corporation checked this property from street photos. Please tell us if what we found is correct. It takes one minute. | மாநகராட்சி இந்தச் சொத்தைத் தெருப் புகைப்படங்கள் மூலம் சரிபார்த்தது. நாங்கள் கண்டது சரியா என்று சொல்லுங்கள். ஒரு நிமிடம் போதும். | |
| `place.ward` | Ward {n} | வார்டு {n} | |
| `place.zone` | {zone} zone | {zone} மண்டலம் | |
| `photo.alt` | Street photo of the property | சொத்தின் தெருப் புகைப்படம் | |
| `photo.none` | No street photo for this place. | இந்த இடத்துக்குத் தெருப் புகைப்படம் இல்லை. | |
| `photo.later` | The photo can’t be shown right now. | இப்போது புகைப்படத்தைக் காட்ட முடியவில்லை. | |

## What was found

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `found.title` | What we found | நாங்கள் கண்டது | |
| `found.commercial` | A shop / business | கடை / வணிகம் | |
| `found.residential` | A house | வீடு | |
| `found.mixed` | Shop and house | கடையும் வீடும் | |
| `found.institutional` | An institution | நிறுவனம் | |
| `found.industrial` | Industrial | தொழிற்சாலை | |
| `found.under_construction` | Being built | கட்டுமானத்தில் உள்ளது | |
| `found.other` | Other use | பிற பயன்பாடு | |
| `found.building` | A building | ஒரு கட்டடம் | |
| `found.floor1` | 1 floor | 1 தளம் | |
| `found.floors` | {n} floors | {n} தளங்கள் | |
| `found.sign` | sign: “{s}” | பெயர்ப்பலகை: “{s}” | |
| `kind.not_in_register` | A building not in the property register | சொத்துவரிப் பதிவேட்டில் இல்லாத கட்டடம் | |
| `kind.extra_floor` | More floors than recorded | பதிவில் உள்ளதைவிட அதிக தளங்கள் | |
| `kind.use_change` | Used differently than recorded | பதிவில் உள்ளதைவிட வேறு பயன்பாடு | |
| `kind.bigger_area` | Bigger than the recorded area | பதிவில் உள்ளதைவிடப் பெரிய பரப்பு | |
| `kind.wrong_pin` | The register’s location may be wrong | பதிவேட்டில் உள்ள இடம் தவறாக இருக்கலாம் | |

## The question and “Something is wrong”

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `q` | Is this correct? | இது சரியா? | |
| `yes` | Yes, correct | ஆம், சரி | |
| `no` | Something is wrong | ஏதோ தவறு உள்ளது | |
| `what.title` | What is wrong? | எது தவறு? | |
| `what.hint` | Choose one or more. | ஒன்றோ அதற்கு மேலோ தேர்ந்தெடுங்கள். | |
| `what.floors` | Number of floors | தளங்களின் எண்ணிக்கை | |
| `what.use` | How it is used | பயன்பாடு | |
| `what.not_mine` | Not my building | இது என் கட்டடம் இல்லை | |
| `what.other` | Something else | வேறு ஏதாவது | |
| `floors.q` | How many floors? | எத்தனை தளங்கள்? | |
| `floors.less` | One floor less | ஒரு தளம் குறைவு | |
| `floors.more` | One floor more | ஒரு தளம் கூடுதல் | |
| `use.q` | What is it used for? | எதற்குப் பயன்படுகிறது? | |
| `use.shop` | Shop | கடை | |
| `use.house` | House | வீடு | |
| `use.mixed` | Both | இரண்டும் | |
| `use.other` | Other | பிற | |
| `photo.add` | Add a photo (optional) | புகைப்படம் சேர்க்கவும் (விருப்பம்) | |
| `photo.change` | Change photo | புகைப்படத்தை மாற்று | |
| `photo.remove` | Remove | நீக்கு | |
| `photo.busy` | Preparing the photo… | புகைப்படம் தயாராகிறது… | |
| `note.label` | Note (optional) | குறிப்பு (விருப்பம்) | |
| `note.ph` | Tell us in a few words | சில வார்த்தைகளில் சொல்லுங்கள் | |
| `phone.label` | Your phone (optional) | உங்கள் தொலைபேசி எண் (விருப்பம்) | |
| `phone.hint` | Only the corporation office sees it, to call you back if needed. | தேவைப்பட்டால் உங்களைத் தொடர்புகொள்ள மாநகராட்சி அலுவலகம் மட்டுமே இதைப் பார்க்கும். | |
| `send` | Send | அனுப்பு | |
| `sending` | Sending… | அனுப்புகிறது… | |
| `back` | Back | பின்செல் | |

## After the answer

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `thanks.title` | Thank you | நன்றி | |
| `thanks.yes` | You confirmed the details. The corporation has your answer. | விவரங்கள் சரி என்று உறுதிசெய்தீர்கள். உங்கள் பதில் மாநகராட்சிக்குச் சென்றுவிட்டது. | |
| `thanks.no` | You told us what is wrong. An officer will look at it. | எது தவறு என்று சொன்னீர்கள். ஒரு அலுவலர் இதைப் பார்ப்பார். | |
| `ref` | Reference number | குறிப்பு எண் | |
| `ref.keep` | Keep this number if you contact the office. | அலுவலகத்தைத் தொடர்புகொள்ளும்போது இந்த எண்ணைக் குறிப்பிடுங்கள். | |
| `done.title` | Your answer | உங்கள் பதில் | |
| `done.on` | Sent on {d} | {d} அன்று அனுப்பப்பட்டது | |
| `done.yes` | Yes, correct | ஆம், சரி | |
| `done.no` | Something is wrong: {what} | தவறு உள்ளது: {what} | |
| `done.once` | This link takes one answer. To change it, contact your zone office. | இந்த லிங்கில் ஒரே ஒரு பதில்தான் அனுப்ப முடியும். மாற்ற வேண்டுமானால் உங்கள் மண்டல அலுவலகத்தைத் தொடர்புகொள்ளுங்கள். | |

## Closed links and errors

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `expired.title` | This link has expired | இந்த லிங்கின் காலம் முடிந்துவிட்டது | |
| `expired.body` | Links work for 15 days. Ask the corporation office for a new one. | லிங்க் 15 நாட்கள் மட்டுமே செல்லும். புதிய லிங்கை மாநகராட்சி அலுவலகத்திடம் கேளுங்கள். | |
| `revoked.title` | This link is no longer active | இந்த லிங்க் இப்போது செயலில் இல்லை | |
| `revoked.body` | The office cancelled it, perhaps because a newer link was sent. | அலுவலகம் இதை ரத்து செய்துவிட்டது; புதிய லிங்க் அனுப்பப்பட்டிருக்கலாம். | |
| `bad.title` | This link is not valid | இந்த லிங்க் செல்லாது | |
| `bad.body` | Check that the whole link was copied, or ask the office to send it again. | முழு லிங்கும் சரியாக நகலெடுக்கப்பட்டதா என்று பாருங்கள், அல்லது அலுவலகத்திடம் மீண்டும் அனுப்பச் சொல்லுங்கள். | |
| `err.net` | Couldn’t connect. Check your internet and try again. | இணைக்க முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயலுங்கள். | |
| `err.many` | Too many tries. Please wait 15 minutes. | அதிக முறை முயன்றுவிட்டீர்கள். 15 நிமிடம் கழித்து முயலுங்கள். | |
| `err.check` | Please check your answer and try again. | உங்கள் பதிலைச் சரிபார்த்து மீண்டும் முயலுங்கள். | |
| `err.photo` | This photo can’t be used. Please choose another. | இந்தப் புகைப்படத்தைப் பயன்படுத்த முடியாது. வேறொன்றைத் தேர்ந்தெடுங்கள். | |
| `err.phone` | The phone number doesn’t look right. | தொலைபேசி எண் சரியாக இல்லை. | |
| `retry` | Try again | மீண்டும் முயல்க | |

## Footer

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `privacy` | This page shows only this property. No names are shown. | இந்தப் பக்கம் இந்தச் சொத்தை மட்டுமே காட்டுகிறது. எந்தப் பெயரும் காட்டப்படாது. | |
| `expires` | This link works until {d}. | இந்த லிங்க் {d} வரை செல்லும். | |

## The comparison at the top: what was recorded / what the register shows (new in D86)

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `cmp.seen` **new** | We recorded | நாங்கள் பதிவு செய்தது | |
| `cmp.reg` **new** | Register shows | பதிவேட்டில் உள்ளது | |
| `cmp.notInReg` **new** | Not in the property register | சொத்துவரிப் பதிவேட்டில் இல்லை | |
| `cmp.noUse` **new** | use not recorded | பயன்பாடு பதிவில் இல்லை | |
| `cmp.noFloors` **new** | floors not recorded | தளங்கள் பதிவில் இல்லை | |
| `cmp.area` **new** | about {n} m² | சுமார் {n} ச.மீ. | |
| `cmp.pin` **new** | location about {n} m away | சுமார் {n} மீ தொலைவில் உள்ள இடம் | |
| `cmp.floor1` **new** | 1 floor | 1 தளம் | |
| `cmp.floors` **new** | {n} floors | {n} தளங்கள் | |
| `cmp.sample` **new** | Register: sample data (no real register provided) | பதிவேடு: மாதிரித் தரவு (உண்மையான பதிவேடு வழங்கப்படவில்லை) | |
| `u.commercial` **new** | Shop | கடை | |
| `u.residential` **new** | House | வீடு | |
| `u.mixed` **new** | Shop + house | கடை + வீடு | |
| `u.institutional` **new** | Institution | நிறுவனம் | |
| `u.industrial` **new** | Industrial | தொழிற்சாலை | |
| `u.under_construction` **new** | Being built | கட்டுமானத்தில் | |
| `u.other` **new** | Other use | பிற பயன்பாடு | |
| `bldg.commercial` **new** | a shop building | ஒரு வணிகக் கட்டடம் | |
| `bldg.residential` **new** | a residential building | ஒரு குடியிருப்புக் கட்டடம் | |
| `bldg.mixed` **new** | a shop-and-house building | கடையும் வீடும் உள்ள ஒரு கட்டடம் | |
| `bldg.institutional` **new** | an institutional building | ஒரு நிறுவனக் கட்டடம் | |
| `bldg.industrial` **new** | an industrial building | ஒரு தொழிற்சாலைக் கட்டடம் | |
| `bldg.under_construction` **new** | a building under construction | கட்டுமானத்தில் உள்ள ஒரு கட்டடம் | |
| `bldg.other` **new** | a building | ஒரு கட்டடம் | |

## The message offices send (WhatsApp / Copy; Tamil first, then English) — rewritten in D86 to say why

| Key | English | தமிழ் | Correction |
|---|---|---|---|
| `msg.place` **new** | {street}, Ward {n} | {street}, வார்டு {n} | |
| `msg.diff` **new** | {corp} street survey recorded your property at {place} as: {seen}. Our property register shows: {reg}. Please confirm or correct within 15 days: {url} | {corp} தெரு ஆய்வில், {place} இல் உள்ள உங்கள் சொத்து இவ்வாறு பதிவானது: {seen}. எங்கள் சொத்துவரிப் பதிவேட்டில் உள்ளது: {reg}. 15 நாட்களுக்குள் உறுதிசெய்யவும் அல்லது திருத்தவும்: {url} | |
| `msg.new` **new** | {corp} street survey recorded {bldg} at {place} that we could not find in our property register. Please confirm the details: {url} | {corp} தெரு ஆய்வில், {place} இல் {bldg} பதிவானது; அதை எங்கள் சொத்துவரிப் பதிவேட்டில் காண முடியவில்லை. விவரங்களை உறுதிசெய்யவும்: {url} | |
| `msg.plain` **new** | {corp} street survey looked at your property at {place}. Some details may differ from our property register. Please confirm or correct within 15 days: {url} | {corp} தெரு ஆய்வில், {place} இல் உள்ள உங்கள் சொத்தைப் பார்த்தோம். சில விவரங்கள் எங்கள் சொத்துவரிப் பதிவேட்டிலிருந்து வேறுபடலாம். 15 நாட்களுக்குள் உறுதிசெய்யவும் அல்லது திருத்தவும்: {url} | |
| `msg.street` **new** | your street | உங்கள் தெரு | |
| `msg.corp` **new** | The corporation | மாநகராட்சி | |


110 strings.
