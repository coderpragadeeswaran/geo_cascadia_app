/** D87: the phone layout for Head office and zonal offices (a window narrower than 640 px, lib/usePhone.ts). The same
 *  sign-in, permissions and API as on the laptop; only the layout changes. One column, big tiles, one thing per screen:
 *
 *   Head office — Today · Approvals (analysis requests + escalated work) · Zones (the scorecard as swipeable cards) ·
 *                 Search a property (→ its timeline) · Notifications · Map (list first)
 *   Zonal office — Today · Assign work (pick a field officer) · Flagged visits (photo vs photo, Approve / Send back) ·
 *                 Owner answers · Notifications · Map (list first)
 *
 *  Pages that need a laptop's screen (Review, Settings, the Admin pages, GIS, reports, Set up a city, the full map
 *  analysis) are not on the phone (D98: opened from a notification, a link or the assistant, the phone goes home). Field
 *  staff keep their own phone app (pages/Field.tsx).
 *
 *  D94: Back stays inside the app (lib/back.ts): pages and the Today / Map sections are history entries, sheets and the
 *  Map's chips close / switch back; only Home lets Back leave. Ask is the round button bottom right (as on the laptop).
 *  Zonal offices also have Search a property (their zone only) and the Practice visit.
 *  D98 (P7): no Menu and no "Best on a laptop" cards; Daylight / Night is back in the top bar. */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, Bell, CalendarClock, ChevronRight, Gauge, Inbox, Laptop, Map as MapIcon, MessageSquareText,
  MoonStar, ScanEye, Search, Sun, Target, UserRoundCheck, X,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCan, useMe } from '@/api/auth'
import { markRead, readLocally, useNotices, type Notice } from '@/api/deadlines'
import { useRequests } from '@/api/requests'
import { useOwnerAnswers } from '@/api/setup'
import { useVisitChecks, useWo, useWoList, whenText, assignWo, refreshWo } from '@/api/workorders'
import { AccountMenu } from '@/components/AccountMenu'
import { AskFab } from '@/components/copilot/Copilot'
import { useCopilot } from '@/components/copilot/store'
import { OwnerChip } from '@/components/AskOwner'
import { TodayLines } from '@/components/Briefing'
import { DueChip, Num, REDUCED, Skel } from '@/components/DueChip'
import { ago } from '@/components/Notifications'
import { StatusBadge, useAssignees, whoHasIt } from '@/components/WorkOrder'
import { LAPTOP_ONLY } from '@/lib/usePhone'
import { depthNow, useBack } from '@/lib/back'
import { AiDot, AiNotice } from '@/components/AiStatus'
import { cn } from '@/lib/utils'
import { useUi, type Page } from '@/store/ui'

const Views = lazy(() => import('./PhoneViews'))
const PracticeLazy = lazy(() => import('./PhoneViews').then((m) => ({ default: m.PracticeView })))

const TITLE: Partial<Record<Page, string>> = {
  inbox: 'Notifications', requests: 'Approvals', scorecard: 'Zones', timeline: 'Search a property', workorders: 'Work',
  visits: 'Flagged visits', owners: 'Owner answers',
}

