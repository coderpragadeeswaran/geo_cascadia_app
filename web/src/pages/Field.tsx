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
 *  Review items assigned by the zonal office are listed below the jobs, with Yes / No / Not sure. */
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, ArrowRight, Building2, Camera, Check, ChevronRight, CircleHelp, ClipboardList, CloudUpload, HelpCircle, Home, Lightbulb,
  Loader2, LocateFixed, MapPin, MoonStar, Navigation, RotateCcw, Send, Sun, Trash2, Undo2, X, XCircle, CheckCircle2, Clock,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useObjectDetail, useReviewRows } from '@/api/queries'
import type { ReviewRow } from '@/api/types'
import { deptColor, dayText, refreshWo, useWo, useWoList, whenText, type WoDetail, type WoResult, type WorkOrder } from '@/api/workorders'
import { AccountMenu } from '@/components/AccountMenu'
import { NotificationBell } from '@/components/Notifications'
import { TimelineView } from '@/components/TimelineView'
import { Skel } from '@/components/DueChip'
import { useTimeline } from '@/api/deadlines'
import { EvidenceViews } from '@/components/EvidenceViews'
import { QuestionBlock } from '@/components/ReviewAsk'
import { WoPlanMini } from '@/components/WorkOrder'
import { logOpen } from '@/lib/audit'
import { reviewLabel, useLabel } from '@/lib/labels'
import { resizePhoto, type ResizedPhoto } from '@/lib/photoResize'
import { patchReviewCaches, saveDecision, undoDecision, type Decision } from '@/lib/review'
import { reviewQuestions } from '@/lib/reviewQuestions'
import { submitVisit, useVisitQueue } from '@/lib/useVisitQueue'
import { newClientId, type QueuedVisit } from '@/lib/visitQueue'
import { chipOf, distText, metres, sortJobs, type ChipTone, type Gps, type Sort } from '@/lib/fieldJobs'
import { cn, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { Clip } from '@/components/ui/clip'

const ANSWER: Record<string, string> = { approved: 'Yes', rejected: 'No', appealed: 'Not sure' }
const TOUR_SEEN = 'gc.fieldTourSeen'
const SORT_KEY = 'gc.fieldSort'
type Loc = { state: 'idle' | 'asking' } | { state: 'ok'; gps: Gps } | { state: 'off'; why: string }

function title(r: ReviewRow) {
  if (r.item_type === 'asset') return `${r.asset_cls === 'streetlight' ? 'Streetlight' : 'Pole'} · ${r.street ?? '—'}`
  if (r.object?.name && typeof r.object.name === 'string') return `${r.object.name} · ${r.street ?? '—'}`
  const use = r.object?.use as string | null | undefined
  return `${use ? useLabel(use) : 'Building'} on ${r.street ?? '—'}`
}
const ObjIcon = ({ w, className }: { w: Pick<WorkOrder, 'object_type'>; className?: string }) =>
  w.object_type === 'building' ? <Building2 className={className} /> : <Lightbulb className={className} />

/** the phone's location: https only; refused / off / slow = no location (the answer is then "off site", still saved) */
function askLocation(): Promise<Loc> {
  if (typeof window === 'undefined' || !window.isSecureContext || !navigator.geolocation)
    return Promise.resolve({ state: 'off', why: 'Location needs the app’s secure (https) address.' })
  return new Promise((ok) => navigator.geolocation.getCurrentPosition(
    (p) => ok({ state: 'ok', gps: { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null } }),
    (e) => ok({ state: 'off', why: e.code === 1 ? 'Location is not allowed for this app.' : 'Location is not available right now.' }),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }))
}

