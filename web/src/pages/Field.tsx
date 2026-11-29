/** D69 / D71 / D72 / D75 Field (Bill Collector, Revenue Inspector, electrical staff, Building Inspector): only the work
 *  assigned to them, on the phone, at its own address #/field (installable: "Add to home screen", public/manifest).
 *  For a person standing in the street: icons first, few words, big touch targets (≥ 48 px), English. No technical
 *  text: no "How do we know?", no owner names, no work-order numbers or other ids, no addresses of other pages.
 *
 *  D75, step by step:
 *   1 My jobs — big cards, nearest or oldest first, a status chip each (To visit / Overdue / Waiting to send / Sent).
 *   2 The job — the photo of the place and one plain question; "Open in Google Maps" (walking directions).
 *   3 Answer — Yes / No / Not sure. Answering asks for the phone's location: the server decides "Answered on site"
 *     (within its ONSITE_M of the object) or "Answered off site" (farther, or no location); both are saved.
 *   4 Add (optional) — a note and the person's own photo from the phone camera (made small on the phone).
 *   5 Confirm — what will be sent, then Send; then the result: on site / off site, or "Waiting to send" when the network
 *     dropped (kept on the phone and sent again automatically, lib/visitQueue.ts).
 *  Review items assigned by the zonal office are listed below the jobs, with Yes / No / Not sure.
 *
 *  D84 (components/FieldHelper.tsx): My jobs opens with "Today" — the jobs in an efficient order (nearest-neighbour +
 *  2-opt from the phone, else the zone office / centre of the wards), a small plan with numbered stops and "Start
 *  route". A BUILDING job is the Field helper's step-by-step visit with proof of visit (GPS gate, live camera only, the
 *  local photo check); poles, streetlights and dark stretches keep the steps above, with the live camera too.
 *
 *  D94: the phone's Back goes one screen back inside the app (a job → My jobs, a step → the step before, the camera →
 *  the step; lib/back.ts) and leaves the app only from My jobs. Ask is the round button bottom right. A Practice visit
 *  (made here at the phone's location, or by the zonal office) sits at the top of My jobs labelled "Practice" and runs
 *  the real steps; it is not counted in the jobs, Today or the route. The EN / தமிழ் switch is also the device's
 *  language for the sign-in page. */
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, ArrowRight, Building2, Camera, Check, ChevronRight, CloudUpload, HelpCircle, Home, Lightbulb,
  Loader2, LocateFixed, MapPin, MoonStar, Navigation, RotateCcw, Send, Sun, Trash2, Undo2, X, XCircle, CheckCircle2, Clock,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useObjectDetail, useReviewRows } from '@/api/queries'
import type { ReviewRow } from '@/api/types'
import { createPractice, deptColor, refreshWo, useWo, useWoList, type WoDetail, type WoResult, type WorkOrder } from '@/api/workorders'
import { AccountMenu } from '@/components/AccountMenu'
import { NotificationBell } from '@/components/Notifications'
import { HelpButton, HelpPanel } from '@/components/HelpPanel'
import { AskFab, CopilotHost } from '@/components/copilot/Copilot'
import { useCopilot, useFieldRoute } from '@/components/copilot/store'
import { Welcome } from '@/components/Welcome'
import { FieldToday } from '@/components/FieldToday'
import { TimelineView } from '@/components/TimelineView'
import { Skel } from '@/components/DueChip'
import { useTimeline } from '@/api/deadlines'
import { EvidenceViews } from '@/components/EvidenceViews'
import { QuestionBlock } from '@/components/ReviewAsk'
import { WoPlanMini } from '@/components/WorkOrder'
import { logOpen } from '@/lib/audit'
import { reviewLabel, useLabel } from '@/lib/labels'
import type { ResizedPhoto } from '@/lib/photoResize'
import { patchReviewCaches, saveDecision, undoDecision, type Decision } from '@/lib/review'
import { reviewQuestions } from '@/lib/reviewQuestions'
import { submitVisit, useVisitQueue } from '@/lib/useVisitQueue'
import { newClientId, type QueuedVisit } from '@/lib/visitQueue'
import { chipOf, metres, type ChipTone } from '@/lib/fieldJobs'
import { BuildingVisit, dropVisitDraft, LiveCamera, PracticeChip, ProofLine, TodayRoute, useLiveGps, useTodayRoute } from '@/components/FieldHelper'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { Clip } from '@/components/ui/clip'
import { fDay, fDist, fPick, ft, ftn, fWhen, trServer, useFieldLang, useFieldT } from '@/lib/fieldT'
import { getLang, putLang } from '@/api/setup'
import { useBack } from '@/lib/back'
import { useLang } from '@/lib/i18n'
import { PlaceName, useTamilName } from '@/lib/placeNames'
import { PoleCaptureTile } from '@/polecapture/PoleCapture'

const ANSWER: Record<string, string> = { approved: 'Yes', rejected: 'No', appealed: 'Not sure' }
type Gps = { lat: number; lon: number; accuracy: number | null }
type Loc = { state: 'idle' | 'asking' } | { state: 'ok'; gps: Gps } | { state: 'off'; why: string }

function title(r: ReviewRow, street = r.street) {
  if (r.item_type === 'asset') return `${ft(r.asset_cls === 'streetlight' ? 'Streetlight' : 'Pole')} · ${street ?? '—'}`
  if (r.object?.name && typeof r.object.name === 'string') return `${r.object.name} · ${street ?? '—'}`
  const use = r.object?.use as string | null | undefined
  return ft('{use} on {street}', { use: use ? ft(useLabel(use)) : ft('Building'), street: street ?? '—' })
}
/** D1: a question's line as on the job cards: the street in Tamil (large) with the English street small below, on the
 *  Tamil screens; otherwise as before */
