/** "How this box works": the short in-app version of docs/QUERY.md (rule-based, no LLM).
 *  D96: short by default — three lines, five example questions that run when clicked, and the full rules + synonym table
 *  behind "See all rules" (collapsed). Fits a 1366 × 768 screen without scrolling. D97: English only (no language switch,
 *  no Tamil meanings). */
import { HelpCircle } from 'lucide-react'
import { useState } from 'react'
import { useCan } from '@/api/auth'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
const EXAMPLES: string[] = [
  'Commercial buildings with more than 2 floors not in register',
  'Dark stretches',
  'Unmatched buildings by street',
  'Low-confidence floor counts',
  'Buildings that differ from the register',
]

const T = {
  title: 'How this box works',
  l1: 'It answers questions about this map with fixed rules: the same question always gives the same answer, and it works offline.',
  l2: 'Words it doesn’t use are shown as ignored; nothing changes on the map until you confirm.',
  l3: 'For AI help or to get work done, use Ask (bottom right).',
  try: 'Try one',
  all: 'See all rules',
  hide: 'Hide the rules',
  r1: 'Common synonyms are replaced first (below).',
  r2: 'The rules look for: what to show (buildings, dark stretches, poles or streetlights, review items), a street of this area, use (commercial / residential), floors (more than, at least, less than, exactly N), the register (no record / differs), a type of difference, by street for a chart, and a distance for dark stretches (60 m).',
  r3: 'Words no rule uses are shown as ignored; nothing is put on the map until you confirm or fix the question.',
  r4: 'Every filter is a chip you can change, or build a question just by clicking.',
  syn: 'Synonyms',
  why: 'Why rules and not an AI model →',
  button: 'How this box works',
} satisfies Record<string, string>

export function QueryHelp({ compact }: { compact?: boolean }) {
  const go = useUi((s) => s.go)
  const trust = !!useCan().trust
  const t = (k: keyof typeof T) => T[k]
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
      <PopoverContent align="start" className="flex max-h-[calc(100vh-72px)] w-[400px] flex-col p-4" data-query-help>
        <div className="t-micro">{t('title')}</div>
        <ul className="t-small mt-2 space-y-1.5">
          <li>{t('l1')}</li>
          <li className="ink2">{t('l2')}</li>
          <li className="ink2">{t('l3')}</li>
        </ul>
        <div className="t-micro mt-3">{t('try')}</div>
        <ul className="mt-1" aria-label={t('try')}>
          {EXAMPLES.map((q) => (
            <li key={q}>
              <button className="w-full cursor-pointer rounded-[var(--ns-r-control)] px-2 py-1 text-left text-[14.5px] leading-snug hover:bg-accent-soft" onClick={() => run(q)} data-query-example>
                {q}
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
            <ul className="t-small mt-1">
              {SYNONYM_HINTS.map(([a, b]) => <li key={b} className="flex justify-between gap-3 rule-b py-1"><span className="ink2">{a}</span><span>→ {b}</span></li>)}
            </ul>
            {trust && <button className="link t-small mt-3" onClick={() => { setOpen(false); go('trust', 'questions') }}>{t('why')}</button>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
