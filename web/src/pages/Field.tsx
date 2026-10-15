/** D69 / D71 / D72 Field (Bill Collector, Revenue Inspector, electrical staff, Building Inspector): only the work assigned
 *  to them, on the phone, at its own address #/field. Phone first (390 × 844), works on a desktop too. For a person
 *  standing in the street: icons first, few words, big touch targets (≥ 48 px), no technical text (no "How do we
 *  know?", no percentages, no model or box names).
 *
 *  A site visit is four steps: 1 Find it (the photo with the building outlined, the small plan with "You are here" once
 *  location is on, the street and the distance from the camera, Navigate) · 2 Answer (one question; Yes, it's here /
 *  Not there / Different, with quick choices) · 3 Photo (required) · 4 Check & submit. The API checks everything again
 *  (answer, "Different" details, photo). Review items assigned by the zonal office are listed below the visits, with
 *  Yes / No / Not sure. English only for now (Tamil later). */
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, ArrowRight, Building2, Camera, Check, ChevronRight, CircleHelp, ClipboardList, HelpCircle, Home, Lightbulb, Loader2,
  LocateFixed, Minus, MoonStar, Navigation, PencilLine, Plus, RotateCcw, Send, Store, Sun, Undo2, X, Expand,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useObjectDetail, useReviewRows } from '@/api/queries'
