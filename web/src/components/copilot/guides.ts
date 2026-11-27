/** D90 GUIDE mode: "How do I …?" walkthroughs on the REAL screen. Each step spotlights a real element (the first CSS
 *  selector that is on screen; none = the card alone over the dimmed screen) and may open a page first. They run in the
 *  first-login welcome's spotlight engine (components/Welcome.tsx), step 1/N … N/N. English + Tamil, plain words. */
import { useFieldRoute } from '@/components/copilot/store'
import type { Lang } from '@/lib/i18n'
import { useUi, type Page } from '@/store/ui'

export interface GuideStep { title: string; body: string; target: string[]; union?: boolean; enter?: () => void }
interface S { en: [string, string]; ta: [string, string]; target: string[]; union?: boolean; enter?: () => void }

const page = (p: Page, section: string | null = null) => () => { const ui = useUi.getState(); if (ui.page !== p || ui.section !== section) ui.go(p, section) }
const toMap = () => { const ui = useUi.getState(); if (ui.page !== 'explore') ui.go('explore'); if (ui.analyse) ui.setAnalyse(false) }
const analyseOn = () => { toMap(); setTimeout(() => useUi.getState().setAnalyse(true), 120) }
const firstJob = () => { const id = useFieldRoute.getState().order[0]; if (id != null) window.dispatchEvent(new CustomEvent('gc:field-open', { detail: id })) }
const jobsHome = () => window.dispatchEvent(new CustomEvent('gc:field-open', { detail: null }))

