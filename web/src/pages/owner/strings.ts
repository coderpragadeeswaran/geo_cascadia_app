/** D85: every word of the owner's self-check page and of the message an office sends with the link, English + தமிழ்
 *  (lib/i18n.ts). Tamil is the page's default. Plain spoken-official Tamil, like the landing page (common English words
 *  people use — லிங்க் — kept). Names from the data (street, corporation, zone) come from the API and are never typed
 *  here. The review table is docs/citizen_tamil_strings.md (web/scripts/citizen-tamil-strings.ts; keep the two in step). */
import type { OwnerCompare } from '@/api/owner'
import { makeT, type Lang } from '@/lib/i18n'

const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s)

const S = {
  // top bar
  'top.title': { en: 'Property check', ta: 'சொத்து சரிபார்ப்பு' },
  'top.lang': { en: 'தமிழ்', ta: 'English' },
  'top.langLabel': { en: 'Switch to Tamil', ta: 'ஆங்கிலத்துக்கு மாற்று' },
  'top.toNight': { en: 'Switch to dark theme', ta: 'இருண்ட நிறத்துக்கு மாற்று' },
  'top.toDay': { en: 'Switch to light theme', ta: 'வெளிச்ச நிறத்துக்கு மாற்று' },
  // the property
  'intro': { en: 'The corporation checked this property from street photos. Please tell us if what we found is correct. It takes one minute.',
    ta: 'மாநகராட்சி இந்தச் சொத்தைத் தெருப் புகைப்படங்கள் மூலம் சரிபார்த்தது. நாங்கள் கண்டது சரியா என்று சொல்லுங்கள். ஒரு நிமிடம் போதும்.' },
  'place.ward': { en: 'Ward {n}', ta: 'வார்டு {n}' },
  'place.zone': { en: '{zone} zone', ta: '{zone} மண்டலம்' },
  'photo.alt': { en: 'Street photo of the property', ta: 'சொத்தின் தெருப் புகைப்படம்' },
  'photo.none': { en: 'No street photo for this place.', ta: 'இந்த இடத்துக்குத் தெருப் புகைப்படம் இல்லை.' },
  'photo.later': { en: 'The photo can’t be shown right now.', ta: 'இப்போது புகைப்படத்தைக் காட்ட முடியவில்லை.' },
  'found.title': { en: 'What we found', ta: 'நாங்கள் கண்டது' },
  'found.commercial': { en: 'A shop / business', ta: 'கடை / வணிகம்' },
  'found.residential': { en: 'A house', ta: 'வீடு' },
  'found.mixed': { en: 'Shop and house', ta: 'கடையும் வீடும்' },
  'found.institutional': { en: 'An institution', ta: 'நிறுவனம்' },
  'found.industrial': { en: 'Industrial', ta: 'தொழிற்சாலை' },
  'found.under_construction': { en: 'Being built', ta: 'கட்டுமானத்தில் உள்ளது' },
  'found.other': { en: 'Other use', ta: 'பிற பயன்பாடு' },
  'found.building': { en: 'A building', ta: 'ஒரு கட்டடம்' },
  'found.floor1': { en: '1 floor', ta: '1 தளம்' },
  'found.floors': { en: '{n} floors', ta: '{n} தளங்கள்' },
  'found.sign': { en: 'sign: “{s}”', ta: 'பெயர்ப்பலகை: “{s}”' },
  'kind.not_in_register': { en: 'A building not in the property register', ta: 'சொத்துவரிப் பதிவேட்டில் இல்லாத கட்டடம்' },
  'kind.extra_floor': { en: 'More floors than recorded', ta: 'பதிவில் உள்ளதைவிட அதிக தளங்கள்' },
  'kind.use_change': { en: 'Used differently than recorded', ta: 'பதிவில் உள்ளதைவிட வேறு பயன்பாடு' },
  'kind.bigger_area': { en: 'Bigger than the recorded area', ta: 'பதிவில் உள்ளதைவிடப் பெரிய பரப்பு' },
  'kind.wrong_pin': { en: 'The register’s location may be wrong', ta: 'பதிவேட்டில் உள்ள இடம் தவறாக இருக்கலாம்' },
  // the question
  'q': { en: 'Is this correct?', ta: 'இது சரியா?' },
  'yes': { en: 'Yes, correct', ta: 'ஆம், சரி' },
  'no': { en: 'Something is wrong', ta: 'ஏதோ தவறு உள்ளது' },
  'what.title': { en: 'What is wrong?', ta: 'எது தவறு?' },
  'what.hint': { en: 'Choose one or more.', ta: 'ஒன்றோ அதற்கு மேலோ தேர்ந்தெடுங்கள்.' },
  'what.floors': { en: 'Number of floors', ta: 'தளங்களின் எண்ணிக்கை' },
  'what.use': { en: 'How it is used', ta: 'பயன்பாடு' },
  'what.not_mine': { en: 'Not my building', ta: 'இது என் கட்டடம் இல்லை' },
  'what.other': { en: 'Something else', ta: 'வேறு ஏதாவது' },
  'floors.q': { en: 'How many floors?', ta: 'எத்தனை தளங்கள்?' },
  'floors.less': { en: 'One floor less', ta: 'ஒரு தளம் குறைவு' },
  'floors.more': { en: 'One floor more', ta: 'ஒரு தளம் கூடுதல்' },
  'use.q': { en: 'What is it used for?', ta: 'எதற்குப் பயன்படுகிறது?' },
  'use.shop': { en: 'Shop', ta: 'கடை' },
  'use.house': { en: 'House', ta: 'வீடு' },
  'use.mixed': { en: 'Both', ta: 'இரண்டும்' },
  'use.other': { en: 'Other', ta: 'பிற' },
  'photo.add': { en: 'Add a photo (optional)', ta: 'புகைப்படம் சேர்க்கவும் (விருப்பம்)' },
  'photo.change': { en: 'Change photo', ta: 'புகைப்படத்தை மாற்று' },
  'photo.remove': { en: 'Remove', ta: 'நீக்கு' },
  'photo.busy': { en: 'Preparing the photo…', ta: 'புகைப்படம் தயாராகிறது…' },
  'note.label': { en: 'Note (optional)', ta: 'குறிப்பு (விருப்பம்)' },
  'note.ph': { en: 'Tell us in a few words', ta: 'சில வார்த்தைகளில் சொல்லுங்கள்' },
  'phone.label': { en: 'Your phone (optional)', ta: 'உங்கள் தொலைபேசி எண் (விருப்பம்)' },
  'phone.hint': { en: 'Only the corporation office sees it, to call you back if needed.',
    ta: 'தேவைப்பட்டால் உங்களைத் தொடர்புகொள்ள மாநகராட்சி அலுவலகம் மட்டுமே இதைப் பார்க்கும்.' },
  'send': { en: 'Send', ta: 'அனுப்பு' },
  'sending': { en: 'Sending…', ta: 'அனுப்புகிறது…' },
  'back': { en: 'Back', ta: 'பின்செல்' },
  // after
  'thanks.title': { en: 'Thank you', ta: 'நன்றி' },
  'thanks.yes': { en: 'You confirmed the details. The corporation has your answer.',
    ta: 'விவரங்கள் சரி என்று உறுதிசெய்தீர்கள். உங்கள் பதில் மாநகராட்சிக்குச் சென்றுவிட்டது.' },
  'thanks.no': { en: 'You told us what is wrong. An officer will look at it.',
    ta: 'எது தவறு என்று சொன்னீர்கள். ஒரு அலுவலர் இதைப் பார்ப்பார்.' },
  'ref': { en: 'Reference number', ta: 'குறிப்பு எண்' },
  'ref.keep': { en: 'Keep this number if you contact the office.', ta: 'அலுவலகத்தைத் தொடர்புகொள்ளும்போது இந்த எண்ணைக் குறிப்பிடுங்கள்.' },
  'done.title': { en: 'Your answer', ta: 'உங்கள் பதில்' },
  'done.on': { en: 'Sent on {d}', ta: '{d} அன்று அனுப்பப்பட்டது' },
  'done.yes': { en: 'Yes, correct', ta: 'ஆம், சரி' },
  'done.no': { en: 'Something is wrong: {what}', ta: 'தவறு உள்ளது: {what}' },
  'done.once': { en: 'This link takes one answer. To change it, contact your zone office.',
    ta: 'இந்த லிங்கில் ஒரே ஒரு பதில்தான் அனுப்ப முடியும். மாற்ற வேண்டுமானால் உங்கள் மண்டல அலுவலகத்தைத் தொடர்புகொள்ளுங்கள்.' },
  // closed / broken links, errors
  'expired.title': { en: 'This link has expired', ta: 'இந்த லிங்கின் காலம் முடிந்துவிட்டது' },
  'expired.body': { en: 'Links work for 15 days. Ask the corporation office for a new one.',
    ta: 'லிங்க் 15 நாட்கள் மட்டுமே செல்லும். புதிய லிங்கை மாநகராட்சி அலுவலகத்திடம் கேளுங்கள்.' },
  'revoked.title': { en: 'This link is no longer active', ta: 'இந்த லிங்க் இப்போது செயலில் இல்லை' },
  'revoked.body': { en: 'The office cancelled it, perhaps because a newer link was sent.',
    ta: 'அலுவலகம் இதை ரத்து செய்துவிட்டது; புதிய லிங்க் அனுப்பப்பட்டிருக்கலாம்.' },
  'bad.title': { en: 'This link is not valid', ta: 'இந்த லிங்க் செல்லாது' },
  'bad.body': { en: 'Check that the whole link was copied, or ask the office to send it again.',
    ta: 'முழு லிங்கும் சரியாக நகலெடுக்கப்பட்டதா என்று பாருங்கள், அல்லது அலுவலகத்திடம் மீண்டும் அனுப்பச் சொல்லுங்கள்.' },
  'err.net': { en: 'Couldn’t connect. Check your internet and try again.', ta: 'இணைக்க முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயலுங்கள்.' },
  'err.many': { en: 'Too many tries. Please wait 15 minutes.', ta: 'அதிக முறை முயன்றுவிட்டீர்கள். 15 நிமிடம் கழித்து முயலுங்கள்.' },
  'err.check': { en: 'Please check your answer and try again.', ta: 'உங்கள் பதிலைச் சரிபார்த்து மீண்டும் முயலுங்கள்.' },
  'err.photo': { en: 'This photo can’t be used. Please choose another.', ta: 'இந்தப் புகைப்படத்தைப் பயன்படுத்த முடியாது. வேறொன்றைத் தேர்ந்தெடுங்கள்.' },
  'err.phone': { en: 'The phone number doesn’t look right.', ta: 'தொலைபேசி எண் சரியாக இல்லை.' },
  'retry': { en: 'Try again', ta: 'மீண்டும் முயல்க' },
  'privacy': { en: 'This page shows only this property. No names are shown.', ta: 'இந்தப் பக்கம் இந்தச் சொத்தை மட்டுமே காட்டுகிறது. எந்தப் பெயரும் காட்டப்படாது.' },
  'expires': { en: 'This link works until {d}.', ta: 'இந்த லிங்க் {d} வரை செல்லும்.' },
  // D86: the comparison at the top of the page — what the street survey recorded vs what the register shows
  'cmp.seen': { en: 'We recorded', ta: 'நாங்கள் பதிவு செய்தது' },
  'cmp.reg': { en: 'Register shows', ta: 'பதிவேட்டில் உள்ளது' },
  'cmp.notInReg': { en: 'Not in the property register', ta: 'சொத்துவரிப் பதிவேட்டில் இல்லை' },
  'cmp.noUse': { en: 'use not recorded', ta: 'பயன்பாடு பதிவில் இல்லை' },
  'cmp.noFloors': { en: 'floors not recorded', ta: 'தளங்கள் பதிவில் இல்லை' },
  'cmp.area': { en: 'about {n} m²', ta: 'சுமார் {n} ச.மீ.' },
  'cmp.pin': { en: 'location about {n} m away', ta: 'சுமார் {n} மீ தொலைவில் உள்ள இடம்' },
  'cmp.floor1': { en: '1 floor', ta: '1 தளம்' },
  'cmp.floors': { en: '{n} floors', ta: '{n} தளங்கள்' },
  'cmp.sample': { en: 'Register: sample data (no real register provided)', ta: 'பதிவேடு: மாதிரித் தரவு (உண்மையான பதிவேடு வழங்கப்படவில்லை)' },
  'u.commercial': { en: 'Shop', ta: 'கடை' },
  'u.residential': { en: 'House', ta: 'வீடு' },
  'u.mixed': { en: 'Shop + house', ta: 'கடை + வீடு' },
  'u.institutional': { en: 'Institution', ta: 'நிறுவனம்' },
  'u.industrial': { en: 'Industrial', ta: 'தொழிற்சாலை' },
  'u.under_construction': { en: 'Being built', ta: 'கட்டுமானத்தில்' },
  'u.other': { en: 'Other use', ta: 'பிற பயன்பாடு' },
  'bldg.commercial': { en: 'a shop building', ta: 'ஒரு வணிகக் கட்டடம்' },
  'bldg.residential': { en: 'a residential building', ta: 'ஒரு குடியிருப்புக் கட்டடம்' },
  'bldg.mixed': { en: 'a shop-and-house building', ta: 'கடையும் வீடும் உள்ள ஒரு கட்டடம்' },
  'bldg.institutional': { en: 'an institutional building', ta: 'ஒரு நிறுவனக் கட்டடம்' },
  'bldg.industrial': { en: 'an industrial building', ta: 'ஒரு தொழிற்சாலைக் கட்டடம்' },
  'bldg.under_construction': { en: 'a building under construction', ta: 'கட்டுமானத்தில் உள்ள ஒரு கட்டடம்' },
  'bldg.other': { en: 'a building', ta: 'ஒரு கட்டடம்' },
  // the message an office sends with the link (WhatsApp / copy): Tamil first, then English. D86: it says why, from the
  // order's real finding (ownercheck.compare): a difference, a building not in the register, or (nothing comparable) plain.
  // D98 (B3): the link on a line of its own, so WhatsApp makes the whole address one link
  'msg.place': { en: '{street}, Ward {n}', ta: '{street}, வார்டு {n}' },
  'msg.diff': { en: '{corp} street survey recorded your property at {place} as: {seen}. Our property register shows: {reg}. Please confirm or correct within 15 days:\n{url}',
    ta: '{corp} தெரு ஆய்வில், {place} இல் உள்ள உங்கள் சொத்து இவ்வாறு பதிவானது: {seen}. எங்கள் சொத்துவரிப் பதிவேட்டில் உள்ளது: {reg}. 15 நாட்களுக்குள் உறுதிசெய்யவும் அல்லது திருத்தவும்:\n{url}' },
  'msg.new': { en: '{corp} street survey recorded {bldg} at {place} that we could not find in our property register. Please confirm the details:\n{url}',
    ta: '{corp} தெரு ஆய்வில், {place} இல் {bldg} பதிவானது; அதை எங்கள் சொத்துவரிப் பதிவேட்டில் காண முடியவில்லை. விவரங்களை உறுதிசெய்யவும்:\n{url}' },
  'msg.plain': { en: '{corp} street survey looked at your property at {place}. Some details may differ from our property register. Please confirm or correct within 15 days:\n{url}',
    ta: '{corp} தெரு ஆய்வில், {place} இல் உள்ள உங்கள் சொத்தைப் பார்த்தோம். சில விவரங்கள் எங்கள் சொத்துவரிப் பதிவேட்டிலிருந்து வேறுபடலாம். 15 நாட்களுக்குள் உறுதிசெய்யவும் அல்லது திருத்தவும்:\n{url}' },
  'msg.street': { en: 'your street', ta: 'உங்கள் தெரு' },
  'msg.corp': { en: 'The corporation', ta: 'மாநகராட்சி' },
} as const

