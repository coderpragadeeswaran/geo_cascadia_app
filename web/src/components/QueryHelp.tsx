/** "How this box works": the short in-app version of docs/QUERY.md (rule-based, no LLM).
 *  D96: short by default — three lines, five example questions that run when clicked, and the full rules + synonym table
 *  behind "See all rules" (collapsed). Fits a 1366 × 768 screen without scrolling. English or Tamil: the language chosen
 *  in the Ask panel (the same EN / தமிழ் switch is here); questions themselves are typed in English (the rules read
 *  English), so in Tamil each example shows its Tamil meaning beside the English question that runs. */
import { HelpCircle } from 'lucide-react'
import { useState } from 'react'
import { useCan, useMe } from '@/api/auth'
import { useCopilot } from '@/components/copilot/store'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useFieldLang } from '@/lib/fieldT'
import type { Lang } from '@/lib/i18n'
import { runQuery } from '@/lib/query'
import { useUi } from '@/store/ui'

/** keep in step with backend/app/queryparse.py SYNONYMS (docs/QUERY.md lists them all) */
export const SYNONYM_HINTS: [string, string][] = [
  ['storeys, stories, story, 3 levels', 'floors'],
  ['2+ floors · with 2 floors · 2-storey shops', 'at least 2 · exactly 2 · shops with exactly 2'],
  ['taller than · fewer than · at most 2 floors', 'more than · less than · less than 3'],
  ['shops, stores, retail, offices, businesses', 'commercial'],
  ['houses, homes, flats, apartments, residences', 'residential'],
  ['not in the register, missing record, unregistered', 'no record'],
  ['differ from the register, wrong in the register', 'discrepancy'],
  ['dark stretches, unlit streets', 'streetlight gaps'],
  ['street lamps, lamp posts, lights', 'streetlights'],
  ['for each street, street-wise', 'by street'],
  ['uncertain, unsure', 'low confidence'],
  ['not on Google Maps', 'not in Google'],
]

/** the examples (each checked on Ward 29, 28 Nov: 1 · 11 · 10 streets · 3 · 54 results) */
const EXAMPLES: { q: string; ta: string }[] = [
  { q: 'Commercial buildings with more than 2 floors not in register', ta: 'வணிகம், 2+ தளங்கள், பதிவேட்டில் இல்லை' },
  { q: 'Dark stretches', ta: 'இருண்ட நீட்சிகள்' },
  { q: 'Unmatched buildings by street', ta: 'பொருந்தாத கட்டடங்கள், தெருவாரியாக' },
  { q: 'Low-confidence floor counts', ta: 'நம்பிக்கை குறைந்த தள எண்ணிக்கை' },
  { q: 'Buildings that differ from the register', ta: 'பதிவேட்டிலிருந்து வேறுபடுபவை' },
]

const T = {
  title: { en: 'How this box works', ta: 'இந்தப் பெட்டி எப்படி வேலை செய்கிறது' },
  l1: { en: 'It answers questions about this map with fixed rules: the same question always gives the same answer, and it works offline.',
    ta: 'இந்த வரைபடம் பற்றிய கேள்விகளுக்கு நிலையான விதிகளால் பதில்: ஒரே கேள்விக்கு ஒரே பதில், இணையம் இல்லாமலும் இயங்கும்.' },
  l2: { en: 'Words it doesn’t use are shown as ignored; nothing changes on the map until you confirm.',
    ta: 'பயன்படாத சொற்கள் “புறக்கணிக்கப்பட்டவை” எனக் காட்டப்படும்; நீங்கள் உறுதிசெய்யும் வரை எதுவும் மாறாது.' },
  l3: { en: 'For AI help or to get work done, use Ask (bottom right).', ta: 'AI உதவிக்கு அல்லது பணி செய்ய: கீழ் வலதில் Ask (கேள்).' },
  try: { en: 'Try one', ta: 'ஒன்றை முயலுங்கள் (கேள்வி ஆங்கிலத்தில், அருகே அதன் பொருள்)' },
  all: { en: 'See all rules', ta: 'எல்லா விதிகளையும் பார்' },
  hide: { en: 'Hide the rules', ta: 'விதிகளை மறை' },
  r1: { en: 'Common synonyms are replaced first (below).', ta: 'பொதுவான ஒத்த சொற்கள் முதலில் மாற்றப்படும் (கீழே).' },
  r2: { en: 'The rules look for: what to show (buildings, dark stretches, poles or streetlights, review items), a street of this area, use (commercial / residential), floors (more than, at least, less than, exactly N), the register (no record / differs), a type of difference, by street for a chart, and a distance for dark stretches (60 m).',
    ta: 'விதிகள் தேடுவது: எதைக் காட்ட வேண்டும் (கட்டடங்கள், இருண்ட நீட்சிகள், கம்பங்கள் அல்லது தெருவிளக்குகள், சரிபார்ப்பு உருப்படிகள்), இந்தப் பகுதியின் ஒரு தெரு, பயன்பாடு (வணிகம் / குடியிருப்பு), தளங்கள் (மேல், குறைந்தது, கீழ், சரியாக N), பதிவேடு (பதிவு இல்லை / வேறுபடுகிறது), வேறுபாட்டின் வகை, வரைபடத்துக்கு “தெருவாரியாக”, இருண்ட நீட்சிகளுக்கு ஒரு தூரம் (60 மீ).' },
  r3: { en: 'Words no rule uses are shown as ignored; nothing is put on the map until you confirm or fix the question.',
    ta: 'எந்த விதியும் பயன்படுத்தாத சொற்கள் “புறக்கணிக்கப்பட்டவை” எனக் காட்டப்படும்; கேள்வியை உறுதிசெய்யும் அல்லது திருத்தும் வரை வரைபடத்தில் எதுவும் வராது.' },
  r4: { en: 'Every filter is a chip you can change, or build a question just by clicking.', ta: 'ஒவ்வொரு வடிகட்டியும் மாற்றக்கூடிய ஒரு சிப்; அல்லது கிளிக் செய்தே கேள்வியை உருவாக்கலாம்.' },
  syn: { en: 'Synonyms', ta: 'ஒத்த சொற்கள்' },
  why: { en: 'Why rules and not an AI model →', ta: 'AI மாதிரி அல்ல, விதிகள் ஏன் →' },
  button: { en: 'How this box works', ta: 'இந்தப் பெட்டி எப்படி வேலை செய்கிறது' },
} satisfies Record<string, { en: string; ta: string }>