export default function PhoneApp() {
  const page = useUi((s) => s.page)
  const section = useUi((s) => s.section)
  const mode = useUi((s) => s.mode)
  const me = useMe().data?.user
  const zonal = me?.role === 'zonal'
  const home = page === 'explore' && !section
  const title = page === 'explore' ? (section === 'list' ? 'Map' : section === 'today' ? 'Today' : section === 'practice' ? 'Practice visit'
    : (zonal ? `${me?.zone_name ?? ''} zone` : me?.city_name ?? me?.corporation_name ?? 'Head office'))
    : TITLE[page] ?? 'GEO-CASCADIA'
  const askOpen = useCopilot((s) => s.open)
  useEffect(() => { document.getElementById('phone-scroll')?.scrollTo({ top: 0 }) }, [page, section])
  // D98 (P7): a laptop-only page is not on the phone: opened here (a notification, a link, the assistant), it goes home
  useEffect(() => { if (LAPTOP_ONLY[page]) useUi.getState().go('explore') }, [page])
  // D94: opened straight on an inner screen (a notification, a shared address): home goes underneath it first, so Back
  // from this screen comes to home instead of leaving the app
  useEffect(() => {
    if ((page !== 'explore' || section) && depthNow() === 0) {
      const here = location.href
      history.replaceState({ gcDepth: 0 }, '', location.pathname + location.search)
      history.pushState({ gcDepth: 1 }, '', here)
    }
  }, [])                     // eslint-disable-line react-hooks/exhaustive-deps
  // the header's arrow = the phone's Back (one screen back inside the app; home when nothing is behind)
  const back = () => (depthNow() > 0 ? history.back() : useUi.getState().go('explore'))
  return (
    <div className="flex h-full flex-col" style={{ background: 'var(--ns-bg0)' }} data-phone-app>
      <header className="flex h-[58px] shrink-0 items-center gap-1 px-2" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)', paddingTop: 'env(safe-area-inset-top)' }}>
        {home ? (
          <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden className="mx-2 shrink-0">
            <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" /><circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
          </svg>
        ) : <button className="btn tap-icon gc-press" onClick={back} aria-label="Back"><ArrowLeft className="size-5" /></button>}
        <h1 className="min-w-0 flex-1 truncate text-[17.5px] font-[640]" style={{ fontStretch: '88%' }} title={title}>{title}</h1>
        {/* D98 (P7): Daylight / Night back in the top bar (as before D94) */}
        <button className="btn tap-icon" aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'} data-phone-mode
          onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun className="size-5" /> : <MoonStar className="size-5" />}</button>
        {/* Fix 2: on Home the big "Notifications" tile is the way in; the bell would be the same button twice on one screen */}
        <AiDot />
        {!home && <BellButton />}
        <AccountMenu compact className="h-11" />
      </header>
      {/* D94 (P5): room under the last row for the round Ask button, so it never covers a button */}
      <main id="phone-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-16 pt-4" style={{ paddingBottom: 'calc(96px + env(safe-area-inset-bottom))' }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${page}:${section ?? ''}`} initial={REDUCED ? false : { opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }}
            exit={REDUCED ? { opacity: 0 } : { opacity: 0, x: -10 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
            <Body page={page} section={section} />
          </motion.div>
        </AnimatePresence>
      </main>
      <AiNotice />
      {!askOpen && <div className="pointer-events-none fixed z-[45]" style={{ right: 16, bottom: 'calc(16px + env(safe-area-inset-bottom))' }} data-phone-ask-fab><AskFab /></div>}
    </div>
  )
}

function Body({ page, section }: { page: Page; section: string | null }) {
  if (LAPTOP_ONLY[page]) return null                       // D98 (P7): on its way home (PhoneApp)
  if (page === 'explore' && section === 'today') return <TodayView />
  if (page === 'explore' && section === 'practice') return <Suspense fallback={<Skel className="h-40" />}><PracticeLazy /></Suspense>
  if (page === 'explore' && section !== 'list') return <Home />
  if (page === 'inbox') return <InboxView />
  if (page === 'workorders' && section && /^\d+$/.test(section)) return <OrderView id={Number(section)} />
  return <Suspense fallback={<div className="space-y-3"><Skel className="h-24" /><Skel className="h-24" /><Skel className="h-24" /></div>}><Views page={page} section={section} /></Suspense>
}

// ------------------------------------------------------------------------------------------------ home
function Home() {
  const me = useMe().data?.user
  const can = useCan()
  const zonal = me?.role === 'zonal'
  const notices = useNotices(!!can.notifications)
  const reqs = useRequests().data
  const esc = useWoList({ escalated: true, page_size: 1 }, !zonal)
  const waitingAssign = useWoList({ status: 'zone', page_size: 1 }, zonal)
  const visits = useVisitChecks(zonal)
  const owners = useOwnerAnswers()
  const ownerNew = (owners.data?.rows ?? []).filter((r) => r.answered_at && Date.now() - Date.parse(r.answered_at) < 7 * 864e5).length
  const hour = new Date().getHours()
  const tiles: TileDef[] = zonal ? [
    { k: 'today', label: 'Today', sub: 'What changed since your last visit', Icon: CalendarClock, go: () => useUi.getState().go('explore', 'today'), wide: true },
    { k: 'assign', label: 'Assign work', sub: 'Pick a field officer', Icon: UserRoundCheck, n: waitingAssign.data?.total, go: () => useUi.getState().go('workorders') },
    { k: 'visits', label: 'Flagged visits', sub: 'Photo vs photo', Icon: ScanEye, n: visits.data?.rows.length, go: () => useUi.getState().go('visits') },
    { k: 'owners', label: 'Owner answers', sub: 'Last 7 days', Icon: MessageSquareText, n: ownerNew, go: () => useUi.getState().go('owners') },
    { k: 'search', label: 'Search a property', sub: 'In your zone', Icon: Search, go: () => useUi.getState().go('timeline') },     // D94 (R3)
    { k: 'inbox', label: 'Notifications', sub: 'Unread', Icon: Bell, n: notices.data?.unread, go: () => useUi.getState().go('inbox') },
    { k: 'practice', label: 'Practice visit', sub: 'Try the field steps here', Icon: Target, go: () => useUi.getState().go('explore', 'practice') },   // D94
    { k: 'map', label: 'Map', sub: 'Findings as a list', Icon: MapIcon, go: () => useUi.getState().go('explore', 'list'), wide: true },
  ] : [
    { k: 'today', label: 'Today', sub: 'What changed since your last visit', Icon: CalendarClock, go: () => useUi.getState().go('explore', 'today'), wide: true },
    { k: 'approvals', label: 'Approvals', sub: 'Requests · escalations', Icon: Inbox, n: (reqs?.waiting ?? 0) + (esc.data?.total ?? 0), go: () => useUi.getState().go('requests') },
    { k: 'zones', label: 'Zones', sub: 'How each zone is doing', Icon: Gauge, go: () => useUi.getState().go('scorecard') },
    { k: 'search', label: 'Search a property', sub: 'Its whole story', Icon: Search, go: () => useUi.getState().go('timeline') },
    { k: 'inbox', label: 'Notifications', sub: 'Unread', Icon: Bell, n: notices.data?.unread, go: () => useUi.getState().go('inbox') },
    { k: 'map', label: 'Map', sub: 'Findings as a list', Icon: MapIcon, go: () => useUi.getState().go('explore', 'list'), wide: true },
  ]
  return (
    <>
      <p className="t-small ink2">Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}{me?.name ? `, ${me.name.split(' ')[0]}` : ''}</p>
      <h2 className="t-title mt-0.5" style={{ fontSize: 23 }}>{zonal ? 'Your zone today' : 'Your city today'}</h2>
      {/* D94 (P5): Ask is the round button bottom right, as on the laptop (no Ask tile) */}
      <ul className="gc-stagger mt-4 grid grid-cols-2 gap-3" aria-label="Home" data-phone-home>
        {tiles.map((t) => <li key={t.k} className={t.wide ? 'col-span-2' : ''}><Tile t={t} /></li>)}
      </ul>
    </>
  )
}

interface TileDef { k: string; label: string; sub: string; Icon: typeof Bell; n?: number | null; go: () => void; wide?: boolean }
function Tile({ t }: { t: TileDef }) {
  const live = (t.n ?? 0) > 0
  return (
    <button onClick={t.go} data-phone-tile={t.k}
      className={cn('sheet gc-press relative flex w-full cursor-pointer flex-col items-start gap-2 px-4 py-4 text-left transition-transform active:scale-[0.98]', t.wide ? 'min-h-[92px]' : 'min-h-[128px]')}>
      <span className="flex size-11 items-center justify-center rounded-full" style={{ background: live ? 'var(--ns-sodium-soft)' : 'var(--ns-bg2)' }}>
        <t.Icon className="size-[22px]" style={{ color: live ? 'var(--ns-sodium)' : 'var(--ns-ink2)' }} aria-hidden /></span>
      <span className="text-[17px] font-[620] leading-tight">{t.label}</span>
      <span className="t-small ink3 -mt-1.5 leading-snug">{t.sub}</span>
      {t.n != null && (
        <span className="t-data absolute right-3 top-3 min-w-[30px] rounded-full px-2 py-0.5 text-center text-[15px] font-[700]"
          style={live ? { background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' } : { background: 'var(--ns-bg2)', color: 'var(--ns-ink3)' }} aria-label={`${t.n}`}>
          <Num v={t.n} ms={600} /></span>
      )}
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ today (a section of home)
export function TodayView() {
  return <TodayLines />
}

// ------------------------------------------------------------------------------------------------ notifications
const NWORD: Record<Notice['kind'], string> = { assigned: 'Assigned', due_soon: 'Due soon', overdue: 'Overdue', escalated: 'Escalated',
  verified: 'Visit done', photo_check: 'Photo check', sent_back: 'Visit again', photo_result: 'Photo checked', owner_reply: 'Owner reply' }

export function InboxView() {
  const qc = useQueryClient()
  const q = useNotices()
  const demo = useMe().data?.demo
  const open = async (n: Notice) => {
    if (!n.read) { readLocally(qc, [n.id]); if (!demo) markRead({ ids: [n.id] }).catch(() => undefined) }
    if (n.kind === 'photo_check' && n.work_order_id) useUi.getState().go('visits', String(n.work_order_id))
    else if (n.work_order_id) useUi.getState().go('workorders', String(n.work_order_id))
  }
  if (q.isPending) return <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-[72px]" />)}</div>
  if (q.isError) return <Retry text="Couldn’t load your notifications." retry={() => q.refetch()} />
  const items = q.data.items
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <p className="t-small ink2">{q.data.unread ? `${q.data.unread} unread` : 'All read'}</p>
        {q.data.unread > 0 && <button className="btn btn-line h-10 gc-press" onClick={() => { readLocally(qc, 'all'); if (!demo) markRead({ all: true }).catch(() => undefined) }}>Mark all read</button>}
      </div>
      {!items.length ? <Empty Icon={Bell} title="No notifications yet" text="When work is assigned, gets late or an owner answers, it appears here." /> : (
        <ul className="gc-stagger space-y-2">
          {items.map((n) => (
            <li key={n.id}>
              <button onClick={() => open(n)} className="sheet gc-press flex min-h-[72px] w-full items-start gap-3 px-4 py-3 text-left" data-phone-notice={n.kind}>
                <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: n.read ? 'transparent' : 'var(--ns-sodium)', boxShadow: n.read ? 'inset 0 0 0 1.5px var(--ns-line-strong)' : undefined }} aria-label={n.read ? 'read' : 'unread'} />
                <span className="min-w-0 flex-1">
                  <span className="t-micro block">{NWORD[n.kind]} · {ago(n.at)}</span>
                  <span className={cn('mt-0.5 block text-[16px] leading-snug', !n.read && 'font-[600]')}>{n.title}</span>
                  {n.body && <span className="t-small ink2 mt-0.5 block line-clamp-2">{n.body}</span>}
                </span>
                {n.work_order_id && <ChevronRight className="mt-2 size-5 shrink-0 ink3" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function BellButton() {
  const can = useCan()
  const q = useNotices(!!can.notifications)
  if (!can.notifications) return null
  const n = q.data?.unread ?? 0
  return (
    <button className="btn tap-icon relative" aria-label={n ? `Notifications, ${n} unread` : 'Notifications'} onClick={() => useUi.getState().go('inbox')} data-phone-bell>
      <Bell className="size-5" />
      {n > 0 && <span className="t-data absolute right-1 top-1 min-w-[18px] rounded-full px-1 text-center text-[11px] font-[700] leading-[18px]" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}>{n > 99 ? '99+' : n}</span>}
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ one work order (phone)
export function OrderView({ id }: { id: number }) {
  const q = useWo(id)
  const me = useMe().data?.user
  const [pick, setPick] = useState(false)
  if (q.isPending) return <div className="space-y-3"><Skel className="h-8 w-2/3" /><Skel className="h-28" /><Skel className="h-40" /></div>
  if (q.isError || !q.data) return <Retry text="Couldn’t open this work order." retry={() => q.refetch()} />
  const w = q.data
  const canAssign = me?.role === 'zonal' && w.next.includes('assign')
  return (
    <div data-phone-order={w.id}>
      <div className="flex flex-wrap items-center gap-2"><StatusBadge s={w.status} label={w.status_label} overdue={w.overdue} due={w.due} />
        {w.owner && <OwnerChip o={w.owner} />}</div>
      <h2 className="mt-2 text-[21px] font-[640] leading-snug">{w.title}</h2>
      <p className="t-body ink2 mt-1">{w.street ?? '—'} · {w.zone_name} zone</p>
      <dl className="sheet mt-4 divide-y" style={{ borderColor: 'var(--ns-line)' }}>
        <Row k="Department">{w.department_name}</Row>
        <Row k="With">{whoHasIt(w)}</Row>
        <Row k="Due"><span className="inline-flex flex-wrap items-center gap-2">{w.due_date}<DueChip due={w.due} /></span></Row>
        <Row k="Priority">{w.priority}</Row>
        {w.field_result_label && <Row k="Field visit">{w.field_result_label}{w.visited_at ? ` · ${whenText(w.visited_at)}` : ''}</Row>}
        {w.owner && (w.owner.status === 'confirmed' || w.owner.status === 'disputed') && <Row k="Owner">{w.owner.label}{w.owner.what_text ? `: ${w.owner.what_text}` : ''}</Row>}
      </dl>
      {canAssign && <button className="btn btn-solid tap mt-4 w-full justify-center gc-press" onClick={() => setPick(true)} data-phone-assign-open><UserRoundCheck className="size-5" /> Assign a field officer</button>}
      <h3 className="t-micro mt-6">What happened</h3>
      <ol className="mt-2 space-y-2">
        {w.timeline.slice(-6).reverse().map((e) => (
          <li key={e.id} className="flex gap-3"><span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: 'var(--ns-line-strong)' }} />
            <span className="t-small"><span className="text-ink">{e.label}</span><span className="ink3"> · {e.who ?? 'system'} · {whenText(e.at)}</span></span></li>
        ))}
      </ol>
      <p className="t-small ink3 mt-6 flex items-start gap-2"><Laptop className="mt-0.5 size-4 shrink-0" />Notices, due dates and the owner link are on the laptop.</p>
      <PickOfficer open={pick} onClose={() => setPick(false)} w={{ id: w.id, zone_id: w.zone_id, department: w.department, street: w.street, status: w.status, assigned_to: w.assigned_to }} />
    </div>
  )
}

const Row = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="flex items-baseline gap-3 px-4 py-2.5" style={{ borderColor: 'var(--ns-line)' }}><dt className="t-small ink3 w-[92px] shrink-0">{k}</dt><dd className="m-0 min-w-0 flex-1 text-[15px]">{children}</dd></div>)

/** the zonal office picks one of its field officers of the order's department (bottom sheet) */
export function PickOfficer({ open, onClose, w, onDone }: { open: boolean; onClose: () => void
  w: { id: number; zone_id: string; department: string; street: string | null; status?: string; assigned_to?: { id: number; name: string } | null }; onDone?: (name: string) => void }) {
  const qc = useQueryClient()
  const who = useAssignees(null, open, { zone: w.zone_id, department: w.department })
  const [busy, setBusy] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const users = useMemo(() => who.data?.users ?? [], [who.data])
  // D2: who has it now (shown on the sheet); choosing that person again says so instead of doing nothing
  const now = w.status === 'assigned' ? w.assigned_to ?? null : null
  useEffect(() => { if (!open) { setErr(null); setInfo(null) } }, [open])
  const go = async (u: { id: number; name: string }) => {
    setErr(null); setInfo(null)
    if (now && u.id === now.id) { setInfo(`Already assigned to ${now.name}.`); return }
    setBusy(u.id)
    try { await assignWo(w.id, u.id); await refreshWo(qc); onDone?.(u.name); onClose() }
    catch (e) { setErr(e instanceof Error ? e.message : 'It didn’t save. Try again.') } finally { setBusy(null) }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Assign to" sub={[w.street, now ? `Now with ${now.name}` : null].filter(Boolean).join(' · ') || undefined}>
      {who.isPending ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-14" />)}</div>
        : !users.length ? <p className="t-body ink2 py-3">No field officer of this department in your zone yet. Head office adds them in Settings.</p> : (
          <ul className="space-y-2">
            {users.map((u) => (
              <li key={u.id}>
                <button className="sheet gc-press flex min-h-[60px] w-full items-center gap-3 px-4 text-left" disabled={busy != null} onClick={() => go(u)} data-phone-officer={u.id}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-[14px] font-[700]" style={{ background: 'var(--ns-bg2)' }}>{u.name.split(/\s+/).slice(0, 2).map((x) => x[0]).join('')}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[16px] font-[580]">{u.name}</span>{u.title && <span className="t-small ink3 block truncate">{u.title}</span>}</span>
                  {busy === u.id ? <span className="t-small ink3">Saving…</span> : now?.id === u.id ? <span className="t-small shrink-0 font-[600]" style={{ color: 'var(--ns-sodium)' }} data-phone-officer-now>Assigned now</span> : <ChevronRight className="size-5 ink3" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      {info && <p role="status" className="t-small mt-3 font-[600]" data-phone-assign-info>{info}</p>}
      {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
    </BottomSheet>
  )
}

// ------------------------------------------------------------------------------------------------ shared bits
export function BottomSheet({ open, onClose, title, sub, children }: { open: boolean; onClose: () => void; title: string; sub?: string; children: ReactNode }) {
  useBack(open, onClose, { level: 30 })                     // D94: the phone's Back closes the sheet (list → item → list)
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80]" initial={{ opacity: 0 }} animate={{ opacity: 1, pointerEvents: 'auto' }} exit={{ opacity: 0, pointerEvents: 'none' }}>
          <div className="absolute inset-0" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 60%, transparent)' }} onClick={onClose} aria-hidden />
          <motion.section role="dialog" aria-modal="true" aria-label={title} data-bottom-sheet
            className="absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-[18px] px-4 pt-3"
            style={{ background: 'var(--ns-bg1)', boxShadow: '0 -12px 40px rgba(0,0,0,.35)', paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}
            initial={REDUCED ? false : { y: 80 }} animate={{ y: 0 }} exit={REDUCED ? { opacity: 0 } : { y: 120 }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            drag={REDUCED ? false : 'y'} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 90) onClose() }}>
            <div className="mx-auto mb-2 h-1 w-10 rounded-full" style={{ background: 'var(--ns-line-strong)' }} aria-hidden />
            <div className="mb-3 flex items-start gap-2">
              <div className="min-w-0 flex-1"><h2 className="text-[18px] font-[640] leading-tight">{title}</h2>{sub && <p className="t-small ink2 mt-0.5 truncate">{sub}</p>}</div>
              <button className="btn tap-icon -mr-2 -mt-1" aria-label="Close" onClick={onClose}><X className="size-5" /></button>
            </div>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Empty({ Icon, title, text, action }: { Icon: typeof Bell; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="sheet gc-rise flex flex-col items-center px-6 py-8 text-center">
      <span className="flex size-14 items-center justify-center rounded-full" style={{ background: 'var(--ns-bg2)' }}><Icon className="size-7 ink2" /></span>
      <p className="mt-3 text-[17px] font-[620]">{title}</p>
      <p className="t-small ink2 mt-1 max-w-[300px]">{text}</p>
      {action}
    </div>
  )
}

export function Retry({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="sheet px-4 py-5" role="alert">
      <p className="t-body">{text}</p>
      <p className="t-small ink2 mt-1">Check the connection; the laptop may be asleep.</p>
      <button className="btn btn-line tap-md mt-3 gc-press" onClick={retry}>Try again</button>
    </div>
  )
}

