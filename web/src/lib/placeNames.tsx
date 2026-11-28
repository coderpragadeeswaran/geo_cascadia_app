/** D98 (P11): street and place names in Tamil, in the field app only. On the field app's Tamil screens a name shows in
 *  Tamil, large, with the English name small below it. The Tamil name is OpenStreetMap's own `name:ta` where OSM has
 *  one, else a Tamil-script transliteration the server made once and keeps (backend/app/tamilnames.py,
 *  POST /field/place-names). The names on one screen are asked for together, once per session; until the answer
 *  comes (or with no answer) the English name shows alone. English screens and every other role: unchanged. */
import { create } from 'zustand'
import { api } from '@/api/client'
import { useFieldLang } from '@/lib/fieldT'
import { cn } from '@/lib/utils'

type Got = { ta: string; source: 'osm' | 'transliteration' | 'osm+transliteration' }
const useNames = create<{ got: Record<string, Got | null> }>(() => ({ got: {} }))
let pending = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null

function ask(name: string) {
  if (name in useNames.getState().got || pending.has(name)) return
  pending.add(name)
  if (!timer) timer = setTimeout(flush, 40)
}

async function flush() {
  timer = null
  const names = [...pending]
  pending = new Set()
  useNames.setState((s) => ({ got: { ...s.got, ...Object.fromEntries(names.map((n) => [n, null])) } }))
  for (let i = 0; i < names.length; i += 100) {
    const part = names.slice(i, i + 100)
    try {
      const r = await api<{ names: Record<string, Got> }>('/field/place-names', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: part }) })
      useNames.setState((s) => ({ got: { ...s.got, ...r.names } }))
    } catch {
      // not answered: English stays; asked again on the next screen that shows the name
      useNames.setState((s) => { const got = { ...s.got }; part.forEach((n) => { if (got[n] === null) delete got[n] }); return { got } })
    }
  }
}

/** the Tamil name of a street / place while the field app is in Tamil (null: English only) */
export function useTamilName(en: string | null | undefined): string | null {
  const on = useFieldLang((s) => s.active && s.lang === 'ta')
  const name = en?.trim() || null
  const got = useNames((s) => (name ? s.got[name] : undefined))
  if (on && name && got === undefined) ask(name)
  return on && name && got ? got.ta : null
}

/** a street / place name: in Tamil (large) with the English small below it on the Tamil screens; else the name */
export function PlaceName({ en, fallback, className, subClassName }: { en: string | null | undefined; fallback?: string; className?: string; subClassName?: string }) {
  const ta = useTamilName(en)
  if (!en) return <span className={className}>{fallback ?? '—'}</span>
  if (!ta) return <span className={className}>{en}</span>
  return (
    <span className="block" data-place-name="ta">
      <span lang="ta" className={cn('block', className)}>{ta}</span>
      <span lang="en" className={cn('t-small ink3 block font-[450]', subClassName)} style={{ fontSize: 13.5 }}>{en}</span>
    </span>
  )
}