import type { ReviewRow } from '@/api/types'
import { dayText, refreshWo, useWo, useWoList, visitWo, whenText, type WoDetail, type WoDetails, type WoResult, type WorkOrder } from '@/api/workorders'
import { AccountMenu } from '@/components/AccountMenu'
import { EvidenceViews } from '@/components/EvidenceViews'
import { QuestionBlock } from '@/components/ReviewAsk'
import { deptColor } from '@/api/workorders'
import { WoPlanMini } from '@/components/WorkOrder'
import { logOpen } from '@/lib/audit'
import { reviewLabel, useLabel } from '@/lib/labels'
import { patchReviewCaches, saveDecision, undoDecision, type Decision } from '@/lib/review'
import { reviewQuestions } from '@/lib/reviewQuestions'
import { cn, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'

const ANSWER: Record<string, string> = { approved: 'Yes', rejected: 'No', appealed: 'Not sure' }
const TOUR_SEEN = 'gc.fieldTourSeen'
type Gps = { lat: number; lon: number; accuracy: number | null }

function title(r: ReviewRow) {
  if (r.item_type === 'asset') return `${r.asset_cls === 'streetlight' ? 'Streetlight' : 'Pole'} · ${r.street ?? '—'}`
  if (r.object?.name && typeof r.object.name === 'string') return `${r.object.name} · ${r.street ?? '—'}`
  const use = r.object?.use as string | null | undefined
  return `${use ? useLabel(use) : 'Building'} on ${r.street ?? '—'}`
}
const ObjIcon = ({ w, className }: { w: Pick<WorkOrder, 'object_type'>; className?: string }) =>
  w.object_type === 'building' ? <Building2 className={className} /> : <Lightbulb className={className} />

export default function Field() {
  const mode = useUi((s) => s.mode)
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
      <header className="sticky top-0 z-20 flex h-[60px] items-center gap-2 px-3 sm:px-5" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden className="ml-1 shrink-0">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <span className="ml-1 text-[18px] font-[640]" style={{ fontStretch: '85%' }}>My work</span>
        <span className="flex-1" />
        <button className="btn tap-icon" aria-label="How this works" onClick={() => setTour(0)}><CircleHelp className="size-5" /></button>
        <button className="btn tap-icon" aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'}
          onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun className="size-5" /> : <MoonStar className="size-5" />}</button>
        <AccountMenu compact className="h-12" />
      </header>
      <main className="mx-auto w-full max-w-[680px] px-4 pb-28 pt-4 sm:px-6">
        {openWo != null ? <Visit id={openWo} onBack={() => setOpenWo(null)} />
          : open != null ? <ReviewItem id={open} onBack={() => setOpen(null)} />
            : <HomeList onWo={setOpenWo} onItem={setOpen} />}
      </main>
      {tour != null && <FieldTour step={tour} onStep={setTour} onClose={closeTour} />}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ the list
function HomeList({ onWo, onItem }: { onWo: (id: number) => void; onItem: (id: number) => void }) {
  const me = useMe().data?.user
  const wos = useWoList({ page_size: 200 })
  const { data: rows, isPending, isError, refetch } = useReviewRows(null)
  const todo = wos.data?.rows.filter((w) => w.status === 'assigned') ?? []
  const done = wos.data?.rows.filter((w) => w.status !== 'assigned') ?? []
  const waiting = rows?.filter((r) => r.status === 'pending').length ?? 0
  return (
    <>
      <p className="t-small ink2">{me?.name}{me?.department_name ? ` · ${me.department_name}` : ''}{me?.zone_name ? ` · ${me.zone_name} zone` : ''}</p>
      <h1 className="t-title mt-1" style={{ fontSize: 24 }}>{wos.isPending ? 'Loading your visits…' : todo.length ? `${plural(todo.length, 'site visit')} to do` : 'No site visits to do'}</h1>
      {wos.isError && <p className="t-small mt-3">Couldn’t load your visits. <button className="link" onClick={() => wos.refetch()}>Try again</button></p>}
      <ul className="mt-4 space-y-3" aria-label="Site visits to do">
        {todo.map((w) => <li key={w.id}><VisitCard w={w} onOpen={() => onWo(w.id)} /></li>)}
      </ul>
      {wos.data && !todo.length && (
        <div className="sheet mt-4 flex items-center gap-3 px-4 py-5"><Check className="size-6 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} />
          <p className="text-[16.5px]">All done. New visits appear here when your zonal office assigns them.</p></div>
      )}
      {done.length > 0 && (
        <>
          <h2 className="t-micro mt-8">Done</h2>
          <ul className="mt-2 space-y-2" aria-label="Visits done">
            {done.map((w) => <li key={w.id}><VisitCard w={w} onOpen={() => onWo(w.id)} quiet /></li>)}
          </ul>
        </>
      )}
      <h2 className="t-micro mt-8">Questions from your zonal office</h2>
      <p className="t-small ink2 mt-1">{isPending ? 'Loading…' : waiting ? `${plural(waiting, 'question')} waiting for your answer` : 'No questions waiting'}</p>
      {isError && <p className="t-small mt-2">Couldn’t load them. <button className="link" onClick={() => refetch()}>Try again</button></p>}
      <ul className="mt-2 space-y-2" aria-label="Assigned review items">
        {(rows ?? []).map((r) => (
          <li key={r.id}>
            <button onClick={() => r.id != null && onItem(r.id)} className="sheet flex min-h-[64px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-line">
              <span className="size-3 shrink-0 rounded-full" style={{ background: r.status === 'pending' ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16.5px]">{title(r)}</span>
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

function VisitCard({ w, onOpen, quiet }: { w: WorkOrder; onOpen: () => void; quiet?: boolean }) {
  return (
    <button onClick={onOpen} className={cn('sheet flex w-full cursor-pointer items-center gap-3.5 px-4 text-left hover:bg-line', quiet ? 'min-h-[64px] py-3' : 'min-h-[84px] py-4')}
      style={{ boxShadow: `inset 4px 0 0 ${deptColor(w.department)}` }}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-bg2)' }}>
        <ObjIcon w={w} className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block leading-snug', quiet ? 'text-[16px] ink2' : 'text-[17px] font-[560]')}>{w.street ?? '—'}</span>
        <span className="t-small ink2 mt-0.5 block line-clamp-2">{w.title}</span>
        <span className="t-small mt-1 flex flex-wrap items-center gap-x-2">
          {quiet ? <span className="ink3">{w.field_result_label ? `You found: ${w.field_result_label}` : w.status_label}</span>
            : <span className={w.overdue ? 'font-[600]' : 'ink3'} style={w.overdue ? { color: 'var(--ns-no-record)' } : undefined}>{w.overdue ? `Overdue · was due ${dayText(w.due_date)}` : `Due ${dayText(w.due_date)}`}</span>}
        </span>
      </span>
      <ChevronRight className="size-6 shrink-0 ink3" />
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ the visit: 4 steps
const STEP_TITLE = ['Find it', 'Answer', 'Photo', 'Check and submit']

function Visit({ id, onBack }: { id: number; onBack: () => void }) {
  const q = useWo(id)
  const w = q.data
  if (w && useUi.getState().area !== w.area) useUi.setState({ area: w.area })       // the photo reads the area
  if (!w) return (
    <div><BackButton onClick={onBack} />
      <p className="t-body ink2 mt-4">{q.isError ? 'Couldn’t open this visit. Go back and try again.' : 'Loading…'}</p></div>
  )
  return w.next.includes('visit') ? <Steps w={w} onBack={onBack} /> : <Recorded w={w} onBack={onBack} />
}

const BackButton = ({ onClick, label = 'My work' }: { onClick: () => void; label?: string }) => (
  <button className="btn tap-md -ml-2" onClick={onClick}><ArrowLeft className="size-5" /> {label}</button>
)

interface Answer { result: WoResult | null; details: WoDetails; floorsOn: boolean; otherOn: boolean }

function Steps({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  const qc = useQueryClient()
  const [step, setStep] = useState(0)
  const [a, setA] = useState<Answer>({ result: null, details: {}, floorsOn: false, otherOn: false })
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [gps, setGps] = useState<Gps | 'busy' | string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  useEffect(() => { document.getElementById('field-scroll')?.scrollTo({ top: 0 }) }, [step])
  const pick = (f: File | null) => { if (preview) URL.revokeObjectURL(preview); setPhoto(f); setPreview(f ? URL.createObjectURL(f) : null) }
  const locate = () => {
    if (!window.isSecureContext || !navigator.geolocation) { setGps('Location works only on a secure (https) address. You can skip it.'); return }
    setGps('busy')
    navigator.geolocation.getCurrentPosition((p) => setGps({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null }),
      () => setGps('Location is off on this phone. You can skip it.'), { enableHighAccuracy: true, timeout: 15000 })
  }
  const details = sendDetails(a)
  const missing = [
    !a.result && { text: 'Choose an answer', step: 1 },
    a.result === 'different' && !details && { text: 'Say what is different', step: 1 },
    !photo && { text: 'Take a photo', step: 2 },
  ].filter(Boolean) as { text: string; step: number }[]
  const submit = async () => {
    if (missing.length || !a.result || !photo) return
    setBusy(true); setMsg(null)
    try {
      await visitWo(w.id, { result: a.result, note, photo, gps: gps && typeof gps === 'object' ? gps : null, details })
      setSent(true)
      await refreshWo(qc)
    } catch (e) { setMsg(e instanceof ApiError ? e.message : 'It didn’t send. Check your connection and try again.') } finally { setBusy(false) }
  }
  const you = gps && typeof gps === 'object' ? gps : null
  if (sent) return (
    <div className="flex flex-col items-center pt-10 text-center">
      <span className="flex size-20 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--ns-discrepancy) 22%, transparent)' }}>
        <Check className="size-10" style={{ color: 'var(--ns-discrepancy)' }} /></span>
      <h1 className="t-title mt-5" style={{ fontSize: 26 }}>Visit sent</h1>
      <p className="t-body ink2 mt-2 max-w-[420px]">{w.street}: your answer and photo are with your zonal office. They take it from here.</p>
      <button className="btn btn-solid mt-8 tap w-full max-w-[420px] justify-center" onClick={onBack}><Home className="size-5" /> Back to my work</button>
    </div>
  )
  return (
    <div>
      <BackButton onClick={onBack} />
      <div className="mt-2" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <span className="t-micro" style={{ color: 'var(--ns-sodium)' }}>Step {step + 1} of 4</span>
          <span className="t-small ink3 truncate">{w.street}</span>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden>
          {STEP_TITLE.map((t, i) => <span key={t} className="h-1.5 rounded-full" style={{ background: i <= step ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />)}
        </div>
        <h1 className="t-title mt-3" style={{ fontSize: 24 }}>{STEP_TITLE[step]}</h1>
      </div>

      <div className="mt-4">
        {step === 0 && <FindIt w={w} you={you} gps={gps} onLocate={locate} />}
        {step === 1 && <AnswerStep w={w} a={a} setA={setA} />}
        {step === 2 && <PhotoStep photo={photo} preview={preview} pick={pick} gps={gps} onLocate={locate} />}
        {step === 3 && <CheckStep w={w} a={a} details={details} preview={preview} gps={gps} note={note} setNote={setNote} missing={missing} go={setStep} />}
      </div>
      {msg && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}

      <nav className="fixed inset-x-0 bottom-0 z-20 px-4 pb-4 pt-3 sm:px-6" style={{ background: 'linear-gradient(transparent, var(--ns-bg0) 28%)' }} aria-label="Steps">
        <div className="mx-auto flex max-w-[680px] gap-3">
          {step > 0 && <button className="btn btn-line tap flex-1 justify-center" onClick={() => setStep(step - 1)}><ArrowLeft className="size-5" /> Back</button>}
          {step < 3
            ? <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => setStep(step + 1)}>Next <ArrowRight className="size-5" /></button>
            : <button className="btn btn-solid tap flex-[2] justify-center" disabled={!!missing.length || busy} onClick={submit}
                aria-describedby={missing.length ? 'wo-missing' : undefined}>
                {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />} Submit visit</button>}
        </div>
      </nav>
    </div>
  )
}

/** the "Different" choices as the API takes them (null when nothing is chosen yet) */
function sendDetails(a: Answer): WoDetails | null {
  if (a.result !== 'different') return null
  const d: WoDetails = {}
  if (a.floorsOn && a.details.floors) d.floors = a.details.floors
  if (a.details.shop_to_house) d.shop_to_house = true
  if (a.details.house_to_shop) d.house_to_shop = true
  if (a.details.bigger) d.bigger = true
  if (a.otherOn && a.details.other?.trim()) d.other = a.details.other.trim()
  return Object.keys(d).length ? d : null
}

function FindIt({ w, you, gps, onLocate }: { w: WoDetail; you: Gps | null; gps: Gps | 'busy' | string | null; onLocate: () => void }) {
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${w.lat},${w.lon}&travelmode=walking`
  const target = w.object_type === 'building' ? 'building' : w.title.startsWith('Pole') ? 'pole' : 'lamp'
  return (
    <>
      <div className="sheet px-4 py-3.5">
        <div className="flex items-start gap-3">
          <ObjIcon w={w} className="mt-0.5 size-6 shrink-0" />
          <div className="min-w-0">
            <div className="text-[19px] font-[600] leading-snug">{w.street ?? 'This place'}</div>
            {w.plan?.camera_m != null && <div className="t-body ink2">About {w.plan.camera_m} m from the camera</div>}
          </div>
        </div>
      </div>
      {w.object_type !== 'dark_stretch'
        ? <div className="mt-3"><EvidenceViews plain kind={w.object_type} id={w.object_id} at={{ lat: w.lat, lng: w.lon }} target={target} maxPhoto={640} /></div>
        : <p className="t-body ink2 mt-3">A stretch of road: the plan shows where it runs.</p>}
      <div className="mt-3"><WoPlanMini w={w} height={240} you={you} /></div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <a className="btn btn-solid tap justify-center" href={nav} target="_blank" rel="noreferrer"><Navigation className="size-5" /> Navigate</a>
        <button className="btn btn-line tap justify-center" onClick={onLocate} disabled={gps === 'busy'}>
          {gps === 'busy' ? <Loader2 className="size-5 animate-spin" /> : <LocateFixed className="size-5" />} {you ? 'Update' : 'Where am I?'}</button>
      </div>
      {typeof gps === 'string' && gps !== 'busy' && <p className="t-small ink2 mt-2">{gps}</p>}
      {you && <p className="t-small ink2 mt-2">The diamond on the plan is you.</p>}
    </>
  )
}

const CHOICE = 'btn tap tap-lg w-full justify-start text-left'

function AnswerStep({ w, a, setA }: { w: WoDetail; a: Answer; setA: (f: (a: Answer) => Answer) => void }) {
  const stretch = w.object_type === 'dark_stretch'
  const yes = stretch ? 'Yes, it’s dark' : 'Yes, it’s here'
  const no = stretch ? 'No, the lamps work' : 'Not there'
  const choose = (result: WoResult) => setA((x) => ({ ...x, result, ...(result === 'different' && w.object_type !== 'building' ? { otherOn: true } : {}) }))
  const d = a.details
  const setD = (p: Partial<WoDetails>) => setA((x) => ({ ...x, details: { ...x.details, ...p } }))
  return (
    <>
      <p className="text-[24px] font-[640] leading-tight" style={{ fontStretch: '92%' }}>{w.question}</p>
      <p className="t-body ink2 mt-1.5">{w.title}</p>
      <div className="mt-4 grid gap-3" role="radiogroup" aria-label="Your answer">
        {([['confirmed', yes, Check, 'var(--ns-discrepancy)'], ['not_found', no, X, 'var(--ns-no-record)'], ['different', 'Different', PencilLine, 'var(--ns-sodium)']] as const)
          .map(([id, label, Icon, tone]) => {
            const on = a.result === id
            return (
              <button key={id} role="radio" aria-checked={on} onClick={() => choose(id)} className={cn(CHOICE, on ? 'btn-solid' : 'btn-line')}
                style={on ? undefined : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }}>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: on ? 'rgb(0 0 0 / 0.14)' : `color-mix(in srgb, ${tone} 18%, transparent)` }}>
                  <Icon className="size-6" style={on ? undefined : { color: tone }} /></span>
                {label}
              </button>
            )
          })}
      </div>
      {a.result === 'different' && (
        <section className="sheet mt-4 p-4" aria-label="What is different">
          <div className="t-micro">What is different?</div>
          {w.object_type === 'building' && (
            <div className="mt-3 grid gap-2.5">
              <Toggle on={a.floorsOn} onClick={() => setA((x) => ({ ...x, floorsOn: !x.floorsOn, details: { ...x.details, floors: x.details.floors ?? 2 } }))} icon={<Building2 className="size-5" />}>More floors</Toggle>
              {a.floorsOn && (
                <div className="flex items-center justify-center gap-4 py-1" aria-label="Floors you see">
                  <button className="btn btn-line tap-square" aria-label="One floor less" disabled={(d.floors ?? 2) <= 1} onClick={() => setD({ floors: Math.max(1, (d.floors ?? 2) - 1) })}><Minus className="size-6" /></button>
                  <span className="min-w-[96px] text-center"><span className="t-data block text-[32px] leading-none">{d.floors ?? 2}</span><span className="t-small ink2">floors</span></span>
                  <button className="btn btn-line tap-square" aria-label="One floor more" disabled={(d.floors ?? 2) >= 60} onClick={() => setD({ floors: Math.min(60, (d.floors ?? 2) + 1) })}><Plus className="size-6" /></button>
                </div>
              )}
              <div className="grid gap-2.5 min-[480px]:grid-cols-2">
                <Toggle on={!!d.house_to_shop} onClick={() => setD({ house_to_shop: !d.house_to_shop, shop_to_house: false })} icon={<Store className="size-5" />}>Now a shop</Toggle>
                <Toggle on={!!d.shop_to_house} onClick={() => setD({ shop_to_house: !d.shop_to_house, house_to_shop: false })} icon={<Home className="size-5" />}>Now a house</Toggle>
              </div>
              <Toggle on={!!d.bigger} onClick={() => setD({ bigger: !d.bigger })} icon={<Expand className="size-5" />}>Bigger building</Toggle>
            </div>
          )}
          <div className="mt-2.5">
            {w.object_type === 'building' && <Toggle on={a.otherOn} onClick={() => setA((x) => ({ ...x, otherOn: !x.otherOn }))} icon={<PencilLine className="size-5" />}>Other</Toggle>}
            {a.otherOn && (
              <input className="mt-2.5 h-14 w-full rounded-[var(--ns-r-control)] bg-transparent px-3.5 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]"
                style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} placeholder="A few words" maxLength={300} aria-label="What is different (a few words)"
                value={d.other ?? ''} onChange={(e) => setD({ other: e.target.value })} />
            )}
          </div>
        </section>
      )}
    </>
  )
}

function Toggle({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button aria-pressed={on} onClick={onClick} className={cn('btn tap w-full justify-start gap-3 px-3.5', on ? 'btn-solid' : 'btn-line')}
      style={on ? undefined : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }}>
      {icon}<span className="flex-1 text-left">{children}</span>{on && <Check className="size-5" />}
    </button>
  )
}

function PhotoStep({ photo, preview, pick, gps, onLocate }: { photo: File | null; preview: string | null; pick: (f: File | null) => void
  gps: Gps | 'busy' | string | null; onLocate: () => void }) {
  const input = (
    <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Take a photo"
      onChange={(e) => { pick(e.target.files?.[0] ?? null); e.target.value = '' }} />
  )
  return (
    <>
      {!photo ? (
        <label className="flex h-[220px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-[var(--ns-r-sheet)] text-[19px] font-[560]"
          style={{ background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 2px var(--ns-sodium)' }}>
          <span className="flex size-20 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}><Camera className="size-10" /></span>
          Take a photo{input}
        </label>
      ) : (
        <>
          {preview && <img src={preview} alt="Your photo" className="max-h-[52vh] w-full rounded-[var(--ns-r-sheet)] object-contain" style={{ background: 'var(--ns-bg1)' }} />}
          <label className="btn btn-line mt-3 tap w-full cursor-pointer justify-center"><RotateCcw className="size-5" /> Retake{input}</label>
        </>
      )}
      <div className="sheet mt-4 flex items-center gap-3 px-4 py-3">
        <LocateFixed className="size-5 shrink-0 ink2" />
        <p className="t-body flex-1">{gps && typeof gps === 'object' ? 'Your location is added.' : typeof gps === 'string' && gps !== 'busy' ? gps : 'Location (optional)'}</p>
        {!(gps && typeof gps === 'object') && <button className="btn btn-line tap-md" onClick={onLocate} disabled={gps === 'busy'}>{gps === 'busy' ? <Loader2 className="size-5 animate-spin" /> : 'Add'}</button>}
      </div>
    </>
  )
}

function CheckStep({ w, a, details, preview, gps, note, setNote, missing, go }: { w: WoDetail; a: Answer; details: WoDetails | null; preview: string | null
  gps: Gps | 'busy' | string | null; note: string; setNote: (s: string) => void; missing: { text: string; step: number }[]; go: (s: number) => void }) {
  const stretch = w.object_type === 'dark_stretch'
  const label = a.result === 'confirmed' ? (stretch ? 'Yes, it’s dark' : 'Yes, it’s here') : a.result === 'not_found' ? (stretch ? 'No, the lamps work' : 'Not there') : a.result === 'different' ? 'Different' : null
  const diff = details ? [details.floors && `${details.floors} floors`, details.house_to_shop && 'now a shop', details.shop_to_house && 'now a house',
    details.bigger && 'bigger building', details.other].filter(Boolean).join(' · ') : null
  return (
    <>
      <dl className="sheet divide-y px-4" style={{ borderColor: 'var(--ns-line)' }}>
        <Line k="Place">{w.street ?? '—'}</Line>
        <Line k="Question">{w.question}</Line>
        <Line k="Your answer" edit={() => go(1)}>{label ? <b className="font-[600]">{label}</b> : <span className="ink3">not chosen</span>}{diff && <span className="block ink2">{diff}</span>}</Line>
        <Line k="Photo" edit={() => go(2)}>{preview ? <img src={preview} alt="Your photo" className="mt-1 h-24 w-32 rounded-[var(--ns-r-control)] object-cover" /> : <span className="ink3">not taken</span>}</Line>
        <Line k="Location">{gps && typeof gps === 'object' ? 'Added' : <span className="ink3">Not added (optional)</span>}</Line>
      </dl>
      <label className="t-micro mt-4 block" htmlFor="wo-note">Note (optional)</label>
      <textarea id="wo-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Anything else the office should know"
        className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
      {missing.length > 0 && (
        <div id="wo-missing" role="status" className="mt-4 rounded-[var(--ns-r-control)] px-4 py-3" style={{ background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' }}>
          <p className="text-[16.5px] font-[600]">Before you submit:</p>
          <ul className="mt-1 space-y-1">
            {missing.map((m) => <li key={m.text}><button className="link text-[16.5px]" onClick={() => go(m.step)}>{m.text} (step {m.step + 1})</button></li>)}
          </ul>
        </div>
      )}
    </>
  )
}

function Line({ k, children, edit }: { k: string; children: React.ReactNode; edit?: () => void }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <dt className="t-small ink3 w-[92px] shrink-0 pt-0.5">{k}</dt>
      <dd className="m-0 min-w-0 flex-1 text-[16.5px]">{children}</dd>
      {edit && <button className="btn tap-md" onClick={edit} aria-label={`Change: ${k}`}>Change</button>}
    </div>
  )
}

/** a visit already recorded: what was sent */
function Recorded({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  return (
    <div>
      <BackButton onClick={onBack} />
      <h1 className="t-title mt-2" style={{ fontSize: 24 }}>{w.street ?? 'Visit'}</h1>
      <p className="t-body ink2 mt-1">{w.title}</p>
      <div className="sheet mt-4 px-4 py-4">
        {w.field_result ? (
          <>
            <p className="text-[18px]">You found: <b className="font-[600]">{w.field_result_label}</b></p>
            {w.field_details_text && <p className="t-body ink2 mt-1">{w.field_details_text}</p>}
            <p className="t-small ink3 mt-1">{whenText(w.visited_at)}</p>
          </>
        ) : <p className="text-[18px]">{w.status_label}</p>}
        <p className="t-body ink2 mt-3">Your zonal office takes it from here.</p>
      </div>
    </div>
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
  if (useUi.getState().area !== row.area) useUi.setState({ area: row.area })      // the photo reads the area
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
        <EvidenceViews plain kind={kind} id={row.ref_id} at={{ lat: row.lat, lng: row.lon }} target={kind === 'building' ? 'building' : row.asset_cls === 'streetlight' ? 'lamp' : 'pole'} maxPhoto={640} />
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
  { title: 'Your site visits', body: 'Each card is a place to check. Overdue ones and the soonest due are at the top. Tap one to start.', Icon: ClipboardList },
  { title: 'Four short steps', body: 'Find the place (Navigate helps), answer one question, take a photo, then check and submit.', Icon: Navigation },
  { title: 'That’s it', body: 'Your zonal office sees your answer and photo and takes it from there. Tap ? at the top to see this again.', Icon: Check },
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
