/** D83 Field's morning card, on the phone's My jobs screen: "Today: N jobs · M due soon · K overdue", counted from the
 *  jobs already on the phone (no extra request). Big touch targets; "Listen" reads it aloud (browser speech, English);
 *  × hides it until tomorrow (this phone). On / off: the account menu ("Today card"), saved for the user. */
import { AnimatePresence, motion } from 'framer-motion'
import { Square, Sun, Volume2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { canSpeak, speak, usePrefs } from '@/api/briefing'
import type { WorkOrder } from '@/api/workorders'
import { Num, REDUCED } from '@/components/DueChip'
import { ft, useFieldLang } from '@/lib/fieldT'

const dayKey = (uid: number | undefined) => `gc.fieldToday.${uid ?? 0}`
const todayStr = () => new Date().toDateString()

export function FieldToday({ rows }: { rows: WorkOrder[] }) {
  const me = useMe().data?.user
  const prefs = usePrefs().data
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(dayKey(me?.id)) === todayStr() } catch { return false } })
  const [talking, setTalking] = useState(false)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  if (prefs?.briefing_on === false) return null
  const n = rows.length
  const soon = rows.filter((w) => !w.overdue && w.due?.state === 'due_soon').length
  const late = rows.filter((w) => w.overdue).length
  const say = `Today you have ${n} ${n === 1 ? 'job' : 'jobs'}. ${soon} due soon. ${late} overdue.${late ? ' Please visit the overdue ones first.' : ''}`
  const ta = useFieldLang((s) => s.active && s.lang === 'ta')         // D87: "Listen" reads English only (no Tamil voice on most phones)
  const hide = () => { stop.current?.(); setHidden(true); try { localStorage.setItem(dayKey(me?.id), todayStr()) } catch { /* private mode */ } }
  return (
    <AnimatePresence initial={!REDUCED}>
      {!hidden && (
        <motion.section key="ft" aria-label={ft('Today')} data-field-today className="sheet mt-3 flex items-center gap-3 px-4 py-3"
          initial={REDUCED ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }}
          style={{ background: 'var(--ns-bg1)', boxShadow: `inset 3px 0 0 ${late ? 'var(--ns-no-record)' : 'var(--ns-sodium)'}` }}>
          <Sun className="size-6 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
          <p className="min-w-0 flex-1 text-[16.5px] leading-snug">
            <b className="font-[640]">{ft('Today:')}</b> <span className="t-data"><Num v={n} ms={500} /></span> {ft(n === 1 ? 'job' : 'jobs')}
            <span className="ink3"> · </span><span className="t-data" style={soon ? { color: 'var(--ns-sodium)' } : undefined}><Num v={soon} ms={500} /></span> {ft('due soon')}
            <span className="ink3"> · </span><span className="t-data" style={late ? { color: 'var(--ns-no-record)', fontWeight: 640 } : undefined}><Num v={late} ms={500} /></span> {ft('overdue')}
          </p>
          {canSpeak() && !ta && (
            <button className="btn tap-icon shrink-0" aria-label={ft(talking ? 'Stop reading' : 'Listen')} aria-pressed={talking}
              onClick={() => { if (talking) { stop.current?.(); return } stop.current = speak(say, () => setTalking(false)); setTalking(!!stop.current) }}>
              {talking ? <Square className="size-5" /> : <Volume2 className="size-5" />}</button>
          )}
          <button className="btn tap-icon shrink-0" aria-label={ft('Hide until tomorrow')} onClick={hide}><X className="size-5" /></button>
        </motion.section>
      )}
    </AnimatePresence>
  )
}