export default function Field() {
  const mode = useUi((s) => s.mode)
  const me = useMe().data?.user
  const queue = useVisitQueue(me?.id)
  const [openWo, setOpenWo] = useState<number | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [tour, setTour] = useState<number | null>(null)
  useEffect(() => { if (openWo != null) logOpen({ kind: 'work_order', id: String(openWo) }) }, [openWo])   // D71
  useEffect(() => { if (open != null) logOpen({ kind: 'review_item', id: String(open) }) }, [open])        // D70
  useEffect(() => {                                                // the short tour opens once, on the first visit
    let seen = true
    try { seen = localStorage.getItem(TOUR_SEEN) === '1' } catch { /* storage blocked: never auto-open */ }
    if (!seen) { const t = setTimeout(() => setTour(0), 700); return () => clearTimeout(t) }
  }, [])
  const closeTour = () => { try { localStorage.setItem(TOUR_SEEN, '1') } catch { /* private mode */ } setTour(null) }
  useEffect(() => { window.scrollTo?.(0, 0); document.getElementById('field-scroll')?.scrollTo({ top: 0 }) }, [openWo, open])
  return (
    <div id="field-scroll" className="h-full overflow-y-auto" style={{ background: 'var(--ns-bg0)' }}>
      <header className="sticky top-0 z-20 flex h-[60px] items-center gap-1.5 px-3 sm:px-5" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden className="ml-1 hidden shrink-0 min-[380px]:block">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <span className="ml-1 shrink-0 whitespace-nowrap text-[18px] font-[640]" style={{ fontStretch: '85%' }}>My jobs</span>
        <span className="flex-1" />
        <button className="btn tap-icon" aria-label="How this works" onClick={() => setTour(0)}><CircleHelp className="size-5" /></button>
        <button className="btn tap-icon" aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'}
          onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun className="size-5" /> : <MoonStar className="size-5" />}</button>
        <NotificationBell big onOpen={(id) => { setOpen(null); setOpenWo(id) }} />
        <AccountMenu compact className="h-12" />
      </header>
      {queue.waiting > 0 && <WaitingStrip n={queue.waiting} onSend={queue.flush} />}
      <main className="mx-auto w-full max-w-[680px] px-4 pb-32 pt-4 sm:px-6">
        {openWo != null ? <Job id={openWo} onBack={() => setOpenWo(null)} queued={queue.items.find((v) => v.woId === openWo) ?? null} />
          : open != null ? <ReviewItem id={open} onBack={() => setOpen(null)} />
            : <HomeList onWo={setOpenWo} onItem={setOpen} queue={queue.items} onDrop={queue.drop} />}
      </main>
      {tour != null && <FieldTour step={tour} onStep={setTour} onClose={closeTour} />}
    </div>
  )
}