/** the Ask panel's language (D92): chosen there, else field staff their app language, offices English */
function useHelpLang(): Lang {
  const role = useMe().data?.user?.role
  const fl = useFieldLang((s) => s.lang)
  const chosen = useCopilot((s) => s.chosen)
  return chosen ?? (role === 'field' && fl === 'ta' ? 'ta' : 'en')
}

export function QueryHelp({ compact }: { compact?: boolean }) {
  const go = useUi((s) => s.go)
  const trust = !!useCan().trust
  const lang = useHelpLang()
  const t = (k: keyof typeof T) => T[k][lang] || T[k].en
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const run = (q: string) => { setOpen(false); setAll(false); void runQuery({ text: q }) }
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setAll(false) }}>
      <PopoverTrigger asChild>
        <button className={compact ? 'link t-small inline-flex items-center gap-1' : 'btn btn-icon'} aria-label={t('button')} data-query-help-button>
          <HelpCircle className="size-4" />{compact && t('button')}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={`flex max-h-[calc(100vh-72px)] flex-col p-4 ${lang === 'ta' ? 'w-[520px] max-w-[calc(100vw-24px)]' : 'w-[400px]'}`} lang={lang} data-query-help>
        <div className="flex items-center gap-2">
          <div className="t-micro min-w-0 flex-1">{t('title')}</div>
          <div className="flex shrink-0 items-center rounded-[var(--ns-r-control)] p-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} role="group" aria-label="Language">
            {(['en', 'ta'] as const).map((l) => (
              <button key={l} className="btn h-7 px-2 text-[12.5px]" aria-pressed={lang === l} lang={l} data-query-help-lang={l}
                onClick={() => useCopilot.getState().setChosen(l)}>{l === 'en' ? 'EN' : 'தமிழ்'}</button>
            ))}
          </div>
        </div>
        <ul className="t-small mt-2 space-y-1.5">
          <li>{t('l1')}</li>
          <li className="ink2">{t('l2')}</li>
          <li className="ink2">{t('l3')}</li>
        </ul>
        <div className="t-micro mt-3">{t('try')}</div>
        <ul className="mt-1" aria-label={t('try')}>
          {EXAMPLES.map((e) => (
            <li key={e.q}>
              <button className="w-full cursor-pointer rounded-[var(--ns-r-control)] px-2 py-1 text-left hover:bg-accent-soft" onClick={() => run(e.q)} data-query-example>
                <span className="text-[14.5px] leading-snug" lang="en">{e.q}</span>
                {lang === 'ta' && <span className="t-small ink3 leading-snug"> · {e.ta}</span>}
              </button>
            </li>
          ))}
        </ul>
        <button className="link t-small mt-2" aria-expanded={all} onClick={() => setAll(!all)} data-query-help-all>{all ? t('hide') : t('all')}</button>
        {all && (
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1" data-query-help-rules>{/* the rest of the window; only this part scrolls */}
            <ol className="t-small ink2 list-decimal space-y-1 pl-4">
              <li>{t('r1')}</li><li>{t('r2')}</li><li>{t('r3')}</li><li>{t('r4')}</li>
            </ol>
            <div className="t-micro mt-3">{t('syn')}</div>
            <ul className="t-small mt-1" lang="en">
              {SYNONYM_HINTS.map(([a, b]) => <li key={b} className="flex justify-between gap-3 rule-b py-1"><span className="ink2">{a}</span><span>→ {b}</span></li>)}
            </ul>
            {trust && <button className="link t-small mt-3" onClick={() => { setOpen(false); go('trust', 'questions') }}>{t('why')}</button>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
