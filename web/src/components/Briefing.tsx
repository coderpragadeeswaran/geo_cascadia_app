/** D83 Morning briefing. Head office and zonal offices: on the first open of each day a "Today" card slides in at the
 *  top of the map (their home screen); it can be closed (it comes back tomorrow) and reopened with the "Today" button in
 *  the top bar. Up to five lines counted by the server since the last visit before today (backend/app/briefing.py),
 *  each one tap to the exact list. "Listen" reads it aloud (browser speech, English). On / off per user in Settings.
 *  Field staff have their own, simpler card in the Field app (FieldToday). */
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CalendarClock, ChevronRight, ClipboardCheck, Flag, Inbox, MapPinPlus, Square, Sun, Volume2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useCan } from '@/api/auth'
import { canSpeak, dismissBriefing, sinceText, speak, useBriefing, usePrefs, type BriefLine, type Briefing } from '@/api/briefing'
import { Num, REDUCED, Skel } from '@/components/DueChip'
import { Tip } from '@/components/ui/tooltip'
import { KPI_DEFS, kpiFilter } from '@/lib/derive'
import { useWelcome } from '@/components/Welcome'
import { cn } from '@/lib/utils'
import { isPhone } from '@/lib/usePhone'
import { useUi } from '@/store/ui'

/** null = not decided yet (follow the server's "show"); true / false = opened / closed in this tab */
export const useToday = create<{ open: boolean | null; set: (o: boolean) => void }>((set) => ({ open: null, set: (open) => set({ open }) }))

const ICON: Record<BriefLine['key'], typeof Inbox> = {
  visits: ClipboardCheck, overdue: AlertTriangle, flagged: Flag, mismatches: MapPinPlus, requests: Inbox,
}

function openLine(l: BriefLine) {
  const ui = useUi.getState()
  const k = l.link
  if (!k) return
  if (k.page === 'workorders') ui.openList({ page: 'workorders', filters: k.filters ?? {}, label: l.text })
  else if (k.page === 'requests') ui.go('requests')
  else if (k.page === 'explore') {
    if (k.area && ui.area !== k.area) ui.setArea(k.area)
    if (isPhone()) { ui.go('explore', 'list'); useToday.getState().set(false); return }   // D87: the phone's list-first map
    ui.go('explore')
    const d = KPI_DEFS.find((x) => x.key === 'unmatched_properties')
    if (d) setTimeout(() => useUi.getState().setFilter(kpiFilter(d, null), { kpi: d.key, frame: true }), 300)
  }
  useToday.getState().set(false)
}

/** the sentence "Listen" reads */
export function briefingSpeech(b: Briefing) {
  const live = b.lines.filter((l) => l.n > 0)
  const head = `Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}. Here is today for ${b.scope ?? 'you'}, ${sinceText(b.since, b.first_visit)}.`
  return [head, ...(live.length ? live.map((l) => `${l.text}.`) : ['Nothing new needs you right now.'])].join(' ')
}

/** the top bar's "Today" button: reopens the card (Head office, zonal office, with the briefing on) */
export function TodayButton() {
  const can = useCan()
  const prefs = usePrefs().data
  const open = useToday((s) => s.open)
  const page = useUi((s) => s.page)
  if (!can.briefing || prefs?.briefing_on === false) return null
  const on = page === 'explore' && !!open
  return (
    <Tip label="Today: what changed since your last visit">
      <button className={cn('btn gc-press', on && 'btn-solid')} aria-pressed={on} aria-label="Today" data-today-button
        onClick={() => { const ui = useUi.getState(); if (ui.page !== 'explore') ui.go('explore'); useToday.getState().set(!on) }}>
        <Sun className="size-4" aria-hidden /> <span className="hidden min-[1500px]:inline">Today</span>
      </button>
    </Tip>
  )
}