export type Key = keyof typeof S
export const STRINGS = S
export const useT = makeT(S)

/** D86: the comparison in words, one language: what was recorded, what the register shows (null = not in the register,
 *  or nothing to compare). Only the values the server sent (ownercheck.compare); a missing register value is said as
 *  "not recorded", never guessed. */
export function compareWords(c: OwnerCompare | null | undefined, lang: Lang, sep = ' · ') {
  const w = (k: Key, v?: Record<string, string | number>) => fill(S[k][lang] || S[k].en, v)
  const use = (u: string | null | undefined) => (u && (`u.${u}` in S) ? w(`u.${u}` as Key) : u ? w('u.other') : null)
  const fl = (n: number | null | undefined) => (n == null ? null : n === 1 ? w('cmp.floor1') : w('cmp.floors', { n }))
  const s = c?.seen
  const seenParts = s ? [use(s.use), fl(s.floors), s.area_m2 ? w('cmp.area', { n: s.area_m2 }) : null].filter(Boolean) as string[] : []
  const r = c?.register
  const regParts = r ? [use(r.use) ?? (s?.use ? w('cmp.noUse') : null), fl(r.floors) ?? (s?.floors != null ? w('cmp.noFloors') : null),
    r.area_m2 ? w('cmp.area', { n: r.area_m2 }) : null, r.pin_m ? w('cmp.pin', { n: r.pin_m }) : null].filter(Boolean) as string[] : []
  const bldg = w(s?.use && (`bldg.${s.use}` in S) ? (`bldg.${s.use}` as Key) : 'bldg.other')
  return { seen: seenParts.length ? seenParts.join(sep) : null, reg: regParts.length ? regParts.join(sep) : null,
    notInRegister: !!c && !c.in_register, bldg }
}

/** the message in both languages (Tamil first), for WhatsApp / Copy on the office side; D86: worded from the finding */
export function ownerMessage(c: OwnerCompare | null | undefined, url: string, corpFallback?: string | null) {
  const one = (lang: Lang) => {
    const w = (k: Key, v?: Record<string, string | number>) => fill(S[k][lang] || S[k].en, v)
    const street = c?.street || w('msg.street')
    const place = c?.ward ? w('msg.place', { street, n: c.ward }) : street
    const corp = c?.corporation || corpFallback || w('msg.corp')
    const x = compareWords(c, lang, ', ')
    if (x.notInRegister) return w('msg.new', { corp, place, bldg: x.bldg, url })
    if (x.seen && x.reg) return w('msg.diff', { corp, place, seen: x.seen, reg: x.reg, url })
    return w('msg.plain', { corp, place, url })
  }
  return `${one('ta')}\n\n${one('en')}`
}