function QuestionTitle({ r }: { r: ReviewRow }) {
  const ta = useTamilName(r.street)
  return (
    <>
      <Clip inControl lines={2} text={title(r, ta ?? r.street)} className="text-[16.5px] leading-snug" />
      {ta && <span lang="en" className="t-small ink3 block font-[450]" style={{ fontSize: 13.5 }} data-place-name-en>{r.street}</span>}
    </>
  )
}
const ObjIcon = ({ w, className }: { w: Pick<WorkOrder, 'object_type'>; className?: string }) =>
  w.object_type === 'building' ? <Building2 className={className} /> : <Lightbulb className={className} />

/** the phone's location: https only; refused / off / slow = no location (the answer is then "off site", still saved) */
function askLocation(): Promise<Loc> {
  if (typeof window === 'undefined' || !window.isSecureContext || !navigator.geolocation)
    return Promise.resolve({ state: 'off', why: ft('Location needs the app’s secure (https) address.') })
  return new Promise((ok) => navigator.geolocation.getCurrentPosition(
    (p) => ok({ state: 'ok', gps: { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null } }),
    (e) => ok({ state: 'off', why: ft(e.code === 1 ? 'Location is not allowed for this app.' : 'Location is not available right now.') }),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }))
}

export default function Field() {
  const mode = useUi((s) => s.mode)
  const me = useMe().data?.user
  useFieldT()                                          // D87: re-render the whole field app on a language switch
  useFieldLanguage(me?.id)
  const queue = useVisitQueue(me?.id)
  const [openWo, setOpenWo] = useState<number | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => { if (openWo != null) logOpen({ kind: 'work_order', id: String(openWo) }) }, [openWo])   // D71
  useEffect(() => { if (open != null) logOpen({ kind: 'review_item', id: String(open) }) }, [open])        // D70
  useEffect(() => { window.scrollTo?.(0, 0); document.getElementById('field-scroll')?.scrollTo({ top: 0 }) }, [openWo, open])
  // D94 (P2): the phone's Back closes the open job / question (back to My jobs) instead of leaving the app
  useBack(openWo != null, () => setOpenWo(null), { key: openWo, always: true })
  useBack(open != null, () => setOpen(null), { key: open, always: true })
  const askOpen = useCopilot((s) => s.open)
  // D90: the assistant opens a job ("Open visit steps", a walkthrough) or goes back to the list (null)
  useEffect(() => {
    const f = (e: Event) => { const id = (e as CustomEvent<number | null>).detail; setOpen(null); setOpenWo(id ?? null) }
    window.addEventListener('gc:field-open', f)
    return () => window.removeEventListener('gc:field-open', f)
  }, [])
  return (
    <div id="field-scroll" className="h-full overflow-y-auto" style={{ background: 'var(--ns-bg0)' }}>
      <header className="sticky top-0 z-20 flex h-[60px] items-center gap-1 px-2.5 sm:gap-1.5 sm:px-5" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden className="ml-1 hidden shrink-0 min-[430px]:block">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <span className="ml-1 min-w-0 truncate whitespace-nowrap text-[18px] font-[640]" style={{ fontStretch: '85%' }} title={ft('My jobs')}>{ft('My jobs')}</span>
        <span className="flex-1" />
        <LangSwitch />
        <HelpButton big />
        <button className="btn tap-icon" aria-label={ft(mode === 'night' ? 'Switch to Daylight' : 'Switch to Night')}
          onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun className="size-5" /> : <MoonStar className="size-5" />}</button>
        <NotificationBell big onOpen={(id) => { setOpen(null); setOpenWo(id) }} />
        <AccountMenu compact className="h-12" />
      </header>
      {queue.waiting > 0 && <WaitingStrip n={queue.waiting} onSend={queue.flush} />}
      <main className="mx-auto w-full max-w-[680px] px-4 pb-32 pt-4 sm:px-6">
        {openWo != null ? <Job key={openWo} id={openWo} onBack={() => setOpenWo(null)} queued={queue.items.find((v) => v.woId === openWo) ?? null} />
          : open != null ? <ReviewItem id={open} onBack={() => setOpen(null)} />
            : <HomeList onWo={setOpenWo} onItem={setOpen} queue={queue.items} onDrop={queue.drop} />}
      </main>
      {/* D94 (P5): Ask, round, bottom right, on My jobs (a job's own screens keep their bottom buttons free) */}
      {openWo == null && open == null && !askOpen && (
        <div className="pointer-events-none fixed z-[45]" style={{ right: 16, bottom: 'calc(16px + env(safe-area-inset-bottom))' }} data-field-ask-fab><AskFab /></div>)}
      <HelpPanel />
      <CopilotHost />
      <Welcome />
    </div>
  )
}

