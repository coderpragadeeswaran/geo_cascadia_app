# Field app — English → Tamil strings (for review)

Written for Praga to check and correct the Tamil of the field staff's phone app (D87): every screen, step, button and
message a field officer sees. Generated from `web/src/lib/fieldT.ts` by `web/scripts/field-tamil-strings.ts` —
**the .ts file is the source**: corrections go there (or into the "Correction" column below, and they are copied over),
then this file is generated again.

**How it works:** Tamil is the default for field staff; the "EN / தமிழ்" button in the field app's top bar switches, and
the choice is saved for the user (and on the phone). Head office and zonal offices are not affected: their app stays
English. Texts the server writes (the job's question, finding titles, due labels, notification titles) are translated
from the server's fixed templates (the "texts written by the server" group); street names, people and zones stay as the
data has them. Anything not in this table shows in English.

**How the Tamil is written:** the same plain spoken-official Tamil as the landing and owner pages
(docs/landing_tamil_strings.md, docs/citizen_tamil_strings.md): short sentences, polite plural (பாருங்கள், சொல்லுங்கள்),
icon-led screens; common English words people use are kept (GPS, Google Maps, ஆப், போன், சிக்னல், நெட்வொர்க்).

**Key terms:** job = பணி · visit = வருகை / பார்வையிடு · zonal office = மண்டல அலுவலகம் · property register = சொத்துவரிப்
பதிவேடு · asset register = சொத்துப் பதிவேடு · floor = தளம் · photo = புகைப்படம் · due = கெடு · overdue = தாமதம் ·
pole = மின்கம்பம் · streetlight = தெருவிளக்கு · owner = உரிமையாளர்.

`{n}`, `{m}`, `{s}`, `{d}`, `{a}`, `{b}`, `{k}`, `{u}`, `{f}`, `{w}`, `{x}`, `{r}`, `{km}`, `{street}`, `{use}` are filled in by the app.

## Top bar, language, account

| English | தமிழ் | Correction |
|---|---|---|
| My jobs | என் பணிகள் | |
| Switch to Daylight | வெளிச்ச நிறத்துக்கு மாற்று | |
| Switch to Night | இருண்ட நிறத்துக்கு மாற்று | |
| Language | மொழி | |
| Switch to English | ஆங்கிலத்துக்கு மாற்று | |
| Switch to Tamil | தமிழுக்கு மாற்று | |
| Sign out | வெளியேறு | |
| Change password | கடவுச்சொல்லை மாற்று | |
| Role | பணிப் பொறுப்பு | |
| Department | துறை | |
| Zone | மண்டலம் | |
| Corporation | மாநகராட்சி | |
| Today card | இன்றைய அட்டை | |
| On | இயக்கம் | |
| Off | நிறுத்தம் | |

## My jobs

| English | தமிழ் | Correction |
|---|---|---|
| Waiting to send ({n}) | அனுப்பக் காத்திருக்கிறது ({n}) | |
| Send now | இப்போது அனுப்பு | |
| Loading your jobs… | உங்கள் பணிகள் ஏற்றப்படுகின்றன… | |
| {n} job to visit | பார்வையிட {n} பணி | |
| {n} jobs to visit | பார்வையிட {n} பணிகள் | |
| Nothing to visit | பார்வையிட எதுவும் இல்லை | |
| Couldn’t load your jobs. | உங்கள் பணிகளை ஏற்ற முடியவில்லை. | |
| Try again | மீண்டும் முயல்க | |
| An answer | ஒரு பதில் | |
| {s}: not sent. | {s}: அனுப்பப்படவில்லை. | |
| Remove this answer from the phone | இந்தப் பதிலைப் போனிலிருந்து நீக்கு | |
| Finding where you are… | நீங்கள் இருக்கும் இடத்தைக் கண்டறிகிறது… | |
| Location needs the app’s secure (https) address. | இருப்பிடம் அறிய ஆப்பின் பாதுகாப்பான (https) முகவரி தேவை. | |
| Location is not allowed for this app. | இந்த ஆப்புக்கு இருப்பிட அனுமதி இல்லை. | |
| Location is not available right now. | இப்போது இருப்பிடம் கிடைக்கவில்லை. | |
| Jobs to visit | பார்வையிட வேண்டிய பணிகள் | |
| All done. New jobs appear here when your zonal office sends them. | எல்லாம் முடிந்தது. மண்டல அலுவலகம் புதிய பணிகளை அனுப்பும்போது இங்கே தெரியும். | |
| Done | முடிந்தவை | |
| Jobs done | முடிந்த பணிகள் | |
| Questions from your zonal office | மண்டல அலுவலகத்தின் கேள்விகள் | |
| Loading… | ஏற்றப்படுகிறது… | |
| {n} question waiting for your answer | உங்கள் பதிலுக்காக {n} கேள்வி காத்திருக்கிறது | |
| {n} questions waiting for your answer | உங்கள் பதிலுக்காக {n} கேள்விகள் காத்திருக்கின்றன | |
| No questions waiting | காத்திருக்கும் கேள்விகள் இல்லை | |
| Couldn’t load them. | அவற்றை ஏற்ற முடியவில்லை. | |
| Waiting for your answer | உங்கள் பதிலுக்காகக் காத்திருக்கிறது | |
| Answered: {a} | பதில்: {a} | |
| This place | இந்த இடம் | |
| Stop {n} | நிறுத்தம் {n} | |
| due {d} | கெடு {d} | |
| Verified ✓ | சரிபார்க்கப்பட்டது ✓ | |
| Streetlight | தெருவிளக்கு | |
| Pole | மின்கம்பம் | |
| Building | கட்டடம் | |
| {use} on {street} | {street} இல் {use} | |

## Status chips

| English | தமிழ் | Correction |
|---|---|---|
| Not sent | அனுப்பப்படவில்லை | |
| Waiting to send | அனுப்பக் காத்திருக்கிறது | |
| Sent | அனுப்பப்பட்டது | |
| To visit | பார்வையிட வேண்டும் | |
| Overdue | தாமதம் | |
| Overdue · {x} | தாமதம் · {x} | |

## Today card

| English | தமிழ் | Correction |
|---|---|---|
| Today | இன்று | |
| Today: | இன்று: | |
| job | பணி | |
| jobs | பணிகள் | |
| due soon | விரைவில் கெடு | |
| overdue | தாமதம் | |
| Stop reading | படிப்பதை நிறுத்து | |
| Listen | கேள் | |
| Hide until tomorrow | நாளை வரை மறை | |

## Today's route

| English | தமிழ் | Correction |
|---|---|---|
| Today's route | இன்றைய பயணம் | |
| {n} visit · ~{km} km | {n} வருகை · ~{km} கி.மீ | |
| {n} visits · ~{km} km | {n} வருகைகள் · ~{km} கி.மீ | |
| Shortest order from you, in a straight line | உங்கள் இடத்திலிருந்து குறுகிய வரிசை (நேர்கோட்டில்) | |
| Shortest order from {x}, in a straight line | {x} இலிருந்து குறுகிய வரிசை (நேர்கோட்டில்) | |
| Shortest order, in a straight line | குறுகிய வரிசை (நேர்கோட்டில்) | |
| Start route | பயணத்தைத் தொடங்கு | |
| Route with {n} stops | வழி: {n} நிறுத்தங்கள் | |

## One job (pole, streetlight, dark stretch)

| English | தமிழ் | Correction |
|---|---|---|
| Couldn’t open this job. Go back and try again. | இந்தப் பணியைத் திறக்க முடியவில்லை. பின்சென்று மீண்டும் முயலுங்கள். | |
| Look | பார் | |
| Answer | பதில் | |
| Add | சேர் | |
| Confirm | உறுதி | |
| Yes | ஆம் | |
| No | இல்லை | |
| Not sure | உறுதியில்லை | |
| Different | வேறுபட்டது | |
| It didn’t send. Try again. | அனுப்ப முடியவில்லை. மீண்டும் முயலுங்கள். | |
| Step {n} of {m} · {s} | படி {n} / {m} · {s} | |
| Back | பின்செல் | |
| Next | அடுத்து | |
| Send | அனுப்பு | |
| Steps | படிகள் | |
| A stretch of road: the plan shows where it runs. | ஒரு சாலைப் பகுதி: அது எங்கே செல்கிறது என்று வரைபடம் காட்டுகிறது. | |
| Open in Google Maps | Google Maps-இல் திற | |
| Your answer | உங்கள் பதில் | |
| Answering checks where you are. | பதில் அளிக்கும்போது நீங்கள் இருக்கும் இடம் சரிபார்க்கப்படும். | |
| Both are optional. | இரண்டும் விருப்பத்துக்குரியவை. | |
| Preparing the photo… | புகைப்படம் தயாராகிறது… | |
| Take a photo | புகைப்படம் எடு | |
| Your photo | உங்கள் புகைப்படம் | |
| Retake | மீண்டும் எடு | |
| Remove | நீக்கு | |
| Note | குறிப்பு | |
| Anything the office should know | அலுவலகம் தெரிந்துகொள்ள வேண்டியது ஏதாவது | |
| Found | கிடைத்தது | |
| Checking… | சரிபார்க்கிறது… | |
| Place | இடம் | |
| Location | இருப்பிடம் | |
| Photo | புகைப்படம் | |
| None | இல்லை | |
| It is saved as answered off site. | இது “இடத்தில் இல்லாமல் பதில்” என்று சேமிக்கப்படும். | |
| Change | மாற்று | |
| Change: {k} | மாற்று: {k} | |
| Answered on site ✓ | இடத்திலேயே பதில் ✓ | |
| Answered on site | இடத்திலேயே பதில் | |
| Answered off site | இடத்தில் இல்லாமல் பதில் | |
| {s}: your answer is with your zonal office. | {s}: உங்கள் பதில் மண்டல அலுவலகத்துக்குச் சென்றுவிட்டது. | |
| No signal right now. Your answer is kept on this phone and goes by itself when the network is back. | இப்போது சிக்னல் இல்லை. உங்கள் பதில் இந்தப் போனில் இருக்கும்; நெட்வொர்க் வந்ததும் தானாகச் செல்லும். | |
| Back to my jobs | என் பணிகளுக்குத் திரும்பு | |
| Job | பணி | |
| Your answer is waiting to send. It goes by itself when the network is back. | உங்கள் பதில் அனுப்பக் காத்திருக்கிறது. நெட்வொர்க் வந்ததும் தானாகச் செல்லும். | |
| Your answer: | உங்கள் பதில்: | |
| Your zonal office takes it from here. | இனி மண்டல அலுவலகம் இதைப் பார்த்துக்கொள்ளும். | |
| History of this place | இந்த இடத்தின் வரலாறு | |
| Couldn’t load the history. | வரலாற்றை ஏற்ற முடியவில்லை. | |

## Review questions from the zonal office

| English | தமிழ் | Correction |
|---|---|---|
| Loading the question… | கேள்வி ஏற்றப்படுகிறது… | |
| Note (optional) | குறிப்பு (விருப்பம்) | |
| “Not sure” sends it back to your zonal office with your note. | “உறுதியில்லை” என்றால் உங்கள் குறிப்புடன் மண்டல அலுவலகத்துக்குத் திரும்பச் செல்லும். | |
| Undo | திரும்பப் பெறு | |
| Couldn’t undo. | திரும்பப் பெற முடியவில்லை. | |
| The question | கேள்வி | |

## The building visit (Field helper)

| English | தமிழ் | Correction |
|---|---|---|
| You’re at the building | நீங்கள் கட்டடத்தின் அருகில் இருக்கிறீர்கள் | |
| You’re {d} away | நீங்கள் {d} தொலைவில் இருக்கிறீர்கள் | |
| Weak GPS: you can send, the visit is marked “weak GPS”. | GPS பலவீனமாக உள்ளது: அனுப்பலாம்; வருகை “பலவீனமான GPS” என்று குறிக்கப்படும். | |
| Walk within {r} m of the building’s front to send. | அனுப்ப, கட்டடத்தின் முன்பக்கத்திலிருந்து {r} மீ-க்குள் வாருங்கள். | |
| The camera needs the app’s secure (https) address. | கேமராவுக்கு ஆப்பின் பாதுகாப்பான (https) முகவரி தேவை. | |
| Camera is not allowed. Allow it in the browser’s site settings, then try again. | கேமரா அனுமதி இல்லை. உலாவியின் தள அமைப்புகளில் அனுமதித்து மீண்டும் முயலுங்கள். | |
| The camera could not start. Close other camera apps and try again. | கேமரா தொடங்கவில்லை. மற்ற கேமரா ஆப்களை மூடி மீண்டும் முயலுங்கள். | |
| The photo couldn’t be made. Try again. | புகைப்படம் எடுக்க முடியவில்லை. மீண்டும் முயலுங்கள். | |
| Camera | கேமரா | |
| Camera view | கேமரா காட்சி | |
| Close the camera | கேமராவை மூடு | |
| Take the photo | புகைப்படம் எடு | |
| Shop | கடை | |
| House | வீடு | |
| Mixed | கடை + வீடு | |
| Other | பிற | |
| Shop / business | கடை / வணிகம் | |
| Institution | நிறுவனம் | |
| Industrial | தொழிற்சாலை | |
| Being built | கட்டுமானத்தில் | |
| Building is gone | கட்டடம் இல்லை | |
| Can’t reach it | அங்கே செல்ல முடியவில்லை | |
| Wrong place on the map | வரைபடத்தில் தவறான இடம் | |
| Is this the building? | இதுதான் அந்தக் கட்டடமா? | |
| This is the building | இதுதான் அந்தக் கட்டடம் | |
| Can’t find it | கண்டுபிடிக்க முடியவில்லை | |
| Why? | ஏன்? | |
| Say why in a few words | சில வார்த்தைகளில் காரணம் சொல்லுங்கள் | |
| Why you can’t find it | ஏன் கண்டுபிடிக்க முடியவில்லை | |
| How many floors? | எத்தனை தளங்கள்? | |
| Count from the street, the ground floor too. | தெருவிலிருந்து எண்ணுங்கள்; தரைத்தளத்தையும் சேர்த்து. | |
| Floors | தளங்கள் | |
| One floor less | ஒரு தளம் குறைவு | |
| One floor more | ஒரு தளம் கூடுதல் | |
| The system saw {n}. | கணினி கண்டது: {n}. | |
| What is it used for? | எதற்குப் பயன்படுகிறது? | |
| Use | பயன்பாடு | |
| Photo of the spot | அந்த இடத்தின் புகைப்படம் | |
| Photo of the signboard or front | பெயர்ப்பலகை அல்லது முன்பக்கப் புகைப்படம் | |
| Open camera | கேமராவைத் திற | |
| Taken now with the camera; time and place are saved with it. | இப்போதே கேமராவில் எடுக்கப்படுகிறது; நேரமும் இடமும் சேர்த்துச் சேமிக்கப்படும். | |
| Anything to add? | சேர்க்க ஏதாவது உள்ளதா? | |
| Optional note | குறிப்பு (விருப்பம்) | |
| Not found | கிடைக்கவில்லை | |
| {n} floor | {n} தளம் | |
| {n} floors | {n} தளங்கள் | |
| It couldn’t be saved on this phone. Try again. | இந்தப் போனில் சேமிக்க முடியவில்லை. மீண்டும் முயலுங்கள். | |
| Step {n} of {m} | படி {n} / {m} | |
| I’m here | நான் வந்துவிட்டேன் | |
| Look for this building | இந்தக் கட்டடத்தைத் தேடுங்கள் | |
| Navigate | வழிகாட்டு | |
| Saved with your zonal office. | மண்டல அலுவலகத்தில் சேமிக்கப்பட்டது. | |
| Not sent: {m} | அனுப்பப்படவில்லை: {m} | |
| it was refused. | ஏற்கப்படவில்லை. | |
| No signal right now — it goes by itself when the network is back. | இப்போது சிக்னல் இல்லை — நெட்வொர்க் வந்ததும் தானாகச் செல்லும். | |
| Saving… | சேமிக்கிறது… | |
| Sent ✓ | அனுப்பப்பட்டது ✓ | |
| The photo is checked in the background. You’ll get a message with the result. | புகைப்படம் பின்னணியில் சரிபார்க்கப்படும். முடிவு செய்தியாக வரும். | |
| Saved with weak GPS. | பலவீனமான GPS உடன் சேமிக்கப்பட்டது. | |
| Photo check running — you’ll get a message | புகைப்படச் சரிபார்ப்பு நடக்கிறது — செய்தி வரும் | |
| Visit saved | வருகை சேமிக்கப்பட்டது | |
| Your zonal office will check the photo | மண்டல அலுவலகம் புகைப்படத்தைச் சரிபார்க்கும் | |
| · weak GPS | · பலவீனமான GPS | |

## The owner's answer (D85) on the job

| English | தமிழ் | Correction |
|---|---|---|
| Owner confirmed what was found. | கண்டதை உரிமையாளர் உறுதிசெய்தார். | |
| Owner says: {w} | உரிமையாளர் சொல்வது: {w} | |
| floors | தளங்கள் | |
| use | பயன்பாடு | |
| not my building | என் கட்டடம் இல்லை | |
| other | பிற | |
| used as {u} | பயன்பாடு: {u} | |
| shop | கடை | |
| house | வீடு | |
| shop + house | கடை + வீடு | |
| Owner’s photo | உரிமையாளரின் புகைப்படம் | |

## Street photos

| English | தமிழ் | Correction |
|---|---|---|
| This building | இந்தக் கட்டடம் | |
| This pole | இந்த மின்கம்பம் | |
| This streetlight | இந்தத் தெருவிளக்கு | |
| Loading the photo… | புகைப்படம் ஏற்றப்படுகிறது… | |
| Couldn’t load the photo. | புகைப்படத்தை ஏற்ற முடியவில்லை. | |
| No photo of this place. | இந்த இடத்துக்குப் புகைப்படம் இல்லை. | |
| When Google took this photo | Google இந்தப் புகைப்படத்தை எடுத்த நாள் | |
| No Street View image for this view | இந்தக் கோணத்துக்கு Street View புகைப்படம் இல்லை | |

## Notifications

| English | தமிழ் | Correction |
|---|---|---|
| Notifications | அறிவிப்புகள் | |
| Couldn’t load your notifications. | அறிவிப்புகளை ஏற்ற முடியவில்லை. | |
| You’re all caught up ✓ | புதிதாக எதுவும் இல்லை ✓ | |
| New jobs, due dates and escalations will show up here. | புதிய பணிகள், கெடு தேதிகள் இங்கே தெரியும். | |
| Nothing new — all good ✓ | புதிதாக எதுவும் இல்லை — எல்லாம் சரி ✓ | |
| Mark all read | எல்லாவற்றையும் படித்ததாகக் குறி | |
| Close | மூடு | |
| Assigned | ஒதுக்கப்பட்டது | |
| Due soon | விரைவில் கெடு | |
| Escalated | மேலிடத்துக்குச் சென்றது | |
| Visit done | வருகை முடிந்தது | |
| Photo check | புகைப்படச் சரிபார்ப்பு | |
| Visit again | மீண்டும் செல்லுங்கள் | |
| Photo checked | புகைப்படம் சரிபார்க்கப்பட்டது | |
| Owner reply | உரிமையாளர் பதில் | |
| just now | இப்போது | |
| {n} min ago | {n} நிமிடம் முன் | |
| {n} h ago | {n} மணி நேரம் முன் | |
| yesterday | நேற்று | |
| New · {n} | புதியவை · {n} | |
| Earlier | முன்னர் | |
| unread | படிக்கவில்லை | |
| Checked every hour: 1 day late → reminder, 3 days → zonal office, 7 days → Head office. | ஒவ்வொரு மணி நேரமும் சரிபார்க்கப்படும்: 1 நாள் தாமதம் → நினைவூட்டல், 3 நாள் → மண்டல அலுவலகம், 7 நாள் → தலைமை அலுவலகம். | |
| All | அனைத்தும் | |

## Help (“?”) and welcome

| English | தமிழ் | Correction |
|---|---|---|
| This screen | இந்தத் திரை | |
| What the colours mean | நிறங்களின் பொருள் | |
| What you can do here | இங்கே நீங்கள் செய்யக்கூடியவை | |
| There is no help for this screen yet. | இந்தத் திரைக்கு இன்னும் உதவிக் குறிப்பு இல்லை. | |
| Help | உதவி | |
| The places your zonal office asked you to check, nearest or oldest first. | மண்டல அலுவலகம் சரிபார்க்கச் சொன்ன இடங்கள்; அருகில் உள்ளவை அல்லது பழையவை முதலில். | |
| Late | தாமதம் | |
| Tap a job, look at the photo, answer Yes, No or Not sure. | ஒரு பணியைத் தொட்டு, புகைப்படத்தைப் பார்த்து, ஆம் / இல்லை / உறுதியில்லை என்று பதில் சொல்லுங்கள். | |
| Add your own photo or a note, then Send. | உங்கள் புகைப்படம் அல்லது குறிப்பைச் சேர்த்து, அனுப்புங்கள். | |
| “Open in Google Maps” walks you there. | “Google Maps-இல் திற” உங்களை அங்கே அழைத்துச் செல்லும். | |
| No signal? Your answer waits on the phone and goes by itself later. | சிக்னல் இல்லையா? உங்கள் பதில் போனில் காத்திருந்து பிறகு தானாகச் செல்லும். | |
| Answer at the place: the app notes if you were on site. | அந்த இடத்திலேயே பதில் சொல்லுங்கள்: நீங்கள் இடத்தில் இருந்தீர்களா என்று ஆப் குறித்துக்கொள்ளும். | |
| Welcome · {n} of {m} | வரவேற்பு · {n} / {m} | |
| Skip | தவிர் | |
| Got it | புரிந்தது | |
| Today’s jobs | இன்றைய பணிகள் | |
| Each card is a place to check. The chip says if it is due soon or late. | ஒவ்வொரு அட்டையும் சரிபார்க்க வேண்டிய ஓர் இடம். கெடு நெருங்குகிறதா, தாமதமா என்று சிறு குறி சொல்லும். | |
| Open a job and visit | பணியைத் திறந்து சென்று பாருங்கள் | |
| Tap a job, look at the photo, answer Yes, No or Not sure, add a photo if you like, then Send. No signal? It waits on the phone. | பணியைத் தொட்டு, புகைப்படத்தைப் பார்த்து, ஆம் / இல்லை / உறுதியில்லை என்று பதில் சொல்லுங்கள்; விரும்பினால் புகைப்படம் சேர்த்து அனுப்புங்கள். சிக்னல் இல்லையா? போனில் காத்திருக்கும். | |
| Help is always in “?” | உதவி எப்போதும் “?” இல் | |
| Tap “?” at the top whenever you are not sure. | சந்தேகம் இருக்கும்போதெல்லாம் மேலே உள்ள “?” ஐத் தொடுங்கள். | |

## The place's history (timeline)

| English | தமிழ் | Correction |
|---|---|---|
| Office | அலுவலகம் | |
| Field | களம் | |
| Pole / streetlight | மின்கம்பம் / தெருவிளக்கு | |
| Dark stretch | இருட்டான பகுதி | |
| No field visit yet. | இன்னும் கள வருகை இல்லை. | |
| No office step yet. | இன்னும் அலுவலக நடவடிக்கை இல்லை. | |
| Nothing here yet. | இங்கே இன்னும் எதுவும் இல்லை. | |
| The photo couldn’t be loaded. | புகைப்படத்தை ஏற்ற முடியவில்லை. | |

## Review questions from the zonal office (lib/reviewQuestions.ts, through trServer)

| English | தமிழ் | Correction |
|---|---|---|
| Is there a building here that’s missing from the register? | பதிவேட்டில் இல்லாத கட்டடம் இங்கே உள்ளதா? | |
| The photo and the register differ. Is the photo right? | புகைப்படமும் பதிவேடும் வேறுபடுகின்றன. புகைப்படம் சரியா? | |
| What is this building used for? | இந்தக் கட்டடம் எதற்குப் பயன்படுகிறது? | |
| Can you read the shop sign? | கடையின் பெயர்ப்பலகையைப் படிக்க முடிகிறதா? | |
| Does the orange box show this building? | ஆரஞ்சுப் பெட்டி இந்தக் கட்டடத்தைக் காட்டுகிறதா? | |
| Is the finding right? | கண்டது சரியா? | |
| We can’t tell which box is this building in this photo. Look at the photo (or Live 360°): can you see this building? | இந்தப் புகைப்படத்தில் எந்தப் பெட்டி இந்தக் கட்டடம் என்று சொல்ல முடியவில்லை. புகைப்படத்தைப் பாருங்கள்: இந்தக் கட்டடம் தெரிகிறதா? | |
| Seen from one camera position only | ஒரே கேமரா இடத்திலிருந்து மட்டுமே பார்க்கப்பட்டது | |
| Seen in one photo only | ஒரே புகைப்படத்தில் மட்டுமே பார்க்கப்பட்டது | |
| Seen from one camera position only, so look closely. | ஒரே கேமரா இடத்திலிருந்து மட்டுமே பார்க்கப்பட்டது; கவனமாகப் பாருங்கள். | |
| Seen in one photo only, so look closely. | ஒரே புகைப்படத்தில் மட்டுமே பார்க்கப்பட்டது; கவனமாகப் பாருங்கள். | |
| Floor count is an estimate (roof not visible) | தள எண்ணிக்கை ஒரு மதிப்பீடு (கூரை தெரியவில்லை) | |
| Use is an estimate | பயன்பாடு ஒரு மதிப்பீடு | |
| Shop name read by the AI model only | கடைப் பெயர் AI மாதிரியால் மட்டுமே படிக்கப்பட்டது | |
| Not in the register | பதிவேட்டில் இல்லை | |
| Extra floor vs register | பதிவேட்டைவிடக் கூடுதல் தளம் | |
| Use differs from register | பதிவேட்டிலிருந்து வேறு பயன்பாடு | |
| Bigger than recorded | பதிவில் உள்ளதைவிடப் பெரியது | |
| Differs from the register | பதிவேட்டிலிருந்து வேறுபடுகிறது | |
| Recorded as a different type | வேறு வகையாகப் பதிவாகியுள்ளது | |
| Does this building have {f}? | இந்தக் கட்டடத்துக்கு {f} உள்ளனவா? | |
| Is this building {u}? | இந்தக் கட்டடம் {u} வகையா? | |
| Does the sign say “{n}”? | பெயர்ப்பலகையில் “{n}” என்று உள்ளதா? | |
| Is there a {k} in the orange box? | ஆரஞ்சுப் பெட்டியில் {k} உள்ளதா? | |
| The register says {a}, the photo suggests {b}. | பதிவேட்டில்: {a}; புகைப்படத்தில்: {b}. | |
| an unknown number of floors | தெரியாத எண்ணிக்கையில் தளங்கள் | |
| Also, if you can tell: | முடிந்தால் இதையும் சொல்லுங்கள்: | |
| (after No you can give the right value) | (“இல்லை” என்ற பிறகு சரியான மதிப்பைத் தரலாம்) | |
| Commercial | வணிகம் | |
| Residential | குடியிருப்பு | |
| Institutional | நிறுவனம் | |
| Shop + home | கடை + வீடு | |
| Under construction | கட்டுமானத்தில் | |
| Use not known | பயன்பாடு தெரியவில்லை | |
| pole | மின்கம்பம் | |
| streetlight | தெருவிளக்கு | |

## Texts written by the server (trServer)

| English | தமிழ் | Correction |
|---|---|---|
| Is there a building here that is not in the property register? Note what it is used for and how many floors it has. | சொத்துவரிப் பதிவேட்டில் இல்லாத கட்டடம் இங்கே உள்ளதா? அது எதற்குப் பயன்படுகிறது, எத்தனை தளங்கள் என்று குறித்துக்கொள்ளுங்கள். | |
| Count the floors from the street. Does it have more floors than the register says? | தெருவிலிருந்து தளங்களை எண்ணுங்கள். பதிவேட்டில் உள்ளதைவிட அதிக தளங்கள் உள்ளனவா? | |
| What is the building used for now (house, shop, office…)? Does it differ from the register? | இப்போது கட்டடம் எதற்குப் பயன்படுகிறது (வீடு, கடை, அலுவலகம்…)? பதிவேட்டிலிருந்து வேறுபடுகிறதா? | |
| Is the building bigger than recorded (an extension, a new block, a built-over yard)? | பதிவில் உள்ளதைவிடக் கட்டடம் பெரியதா (நீட்டிப்பு, புதிய பகுதி, முற்றத்தில் கட்டுமானம்)? | |
| Is the register’s location for this property wrong? Check that this is the building the record means. | பதிவேட்டில் இந்தச் சொத்தின் இடம் தவறா? பதிவு குறிப்பிடுவது இந்தக் கட்டடம்தானா என்று பாருங்கள். | |
| Is there a pole here that is not in the asset register? Note its number plate if it has one. | சொத்துப் பதிவேட்டில் இல்லாத மின்கம்பம் இங்கே உள்ளதா? அதில் எண் பலகை இருந்தால் குறித்துக்கொள்ளுங்கள். | |
| Is there a streetlight here that is not in the asset register? Note its number plate if it has one. | சொத்துப் பதிவேட்டில் இல்லாத தெருவிளக்கு இங்கே உள்ளதா? அதில் எண் பலகை இருந்தால் குறித்துக்கொள்ளுங்கள். | |
| Walk this stretch after dark: are lamps missing or not working? Note the pole numbers of the dark ones. | இருட்டிய பிறகு இந்தப் பகுதியில் நடந்து பாருங்கள்: விளக்குகள் இல்லையா, எரியவில்லையா? இருட்டான கம்பங்களின் எண்களைக் குறித்துக்கொள்ளுங்கள். | |
| Check the finding on site. | கண்டதை இடத்திலேயே சரிபார்க்கவும். | |
| Building not in the property register | சொத்துவரிப் பதிவேட்டில் இல்லாத கட்டடம் | |
| {a} floors seen, {b} in the register | {a} தளங்கள் காணப்பட்டன, பதிவேட்டில் {b} | |
| Used as {a}, register says {b} | பயன்பாடு: {a}; பதிவேட்டில்: {b} | |
| Outline about {a} m², register {b} m² | பரப்பு சுமார் {a} ச.மீ., பதிவேட்டில் {b} ச.மீ. | |
| Bigger than the recorded area | பதிவில் உள்ளதைவிடப் பெரிய பரப்பு | |
| Register pin about {a} m from the building | பதிவேட்டு இடம் கட்டடத்திலிருந்து சுமார் {a} மீ தொலைவில் | |
| Register pin in the wrong place | பதிவேட்டு இடம் தவறாக உள்ளது | |
| Pole not in the asset register | சொத்துப் பதிவேட்டில் இல்லாத மின்கம்பம் | |
| Streetlight not in the asset register | சொத்துப் பதிவேட்டில் இல்லாத தெருவிளக்கு | |
| Possible dark stretch, {a} m | இருட்டாக இருக்கக்கூடிய பகுதி, {a} மீ | |
| more | அதிக | |
| fewer | குறைவு | |
| shop / business | கடை / வணிகம் | |
| another use | வேறு பயன்பாடு | |
| Assigned to you | உங்களுக்கு ஒதுக்கப்பட்டது | |
| Please visit again | மீண்டும் சென்று பாருங்கள் | |
| Due today | இன்று கெடு | |
| Due tomorrow | நாளை கெடு | |
| Due in {n} days | {n} நாளில் கெடு | |
| due in {n} days | {n} நாளில் கெடு | |
| due in {n} day | {n} நாளில் கெடு | |
| {n} days late | {n} நாள் தாமதம் | |
| {n} day late | {n} நாள் தாமதம் | |
| Overdue · {n} days late | தாமதம் · {n} நாள் | |
| Overdue · {n} day late | தாமதம் · {n} நாள் | |
| On track | கெடுவுக்குள் | |
| Closed | முடிக்கப்பட்டது | |
| Photo checked: Verified ✓ | புகைப்படம் சரிபார்க்கப்பட்டது: உறுதி ✓ | |
| Photo checked: your zonal office will look at it | புகைப்படம் சரிபார்க்கப்பட்டது: மண்டல அலுவலகம் பார்க்கும் | |
| Owner says something is wrong | ஏதோ தவறு என்று உரிமையாளர் சொல்கிறார் | |
| Verified ✓ (checked by the zonal office) | சரிபார்க்கப்பட்டது ✓ (மண்டல அலுவலகம்) | |
| Visited | பார்வையிடப்பட்டது | |
| Confirmed | உறுதிசெய்யப்பட்டது | |
| With zone office | மண்டல அலுவலகத்திடம் | |
| Notice drafted | அறிவிப்பு வரைவு தயார் | |
| Fixed | சரிசெய்யப்பட்டது | |
| No issue found | பிரச்சினை இல்லை | |
| Found by the street analysis | தெரு ஆய்வில் கண்டறியப்பட்டது | |
| Work order created | பணி ஆணை உருவாக்கப்பட்டது | |
| Field visit recorded | கள வருகை பதிவானது | |
| Sent back: visit again | திருப்பி அனுப்பப்பட்டது: மீண்டும் செல்லுங்கள் | |

## D94: the Practice visit

| English | தமிழ் | Correction |
|---|---|---|
| Practice | பயிற்சி | |
| Practice visit | பயிற்சி வருகை | |
| Every real step, here. Not counted, not sent to the register. | எல்லா உண்மையான படிகளும், இங்கேயே. கணக்கில் சேராது, பதிவேட்டுக்கு அனுப்பப்படாது. | |
| Practice only: nothing was sent to your zonal office. | பயிற்சி மட்டும்: மண்டல அலுவலகத்துக்கு எதுவும் அனுப்பப்படவில்லை. | |
| Practice a visit here | இங்கே ஒரு வருகையைப் பயிற்சி செய்யுங்கள் | |
| The real steps at this spot. Not a job: nothing is counted or sent to the register. | இந்த இடத்தில் உண்மையான படிகள். இது பணி அல்ல: எதுவும் கணக்கில் சேராது, பதிவேட்டுக்குப் போகாது. | |
| Practice: the building in front of the spot where this was made. | பயிற்சி: இது உருவாக்கப்பட்ட இடத்துக்கு எதிரே உள்ள கட்டடம். | |
| No street photo here. Look at the building in front of you. | இங்கே தெருப் புகைப்படம் இல்லை. உங்கள் எதிரே உள்ள கட்டடத்தைப் பாருங்கள். | |
| Street View near the practice spot | பயிற்சி இடத்துக்கு அருகிலுள்ள Street View | |
| Nearest Street View · © Google | அருகிலுள்ள Street View · © Google | |
| Practice saved. Nothing goes to your zonal office. | பயிற்சி சேமிக்கப்பட்டது. மண்டல அலுவலகத்துக்கு எதுவும் போகாது. | |
| It didn’t save. Try again. | சேமிக்கப்படவில்லை. மீண்டும் முயலுங்கள். | |
| Practice only: do every step at this spot. Nothing is sent to the register or counted. | பயிற்சி மட்டும்: இந்த இடத்தில் எல்லாப் படிகளையும் செய்யுங்கள். பதிவேட்டுக்கு எதுவும் போகாது, கணக்கிலும் சேராது. | |
| Practice: photo checked: Verified ✓ | பயிற்சி: புகைப்படம் சரிபார்க்கப்பட்டது: உறுதி ✓ | |
| Practice: photo checked: unsure | பயிற்சி: புகைப்படம் சரிபார்க்கப்பட்டது: உறுதியில்லை | |
| Practice: photo checked: doesn’t match | பயிற்சி: புகைப்படம் சரிபார்க்கப்பட்டது: பொருந்தவில்லை | |
| Photo doesn't match | புகைப்படம் பொருந்தவில்லை | |
| Photo check: unsure | புகைப்படச் சரிபார்ப்பு: உறுதியில்லை | |

## D98: finding details, the zonal office's decision on a visit

| English | தமிழ் | Correction |
|---|---|---|
| {n} floor seen | {n} தளம் காணப்பட்டது | |
| {n} floors seen | {n} தளங்கள் காணப்பட்டன | |
| mixed use | கலப்புப் பயன்பாடு | |
| shop + home | கடை + வீடு | |
| institution | நிறுவனம் | |
| industrial | தொழிற்சாலை | |
| under construction | கட்டுமானத்தில் | |
| other use | பிற பயன்பாடு | |
| a house | வீடு | |
| a shop | கடை | |
| mixed (shop + house) | கலப்பு (கடை + வீடு) | |
| Visit approved by your zonal office | உங்கள் வருகையை மண்டல அலுவலகம் ஏற்றுக்கொண்டது | |
| the photo didn’t match the building | புகைப்படம் கட்டடத்துடன் பொருந்தவில்லை | |
| the photo didn't match the building | புகைப்படம் கட்டடத்துடன் பொருந்தவில்லை | |
| The photo looks different from the street photo | புகைப்படம் தெருப் புகைப்படத்திலிருந்து வேறுபடுகிறது | |
| The photo check couldn't run | புகைப்படச் சரிபார்ப்பு இயங்கவில்லை | |
| The photo check didn't finish | புகைப்படச் சரிபார்ப்பு முடியவில்லை | |
| The photo is only partly like the street photo | புகைப்படம் தெருப் புகைப்படத்தைப் பகுதியாக மட்டுமே ஒத்துள்ளது | |
| The photo looks like the street photo | புகைப்படம் தெருப் புகைப்படத்தைப் போலவே உள்ளது | |
| floors: you counted {a}, the system saw {b} | தளங்கள்: நீங்கள் எண்ணியது {a}, அமைப்பு கண்டது {b} | |
| Owner confirmed the details | உரிமையாளர் விவரங்களை உறுதிசெய்தார் | |

## R3: the job screen's street photo; R2: no visit needed

| English | தமிழ் | Correction |
|---|---|---|
| This sign | இந்தப் பெயர்ப்பலகை | |
| This building’s sign | இந்தக் கட்டடத்தின் பெயர்ப்பலகை | |
| Orange outline = this building | ஆரஞ்சுக் கோடு = இந்தக் கட்டடம் | |
| Orange outline = this pole | ஆரஞ்சுக் கோடு = இந்த மின்கம்பம் | |
| Orange outline = this streetlight | ஆரஞ்சுக் கோடு = இந்தத் தெருவிளக்கு | |
| Orange outline = this sign | ஆரஞ்சுக் கோடு = இந்தப் பெயர்ப்பலகை | |
| Orange outline = this building’s sign | ஆரஞ்சுக் கோடு = இந்தக் கட்டடத்தின் பெயர்ப்பலகை | |
| Photo from {t} | புகைப்படம்: {t} | |
| Photo from {t} · over 3 years old | புகைப்படம்: {t} · 3 ஆண்டுகளுக்கு மேல் பழையது | |
| Taken more than 3 years ago: the street may have changed since | 3 ஆண்டுகளுக்கு முன் எடுத்தது: தெரு அதன்பின் மாறியிருக்கலாம் | |
| Loading the Street View photo… | Street View புகைப்படம் ஏற்றப்படுகிறது… | |
| Street View photos can’t be shown on this server. | இந்த சர்வரில் Street View புகைப்படங்களைக் காட்ட முடியாது. | |
| No Street View photo available here any more | இங்கே இப்போது Street View புகைப்படம் இல்லை | |
| Current photo · no boxes | தற்போதைய புகைப்படம் · கட்டங்கள் இல்லை | |
| Current photo | தற்போதைய புகைப்படம் | |
| Google’s current Street View photo of this spot (no boxes) | இந்த இடத்தின் Google தற்போதைய Street View புகைப்படம் (கட்டங்கள் இல்லை) | |
| Street View evidence | Street View புகைப்படம் | |
| ±{n} m | ±{n} மீ | |
| No visit needed: the owner confirmed | வருகை தேவையில்லை: உரிமையாளர் உறுதிசெய்தார் | |

406 strings.