/** the card itself, at the top of the map under the key numbers */
export function TodayCard() {
  const can = useCan()
  const prefs = usePrefs().data
  const enabled = !!can.briefing && prefs?.briefing_on !== false
  const q = useBriefing(enabled)
  const open = useToday((s) => s.open)
  const set = useToday((s) => s.set)
  const welcoming = useWelcome((s) => s.step != null)      // one thing at a time: the card waits for the welcome
  const [talking, setTalking] = useState(false)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  useEffect(() => { if (open === false) { stop.current?.(); stop.current = null } }, [open])
  if (!enabled) return null
  const shown = !welcoming && (open ?? (q.data?.show ?? false))
  const close = () => {
    set(false)
    if (q.data && !q.data.dismissed_today) dismissBriefing().catch(() => { /* comes back tomorrow either way */ })
  }
  return (
    <AnimatePresence>
      {shown && (
        <motion.section key="today" aria-label="Today" data-today-card
          initial={REDUCED ? false : { opacity: 0, y: -14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={REDUCED ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          className="sheet pointer-events-auto mx-5 mt-2 w-[min(440px,calc(100%-40px))] overflow-hidden"
          style={{ background: 'var(--ns-bg1)', boxShadow: '0 0 0 1px var(--ns-line-strong), 0 14px 40px rgba(0,0,0,.28)' }}>
          <header className="flex items-center gap-2 px-4 pb-1 pt-3">
            <CalendarClock className="size-[18px] shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="text-[16.5px] font-[640] leading-tight">Today</h2>
              <p className="t-small ink3 truncate" title={q.data ? `${q.data.scope ?? ''} · ${sinceText(q.data.since, q.data.first_visit)}` : undefined}>{q.data ? `${q.data.scope ?? ''} · ${sinceText(q.data.since, q.data.first_visit)}` : 'Since your last visit'}</p>
            </div>
            {canSpeak() && q.data && (
              <Tip label={talking ? 'Stop reading' : 'Read it aloud'}>
                <button className="btn h-8 px-2.5" aria-pressed={talking} data-listen
                  onClick={() => {
                    if (talking) { stop.current?.(); stop.current = null; return }
                    stop.current = speak(briefingSpeech(q.data), () => setTalking(false))
                    setTalking(!!stop.current)
                  }}>
                  {talking ? <Square className="size-3.5" /> : <Volume2 className="size-4" />} {talking ? 'Stop' : 'Listen'}
                </button>
              </Tip>
            )}
            <button className="btn btn-icon h-8" onClick={close} aria-label="Close Today (it comes back tomorrow)"><X /></button>
          </header>
          {q.isPending ? (
            <div className="space-y-2 px-4 pb-4 pt-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-11" />)}</div>
          ) : q.isError ? (
            <p className="t-small ink2 px-4 pb-4 pt-1" role="alert">Couldn’t load today’s summary. <button className="link" onClick={() => q.refetch()}>Try again</button></p>
          ) : (
            <ul className="gc-stagger px-2 pb-2 pt-1" aria-label="Since your last visit">
              {q.data.lines.map((l) => <Line key={l.key} l={l} />)}
            </ul>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  )
}

function Line({ l }: { l: BriefLine }) {
  const Icon = ICON[l.key]
  const live = l.n > 0 && !!l.link
  const tone = l.key === 'overdue' && l.n > 0 ? 'var(--ns-no-record)' : l.n > 0 ? 'var(--ns-sodium)' : 'var(--ns-ink3)'
  const body = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full" style={{ background: l.n > 0 ? `color-mix(in srgb, ${tone} 16%, transparent)` : 'var(--ns-bg2)' }}>
        <Icon className="size-4" style={{ color: tone }} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-[15px] leading-snug', l.n ? 'font-[580] text-ink' : 'ink3')}>
          <span className="t-data mr-1"><Num v={l.n} ms={650} /></span>{l.text.replace(/^\d+\s/, '')}</span>
        {l.sub && <span className="t-small ink3 block truncate" title={l.sub}>{l.sub}</span>}
      </span>
      {live && <ChevronRight className="size-4 shrink-0 ink3 transition-transform group-hover:translate-x-0.5" aria-hidden />}
    </>
  )
  return (
    <li>
      {live ? (
        <button className="group flex w-full cursor-pointer items-center gap-3 rounded-[var(--ns-r-control)] px-2 py-2 text-left transition-colors hover:bg-line focus-visible:bg-line active:scale-[0.99]"
          onClick={() => openLine(l)} data-brief-line={l.key}>{body}</button>
      ) : <div className="flex items-center gap-3 px-2 py-2" data-brief-line={l.key}>{body}</div>}
    </li>
  )
}

/** D87: the same lines on a phone's "Today" screen (full width; each line opens its list) */
export function TodayLines() {
  const can = useCan()
  const q = useBriefing(!!can.briefing)
  if (!can.briefing) return <p className="t-body ink2">Today’s summary is for Head office and zonal offices.</p>
  if (q.isPending) return <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <Skel key={i} className="h-14" />)}</div>
  if (q.isError) return <p className="t-body ink2" role="alert">Couldn’t load today’s summary. <button className="link" onClick={() => q.refetch()}>Try again</button></p>
  return (
    <>
      <p className="t-small ink3 mb-2">{`${q.data.scope ?? ''} · ${sinceText(q.data.since, q.data.first_visit)}`}</p>
      <ul className="gc-stagger sheet px-1.5 py-1.5" aria-label="Since your last visit">{q.data.lines.map((l) => <Line key={l.key} l={l} />)}</ul>
    </>
  )
}