/** under the header on every screen while answers wait on the phone */
function WaitingStrip({ n, onSend }: { n: number; onSend: () => void }) {
  return (
    <div className="sticky top-[60px] z-10 flex min-h-[52px] items-center gap-2.5 px-4 sm:px-6" role="status" data-waiting-chip
      style={{ background: 'color-mix(in srgb, var(--ns-sodium) 16%, var(--ns-bg1))', borderBottom: '1px solid var(--ns-sodium)' }}>
      <CloudUpload className="size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
      <span className="flex-1 text-[16px] font-[600]">{ft('Waiting to send ({n})', { n })}</span>
      <button className="btn btn-line tap-md shrink-0" onClick={onSend}>{ft('Send now')}</button>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 1 · my jobs
type Chip = ReturnType<typeof chipOf>
const CHIP_ICON: Record<ChipTone, typeof Clock> = { todo: MapPin, soon: Clock, late: Clock, wait: CloudUpload, done: CheckCircle2, fail: XCircle }
const CHIP_STYLE: Record<ChipTone, React.CSSProperties> = {
  todo: { color: 'var(--ns-ink)', boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' },
  soon: { color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' },
  late: { color: 'var(--ns-bg0)', background: 'var(--ns-no-record)', boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' },
  wait: { color: 'var(--ns-ink)', background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' },
  done: { color: 'var(--ns-discrepancy)', boxShadow: 'inset 0 0 0 1.5px var(--ns-discrepancy)' },
  fail: { color: 'var(--ns-no-record)', background: 'color-mix(in srgb, var(--ns-no-record) 14%, transparent)', boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' },
}
function StatusChip({ c }: { c: Chip }) {
  const Icon = CHIP_ICON[c.tone]
  return <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13.5px] font-[580]" style={CHIP_STYLE[c.tone]} data-chip={c.tone}>
    <Icon className="size-4" aria-hidden />{trServer(c.text)}</span>
}

function HomeList({ onWo, onItem, queue, onDrop }: { onWo: (id: number) => void; onItem: (id: number) => void; queue: QueuedVisit[]; onDrop: (k: string) => void }) {
  const me = useMe().data?.user
  const wos = useWoList({ page_size: 200, practice: true })       // D94: also my Practice visits (shown apart, never counted)
  const { data: rows, isPending, isError, refetch } = useReviewRows(null)
  const [loc, setLoc] = useState<Loc>({ state: 'idle' })
  useEffect(() => { if (loc.state === 'idle') { setLoc({ state: 'asking' }); askLocation().then(setLoc) } }, [loc.state])
  const you = loc.state === 'ok' ? loc.gps : null
  const byWo = new Map(queue.map((q) => [q.woId, q]))
  const all = (wos.data?.rows ?? []).filter((w) => !w.practice)
  const practice = (wos.data?.rows ?? []).filter((w) => w.practice && w.status === 'assigned')
  const open = all.filter((w) => w.status === 'assigned')
  // D84: today's route — the jobs to visit (not waiting on the phone) in an efficient order
  const route = useTodayRoute(open.filter((w) => !byWo.has(w.id)), you, loc.state === 'off')
  const routed = new Set(route.order.map((w) => w.id))
  const routeKey = route.order.map((w) => w.id).join(',')
  useEffect(() => { useFieldRoute.getState().set(routeKey ? routeKey.split(',').map(Number) : []) }, [routeKey])   // D90: "next job" follows it
  const todo = [...route.order, ...open.filter((w) => !routed.has(w.id))]
  const done = all.filter((w) => w.status !== 'assigned')
  const toVisit = todo.filter((w) => !byWo.has(w.id)).length
  const waitingQ = rows?.filter((r) => r.status === 'pending').length ?? 0
  const failed = queue.filter((q) => q.state === 'failed')
  // D98 (P12): a job no longer to visit (delivered, closed, moved) keeps no answers on the phone
  const doneIds = done.map((w) => w.id).join(',')
  useEffect(() => { for (const id of doneIds ? doneIds.split(',') : []) dropVisitDraft(me?.id, Number(id)) }, [doneIds, me?.id])
  return (
    <>
      {/* D98 (P14): in Tamil on the Tamil screens ("வடக்கு வரி வசூலர் 1 · வருவாய்") */}
      <p className="t-small ink2" data-field-me>{fPick(me?.name, me?.ta?.name)}{me?.department_name ? ` · ${fPick(me.department_name, me.ta?.department)}` : ''}</p>
      <h1 className="t-title mt-1" style={{ fontSize: 24 }}>{wos.isPending ? ft('Loading your jobs…') : toVisit ? ftn(toVisit, '{n} job to visit', '{n} jobs to visit') : ft('Nothing to visit')}</h1>
      {wos.isError && <p className="t-small mt-3">{ft('Couldn’t load your jobs.')} <button className="link" onClick={() => wos.refetch()}>{ft('Try again')}</button></p>}
      {wos.data && <FieldToday rows={todo} />}
      {/* D94: a Practice visit waiting (made here, or by the zonal office): first, labelled, not one of the jobs */}
      {practice.map((w) => <div key={w.id} className="mt-3"><JobCard w={w} chip={chipOf(w, byWo.get(w.id))} onOpen={() => onWo(w.id)} /></div>)}
      {failed.map((q) => (
        <div key={q.key} role="alert" className="sheet mt-3 flex items-start gap-3 px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }}>
          <XCircle className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--ns-no-record)' }} />
          <p className="t-body flex-1">{ft('{s}: not sent.', { s: q.street ?? ft('An answer') })} {q.message}</p>
          <button className="btn tap-icon" aria-label={ft('Remove this answer from the phone')} onClick={() => onDrop(q.key)}><Trash2 className="size-5" /></button>
        </div>
      ))}
      {wos.isPending && <div className="mt-4 space-y-3" aria-hidden><Skel className="h-[300px]" /><Skel className="h-[96px]" /><Skel className="h-[96px]" /></div>}
      {loc.state === 'asking' && route.order.length > 1 && <p className="t-small ink2 mt-2">{ft('Finding where you are…')}</p>}
      {loc.state === 'off' && route.order.length > 1 && <p className="t-small ink2 mt-2">{loc.why}</p>}
      <TodayRoute order={route.order} metresTotal={route.metres} from={route.from} fromLabel={route.fromLabel} onOpen={onWo} />
      <ul className="gc-stagger mt-3 space-y-3" aria-label={ft('Jobs to visit')} data-field-jobs>
        {todo.map((w, i) => <li key={w.id} data-field-job={i === 0 ? '' : undefined}><JobCard w={w} n={routed.has(w.id) ? i + 1 : undefined} chip={chipOf(w, byWo.get(w.id))} dist={you ? metres(you, w) : null} onOpen={() => onWo(w.id)} /></li>)}
      </ul>
      {wos.data && !todo.length && (
        <div className="sheet mt-4 flex items-center gap-3 px-4 py-5"><Check className="size-6 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} />
          <p className="text-[16.5px]">{ft('All done. New jobs appear here when your zonal office sends them.')}</p></div>
      )}
      {done.length > 0 && (
        <>
          <h2 className="t-micro mt-8">{ft('Done')}</h2>
          <ul className="mt-2 space-y-2" aria-label={ft('Jobs done')}>
            {done.map((w) => <li key={w.id}><JobCard w={w} chip={chipOf(w, byWo.get(w.id))} onOpen={() => onWo(w.id)} quiet /></li>)}
          </ul>
        </>
      )}
      <PracticeHere onMade={onWo} />
      <PoleCaptureTile />
      <h2 className="t-micro mt-8">{ft('Questions from your zonal office')}</h2>
      <p className="t-small ink2 mt-1">{isPending ? ft('Loading…') : waitingQ ? ftn(waitingQ, '{n} question waiting for your answer', '{n} questions waiting for your answer') : ft('No questions waiting')}</p>
      {isError && <p className="t-small mt-2">{ft('Couldn’t load them.')} <button className="link" onClick={() => refetch()}>{ft('Try again')}</button></p>}
      <ul className="mt-2 space-y-2" aria-label={ft('Questions from your zonal office')}>
        {(rows ?? []).map((r) => (
          <li key={r.id}>
            <button onClick={() => r.id != null && onItem(r.id)} className="sheet flex min-h-[64px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-line">
              <span className="size-3 shrink-0 rounded-full" style={{ background: r.status === 'pending' ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} aria-hidden />
              <span className="min-w-0 flex-1">
                <QuestionTitle r={r} />
                <span className="t-small ink3 block">{r.status === 'pending' ? ft('Waiting for your answer') : ft('Answered: {a}', { a: ANSWER[r.status] ? ft(ANSWER[r.status]) : reviewLabel(r.status) })}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 ink3" />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function JobCard({ w, chip, dist, onOpen, quiet, n }: { w: WorkOrder; chip: Chip; dist?: number | null; onOpen: () => void; quiet?: boolean; n?: number }) {
  return (
    <button onClick={onOpen} className={cn('sheet gc-press flex w-full cursor-pointer items-center gap-3.5 px-4 text-left hover:bg-line', quiet ? 'min-h-[68px] py-3' : 'min-h-[96px] py-4')}
      style={{ boxShadow: `inset 4px 0 0 ${deptColor(w.department)}` }} data-job-card data-job={w.id}>
      <span className={cn('relative flex shrink-0 items-center justify-center rounded-full', quiet ? 'size-10' : 'size-12')} style={{ background: 'var(--ns-bg2)' }}>
        <ObjIcon w={w} className={quiet ? 'size-5' : 'size-6'} />
        {n != null && <span className="t-data absolute -left-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full text-[13px] font-[700]"
          style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }} aria-label={ft('Stop {n}', { n })}>{n}</span>}
      </span>
      <span className="min-w-0 flex-1">
        {/* D98 (P11): the street in Tamil, large, English small below (Tamil screens) */}
        {w.practice ? <span className={cn('block leading-snug', quiet ? 'text-[16px] ink2' : 'text-[18px] font-[580]')}>{ft('Practice visit')}</span>
          : <PlaceName en={w.street} fallback={ft('This place')} className={cn('block leading-snug', quiet ? 'text-[16px] ink2' : 'text-[20px] font-[600]')} />}
        {!quiet && <span className="t-small ink2 mt-0.5 block line-clamp-2">{w.practice ? ft('Every real step, here. Not counted, not sent to the register.') : trServer(w.title)}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-2">
          {w.practice ? <PracticeChip /> : <StatusChip c={chip} />}
          {dist != null && <span className="t-small ink2 inline-flex items-center gap-1"><Navigation className="size-3.5" />{fDist(dist)}</span>}
          {!quiet && chip.tone !== 'wait' && !w.practice && <span className="t-small ink3">{ft('due {d}', { d: fDay(w.due_date) })}</span>}
          {quiet && (w.proof?.status === 'verified' || w.proof?.review === 'approved') && <span className="t-small" style={{ color: 'var(--ns-discrepancy)' }}>{ft('Verified ✓')}</span>}
          {quiet && !w.proof && w.onsite_label && <span className="t-small ink3">{trServer(w.onsite_label)}</span>}
        </span>
      </span>
      <ChevronRight className="size-6 shrink-0 ink3" />
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ 2–5 · one job
function Job({ id, onBack, queued }: { id: number; onBack: () => void; queued: QueuedVisit | null }) {
  const q = useWo(id)
  // the answer was already waiting on the phone when the job was opened (an answer queued from this screen keeps its own
  // "Waiting to send" result screen instead)
  const [waitingAtOpen] = useState(() => queued?.state === 'waiting')
  const w = q.data
  // D84: once the Field helper is open it stays open (its own Sent screen follows the photo check after Send)
  const [helper, setHelper] = useState(false)
  useEffect(() => { if (w && w.next.includes('visit') && w.object_type === 'building') setHelper(true) }, [w])
  if (!w) return (
    <div><BackButton onClick={onBack} />
      <p className="t-body ink2 mt-4">{q.isError ? ft('Couldn’t open this job. Go back and try again.') : ft('Loading…')}</p></div>
  )
  if (waitingAtOpen && queued?.state === 'waiting') return <Waiting w={w} onBack={onBack} />
  if (helper || (w.next.includes('visit') && w.object_type === 'building')) return <BuildingVisit w={w} onBack={onBack} />   // D84
  return w.next.includes('visit') ? <Steps w={w} onBack={onBack} /> : <Recorded w={w} onBack={onBack} />
}

const BackButton = ({ onClick, label = 'My jobs' }: { onClick: () => void; label?: string }) => (
  <button className="btn tap-md -ml-2" onClick={onClick}><ArrowLeft className="size-5" /> {ft(label)}</button>
)

const STEPS = ['Look', 'Answer', 'Add', 'Confirm'] as const
const ANSWERS: { id: Exclude<WoResult, 'different'>; label: string; Icon: typeof Check; tone: string }[] = [
  { id: 'confirmed', label: 'Yes', Icon: Check, tone: 'var(--ns-discrepancy)' },
  { id: 'not_found', label: 'No', Icon: X, tone: 'var(--ns-no-record)' },
  { id: 'unsure', label: 'Not sure', Icon: HelpCircle, tone: 'var(--ns-sodium)' },
]
const answerLabel = (r: WoResult | null) => { const l = ANSWERS.find((a) => a.id === r)?.label ?? (r === 'different' ? 'Different' : null); return l ? ft(l) : null }

type Done = { state: 'sent'; w: WorkOrder } | { state: 'queued' }

function Steps({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  const qc = useQueryClient()
  const me = useMe().data?.user
  const [step, setStep] = useState(0)
  const [result, setResult] = useState<WoResult | null>(null)
  const [loc, setLoc] = useState<Loc>({ state: 'idle' })
  const [photo, setPhoto] = useState<ResizedPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const photoBusy = false                             // D84: the camera makes the photo small itself
  const [camera, setCamera] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [clientId] = useState(newClientId)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  useEffect(() => { document.getElementById('field-scroll')?.scrollTo({ top: 0 }) }, [step, done])
  useBack(step > 0 && !done, () => setStep((s) => Math.max(0, s - 1)), { key: step, level: 20, always: true })   // D94
  const answer = async (r: WoResult) => {
    setResult(r)
    setLoc({ state: 'asking' })
    setStep(2)
    setLoc(await askLocation())                          // asked when answering: the server decides on site / off site
  }
  const shot = (r: ResizedPhoto) => {                     // D84: from the in-app camera (no gallery)
    setMsg(null)
    if (preview) URL.revokeObjectURL(preview)
    setPhoto(r); setPreview(URL.createObjectURL(r.blob)); setCamera(false)
  }
  const dropPhoto = () => { if (preview) URL.revokeObjectURL(preview); setPhoto(null); setPreview(null) }
  const send = async () => {
    if (!result || !me) return
    setBusy(true); setMsg(null)
    try {
      const r = await submitVisit({ key: clientId, woId: w.id, userId: me.id, street: w.street, payload: {
        result, note, clientId, photo: photo?.blob ?? null, photoTakenAt: photo?.takenAt ?? null, gps: loc.state === 'ok' ? loc.gps : null } })
      setDone(r.state === 'sent' && r.res ? { state: 'sent', w: r.res } : { state: 'queued' })
      if (r.state === 'sent') refreshWo(qc)
    } catch (e) { setMsg(e instanceof ApiError ? e.message : ft('It didn’t send. Try again.')) } finally { setBusy(false) }
  }
  if (done) return <Sent w={w} done={done} onBack={onBack} />
  const stepNo = step                                    // 0 Look · 1 Answer · 2 Add · 3 Confirm
  return (
    <div>
      <BackButton onClick={onBack} />
      <div className="mt-2" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <span className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{ft('Step {n} of {m} · {s}', { n: stepNo + 1, m: 4, s: ft(STEPS[stepNo]) })}</span>
          <Clip text={w.street ?? ''} className="t-small ink3 min-w-0" side="bottom" />
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden>
          {STEPS.map((t, i) => <span key={t} className="h-1.5 rounded-full" style={{ background: i <= stepNo ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />)}
        </div>
      </div>

      <div className="mt-4">
        {step === 0 && <><Look w={w} /><History w={w} /></>}
        {step === 1 && <AnswerStep w={w} result={result} onAnswer={answer} />}
        {step === 2 && <AddStep photo={photo} preview={preview} busy={photoBusy} open={() => setCamera(true)} drop={dropPhoto} note={note} setNote={setNote} />}
        {camera && <LiveCamera onShot={shot} onClose={() => setCamera(false)} />}
        {step === 3 && <ConfirmStep w={w} result={result} loc={loc} preview={preview} note={note} go={setStep} />}
      </div>
      {msg && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}

      <nav className="fixed inset-x-0 bottom-0 z-20 px-4 pt-3 sm:px-6" aria-label={ft('Steps')}
        style={{ background: 'linear-gradient(transparent, var(--ns-bg0) 28%)', paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto flex max-w-[680px] gap-3">
          {step > 0 && <button className="btn btn-line tap flex-1 justify-center" onClick={() => setStep(step - 1)}><ArrowLeft className="size-5" /> {ft('Back')}</button>}
          {step === 0 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => setStep(1)}>{ft('Answer')} <ArrowRight className="size-5" /></button>}
          {step === 2 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => setStep(3)} disabled={photoBusy}>{ft('Next')} <ArrowRight className="size-5" /></button>}
          {step === 3 && <button className="btn btn-solid tap flex-[2] justify-center" disabled={!result || busy || loc.state === 'asking'} onClick={send} data-send>
            {busy || loc.state === 'asking' ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />} {ft('Send')}</button>}
        </div>
      </nav>
    </div>
  )
}

/** 2 · the place: the photo, the one question, Google Maps walking directions, the small plan */
function Look({ w }: { w: WoDetail }) {
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${w.lat},${w.lon}&travelmode=walking`
  const target = w.object_type === 'building' ? 'building' : w.title.startsWith('Pole') ? 'pole' : 'lamp'
  return (
    <>
      <p className="text-[24px] font-[640] leading-tight" style={{ fontStretch: '92%' }}>{w.question}</p>
      <div className="mt-3 flex items-start gap-2.5">
        <ObjIcon w={w} className="mt-0.5 size-5 shrink-0 ink2" />
        <div className="t-body ink2"><PlaceName en={w.street} fallback={ft('This place')} className="text-[19px] font-[600] text-ink" /><span className="mt-0.5 block">{trServer(w.title)}</span></div>
      </div>
      {w.object_type !== 'dark_stretch'
        ? <div className="mt-3"><EvidenceViews plain kind={w.object_type} id={w.object_id} at={{ lat: w.lat, lng: w.lon }} target={target} maxPhoto={640} area={w.area} /></div>
        : <p className="t-body ink2 mt-3">{ft('A stretch of road: the plan shows where it runs.')}</p>}
      <a className="btn btn-line tap mt-3 w-full justify-center" href={nav} target="_blank" rel="noreferrer" data-gmaps>
        <Navigation className="size-5" /> {ft('Open in Google Maps')}</a>
      <div className="mt-3"><WoPlanMini w={w} height={200} /></div>
    </>
  )
}

/** 3 · Yes / No / Not sure (answering asks for the location) */
function AnswerStep({ w, result, onAnswer }: { w: WoDetail; result: WoResult | null; onAnswer: (r: WoResult) => void }) {
  return (
    <>
      <p className="text-[24px] font-[640] leading-tight" style={{ fontStretch: '92%' }}>{w.question}</p>
      <div className="mt-5 grid gap-3" role="radiogroup" aria-label={ft('Your answer')}>
        {ANSWERS.map(({ id, label, Icon, tone }) => {
          const on = result === id
          return (
            <button key={id} role="radio" aria-checked={on} onClick={() => onAnswer(id)} data-answer={id}
              className={cn('btn tap tap-lg w-full justify-start gap-4 text-left text-[20px]', on ? 'btn-solid' : 'btn-line')}
              style={{ height: 76, ...(on ? {} : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }) }}>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: on ? 'rgb(0 0 0 / 0.14)' : `color-mix(in srgb, ${tone} 18%, transparent)` }}>
                <Icon className="size-7" style={on ? undefined : { color: tone }} /></span>
              {ft(label)}
            </button>
          )
        })}
      </div>
      <p className="t-small ink3 mt-3 flex items-center gap-1.5"><LocateFixed className="size-4" /> {ft('Answering checks where you are.')}</p>
    </>
  )
}

/** 4 · optional: a note and the person's own photo */
function AddStep({ photo, preview, busy, open, drop, note, setNote }: { photo: ResizedPhoto | null; preview: string | null; busy: boolean
  open: () => void; drop: () => void; note: string; setNote: (s: string) => void }) {
  return (
    <>
      <p className="t-body ink2">{ft('Both are optional.')}</p>
      {!photo ? (
        <button onClick={open} className="mt-3 flex h-[168px] w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[var(--ns-r-sheet)] text-[18px] font-[560] gc-press"
          style={{ background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 2px var(--ns-sodium)' }} data-camera>
          <span className="flex size-16 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}>
            {busy ? <Loader2 className="size-8 animate-spin" /> : <Camera className="size-8" />}</span>
          {busy ? ft('Preparing the photo…') : ft('Take a photo')}
        </button>
      ) : (
        <>
          {preview && <img src={preview} alt={ft('Your photo')} className="mt-3 max-h-[42vh] w-full rounded-[var(--ns-r-sheet)] object-contain" style={{ background: 'var(--ns-bg1)' }} />}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button className="btn btn-line tap cursor-pointer justify-center" onClick={open}><RotateCcw className="size-5" /> {ft('Retake')}</button>
            <button className="btn btn-line tap justify-center" onClick={drop}><Trash2 className="size-5" /> {ft('Remove')}</button>
          </div>
        </>
      )}
      <label className="t-micro mt-5 block" htmlFor="wo-note">{ft('Note')}</label>
      <textarea id="wo-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={ft('Anything the office should know')}
        className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
    </>
  )
}

/** 5 · what will be sent */
function ConfirmStep({ w, result, loc, preview, note, go }: { w: WoDetail; result: WoResult | null; loc: Loc; preview: string | null
  note: string; go: (s: number) => void }) {
  const where = loc.state === 'ok' ? ft('Found') : loc.state === 'asking' ? ft('Checking…') : loc.state === 'off' ? loc.why : '—'
  return (
    <dl className="sheet divide-y px-4" style={{ borderColor: 'var(--ns-line)' }}>
      <Line k="Place">{w.street ?? '—'}</Line>
      <Line k="Answer" edit={() => go(1)}><b className="text-[19px] font-[640]">{answerLabel(result) ?? '—'}</b></Line>
      <Line k="Location"><span className="inline-flex items-center gap-1.5">{loc.state === 'ok' ? <LocateFixed className="size-4" style={{ color: 'var(--ns-discrepancy)' }} /> : loc.state === 'asking' ? <Loader2 className="size-4 animate-spin" /> : <MapPin className="size-4 ink3" />}{where}</span>
        {loc.state === 'off' && <span className="t-small ink3 block">{ft('It is saved as answered off site.')}</span>}</Line>
      <Line k="Photo" edit={() => go(2)}>{preview ? <img src={preview} alt={ft('Your photo')} className="mt-1 h-20 w-28 rounded-[var(--ns-r-control)] object-cover" /> : <span className="ink3">{ft('None')}</span>}</Line>
      <Line k="Note" edit={() => go(2)}>{note.trim() ? <span className="line-clamp-3">{note.trim()}</span> : <span className="ink3">{ft('None')}</span>}</Line>
    </dl>
  )
}

function Line({ k, children, edit }: { k: string; children: React.ReactNode; edit?: () => void }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <dt className="t-small ink3 w-[84px] shrink-0 pt-0.5">{ft(k)}</dt>
      <dd className="m-0 min-w-0 flex-1 text-[16.5px]">{children}</dd>
      {edit && <button className="btn tap-md -my-1.5" onClick={edit} aria-label={ft('Change: {k}', { k: ft(k) })}>{ft('Change')}</button>}
    </div>
  )
}

function OnsiteLine({ w }: { w: Pick<WorkOrder, 'onsite' | 'onsite_label'> }) {
  if (w.onsite == null) return null
  return (
    <p className="mt-3 inline-flex items-center gap-2 text-[18px] font-[600]" data-onsite={w.onsite ? 'on' : 'off'}
      style={{ color: w.onsite ? 'var(--ns-discrepancy)' : 'var(--ns-ink2)' }}>
      {!w.onsite && <MapPin className="size-6" />}{ft(w.onsite ? 'Answered on site ✓' : 'Answered off site')}
    </p>
  )
}

/** after Send: sent (with the server's on-site verdict) or waiting on the phone */
function Sent({ w, done, onBack }: { w: WoDetail; done: Done; onBack: () => void }) {
  const sent = done.state === 'sent'
  return (
    <div className="flex flex-col items-center pt-10 text-center" data-sent={done.state}>
      <span className="flex size-20 items-center justify-center rounded-full"
        style={{ background: sent ? 'color-mix(in srgb, var(--ns-discrepancy) 22%, transparent)' : 'var(--ns-sodium-soft)' }}>
        {sent ? <Check className="size-10" style={{ color: 'var(--ns-discrepancy)' }} /> : <CloudUpload className="size-10" style={{ color: 'var(--ns-sodium)' }} />}</span>
      <h1 className="t-title mt-5" style={{ fontSize: 26 }}>{ft(sent ? 'Sent' : 'Waiting to send')}</h1>
      {sent ? <OnsiteLine w={done.w} /> : null}
      <p className="t-body ink2 mt-2 max-w-[420px]">{sent ? ft('{s}: your answer is with your zonal office.', { s: w.street ?? ft('This place') })
        : ft('No signal right now. Your answer is kept on this phone and goes by itself when the network is back.')}</p>
      <button className="btn btn-solid mt-8 tap w-full max-w-[420px] justify-center" onClick={onBack}><Home className="size-5" /> {ft('Back to my jobs')}</button>
    </div>
  )
}

function Waiting({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  return (
    <div>
      <BackButton onClick={onBack} />
      <h1 className="t-title mt-2" style={{ fontSize: 24 }}><PlaceName en={w.street} fallback={ft('Job')} /></h1>
      <div className="sheet mt-4 flex items-start gap-3 px-4 py-4">
        <CloudUpload className="mt-0.5 size-6 shrink-0" style={{ color: 'var(--ns-sodium)' }} />
        <p className="t-body">{ft('Your answer is waiting to send. It goes by itself when the network is back.')}</p>
      </div>
    </div>
  )
}

/** a job already answered: what was sent */
function Recorded({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  return (
    <div>
      <BackButton onClick={onBack} />
      {w.practice && <div className="mt-2"><PracticeChip /></div>}
      <h1 className="t-title mt-2" style={{ fontSize: 24 }}>{w.practice ? ft('Practice visit') : <PlaceName en={w.street} fallback={ft('Job')} />}</h1>
      <p className="t-body ink2 mt-1">{trServer(w.question)}</p>
      <div className="sheet mt-4 px-4 py-4">
        {w.field_result ? (
          <>
            <p className="text-[18px]">{ft('Your answer:')} <b className="font-[640]">{answerLabel(w.field_result)}</b></p>
            {w.field_details_text && <p className="t-body ink2 mt-1">{trServer(w.field_details_text)}</p>}
            {w.proof ? <ProofLine p={w.proof} practice={w.practice} /> : <OnsiteLine w={w} />}
            <p className="t-small ink3 mt-1">{fWhen(w.visited_at)}</p>
          </>
        ) : <p className="text-[18px]">{trServer(w.status_label)}</p>}
        <p className="t-body ink2 mt-3">{ft(w.practice ? 'Practice only: nothing was sent to your zonal office.' : 'Your zonal office takes it from here.')}</p>
      </div>
      {!w.practice && <History w={w} />}
    </div>
  )
}

/** D82: the place's history, minimal: when it was found and this person's own steps (tap to open) */
function History({ w }: { w: WoDetail }) {
  const [open, setOpen] = useState(false)
  const t = useTimeline(open ? { kind: w.object_type, area: w.area, id: w.object_id } : null)
  return (
    <section className="mt-5 mb-4">
      <button className="btn btn-line tap-md w-full justify-between" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-field-history>
        <span className="inline-flex items-center gap-2"><Clock className="size-5" /> {ft('History of this place')}</span>
        <ChevronRight className={cn('size-5 transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <div className="sheet mt-2 px-4 py-4">
          {t.isPending ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skel key={i} className="h-12" />)}</div>
            : t.isError ? <p className="t-body ink2">{ft('Couldn’t load the history.')} <button className="link" onClick={() => t.refetch()}>{ft('Try again')}</button></p>
              : <TimelineView t={t.data} big />}
        </div>
      )}
    </section>
  )
}

// ------------------------------------------------------------------------------------------------ review items
function ReviewItem({ id, onBack }: { id: number; onBack: () => void }) {
  const { data: rows } = useReviewRows(null)
  const row = rows?.find((r) => r.id === id)
  if (!row) return <div><BackButton onClick={onBack} /><p className="t-body ink2 mt-4">{ft('Loading…')}</p></div>
  return <Item row={row} onBack={onBack} />
}

function Item({ row, onBack }: { row: ReviewRow; onBack: () => void }) {
  const qc = useQueryClient()
  const kind = row.item_type
  const detail = useObjectDetail(row.area, kind, row.ref_id)
  const q = reviewQuestions(row, kind === 'building' ? detail.data?.building : null, kind === 'asset' ? detail.data?.asset : null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<Decision | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [last, setLast] = useState<{ event: number; label: string } | null>(null)
  const answer = async (a: Decision) => {
    if (row.id == null) return
    setBusy(a); setMsg(null)
    try {
      const n = note.trim()
      const saved = await saveDecision(row.id, a, { reviewer: '', note: a === 'appeal' ? `Not sure${n ? `: ${n}` : ''}` : undefined, noNote: a === 'reject' ? n : undefined })
      patchReviewCaches(qc, saved)
      qc.invalidateQueries({ queryKey: ['review'] })
      setLast({ event: saved.event_id, label: a === 'approve' ? 'Yes' : a === 'reject' ? 'No' : 'Not sure' })
      setNote('')
    } catch (e) { setMsg(e instanceof ApiError ? e.message : ft('It didn’t send. Try again.')) } finally { setBusy(null) }
  }
  const undo = async () => {
    if (!last || row.id == null) return
    try { const r = await undoDecision(row.id, last.event); patchReviewCaches(qc, r); qc.invalidateQueries({ queryKey: ['review'] }); setLast(null) } catch (e) { setMsg(e instanceof ApiError ? e.message : ft('Couldn’t undo.')) }
  }
  const pending = row.status === 'pending'
  return (
    <div>
      <BackButton onClick={onBack} />
      <h1 className="t-title mt-2" style={{ fontSize: 22 }}>{title(row)}</h1>
      <div className="mt-3">
        <EvidenceViews plain kind={kind} id={row.ref_id} at={{ lat: row.lat, lng: row.lon }} target={kind === 'building' ? 'building' : row.asset_cls === 'streetlight' ? 'lamp' : 'pole'} maxPhoto={640} area={row.area} />
      </div>
      <div className="sheet mt-4 p-4">
        {detail.isPending ? <p className="t-small ink3">{ft('Loading the question…')}</p> : <QuestionBlock q={q} />}
        {pending ? (
          <>
            <label className="t-micro mt-4 block" htmlFor="fn">{ft('Note (optional)')}</label>
            <textarea id="fn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1900}
              className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([['approve', 'Yes', Check], ['reject', 'No', X], ['appeal', 'Not sure', HelpCircle]] as const).map(([a, label, Icon]) => (
                <button key={a} disabled={!!busy} onClick={() => answer(a)}
                  className={cn('btn tap tap-lg flex-col justify-center', a === 'approve' ? 'btn-solid' : 'btn-line')}>
                  {busy === a ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-6" />}{ft(label)}
                </button>
              ))}
            </div>
            <p className="t-small ink3 mt-2">{ft('“Not sure” sends it back to your zonal office with your note.')}</p>
          </>
        ) : (
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-[17px]">{ft('Your answer:')} <b>{ANSWER[row.status] ? ft(ANSWER[row.status]) : reviewLabel(row.status)}</b></p>
            {last && <button className="btn btn-line tap-md" onClick={undo}><Undo2 className="size-4" /> {ft('Undo')}</button>}
          </div>
        )}
        {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
      </div>
    </div>
  )
}




// ------------------------------------------------------------------------------------------------ D87: EN / தமிழ்
const langKey = (uid: number | undefined) => `gc.fieldLang.${uid ?? 0}`

/** the field app's language. R3: the language chosen on this phone is kept — opening a job, a reload or an app update
 *  never switches it. This phone's own choice wins; the user's saved one on the server (users.ui_lang) is used only on a
 *  phone that has no choice of its own yet (Tamil when neither has one). The switch saves to both. The store is active
 *  only while the field app is on screen. */
const langChosen = new Set<number>()                   // R3: users whose language is already set in this session
function useFieldLanguage(uid: number | undefined) {
  useEffect(() => {
    const st = useFieldLang.getState()
    st.activate(true)
    if (uid && langChosen.has(uid)) return () => useFieldLang.getState().activate(false)   // already set: keep it
    let local: string | null = null
    try { local = localStorage.getItem(langKey(uid)) } catch { /* private mode */ }
    st.set(local === 'en' ? 'en' : 'ta')
    if (uid) {
      langChosen.add(uid)
      if (local !== 'en' && local !== 'ta') getLang().then((r) => {
        if (useFieldLang.getState().lang !== r.lang && !localStorage.getItem(langKey(uid))) useFieldLang.getState().set(r.lang)
        try { if (!localStorage.getItem(langKey(uid))) localStorage.setItem(langKey(uid), r.lang) } catch { /* private */ }
      }).catch(() => undefined)
    }
    return () => useFieldLang.getState().activate(false)
  }, [uid])
  const lang = useFieldLang((s) => s.lang)
  useEffect(() => { document.documentElement.lang = lang }, [lang])
}

/** the top bar's switch: shows the OTHER language (like the landing and owner pages) */
function LangSwitch() {
  const me = useMe().data?.user
  const lang = useFieldLang((s) => s.lang)
  const flip = () => {
    const l = lang === 'ta' ? 'en' : 'ta'
    useFieldLang.getState().set(l)
    useLang.getState().setLang(l)                       // D94 (P4): the device's language, so sign-in opens in it
    try { localStorage.setItem(langKey(me?.id), l) } catch { /* private mode */ }
    if (!me?.demo) putLang(l).catch(() => undefined)
  }
  return (
    <button className="btn btn-line tap-md shrink-0 px-2.5 text-[15px] font-[600] gc-press" onClick={flip} data-field-lang={lang}
      aria-label={lang === 'ta' ? 'Switch to English' : 'தமிழுக்கு மாற்று'}>{lang === 'ta' ? 'EN' : 'தமிழ்'}</button>
  )
}

// ------------------------------------------------------------------------------------------------ D94: Practice visit here
/** a field officer makes a Practice visit for themself, here, at the phone's location, and opens it: every real step
 *  (route, look, floors, use, live camera, GPS within the radius, photo check), labelled Practice, never counted */
function PracticeHere({ onMade }: { onMade: (id: number) => void }) {
  const qc = useQueryClient()
  const [on, setOn] = useState(false)
  const g = useLiveGps(on)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!on || busy || g.state === 'asking') return
    if (g.state === 'off') { setMsg(g.why); setOn(false); return }
    setBusy(true)
    createPractice({ lat: g.gps.lat, lon: g.gps.lon, accuracy_m: g.gps.accuracy })
      .then(async (w) => { await refreshWo(qc); onMade(w.id) })
      .catch((e) => setMsg(e instanceof ApiError ? e.message : ft('It didn’t save. Try again.')))
      .finally(() => { setBusy(false); setOn(false) })
  }, [on, g.state])                // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="mt-8" data-practice-here>
      <h2 className="t-micro">{ft('Practice')}</h2>
      <button className="sheet gc-press mt-2 flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left" disabled={busy || on} onClick={() => { setMsg(null); setOn(true) }} data-practice-start>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium-soft)' }}>
          {busy || on ? <Loader2 className="size-5 animate-spin" style={{ color: 'var(--ns-sodium)' }} /> : <LocateFixed className="size-5" style={{ color: 'var(--ns-sodium)' }} />}</span>
        <span className="min-w-0 flex-1"><span className="block text-[17px] font-[600]">{ft('Practice a visit here')}</span>
          <span className="t-small ink2 block">{ft('The real steps at this spot. Not a job: nothing is counted or sent to the register.')}</span></span>
      </button>
      {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
    </section>
  )
}