const G: Record<string, S[]> = {
  create_work_order: [
    { en: ['Pick what to act on', 'Tap a number at the top, for example “Not in register”, or tap a building on the map.'],
      ta: ['எதைச் செய்ய வேண்டும் என்று தேர்ந்தெடுங்கள்', 'மேலே ஒரு எண்ணைத் தட்டுங்கள் (எ.கா. “பதிவேட்டில் இல்லை”), அல்லது வரைபடத்தில் ஒரு கட்டடத்தைத் தட்டுங்கள்.'],
      target: ['[data-kpi-ribbon]', '[data-map-stage]'], enter: toMap },
    { en: ['One building', 'In the building’s panel press “Create work order”, choose the zone (or the person) and the due date, then Create.'],
      ta: ['ஒரு கட்டடம்', 'கட்டடப் பலகையில் “பணி ஆணை உருவாக்கு” அழுத்தி, மண்டலம் (அல்லது நபர்), கடைசி நாள் தேர்ந்தெடுத்து உருவாக்குங்கள்.'],
      target: ['[data-create-wo]', '[data-panel]'] },
    { en: ['A whole list', 'Under a list, “Create work orders for these” makes them all at once. You always see a preview first.'],
      ta: ['முழுப் பட்டியல்', 'பட்டியலின் கீழ் “இவற்றுக்குப் பணி ஆணை” ஒரே நேரத்தில் உருவாக்கும். முதலில் முன்னோட்டம் காட்டும்.'],
      target: ['[data-bulk-create]', '[data-panel]'] },
    { en: ['Follow it in Orders', 'Every work order is in Orders: who has it, when it is due, and what happened.'],
      ta: ['ஆணைகளில் பின்தொடருங்கள்', 'எல்லாப் பணி ஆணைகளும் ஆணைகள் பக்கத்தில்: யாரிடம், எப்போது கடைசி நாள், என்ன நடந்தது.'],
      target: ['[data-rail="workorders"]'] },
  ],
  send_to_zone: [
    { en: ['Open Orders', 'All your city’s work orders are here.'], ta: ['ஆணைகளைத் திறங்கள்', 'நகரின் எல்லாப் பணி ஆணைகளும் இங்கே.'], target: ['[data-rail="workorders"]'], enter: page('workorders') },
    { en: ['Pick an order', 'Tap a row to open it on the right.'], ta: ['ஒரு ஆணையைத் தேர்ந்தெடுங்கள்', 'ஒரு வரியைத் தட்டினால் வலப்புறம் திறக்கும்.'], target: ['[data-wo-list]', '[data-page-body]'] },
    { en: ['Send to zone', 'Choose the zone and press Send. The zone office then picks the person.'], ta: ['மண்டலத்துக்கு அனுப்புங்கள்', 'மண்டலத்தைத் தேர்ந்தெடுத்து அனுப்புங்கள். மண்டல அலுவலகம் நபரைத் தேர்ந்தெடுக்கும்.'],
      target: ['[aria-label="Send to zone"]', '[data-wo-list]'] },
  ],
  assign_officer: [
    { en: ['Open Orders', 'Work orders sent to your zone wait here.'], ta: ['ஆணைகளைத் திறங்கள்', 'உங்கள் மண்டலத்துக்கு வந்த ஆணைகள் இங்கே.'], target: ['[data-rail="workorders"]'], enter: page('workorders') },
    { en: ['Who has nobody yet', '“No person” shows the orders nobody covers. Tap it, then tap an order.'], ta: ['யாரும் இல்லாதவை', '“நபர் இல்லை” யாரும் இல்லாத ஆணைகளைக் காட்டும். தட்டி, ஒரு ஆணையைத் திறங்கள்.'],
      target: ['[aria-label="Counts by status"]', '[data-wo-list]'] },
    { en: ['Assign to', 'Choose a field officer of the same department. They get a notification at once.'], ta: ['ஒதுக்குங்கள்', 'அதே துறையின் களப் பணியாளரைத் தேர்ந்தெடுங்கள். உடனே அறிவிப்பு செல்லும்.'],
      target: ['[aria-label="Assign to"]', '[data-wo-list]'] },
  ],
  analyse_street: [
    { en: ['Analyse', 'This button starts the one way to analyse new streets.'], ta: ['ஆய்வு', 'புதிய தெருக்களை ஆய்வு செய்ய இந்தப் பொத்தான்.'], target: ['[data-tour="analyse"]'], enter: toMap },
    { en: ['Pick the street', 'Click a blue Street View line on the map, or type ward numbers in the card.'], ta: ['தெருவைத் தேர்ந்தெடுங்கள்', 'வரைபடத்தில் நீலக் கோட்டைத் தட்டுங்கள், அல்லது வார்டு எண்களைத் தட்டச்சு செய்யுங்கள்.'],
      target: ['[data-analyse-flow]', '[data-map-stage]'], enter: analyseOn },
    { en: ['Coverage and cost first', 'Next shows how much has Street View and what it costs (Google, Amazon Nova, EC2). Only Start spends money.'],
      ta: ['முதலில் வசதி, செலவு', 'அடுத்து: தெருப் புகைப்படம் உள்ள அளவும் செலவும். “தொடங்கு” மட்டுமே செலவு செய்யும்.'], target: ['[data-analyse-flow]'] },
  ],
  request_analysis: [
    { en: ['Request analysis', 'Ask Head office to analyse streets in your zone.'], ta: ['ஆய்வுக் கோரிக்கை', 'உங்கள் மண்டலத் தெருக்களை ஆய்வு செய்யத் தலைமை அலுவலகத்திடம் கேளுங்கள்.'], target: ['[data-tour="analyse"]'], enter: toMap },
    { en: ['Pick and check', 'Pick the street (or type wards), see its coverage and cost, then Send request.'], ta: ['தேர்ந்தெடுத்துச் சரிபாருங்கள்', 'தெருவைத் தேர்ந்தெடுத்து, செலவைப் பார்த்து, கோரிக்கையை அனுப்புங்கள்.'],
      target: ['[data-analyse-flow]', '[data-map-stage]'], enter: analyseOn },
    { en: ['Follow the answer', 'Requests shows if Head office approved or declined it.'], ta: ['பதிலைப் பாருங்கள்', 'கோரிக்கைகள் பக்கத்தில் ஒப்புதல் / மறுப்பு தெரியும்.'], target: ['[data-rail="requests"]'] },
  ],
  approve_request: [
    { en: ['Requests', 'Zonal offices’ requests wait here; the number shows how many.'], ta: ['கோரிக்கைகள்', 'மண்டல அலுவலகக் கோரிக்கைகள் இங்கே காத்திருக்கின்றன.'], target: ['[data-rail="requests"]'], enter: page('requests') },
    { en: ['Approve or decline', 'Approving starts nothing: “Start on the map” opens it with its cost, and Start runs it.'], ta: ['ஒப்புதல் அல்லது மறுப்பு', 'ஒப்புதல் எதையும் தொடங்காது: வரைபடத்தில் செலவுடன் திறக்கும்.'],
      target: ['[data-request-decide]', '[data-page-body]'] },
  ],
  change_due_date: [
    { en: ['Open Orders', 'Find the work order.'], ta: ['ஆணைகளைத் திறங்கள்', 'பணி ஆணையைத் தேடுங்கள்.'], target: ['[data-rail="workorders"]'], enter: page('workorders') },
    { en: ['Open it', 'Tap the order to open it on the right.'], ta: ['திறங்கள்', 'ஆணையைத் தட்டுங்கள்.'], target: ['[data-wo-list]', '[data-page-body]'] },
    { en: ['Due date', 'Pick the new date and press Save. Late work moves up by itself, so set a date you can meet.'], ta: ['கடைசி நாள்', 'புதிய தேதியைத் தேர்ந்தெடுத்துச் சேமியுங்கள்.'],
      target: ['[aria-label="Due date"]', '[data-wo-list]'] },
  ],
  ask_owner: [
    { en: ['Open a building order', 'In Orders, open a work order for a building.'], ta: ['கட்டட ஆணையைத் திறங்கள்', 'ஆணைகளில் ஒரு கட்டடப் பணி ஆணையைத் திறங்கள்.'], target: ['[data-wo-list]', '[data-rail="workorders"]'], enter: page('workorders') },
    { en: ['Ask the owner', 'Makes a link the owner opens on their phone (15 days). Copy it or open WhatsApp: you send it yourself.'], ta: ['உரிமையாளரிடம் கேளுங்கள்', 'உரிமையாளர் தொலைபேசியில் திறக்கும் இணைப்பு (15 நாள்). நீங்களே அனுப்புங்கள்.'],
      target: ['[data-owner-section]', '[data-wo-list]'] },
  ],
  check_visit_photo: [
    { en: ['Visit photos to check', 'Visits whose photo didn’t look like the street photo.'], ta: ['சரிபார்க்க வேண்டிய படங்கள்', 'தெருப் படத்துடன் பொருந்தாத பார்வைகள்.'], target: ['[data-visit-check]', '[data-page-body]'], enter: page('visits') },
    { en: ['Approve or send back', 'Compare the two photos, then Approve, or Send back so the officer visits again.'], ta: ['ஒப்புதல் அல்லது திருப்பி அனுப்பு', 'இரு படங்களையும் ஒப்பிட்டு முடிவு செய்யுங்கள்.'],
      target: ['[data-approve]', '[data-send-back]', '[data-page-body]'], union: true },
  ],
  review_item: [
    { en: ['Review', 'Findings the system was not sure about wait here.'], ta: ['மறுஆய்வு', 'உறுதியில்லாத கண்டுபிடிப்புகள் இங்கே.'], target: ['[data-rail="review"]'], enter: page('review') },
    { en: ['Decide', 'Look at the photo and reason, then A approve, R reject, E appeal. J and K move between items.'], ta: ['முடிவு செய்யுங்கள்', 'படத்தையும் காரணத்தையும் பார்த்து A ஒப்புதல், R மறுப்பு, E மேல்முறையீடு.'], target: ['[data-page-body]'] },
  ],
  download_notices: [
    { en: ['Notice list', 'In Orders, the Notice list tab has the Revenue notices ready to draft.'], ta: ['அறிவிப்புப் பட்டியல்', 'ஆணைகளில் “அறிவிப்புப் பட்டியல்” தாவல்.'], target: ['[data-tab-notices]'], enter: page('workorders') },
    { en: ['Download', 'Draft them, then download PDF or Excel for officer review.'], ta: ['பதிவிறக்கம்', 'வரைவு செய்து PDF அல்லது Excel ஆகப் பதிவிறக்குங்கள்.'], target: ['[data-page-body]'], enter: page('workorders', 'notices') },
  ],
  read_notifications: [
    { en: ['The bell', 'New assignments, late work and owner answers arrive here. Tap one to open its order.'], ta: ['மணி', 'புதிய வேலைகள், தாமதம், உரிமையாளர் பதில்கள் இங்கே வரும்.'], target: ['[data-bell]', '[data-phone-bell]'] },
  ],
  submit_visit: [
    { en: ['Your jobs', 'Each card is a place to check, in the order of today’s route.'], ta: ['உங்கள் வேலைகள்', 'ஒவ்வொரு அட்டையும் பார்க்க வேண்டிய இடம், இன்றைய வழி வரிசையில்.'], target: ['[data-field-jobs]'], enter: jobsHome },
    { en: ['Open the job', 'Six short steps: look, is it the building, floors, use, photo, then Send.'], ta: ['வேலையைத் திறங்கள்', 'ஆறு சிறு படிகள்: பார், இதுவா, மாடிகள், பயன், படம், அனுப்பு.'], target: ['[data-building-visit]', '[data-field-job]'], enter: firstJob },
    { en: ['Send', 'Send works when you are near the building’s front. No signal? It waits on the phone and goes by itself.'], ta: ['அனுப்பு', 'கட்டடத்தின் அருகில் இருக்கும்போது அனுப்பலாம். சிக்னல் இல்லையா? தானாகச் செல்லும்.'],
      target: ['[data-send]', '[data-building-visit]'] },
  ],
  start_route: [
    { en: ['Today’s route', 'The shortest order from where you are. “Start route” opens Google Maps with every stop.'], ta: ['இன்றைய வழி', 'நீங்கள் இருக்கும் இடத்திலிருந்து குறுகிய வரிசை. “வழியைத் தொடங்கு” Google Maps இல் திறக்கும்.'],
      target: ['[data-today-route]', '[data-field-jobs]'], enter: jobsHome },
  ],
  switch_language: [
    { en: ['Language', 'Tap here to switch between English and தமிழ். It is saved for you.'], ta: ['மொழி', 'English / தமிழ் மாற்ற இங்கே தட்டுங்கள்.'], target: ['[data-field-lang]'] },
  ],
}

export function guideSteps(topic: string, lang: Lang): GuideStep[] {
  return (G[topic] ?? []).map((s) => ({ title: s[lang][0], body: s[lang][1], target: s.target, union: s.union, enter: s.enter }))
}
export const hasGuide = (topic: string) => !!G[topic]