/** under the header on every screen while answers wait on the phone */
function WaitingStrip({ n, onSend }: { n: number; onSend: () => void }) {
  return (
    <div className="sticky top-[60px] z-10 flex min-h-[52px] items-center gap-2.5 px-4 sm:px-6" role="status" data-waiting-chip
      style={{ background: 'color-mix(in srgb, var(--ns-sodium) 16%, var(--ns-bg1))', borderBottom: '1px solid var(--ns-sodium)' }}>
      <CloudUpload className="size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
      <span className="flex-1 text-[16px] font-[600]">Waiting to send ({n})</span>
      <button className="btn btn-line tap-md shrink-0" onClick={onSend}>Send now</button>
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
    <Icon className="size-4" aria-hidden />{c.text}</span>
}

function HomeList({ onWo, onItem, queue, onDrop }: { onWo: (id: number) => void; onItem: (id: number) => void; queue: QueuedVisit[]; onDrop: (k: string) => void }) {
  const me = useMe().data?.user
  const wos = useWoList({ page_size: 200 })
  const { data: rows, isPending, isError, refetch } = useReviewRows(null)
  const [sort, setSortState] = useState<Sort>(() => { try { return localStorage.getItem(SORT_KEY) === 'nearest' ? 'nearest' : 'oldest' } catch { return 'oldest' } })
  const [loc, setLoc] = useState<Loc>({ state: 'idle' })
  const setSort = (s: Sort) => { setSortState(s); try { localStorage.setItem(SORT_KEY, s) } catch { /* private mode */ } }
  useEffect(() => { if (sort === 'nearest' && loc.state === 'idle') { setLoc({ state: 'asking' }); askLocation().then(setLoc) } }, [sort, loc.state])
  const you = loc.state === 'ok' ? loc.gps : null
  const byWo = new Map(queue.map((q) => [q.woId, q]))
  const all = wos.data?.rows ?? []
  const todo = sortJobs(all.filter((w) => w.status === 'assigned'), sort, you)
  const done = all.filter((w) => w.status !== 'assigned')
  const toVisit = todo.filter((w) => !byWo.has(w.id)).length
  const waitingQ = rows?.filter((r) => r.status === 'pending').length ?? 0
  const failed = queue.filter((q) => q.state === 'failed')
  return (
    <>
      <p className="t-small ink2">{me?.name}{me?.department_name ? ` · ${me.department_name}` : ''}</p>
      <h1 className="t-title mt-1" style={{ fontSize: 24 }}>{wos.isPending ? 'Loading your jobs…' : toVisit ? `${plural(toVisit, 'job')} to visit` : 'Nothing to visit'}</h1>
      {wos.isError && <p className="t-small mt-3">Couldn’t load your jobs. <button className="link" onClick={() => wos.refetch()}>Try again</button></p>}
      {failed.map((q) => (
        <div key={q.key} role="alert" className="sheet mt-3 flex items-start gap-3 px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }}>
          <XCircle className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--ns-no-record)' }} />
          <p className="t-body flex-1">{q.street ?? 'An answer'}: not sent. {q.message}</p>
          <button className="btn tap-icon" aria-label="Remove this answer from the phone" onClick={() => onDrop(q.key)}><Trash2 className="size-5" /></button>
        </div>
      ))}
      {todo.length > 1 && (
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-[var(--ns-r-control)] p-1" style={{ background: 'var(--ns-bg1)' }} role="radiogroup" aria-label="Order">
          {([['nearest', 'Nearest', LocateFixed], ['oldest', 'Oldest', Clock]] as const).map(([k, label, Icon]) => (
            <button key={k} role="radio" aria-checked={sort === k} onClick={() => setSort(k)}
              className={cn('btn tap-md justify-center', sort === k ? 'btn-solid' : '')}><Icon className="size-5" /> {label}</button>
          ))}
        </div>
      )}
      {sort === 'nearest' && loc.state === 'asking' && <p className="t-small ink2 mt-2">Finding where you are…</p>}
      {sort === 'nearest' && loc.state === 'off' && <p className="t-small ink2 mt-2">{loc.why} Showing the oldest first.</p>}
      <ul className="mt-3 space-y-3" aria-label="Jobs to visit">
        {todo.map((w) => <li key={w.id}><JobCard w={w} chip={chipOf(w, byWo.get(w.id))} dist={you ? metres(you, w) : null} onOpen={() => onWo(w.id)} /></li>)}
      </ul>
      {wos.data && !todo.length && (
        <div className="sheet mt-4 flex items-center gap-3 px-4 py-5"><Check className="size-6 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} />
          <p className="text-[16.5px]">All done. New jobs appear here when your zonal office sends them.</p></div>
      )}
      {done.length > 0 && (
        <>
          <h2 className="t-micro mt-8">Done</h2>
          <ul className="mt-2 space-y-2" aria-label="Jobs done">
            {done.map((w) => <li key={w.id}><JobCard w={w} chip={chipOf(w, byWo.get(w.id))} onOpen={() => onWo(w.id)} quiet /></li>)}
          </ul>
        </>
      )}
      <h2 className="t-micro mt-8">Questions from your zonal office</h2>
      <p className="t-small ink2 mt-1">{isPending ? 'Loading…' : waitingQ ? `${plural(waitingQ, 'question')} waiting for your answer` : 'No questions waiting'}</p>
      {isError && <p className="t-small mt-2">Couldn’t load them. <button className="link" onClick={() => refetch()}>Try again</button></p>}
      <ul className="mt-2 space-y-2" aria-label="Questions from your zonal office">
        {(rows ?? []).map((r) => (
          <li key={r.id}>
            <button onClick={() => r.id != null && onItem(r.id)} className="sheet flex min-h-[64px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-line">
              <span className="size-3 shrink-0 rounded-full" style={{ background: r.status === 'pending' ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} aria-hidden />
              <span className="min-w-0 flex-1">
                <Clip inControl lines={2} text={title(r)} className="text-[16.5px] leading-snug" />
                <span className="t-small ink3 block">{r.status === 'pending' ? 'Waiting for your answer' : `Answered: ${ANSWER[r.status] ?? reviewLabel(r.status)}`}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 ink3" />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function JobCard({ w, chip, dist, onOpen, quiet }: { w: WorkOrder; chip: Chip; dist?: number | null; onOpen: () => void; quiet?: boolean }) {
  return (
    <button onClick={onOpen} className={cn('sheet flex w-full cursor-pointer items-center gap-3.5 px-4 text-left hover:bg-line', quiet ? 'min-h-[68px] py-3' : 'min-h-[96px] py-4')}
      style={{ boxShadow: `inset 4px 0 0 ${deptColor(w.department)}` }} data-job-card data-job={w.id}>
      <span className={cn('flex shrink-0 items-center justify-center rounded-full', quiet ? 'size-10' : 'size-12')} style={{ background: 'var(--ns-bg2)' }}>
        <ObjIcon w={w} className={quiet ? 'size-5' : 'size-6'} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block leading-snug', quiet ? 'text-[16px] ink2' : 'text-[18px] font-[580]')}>{w.street ?? 'This place'}</span>
        {!quiet && <span className="t-small ink2 mt-0.5 block line-clamp-2">{w.title}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-2">
          <StatusChip c={chip} />
          {dist != null && <span className="t-small ink2 inline-flex items-center gap-1"><Navigation className="size-3.5" />{distText(dist)}</span>}
          {!quiet && chip.tone !== 'wait' && <span className="t-small ink3">due {dayText(w.due_date)}</span>}
          {quiet && w.onsite_label && <span className="t-small ink3">{w.onsite_label}</span>}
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
  if (!w) return (
    <div><BackButton onClick={onBack} />
      <p className="t-body ink2 mt-4">{q.isError ? 'Couldn’t open this job. Go back and try again.' : 'Loading…'}</p></div>
  )
  if (waitingAtOpen && queued?.state === 'waiting') return <Waiting w={w} onBack={onBack} />
  return w.next.includes('visit') ? <Steps w={w} onBack={onBack} /> : <Recorded w={w} onBack={onBack} />
}

const BackButton = ({ onClick, label = 'My jobs' }: { onClick: () => void; label?: string }) => (
  <button className="btn tap-md -ml-2" onClick={onClick}><ArrowLeft className="size-5" /> {label}</button>
)

const STEPS = ['Look', 'Answer', 'Add', 'Confirm'] as const
const ANSWERS: { id: Exclude<WoResult, 'different'>; label: string; Icon: typeof Check; tone: string }[] = [
  { id: 'confirmed', label: 'Yes', Icon: Check, tone: 'var(--ns-discrepancy)' },
  { id: 'not_found', label: 'No', Icon: X, tone: 'var(--ns-no-record)' },
  { id: 'unsure', label: 'Not sure', Icon: HelpCircle, tone: 'var(--ns-sodium)' },
]
const answerLabel = (r: WoResult | null) => ANSWERS.find((a) => a.id === r)?.label ?? (r === 'different' ? 'Different' : null)

type Done = { state: 'sent'; w: WorkOrder } | { state: 'queued' }

function Steps({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  const qc = useQueryClient()
  const me = useMe().data?.user
  const [step, setStep] = useState(0)
  const [result, setResult] = useState<WoResult | null>(null)
  const [loc, setLoc] = useState<Loc>({ state: 'idle' })
  const [photo, setPhoto] = useState<ResizedPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [clientId] = useState(newClientId)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  useEffect(() => { document.getElementById('field-scroll')?.scrollTo({ top: 0 }) }, [step, done])
  const answer = async (r: WoResult) => {
    setResult(r)
    setLoc({ state: 'asking' })
    setStep(2)
    setLoc(await askLocation())                          // asked when answering: the server decides on site / off site
  }
  const pick = async (f: File | null) => {
    setMsg(null)
    if (!f) return
    setPhotoBusy(true)
    try {
      const r = await resizePhoto(f)
      if (preview) URL.revokeObjectURL(preview)
      setPhoto(r); setPreview(URL.createObjectURL(r.blob))
    } catch (e) { setMsg(e instanceof Error ? e.message : 'The photo couldn’t be used. Take it again.') } finally { setPhotoBusy(false) }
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
    } catch (e) { setMsg(e instanceof ApiError ? e.message : 'It didn’t send. Try again.') } finally { setBusy(false) }
  }
  if (done) return <Sent w={w} done={done} onBack={onBack} />
  const stepNo = step                                    // 0 Look · 1 Answer · 2 Add · 3 Confirm
  return (
    <div>
      <BackButton onClick={onBack} />
      <div className="mt-2" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <span className="t-micro" style={{ color: 'var(--ns-sodium)' }}>Step {stepNo + 1} of 4 · {STEPS[stepNo]}</span>
          <Clip text={w.street ?? ''} className="t-small ink3 min-w-0" side="bottom" />
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden>
          {STEPS.map((t, i) => <span key={t} className="h-1.5 rounded-full" style={{ background: i <= stepNo ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />)}
        </div>
      </div>

      <div className="mt-4">
        {step === 0 && <><Look w={w} /><History w={w} /></>}
        {step === 1 && <AnswerStep w={w} result={result} onAnswer={answer} />}
        {step === 2 && <AddStep photo={photo} preview={preview} busy={photoBusy} pick={pick} drop={dropPhoto} note={note} setNote={setNote} />}
        {step === 3 && <ConfirmStep w={w} result={result} loc={loc} preview={preview} note={note} go={setStep} />}
      </div>
      {msg && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}

      <nav className="fixed inset-x-0 bottom-0 z-20 px-4 pt-3 sm:px-6" aria-label="Steps"
        style={{ background: 'linear-gradient(transparent, var(--ns-bg0) 28%)', paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto flex max-w-[680px] gap-3">
          {step > 0 && <button className="btn btn-line tap flex-1 justify-center" onClick={() => setStep(step - 1)}><ArrowLeft className="size-5" /> Back</button>}
          {step === 0 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => setStep(1)}>Answer <ArrowRight className="size-5" /></button>}
          {step === 2 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => setStep(3)} disabled={photoBusy}>Next <ArrowRight className="size-5" /></button>}
          {step === 3 && <button className="btn btn-solid tap flex-[2] justify-center" disabled={!result || busy || loc.state === 'asking'} onClick={send} data-send>
            {busy || loc.state === 'asking' ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />} Send</button>}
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
        <p className="t-body ink2">{w.street ?? 'This place'} · {w.title}</p>
      </div>
      {w.object_type !== 'dark_stretch'
        ? <div className="mt-3"><EvidenceViews plain kind={w.object_type} id={w.object_id} at={{ lat: w.lat, lng: w.lon }} target={target} maxPhoto={640} area={w.area} /></div>
        : <p className="t-body ink2 mt-3">A stretch of road: the plan shows where it runs.</p>}
      <a className="btn btn-line tap mt-3 w-full justify-center" href={nav} target="_blank" rel="noreferrer" data-gmaps>
        <Navigation className="size-5" /> Open in Google Maps</a>
      <div className="mt-3"><WoPlanMini w={w} height={200} /></div>
    </>
  )
}

/** 3 · Yes / No / Not sure (answering asks for the location) */
function AnswerStep({ w, result, onAnswer }: { w: WoDetail; result: WoResult | null; onAnswer: (r: WoResult) => void }) {
  return (
    <>
      <p className="text-[24px] font-[640] leading-tight" style={{ fontStretch: '92%' }}>{w.question}</p>
      <div className="mt-5 grid gap-3" role="radiogroup" aria-label="Your answer">
        {ANSWERS.map(({ id, label, Icon, tone }) => {
          const on = result === id
          return (
            <button key={id} role="radio" aria-checked={on} onClick={() => onAnswer(id)} data-answer={id}
              className={cn('btn tap tap-lg w-full justify-start gap-4 text-left text-[20px]', on ? 'btn-solid' : 'btn-line')}
              style={{ height: 76, ...(on ? {} : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }) }}>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: on ? 'rgb(0 0 0 / 0.14)' : `color-mix(in srgb, ${tone} 18%, transparent)` }}>
                <Icon className="size-7" style={on ? undefined : { color: tone }} /></span>
              {label}
            </button>
          )
        })}
      </div>
      <p className="t-small ink3 mt-3 flex items-center gap-1.5"><LocateFixed className="size-4" /> Answering checks where you are.</p>
    </>
  )
}

/** 4 · optional: a note and the person's own photo */
function AddStep({ photo, preview, busy, pick, drop, note, setNote }: { photo: ResizedPhoto | null; preview: string | null; busy: boolean
  pick: (f: File | null) => void; drop: () => void; note: string; setNote: (s: string) => void }) {
  const input = (
    <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take a photo"
      onChange={(e) => { pick(e.target.files?.[0] ?? null); e.target.value = '' }} />
  )
  return (
    <>
      <p className="t-body ink2">Both are optional.</p>
      {!photo ? (
        <label className="mt-3 flex h-[168px] w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[var(--ns-r-sheet)] text-[18px] font-[560]"
          style={{ background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 2px var(--ns-sodium)' }} data-camera>
          <span className="flex size-16 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}>
            {busy ? <Loader2 className="size-8 animate-spin" /> : <Camera className="size-8" />}</span>
          {busy ? 'Preparing the photo…' : 'Take a photo'}{input}
        </label>
      ) : (
        <>
          {preview && <img src={preview} alt="Your photo" className="mt-3 max-h-[42vh] w-full rounded-[var(--ns-r-sheet)] object-contain" style={{ background: 'var(--ns-bg1)' }} />}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="btn btn-line tap cursor-pointer justify-center"><RotateCcw className="size-5" /> Retake{input}</label>
            <button className="btn btn-line tap justify-center" onClick={drop}><Trash2 className="size-5" /> Remove</button>
          </div>
        </>
      )}
      <label className="t-micro mt-5 block" htmlFor="wo-note">Note</label>
      <textarea id="wo-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Anything the office should know"
        className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
    </>
  )
}

/** 5 · what will be sent */
function ConfirmStep({ w, result, loc, preview, note, go }: { w: WoDetail; result: WoResult | null; loc: Loc; preview: string | null
  note: string; go: (s: number) => void }) {
  const where = loc.state === 'ok' ? 'Found' : loc.state === 'asking' ? 'Checking…' : loc.state === 'off' ? loc.why : '—'
  return (
    <dl className="sheet divide-y px-4" style={{ borderColor: 'var(--ns-line)' }}>
      <Line k="Place">{w.street ?? '—'}</Line>
      <Line k="Answer" edit={() => go(1)}><b className="text-[19px] font-[640]">{answerLabel(result) ?? '—'}</b></Line>
      <Line k="Location"><span className="inline-flex items-center gap-1.5">{loc.state === 'ok' ? <LocateFixed className="size-4" style={{ color: 'var(--ns-discrepancy)' }} /> : loc.state === 'asking' ? <Loader2 className="size-4 animate-spin" /> : <MapPin className="size-4 ink3" />}{where}</span>
        {loc.state === 'off' && <span className="t-small ink3 block">It is saved as answered off site.</span>}</Line>
      <Line k="Photo" edit={() => go(2)}>{preview ? <img src={preview} alt="Your photo" className="mt-1 h-20 w-28 rounded-[var(--ns-r-control)] object-cover" /> : <span className="ink3">None</span>}</Line>
      <Line k="Note" edit={() => go(2)}>{note.trim() ? <span className="line-clamp-3">{note.trim()}</span> : <span className="ink3">None</span>}</Line>
    </dl>
  )
}

function Line({ k, children, edit }: { k: string; children: React.ReactNode; edit?: () => void }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <dt className="t-small ink3 w-[76px] shrink-0 pt-0.5">{k}</dt>
      <dd className="m-0 min-w-0 flex-1 text-[16.5px]">{children}</dd>
      {edit && <button className="btn tap-md -my-1.5" onClick={edit} aria-label={`Change: ${k}`}>Change</button>}
    </div>
  )
}

function OnsiteLine({ w }: { w: Pick<WorkOrder, 'onsite' | 'onsite_label'> }) {
  if (w.onsite == null) return null
  return (
    <p className="mt-3 inline-flex items-center gap-2 text-[18px] font-[600]" data-onsite={w.onsite ? 'on' : 'off'}
      style={{ color: w.onsite ? 'var(--ns-discrepancy)' : 'var(--ns-ink2)' }}>
      {!w.onsite && <MapPin className="size-6" />}{w.onsite ? 'Answered on site ✓' : 'Answered off site'}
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
      <h1 className="t-title mt-5" style={{ fontSize: 26 }}>{sent ? 'Sent' : 'Waiting to send'}</h1>
      {sent ? <OnsiteLine w={done.w} /> : null}
      <p className="t-body ink2 mt-2 max-w-[420px]">{sent ? `${w.street ?? 'This place'}: your answer is with your zonal office.`
        : 'No signal right now. Your answer is kept on this phone and goes by itself when the network is back.'}</p>
      <button className="btn btn-solid mt-8 tap w-full max-w-[420px] justify-center" onClick={onBack}><Home className="size-5" /> Back to my jobs</button>
    </div>
  )
}

function Waiting({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  return (
    <div>
      <BackButton onClick={onBack} />
      <h1 className="t-title mt-2" style={{ fontSize: 24 }}>{w.street ?? 'Job'}</h1>
      <div className="sheet mt-4 flex items-start gap-3 px-4 py-4">
        <CloudUpload className="mt-0.5 size-6 shrink-0" style={{ color: 'var(--ns-sodium)' }} />
        <p className="t-body">Your answer is waiting to send. It goes by itself when the network is back.</p>
      </div>
    </div>
  )
}

/** a job already answered: what was sent */
function Recorded({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  return (
    <div>
      <BackButton onClick={onBack} />
      <h1 className="t-title mt-2" style={{ fontSize: 24 }}>{w.street ?? 'Job'}</h1>
      <p className="t-body ink2 mt-1">{w.question}</p>
      <div className="sheet mt-4 px-4 py-4">
        {w.field_result ? (
          <>
            <p className="text-[18px]">Your answer: <b className="font-[640]">{answerLabel(w.field_result)}</b></p>
            {w.field_details_text && <p className="t-body ink2 mt-1">{w.field_details_text}</p>}
            <OnsiteLine w={w} />
            <p className="t-small ink3 mt-1">{whenText(w.visited_at)}</p>
          </>
        ) : <p className="text-[18px]">{w.status_label}</p>}
        <p className="t-body ink2 mt-3">Your zonal office takes it from here.</p>
      </div>
      <History w={w} />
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
        <span className="inline-flex items-center gap-2"><Clock className="size-5" /> History of this place</span>
        <ChevronRight className={cn('size-5 transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <div className="sheet mt-2 px-4 py-4">
          {t.isPending ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skel key={i} className="h-12" />)}</div>
            : t.isError ? <p className="t-body ink2">Couldn’t load the history. <button className="link" onClick={() => t.refetch()}>Try again</button></p>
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
  if (!row) return <div><BackButton onClick={onBack} /><p className="t-body ink2 mt-4">Loading…</p></div>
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
    } catch (e) { setMsg(e instanceof ApiError ? e.message : 'It didn’t send. Try again.') } finally { setBusy(null) }
  }
  const undo = async () => {
    if (!last || row.id == null) return
    try { const r = await undoDecision(row.id, last.event); patchReviewCaches(qc, r); qc.invalidateQueries({ queryKey: ['review'] }); setLast(null) } catch (e) { setMsg(e instanceof ApiError ? e.message : 'Couldn’t undo.') }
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
        {detail.isPending ? <p className="t-small ink3">Loading the question…</p> : <QuestionBlock q={q} />}
        {pending ? (
          <>
            <label className="t-micro mt-4 block" htmlFor="fn">Note (optional)</label>
            <textarea id="fn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1900}
              className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([['approve', 'Yes', Check], ['reject', 'No', X], ['appeal', 'Not sure', HelpCircle]] as const).map(([a, label, Icon]) => (
                <button key={a} disabled={!!busy} onClick={() => answer(a)}
                  className={cn('btn tap tap-lg flex-col justify-center', a === 'approve' ? 'btn-solid' : 'btn-line')}>
                  {busy === a ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-6" />}{label}
                </button>
              ))}
            </div>
            <p className="t-small ink3 mt-2">“Not sure” sends it back to your zonal office with your note.</p>
          </>
        ) : (
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-[17px]">Your answer: <b>{ANSWER[row.status] ?? reviewLabel(row.status)}</b></p>
            {last && <button className="btn btn-line tap-md" onClick={undo}><Undo2 className="size-4" /> Undo</button>}
          </div>
        )}
        {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ the short tour
const TOUR: { title: string; body: string; Icon: typeof ClipboardList }[] = [
  { title: 'Your jobs', body: 'Each card is a place to check. Sort by nearest or oldest. Tap one to start.', Icon: ClipboardList },
  { title: 'Four short steps', body: 'Look at the photo, answer Yes, No or Not sure, add a photo or note if you like, then send.', Icon: Navigation },
  { title: 'No signal?', body: 'Your answer waits on the phone and goes by itself when the network is back. Tap ? to see this again.', Icon: CloudUpload },
]

function FieldTour({ step, onStep, onClose }: { step: number; onStep: (n: number) => void; onClose: () => void }) {
  const s = TOUR[step]
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center p-4 sm:items-center" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 60%, transparent)' }}>
      <section role="dialog" aria-modal="true" aria-labelledby="ft-title" className="sheet w-full max-w-[460px] p-5"
        style={{ background: 'var(--ns-bg2)', boxShadow: '0 0 0 1px var(--ns-sodium), 0 18px 48px rgba(0,0,0,.45)' }}>
        <div className="flex items-center gap-2">
          <span className="t-micro" style={{ color: 'var(--ns-sodium)' }}>How it works · {step + 1} of {TOUR.length}</span>
          <span className="flex-1" />
          <button className="btn tap-icon" onClick={onClose} aria-label="Close"><X className="size-5" /></button>
        </div>
        <s.Icon className="mt-1 size-8" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
        <h2 id="ft-title" className="t-title mt-2" style={{ fontSize: 22 }}>{s.title}</h2>
        <p className="t-body ink2 mt-1.5">{s.body}</p>
        <div className="mt-5 flex gap-3">
          {step > 0 && <button className="btn btn-line tap flex-1 justify-center" onClick={() => onStep(step - 1)}>Back</button>}
          <button className="btn btn-solid tap flex-[2] justify-center" autoFocus onClick={() => (step < TOUR.length - 1 ? onStep(step + 1) : onClose())}>
            {step < TOUR.length - 1 ? 'Next' : 'Start'}</button>
        </div>
      </section>
    </div>
  )
}

