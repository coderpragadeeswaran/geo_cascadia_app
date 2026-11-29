/** Pole capture (its own module), kept simple for an officer in the street. The field app's "Pole capture" tile opens:
 *   Home: "Take photo" / "My poles (N)".
 *   Take photo: the live camera (no gallery) → the photo turned upright, boxes labelled 1, 2, 3 (left to right) → one plain
 *   card per box ("Pole 1 → New pole", "Pole 1 → Same as POLE-… ✓ (score 100)", or a question when unsure) → Save → a
 *   short summary (new poles, poles checked again) with Open pole / Take another photo / Done.
 *   My poles: one row per pole (photo, ID, last checked, result badge) → the pole page: ID, latest photo, last check (old
 *   vs new), Re-check / Show QR / Delete, History (collapsed). The phone's Back goes one screen back (lib/back.ts). */
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Camera, Check, ChevronRight, ListChecks, Loader2, QrCode, RotateCcw, Save, ScanSearch, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useBack } from '@/lib/back'
import { fieldTamil, useFieldT } from '@/lib/fieldT'
import { cropUrl, deletePole, detect, mark, photoUrl, qrUrl, save, useMyPoles, usePole, type Capture, type Detect, type DetectBox,
  type DistanceKind, type MatchOption, type PoleDetail, type SaveItem, type Shot as PoleShot, type Verdict } from './api'
import { askOrientationPermission, useCaptureSensors, type Reading } from './sensors'
import { pt } from './strings'

const POLE = 'var(--ns-sodium)', LAMP = 'var(--ns-discrepancy)'
type Shot = { blob: Blob; url: string; reading: Reading; width: number; height: number }
type Recheck = { id: string; photo: PoleShot | null }
type Screen = { k: 'hub' } | { k: 'camera'; recheck?: Recheck } | { k: 'result' } | { k: 'saved'; cap: Capture } | { k: 'list' } | { k: 'pole'; id: string }

const day = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString(fieldTamil() ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const when = (s: string | null | undefined) => (s ? new Date(s).toLocaleString(fieldTamil() ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const pct = (c: number) => `${Math.round(c * 100)}%`
function distText(kind: DistanceKind | null | undefined, d: number | null | undefined) {
  if (d == null) return ''
  const v = d.toFixed(d < 10 ? 1 : 0)
  return kind === 'capped' ? pt('over {d} m (too far to measure)', { d: v }) : kind === 'estimated_base_not_visible' ? pt('about {d} m (base not visible)', { d: v }) : pt('{d} m from the camera', { d: v })
}
/** the result badge: New / No change / Minor change / Changed / Not found */
const BADGE: Record<Verdict | 'new', { en: string; color: string; fill?: boolean }> = {
  new: { en: 'New', color: 'var(--ns-prio-high)' }, no_change: { en: 'No change', color: 'var(--ns-discrepancy)' },
  minor_change: { en: 'Minor change', color: 'var(--ns-sodium)' }, changed: { en: 'Changed', color: 'var(--ns-no-record)' },
  not_found: { en: 'Not found', color: 'var(--ns-no-record)', fill: true },
}
function Badge({ v }: { v: Verdict | 'new' }) {
  const b = BADGE[v]
  return <span className="inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-[13.5px] font-[640]" data-badge={v}
    style={b.fill ? { background: b.color, color: 'var(--ns-bg0)' } : { boxShadow: `inset 0 0 0 1.5px ${b.color}`, color: b.color }}>{pt(b.en)}</span>
}
const REASON: Record<string, string> = {
  lamp_not_seen_now: 'lamp not seen now', lamp_seen_now: 'lamp seen now (not before)', pole_looks_different: 'pole looks different',
  pole_looks_slightly_different: 'pole looks slightly different', surroundings_changed: 'surroundings changed', pole_not_found_here: 'pole not found here',
  different_place: 'a different place: pole not found here',
  different_angle: 'different angle, check the photos',
}
const reasons = (r: string[]) => r.map((x) => pt(REASON[x] ?? x)).join(', ')
const label = (n: number) => pt('Pole {n}', { n })

// ------------------------------------------------------------------------------------------------ the tile
/** the home-screen tile (field staff only) and the pages it opens */
export function PoleCaptureTile() {
  const role = useMe().data?.user?.role
  const [open, setOpen] = useState(false)
  if (role !== 'field') return null
  return (
    <section className="mt-8" data-pole-capture>
      <h2 className="t-micro">{pt('Pole capture')}</h2>
      <button className="sheet gc-press mt-2 flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left" data-pole-capture-start
        onClick={() => { askOrientationPermission(); setOpen(true) }}>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium-soft)' }}>
          <ScanSearch className="size-5" style={{ color: POLE }} /></span>
        <span className="min-w-0 flex-1"><span className="block text-[17px] font-[600]">{pt('Pole capture')}</span>
          <span className="t-small ink2 block">{pt('Photograph a pole: the app finds the poles and lamp heads in the photo.')}</span></span>
      </button>
      {open && <PoleCaptureApp onClose={() => setOpen(false)} />}
    </section>
  )
}

// ------------------------------------------------------------------------------------------------ the pages
function PoleCaptureApp({ onClose }: { onClose: () => void }) {
  useFieldT()                                                     // follow the EN / தமிழ் switch
  const qc = useQueryClient()
  const [stack, setStack] = useState<Screen[]>([{ k: 'hub' }])
  const top = stack[stack.length - 1]
  const push = (s: Screen) => setStack((x) => [...x, s])
  const replace = (s: Screen) => setStack((x) => [...x.slice(0, -1), s])
  const pop = () => setStack((x) => (x.length > 1 ? x.slice(0, -1) : x))
  const back = () => (stack.length > 1 ? pop() : onClose())
  useBack(true, back, { key: stack.length, level: 30, always: true })
  const read = useCaptureSensors(top.k === 'camera')
  const mine = useMyPoles()
  const [shot, setShot] = useState<Shot | null>(null)
  const [det, setDet] = useState<Detect | null>(null)
  const [recheck, setRecheck] = useState<Recheck | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url) }, [shot])

  const onShot = async (s: Shot, rc: Recheck | null) => {
    setShot(s); setDet(null); setErr(null); setBusy(true); setRecheck(rc); replace({ k: 'result' })
    try { setDet(await detect(s.blob, { ...s.reading, width: s.width, height: s.height }, rc?.id)) }
    catch (e) { setErr(errText(e, 'The photo couldn’t be checked. Try again.')) } finally { setBusy(false) }
  }
  // a pole the detector missed, marked by the officer: the photo is analysed again (a new result replaces this one)
  const onMark = async (b: { x1: number; y1: number; x2: number; y2: number }) => {
    if (!det) return false
    setBusy(true); setErr(null)
    try { setDet(await mark(det.token, b)); return true }
    catch (e) { setErr(errText(e, 'The photo couldn’t be checked. Try again.')); return false } finally { setBusy(false) }
  }
  const onSave = async (items: SaveItem[], notFound: boolean) => {
    if (!det) return
    setBusy(true); setErr(null)
    try {
      const cap = await save(det.token, items, notFound)
      await qc.invalidateQueries({ queryKey: ['pole-capture'] })
      replace({ k: 'saved', cap })
    } catch (e) { setErr(errText(e, 'It didn’t save. Try again.')) } finally { setBusy(false) }
  }

  if (top.k === 'camera') return <CaptureCamera read={read} onClose={back} overlay={top.recheck?.photo ?? null} onShot={(s) => void onShot(s, top.recheck ?? null)} />
  if (top.k === 'hub') return (
    <Page title={pt('Pole capture')} onBack={back}>
      <div className="grid gap-4 pt-2" data-pole-hub>
        <BigButton icon={<Camera className="size-7" />} title={pt('Take photo')} onClick={() => push({ k: 'camera' })} data="new" solid />
        <BigButton icon={<ListChecks className="size-7" />} title={pt('My poles ({n})', { n: mine.data?.poles.length ?? '…' })} onClick={() => push({ k: 'list' })} data="mine" />
      </div>
    </Page>
  )
  if (top.k === 'list') return <Page title={pt('My poles')} onBack={back}><MyPoles onOpen={(id) => push({ k: 'pole', id })} /></Page>
  if (top.k === 'pole') return (
    <Page title={pt('Pole capture')} onBack={back}>
      <PolePage id={top.id} onRecheck={(rc) => push({ k: 'camera', recheck: rc })} onDeleted={pop} onOpen={(id) => push({ k: 'pole', id })} />
    </Page>
  )
  if (top.k === 'saved') {
    const first = top.cap.boxes.find((b) => b.pole_id)?.pole_id ?? top.cap.capture.recheck_pole_id
    return (
      <Page title={pt('Saved')} onBack={() => setStack([{ k: 'hub' }])}>
        <Summary cap={top.cap} onOpen={(id) => replace({ k: 'pole', id })} />
        <div className="mt-6 grid gap-3">
          {first && <button className="btn btn-solid tap justify-center" onClick={() => replace({ k: 'pole', id: first })} data-pole-open><ChevronRight className="size-5" /> {pt('Open pole')}</button>}
          <button className="btn btn-line tap justify-center" onClick={() => replace({ k: 'camera' })} data-pole-another><Camera className="size-5" /> {pt('Take another photo')}</button>
          <button className="btn btn-line tap justify-center" onClick={() => setStack([{ k: 'hub' }])} data-pole-done><Check className="size-5" /> {pt('Done')}</button>
        </div>
      </Page>
    )
  }
  // the result of a new photo: one card per box, then Save
  return shot ? <ResultPage key={det?.token ?? 'wait'} shot={shot} det={det} busy={busy} err={err} onBack={back}
    onRetake={() => replace({ k: 'camera', recheck: recheck ?? undefined })} onSave={onSave} onMark={onMark} /> : null
}

const errText = (e: unknown, fallback: string) =>
  e instanceof ApiError && e.status === 503 ? pt('Pole capture is not working on the server right now.') : e instanceof ApiError && e.status ? e.message : pt(fallback)

function Page({ title, onBack, nav, children }: { title: string; onBack: () => void; nav?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" style={{ background: 'var(--ns-bg0)' }} role="dialog" aria-modal="true" aria-label={title} data-pole-page>
      <header className="sticky top-0 z-10 flex h-[60px] items-center gap-1 px-2.5" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <button className="btn tap-md -ml-1" onClick={onBack}><ArrowLeft className="size-5" /> {pt('Back')}</button>
        <span className="ml-1 min-w-0 truncate text-[18px] font-[640]">{title}</span>
      </header>
      <main className={`mx-auto w-full max-w-[680px] px-4 pt-4 ${nav ? 'pb-36' : 'pb-16'}`}>{children}</main>
      {nav && (
        <nav className="fixed inset-x-0 bottom-0 z-10 px-4 pt-3" style={{ background: 'var(--ns-bg1)', borderTop: '1px solid var(--ns-line)', paddingBottom: 'calc(14px + env(safe-area-inset-bottom))' }}>
          <div className="mx-auto flex max-w-[680px] gap-3">{nav}</div>
        </nav>)}
    </div>
  )
}

function BigButton({ icon, title, onClick, data, solid }: { icon: React.ReactNode; title: string; onClick: () => void; data: string; solid?: boolean }) {
  return (
    <button className="sheet gc-press flex min-h-[112px] w-full items-center gap-4 px-5 py-5 text-left" onClick={onClick} data-pole-hub-btn={data}
      style={solid ? { boxShadow: `inset 0 0 0 2px ${POLE}` } : undefined}>
      <span className="flex size-14 shrink-0 items-center justify-center rounded-full" style={{ background: POLE, color: 'var(--ns-bg0)' }}>{icon}</span>
      <span className="min-w-0 flex-1 text-[22px] font-[680]">{title}</span>
      <ChevronRight className="size-6 shrink-0 ink3" />
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ a new photo's result
type Pick = { on: boolean; choice: 'new' | 'match' | null; pole_id?: string }
function initial(det: Detect): Record<number, Pick> {
  const out: Record<number, Pick> = {}
  for (const b of det.boxes) {
    if (b.cls !== 'pole' || !b.decision) continue
    const d = b.decision
    // a re-check: only the box that is THIS pole is ticked at first (the officer may tick others)
    const on = !det.recheck || b.n === det.recheck.n
    out[b.n] = d.kind === 'new' ? { on, choice: 'new' } : d.kind === 'ask' ? { on, choice: null } : { on, choice: 'match', pole_id: d.pole_id ?? undefined }
  }
  return out
}
const askWhy = (d: DetectBox['decision'], o?: MatchOption) => {
  const r = d?.reason
  if (r === 'location_far' && o?.dist_m != null) return pt('Looks the same, but {d} m from where it was saved', { d: Math.round(o.dist_m) })
  if (r === 'close_scores') return pt('Two saved poles look alike')
  if (r === 'no_location') return pt('No GPS to confirm the place')
  if (r === 'taken_or_order') return pt('Another box in this photo matches it better')
  if (r === 'different_angle') return pt('Looks like the same pole from a different angle: check the photos')
  if (r === 'location_only') return pt('Near a saved pole: check the photos')
  return pt('Not sure it is the same pole')
}

function ResultPage({ shot, det, busy, err, onBack, onRetake, onSave, onMark }: { shot: Shot; det: Detect | null; busy: boolean; err: string | null
  onBack: () => void; onRetake: () => void; onSave: (items: SaveItem[], notFound: boolean) => void
  onMark: (b: { x1: number; y1: number; x2: number; y2: number }) => Promise<boolean> }) {
  const [picks, setPicks] = useState<Record<number, Pick>>(() => (det ? initial(det) : {}))
  const [marking, setMarking] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const poles = det?.boxes.filter((b) => b.cls === 'pole') ?? []
  const set = (n: number, p: Partial<Pick>) => setPicks((x) => ({ ...x, [n]: { ...x[n], ...p } }))
  const usedBy = (pid: string, n: number) => poles.find((b) => b.n !== n && picks[b.n]?.on && picks[b.n]?.choice === 'match' && picks[b.n]?.pole_id === pid)
  const ticked = poles.filter((b) => picks[b.n]?.on)
  const undecided = ticked.some((b) => picks[b.n]?.choice == null)
  const items: SaveItem[] = ticked.filter((b) => picks[b.n]?.choice).map((b) => ({ n: b.n, choice: picks[b.n].choice!, pole_id: picks[b.n].choice === 'match' ? picks[b.n].pole_id : undefined }))
  const rc = det?.recheck
  const notFound = !!rc && !rc.found
  const W = det?.width ?? shot.width, H = det?.height ?? shot.height
  return (
    <Page title={rc ? `${pt('Re-check')} · ${rc.pole_id}` : pt('Pole capture')} onBack={onBack}
      nav={<>{!(det && det.poles > 0) && !notFound && <button className="btn btn-line tap flex-1 justify-center" onClick={onBack}><ArrowLeft className="size-5" /> {pt('Back')}</button>}
        <button className={`btn tap flex-1 justify-center ${det && !det.poles && !notFound ? 'btn-solid' : 'btn-line'}`} onClick={onRetake} disabled={busy} data-pole-retake><RotateCcw className="size-5" /> {pt('Retake')}</button>
        {notFound && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => onSave(items, true)} disabled={busy || undecided} data-pole-notfound>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />} {pt('Save as not found')}</button>}
        {!notFound && det && det.poles > 0 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => onSave(items, false)} disabled={busy || !ticked.length || undecided} data-pole-save>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />} {pt('Save')} ({ticked.length})</button>}</>}>
      {/* the photo: pole boxes labelled 1, 2, 3 (left to right); lamp heads without a label */}
      <div className="relative">
        <BoxPhoto src={shot.url} W={W} H={H} label={pt('Your photo with the poles found')}
          items={(det?.boxes ?? []).map((b) => ({ ...b, color: b.cls === 'pole' ? POLE : LAMP, text: b.cls === 'pole' ? String(b.n) : '',
            faint: b.cls === 'pole' && !picks[b.n]?.on, dashed: b.cls === 'pole' && (!picks[b.n]?.on || !!b.manual) }))} />
        {marking && det && <MarkLayer W={W} H={H} busy={busy} onCancel={() => setMarking(false)}
          onDone={async (b) => { if (await onMark(b)) setMarking(false) }} />}
      </div>
      {det && !marking && !busy && (
        <button className={`mt-2 ${det.poles === 0 ? 'btn btn-solid tap w-full justify-center' : 'btn btn-line h-10 px-3'}`} onClick={() => setMarking(true)} data-pole-mark>
          <ScanSearch className="size-5" /> {pt('Mark a pole')}</button>)}
      {busy && (!det || marking) && <p className="t-body mt-4 flex items-center gap-2" role="status"><Loader2 className="size-5 animate-spin" style={{ color: POLE }} /> {pt('Finding the poles…')}</p>}
      {err && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      {notFound && <p role="alert" className="sheet t-body mt-4 px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }} data-pole-notfound-msg>
        {pt('Pole not found here: possibly removed or hidden. Please check.')}</p>}
      {det && det.poles === 0 && !notFound && <h1 className="t-title mt-4" style={{ fontSize: 22, color: 'var(--ns-no-record)' }} data-pole-none>{pt('No pole found – try again closer')}</h1>}
      {det && det.poles > 0 && (
        <ul className="mt-4 space-y-2.5" aria-label={pt('Poles')}>
          {poles.map((b) => {
            const p = picks[b.n] ?? { on: false, choice: null }, d = b.decision
            const chosen = d?.options.find((o) => o.pole_id === p.pole_id)
            const choosing = p.on && (p.choice == null || open === b.n)
            const what = p.choice === 'match' ? pt('Same as {id} ✓ (score {s})', { id: p.pole_id!, s: chosen?.similarity ?? 100 }) : p.choice === 'new' ? pt('New pole') : '?'
            return (
              <li key={b.n} className="sheet px-3.5 py-3" style={p.on ? { boxShadow: `inset 0 0 0 1.5px ${POLE}` } : { opacity: 0.7 }} data-pole-row={b.n}>
                <div className="flex items-center gap-3">
                  <button role="checkbox" aria-checked={p.on} aria-label={label(b.n)} onClick={() => set(b.n, { on: !p.on })} data-pole-tick={b.n}
                    className="flex size-9 shrink-0 items-center justify-center rounded-[6px]" style={p.on ? { background: POLE, color: 'var(--ns-bg0)' } : { boxShadow: 'inset 0 0 0 2px var(--ns-line-strong)' }}>
                    {p.on && <Check className="size-5" strokeWidth={3} />}</button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[17.5px] font-[640] leading-snug" data-pole-decision={p.choice === 'match' ? p.pole_id : p.choice ?? 'ask'}>
                      {label(b.n)} → <span style={{ color: p.choice === 'match' ? 'var(--ns-discrepancy)' : POLE }}>{p.on ? what : pt('Not saved')}</span>
                      {p.choice === 'match' && d?.kind === 'qr' && d.pole_id === p.pole_id && <span className="t-small ink2"> · {pt('by QR')}</span>}</p>
                    {p.on && p.choice === 'match' && d?.reason === 'different_angle' && <p className="t-small mt-0.5" style={{ color: POLE }}>{pt('different angle, check the photos')}</p>}
                    <p className="t-small ink3 mt-0.5">
                      {b.manual ? <span style={{ color: POLE }}>{pt('marked by officer')} · {pt('manual')}</span>
                        : <>{pt('detected {p}', { p: pct(b.conf) })}{b.low && <span style={{ color: POLE }}> · {pt('low confidence')}</span>}</>}
                      {b.position ? ` · ${distText(b.position.distance_kind, b.position.distance_m)}` : ''}</p>
                  </div>
                  {p.on && !choosing && d && d.kind !== 'qr' && d.options.length > 0 && <button className="link t-small shrink-0" onClick={() => setOpen(b.n)}>{pt('Change')}</button>}
                </div>
                {choosing && d && (
                  <div className="mt-3" data-pole-ask={b.n}>
                    <p className="text-[16px] font-[600]">{d.options.length > 1 ? pt('Same as {a} or {b}, or New pole?', { a: d.options[0].pole_id, b: d.options[1].pole_id })
                      : d.options.length === 1 ? pt('Same as {a}, or New pole?', { a: d.options[0].pole_id }) : pt('Choose which pole it is.')}</p>
                    {d.kind === 'ask' && <p className="t-small ink2 mt-0.5">{askWhy(d, d.options.find((o) => o.pole_id === d.suggested) ?? d.options[0])}</p>}
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {d.options.map((o) => {
                        const taken = usedBy(o.pole_id, b.n)
                        const sel = p.choice === 'match' && p.pole_id === o.pole_id
                        return (
                          <button key={o.pole_id} disabled={!!taken} onClick={() => { set(b.n, { choice: 'match', pole_id: o.pole_id }); setOpen(null) }} data-pole-option={o.pole_id}
                            className="flex flex-col items-stretch gap-1 rounded-[var(--ns-r-control)] p-1.5 text-left disabled:opacity-40"
                            style={{ boxShadow: `inset 0 0 0 ${sel ? 2 : 1}px ${sel ? POLE : 'var(--ns-line-strong)'}` }}>
                            <Img src={cropUrl(o.pole_id, o.crop_v)} className="h-[84px] w-full rounded-[6px] object-cover" />
                            <span className="t-data text-[12px] font-[640] leading-tight">{o.pole_id.replace(/^POLE-/, '')}</span>
                            <span className="t-small ink2 leading-tight" style={{ fontSize: 12 }}>{pt('score {s}', { s: o.similarity })}</span>
                            {taken && <span className="t-small ink3 leading-tight" style={{ fontSize: 12 }}>{pt('Used by {p}', { p: label(taken.n) })}</span>}
                          </button>
                        )
                      })}
                      <button onClick={() => { set(b.n, { choice: 'new', pole_id: undefined }); setOpen(null) }} data-pole-option="new"
                        className="flex min-h-[84px] items-center justify-center rounded-[var(--ns-r-control)] p-2 text-center text-[15px] font-[640]"
                        style={{ boxShadow: `inset 0 0 0 ${p.choice === 'new' ? 2 : 1}px ${p.choice === 'new' ? POLE : 'var(--ns-line-strong)'}`, color: POLE }}>{pt('New pole')}</button>
                    </div>
                  </div>)}
              </li>
            )
          })}
        </ul>)}
      <Readings r={shot.reading} />
    </Page>
  )
}

// ------------------------------------------------------------------------------------------------ after Save
function Summary({ cap, onOpen }: { cap: Capture; onOpen: (id: string) => void }) {
  const fresh = cap.boxes.filter((b) => b.pole_id && b.decision === 'new').map((b) => b.pole_id!)
  const again = cap.boxes.filter((b) => b.pole_id && b.decision === 'match')
  const nf = cap.capture.not_found ? cap.capture.recheck_pole_id : null
  const verdictWord = (v: Verdict) => pt(BADGE[v].en)
  const Row = ({ id, children }: { id: string; children: React.ReactNode }) => (
    <li><button className="sheet flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => onOpen(id)} data-pole-summary-row={id}>
      <span className="min-w-0 flex-1 text-[17px] font-[600] leading-snug">{children}</span><ChevronRight className="size-5 shrink-0 ink3" /></button></li>
  )
  return (
    <div data-pole-summary>
      <h1 className="t-title" style={{ fontSize: 24 }}>{pt('Saved')} ✓</h1>
      <ul className="mt-3 space-y-2">
        {fresh.length > 0 && <Row id={fresh[0]}>{pt(fresh.length === 1 ? 'Saved {n} new pole: {ids}' : 'Saved {n} new poles: {ids}', { n: fresh.length, ids: fresh.join(', ') })}</Row>}
        {again.map((b) => (
          <Row key={b.pole_id} id={b.pole_id!}>
            {b.comparison?.score != null ? pt('Checked again: {id} → {v} (score {s})', { id: b.pole_id!, v: verdictWord(b.comparison.verdict), s: b.comparison.score })
              : pt('Checked again: {id} → {v}', { id: b.pole_id!, v: b.comparison ? verdictWord(b.comparison.verdict) : pt('Same pole') })}
            {b.comparison && b.comparison.reasons.length > 0 && <span className="t-small ink2 mt-0.5 block">{reasons(b.comparison.reasons)}</span>}
          </Row>))}
        {nf && <Row id={nf}><span style={{ color: 'var(--ns-no-record)' }}>{pt('Not found: {id}', { id: nf })}</span>
          <span className="t-small ink2 mt-0.5 block">{pt('Pole not found here: possibly removed or hidden. Please check.')}</span></Row>}
      </ul>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ my poles
function MyPoles({ onOpen }: { onOpen: (id: string) => void }) {
  const q = useMyPoles()
  if (q.isPending) return <p className="t-body ink2"><Loader2 className="mr-2 inline size-5 animate-spin" />{pt('Loading…')}</p>
  if (q.isError) return <p className="t-body">{pt('Couldn’t load this. Try again.')} <button className="link" onClick={() => q.refetch()}>{pt('Try again')}</button></p>
  if (!q.data.poles.length) return <p className="t-body ink2" data-pole-empty>{pt('No poles saved yet.')}</p>
  return (
    <ul className="space-y-2" aria-label={pt('My poles')} data-pole-list>
      {q.data.poles.map((p) => (
        <li key={p.id}>
          <button className="sheet flex min-h-[72px] w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(p.id)} data-pole-list-row={p.id}>
            <Img src={cropUrl(p.id, p.crop_v)} className="h-[56px] w-[42px] shrink-0 rounded-[6px] object-cover" small />
            <span className="min-w-0 flex-1">
              <span className="t-data block text-[17px] font-[640]">{p.id}</span>
              <span className="t-small ink2 block">{day(p.last_checked_at ?? p.created_at)}</span>
            </span>
            <Badge v={p.last_verdict ?? 'new'} />
          </button>
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------------------------------------ one pole
function PolePage({ id, onRecheck, onDeleted, onOpen }: { id: string; onRecheck: (rc: Recheck) => void; onDeleted: () => void; onOpen: (id: string) => void }) {
  const q = usePole(id)
  const qc = useQueryClient()
  const [qrOpen, setQrOpen] = useState(false)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useBack(qrOpen, () => setQrOpen(false), { key: 'qr', level: 40, always: true })
  if (q.isPending) return <p className="t-body ink2"><Loader2 className="mr-2 inline size-5 animate-spin" />{pt('Loading…')}</p>
  if (q.isError) return <p className="t-body">{q.error instanceof ApiError ? q.error.message : pt('Couldn’t load this. Try again.')}</p>
  const d = q.data, p = d.pole
  const lp = d.last_photo
  const del = async () => {
    setBusy(true); setErr(null)
    try { await deletePole(p.id); await qc.invalidateQueries({ queryKey: ['pole-capture'] }); onDeleted() }
    catch (e) { setErr(errText(e, 'It didn’t save. Try again.')) } finally { setBusy(false) }
  }
  return (
    <div data-pole-detail>
      {/* 1 the ID */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="t-data text-[30px] font-[700] leading-tight" data-pole-id>{p.id}</h1>
        <Badge v={p.last_verdict ?? 'new'} />
      </div>
      {/* 2 the latest photo, this pole's box only */}
      <div className="mt-3">
        {lp ? <BoxPhoto src={photoUrl(lp.capture_id, lp.photo_v)} W={lp.width} H={lp.height} label={p.id} items={[{ cls: 'pole', n: 0, ...lp.box, color: POLE, text: '', strong: true }]} />
          : <div className="h-[200px] overflow-hidden rounded-[var(--ns-r-sheet)]"><NoPhoto /></div>}
      </div>
      {/* 3 the last check: old vs new */}
      <section className="mt-5" data-pole-compare>
        <h2 className="t-micro">{pt('Last check')}</h2>
        {!d.latest ? <p className="t-body ink2 mt-1.5">{pt('No check yet: this is the first photo.')}</p> : (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge v={d.latest.verdict} />
              {d.latest.score != null && <span className="text-[16px] font-[600]">{pt('similarity score {s}', { s: d.latest.score })}</span>}
              <span className="t-small ink2">{when(d.latest.at)}</span>
            </div>
            {d.latest.reasons.length > 0 && <p className="t-small ink2 mt-1">{reasons(d.latest.reasons)}</p>}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['prev', 'new'] as const).map((k) => {
                const s = d.latest![k]
                return (
                  <figure key={k}>
                    <figcaption className="t-micro mb-1">{pt(k === 'prev' ? 'Then' : 'Now')}</figcaption>
                    {s ? <BoxPhoto src={photoUrl(s.capture_id, s.photo_v)} W={s.width} H={s.height} label={pt(k === 'prev' ? 'Then' : 'Now')}
                      items={[{ cls: 'pole', n: 0, ...s.box, color: POLE, text: '', strong: true }]} />
                      : <div className="aspect-[3/4] overflow-hidden rounded-[var(--ns-r-sheet)]"><NoPhoto text={pt('Pole not found here: possibly removed or hidden. Please check.')} /></div>}
                  </figure>
                )
              })}
            </div>
          </>)}
      </section>
      {/* 4 the buttons */}
      <div className="mt-5 grid gap-2.5">
        <button className="btn btn-solid tap justify-center" onClick={() => onRecheck({ id: p.id, photo: lp })} data-pole-recheck><Camera className="size-5" /> {pt('Re-check this pole')}</button>
        <div className="grid grid-cols-2 gap-2.5">
          <button className="btn btn-line tap justify-center" onClick={() => setQrOpen(true)} data-pole-qr-show><QrCode className="size-5" /> {pt('Show QR')}</button>
          {p.mine && <button className="btn btn-line tap justify-center" style={{ color: 'var(--ns-no-record)' }} onClick={() => setAsk(true)} data-pole-delete><Trash2 className="size-5" /> {pt('Delete pole')}</button>}
        </div>
        {ask && (
          <div className="sheet px-4 py-3.5" role="alertdialog" aria-label={pt('Delete pole')} style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }}>
            <p className="t-body">{pt('Delete {id}? It is hidden from your lists and from matching; the record is kept.', { id: p.id })}</p>
            <div className="mt-3 flex gap-2">
              <button className="btn btn-line tap flex-1 justify-center" onClick={() => setAsk(false)} disabled={busy}>{pt('Cancel')}</button>
              <button className="btn tap flex-1 justify-center" style={{ background: 'var(--ns-no-record)', color: 'var(--ns-bg0)' }} onClick={del} disabled={busy} data-pole-delete-confirm>
                {busy ? <Loader2 className="size-5 animate-spin" /> : <Trash2 className="size-5" />} {pt('Delete')}</button>
            </div>
            {err && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
          </div>)}
      </div>
      {/* 5 history (collapsed), then the details (collapsed) */}
      <details className="sheet mt-6 px-4 py-3" data-pole-history>
        <summary className="cursor-pointer text-[17px] font-[640]">{pt('History')} ({d.history.length})</summary>
        <ul className="mt-2 space-y-1.5">
          {d.history.map((h) => (
            <li key={h.capture_id} className="flex flex-wrap items-center gap-2 border-t border-[var(--ns-line)] pt-1.5">
              <span className="t-small min-w-[120px]">{when(h.at)}</span>
              {h.first ? <Badge v="new" /> : h.verdict ? <Badge v={h.verdict} /> : null}
              {h.score != null && <span className="t-small ink2">{pt('score {s}', { s: h.score })}</span>}
              {h.decided_by === 'qr' && <span className="t-small ink3">· {pt('by QR')}</span>}
            </li>
          ))}
        </ul>
      </details>
      <details className="sheet mt-2.5 px-4 py-3">
        <summary className="cursor-pointer text-[17px] font-[640]">{pt('Details')}</summary>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[15px]">
          <dt className="ink2">{pt('Position')}</dt><dd className="t-data">{p.lat != null && p.lon != null ? `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}` : pt('no GPS')}</dd>
          <dt className="ink2">{pt('Uncertainty')}</dt><dd>{p.uncertainty_m == null ? pt('no GPS') : pt('within ± {d} m', { d: Math.round(p.uncertainty_m) })}</dd>
          <dt className="ink2">{pt('Distance from camera')}</dt><dd>{distText(p.distance_kind, p.distance_m) || '—'}</dd>
          <dt className="ink2">{pt('Confidence')}</dt><dd>{p.manual ? `${pt('marked by officer')} · ${pt('manual')}` : pct(p.conf)}</dd>
        </dl>
        {p.lat != null && p.lon != null && <MiniMap d={d} onOpen={onOpen} />}
      </details>

      {qrOpen && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-white p-6 text-black" role="dialog" aria-modal="true" aria-label={pt('QR label')} data-pole-qr>
          <Img src={qrUrl(p.id)} className="w-full max-w-[420px] [image-rendering:pixelated]" />
          <p className="font-mono text-[28px] font-[700] tracking-wide">{p.id}</p>
          <p className="max-w-[420px] text-center text-[15px] text-black/70 print:hidden">{pt('Print this and fix it on the pole. A photo with it is recognised at once.')}</p>
          <button className="btn tap print:hidden" style={{ background: '#111', color: '#fff' }} onClick={() => setQrOpen(false)}><X className="size-5" /> {pt('Close')}</button>
        </div>)}
    </div>
  )
}

/** a small plan in metres (no map tiles): the camera, the line (ray) to the pole, the pole and its uncertainty circle,
 *  other saved poles nearby with their IDs; north up, a scale bar */
function MiniMap({ d, onOpen }: { d: PoleDetail; onOpen: (id: string) => void }) {
  const p = d.pole, cam = d.capture
  const W = 340, Hh = 250, PAD = 26
  const lat0 = p.lat!, lon0 = p.lon!, kx = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const xy = (lat: number, lon: number) => [(lon - lon0) * kx, (lat - lat0) * 111320] as const
  const unc = p.uncertainty_m ?? 0
  const pts: (readonly [number, number])[] = [[-unc, -unc], [unc, unc]]
  const camXY = cam.lat != null && cam.lon != null ? xy(cam.lat, cam.lon) : null
  if (camXY) pts.push(camXY)
  const near = d.nearby.map((n) => ({ ...n, xy: xy(n.lat, n.lon) }))
  near.forEach((n) => pts.push(n.xy))
  const minX = Math.min(...pts.map((q) => q[0])), maxX = Math.max(...pts.map((q) => q[0])), minY = Math.min(...pts.map((q) => q[1])), maxY = Math.max(...pts.map((q) => q[1]))
  const s = Math.min((W - 2 * PAD) / Math.max(maxX - minX, 10), (Hh - 2 * PAD) / Math.max(maxY - minY, 10))
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  const X = (x: number) => W / 2 + (x - cx) * s, Y = (y: number) => Hh / 2 - (y - cy) * s
  const bar = [5, 10, 20, 50, 100, 200].find((m) => m * s > 50) ?? 200
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="mt-3 block w-full" role="img" aria-label={pt('Map: the camera, the line to the pole, and the area it is likely in')} data-pole-map>
      {near.map((n) => (
        <g key={n.id} className="cursor-pointer" onClick={() => onOpen(n.id)}>
          <circle cx={X(n.xy[0])} cy={Y(n.xy[1])} r={4} style={{ fill: 'var(--ns-ink3)' }} />
          <text x={X(n.xy[0]) + 6} y={Y(n.xy[1]) - 6} fontSize={10.5} style={{ fill: 'var(--ns-ink2)' }}>{n.id.replace(/^POLE-/, '')}</text>
        </g>))}
      <circle cx={X(0)} cy={Y(0)} r={Math.max(3, unc * s)} style={{ fill: 'color-mix(in srgb, var(--ns-sodium) 18%, transparent)', stroke: POLE }} strokeDasharray="4 3" />
      {camXY && <line x1={X(camXY[0])} y1={Y(camXY[1])} x2={X(0)} y2={Y(0)} style={{ stroke: 'var(--ns-ink2)' }} strokeWidth={1.8} strokeDasharray="5 4" />}
      {camXY && <g><circle cx={X(camXY[0])} cy={Y(camXY[1])} r={6} style={{ fill: LAMP, stroke: 'var(--ns-bg0)' }} strokeWidth={2} />
        <text x={X(camXY[0]) + 8} y={Y(camXY[1]) + 14} fontSize={11.5} style={{ fill: 'var(--ns-ink)' }}>{pt('Camera')}</text></g>}
      <circle cx={X(0)} cy={Y(0)} r={6} style={{ fill: POLE, stroke: 'var(--ns-bg0)' }} strokeWidth={2} />
      <text x={X(0) + 9} y={Y(0) - 8} fontSize={12} fontWeight={700} style={{ fill: 'var(--ns-ink)' }}>{p.id.replace(/^POLE-/, '')}</text>
      <g transform={`translate(${W - 22} 24)`}><path d="M0 -12 L5 4 L0 0 L-5 4 Z" style={{ fill: 'var(--ns-ink2)' }} /><text y={16} fontSize={10} textAnchor="middle" style={{ fill: 'var(--ns-ink2)' }}>N</text></g>
      <g transform={`translate(${PAD - 10} ${Hh - 14})`}><line x1={0} x2={bar * s} y1={0} y2={0} style={{ stroke: 'var(--ns-ink2)' }} strokeWidth={2} />
        <text x={bar * s + 5} y={4} fontSize={10.5} style={{ fill: 'var(--ns-ink2)' }}>{bar} m</text></g>
    </svg>
  )
}

// ------------------------------------------------------------------------------------------------ shared parts
function NoPhoto({ text, small }: { text?: string; small?: boolean }) {
  return <div className={`flex size-full items-center justify-center text-center ink3 ${small ? 'text-[10px] leading-tight' : 't-small p-3'}`} style={{ background: 'var(--ns-bg1)', minHeight: small ? undefined : 120 }} data-photo-missing>
    {text ?? pt('Photo not available')}</div>
}
/** an image that says "Photo not available" when its file is missing (never a broken image) */
function Img({ src, className, small }: { src: string; className?: string; small?: boolean }) {
  const [bad, setBad] = useState(false)
  useEffect(() => setBad(false), [src])
  return bad ? <span className={className} style={{ display: 'block' }}><NoPhoto small={small} /></span>
    : <img src={src} alt="" className={className} loading="lazy" onError={() => setBad(true)} style={{ background: 'var(--ns-bg1)' }} />
}

/** "Mark a pole": the officer drags a box over the pole on the photo (pixels of the W x H frame the boxes use) */
function MarkLayer({ W, H, busy, onDone, onCancel }: { W: number; H: number; busy: boolean
  onDone: (b: { x1: number; y1: number; x2: number; y2: number }) => void; onCancel: () => void }) {
  const layer = useRef<HTMLDivElement>(null)
  const [a, setA] = useState<[number, number] | null>(null)
  const [b, setB] = useState<[number, number] | null>(null)
  const [drag, setDrag] = useState(false)
  const at = (e: React.PointerEvent): [number, number] => {
    const r = layer.current!.getBoundingClientRect()
    return [Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)), Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H))]
  }
  const box = a && b ? { x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) } : null
  const big = !!box && box.x2 - box.x1 >= W * 0.01 && box.y2 - box.y1 >= H * 0.03
  const sw = Math.max(3, Math.round(W / 250))
  return (
    <>
      <div ref={layer} className="absolute left-0 top-0 z-10 w-full cursor-crosshair rounded-[var(--ns-r-sheet)]"
        style={{ aspectRatio: `${W} / ${H}`, touchAction: 'none', boxShadow: `inset 0 0 0 3px ${POLE}` }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setA(p); setB(p); setDrag(true) }}
        onPointerMove={(e) => { if (drag) setB(at(e)) }} onPointerUp={(e) => { if (drag) { setB(at(e)); setDrag(false) } }} data-pole-mark-layer>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
          {box && <rect x={box.x1} y={box.y1} width={box.x2 - box.x1} height={box.y2 - box.y1} fill="color-mix(in srgb, var(--ns-sodium) 18%, transparent)"
            style={{ stroke: POLE }} strokeWidth={sw} strokeDasharray={`${sw * 3} ${sw * 2}`} />}
        </svg>
      </div>
      <div className="sheet relative z-10 mt-2 px-3.5 py-3" data-pole-mark-panel>
        <p className="text-[15.5px] font-[600]">{pt('Drag a box over the pole on the photo.')}</p>
        <div className="mt-2.5 flex gap-2">
          <button className="btn btn-line tap flex-1 justify-center" onClick={onCancel} disabled={busy}>{pt('Cancel')}</button>
          <button className="btn btn-solid tap flex-[2] justify-center" disabled={!big || busy} onClick={() => box && onDone(box)} data-pole-mark-add>
            {busy ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} {pt('Add this pole')}</button>
        </div>
      </div>
    </>
  )
}

interface Item { cls: 'pole' | 'lamp_head'; n: number; x1: number; y1: number; x2: number; y2: number; color: string; text: string; faint?: boolean; dashed?: boolean; strong?: boolean }
/** the photo with its boxes. The boxes are in the pixels of the image detection ran on (W x H); the figure has that
 *  frame's shape and the SVG maps the frame onto it (preserveAspectRatio none), so the boxes follow the displayed size
 *  whatever the image's own resolution. They are drawn as soon as the image has loaded, always: an image whose width and
 *  height are swapped against W x H is turned a quarter to fill the frame, any other shape is stretched to it, with a
 *  console warning (the photo served for a capture is that same upright image, so normally the sizes match). */
function BoxPhoto({ src, W, H, items, label: aria }: { src: string; W: number; H: number; items: Item[]; label: string }) {
  const img = useRef<HTMLImageElement>(null)
  // load state is kept PER ADDRESS (no reset in an effect: a cached / in-memory image can load before an effect runs)
  const [loaded, setLoaded] = useState<{ src: string; nw: number; nh: number } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const onLoad = () => { const i = img.current; if (i && i.naturalWidth) setLoaded({ src, nw: i.naturalWidth, nh: i.naturalHeight }) }
  useEffect(() => { const i = img.current; if (i?.complete && i.naturalWidth) onLoad() }, [src])   // eslint-disable-line react-hooks/exhaustive-deps
  const ld = loaded?.src === src ? loaded : null
  const bad = failed === src
  const same = !!ld && Math.abs(ld.nw / ld.nh - W / H) <= 0.02
  const swapped = !!ld && !same && Math.abs(ld.nw / ld.nh - H / W) <= 0.02
  useEffect(() => {
    if (ld && !same) console.warn(`pole photo ${ld.nw}x${ld.nh} vs boxes for ${W}x${H}: ${swapped ? 'turned a quarter' : 'stretched'} to draw them`, src)
  }, [ld?.src, ld?.nw, ld?.nh, W, H])                                                           // eslint-disable-line react-hooks/exhaustive-deps
  const fs = Math.max(18, Math.round(W / 22)), sw = Math.max(3, Math.round(W / 300))
  // a quarter turn: the image box is H/W of the frame wide and W/H high, centred, turned 90° to fill the frame
  const turned: React.CSSProperties = { position: 'absolute', width: `${(H / W) * 100}%`, height: `${(W / H) * 100}%`,
    left: `${((1 - H / W) / 2) * 100}%`, top: `${((1 - W / H) / 2) * 100}%`, transform: 'rotate(90deg)', maxWidth: 'none' }
  return (
    <figure className="relative w-full overflow-hidden rounded-[var(--ns-r-sheet)]" style={{ aspectRatio: `${W} / ${H}`, background: 'var(--ns-bg1)' }} aria-label={aria}>
      {bad ? <div className="absolute inset-0"><NoPhoto /></div>
        : <img ref={img} src={src} alt="" className={swapped ? undefined : 'absolute inset-0 size-full'} style={swapped ? turned : undefined}
          onLoad={onLoad} onError={() => setFailed(src)} data-pole-photo />}
      {!bad && ld && (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden data-pole-boxes>
          {[...items].sort((a, b) => Number(!!a.strong) - Number(!!b.strong)).map((b) => (
            <g key={`${b.cls}${b.n}`} opacity={b.faint ? 0.45 : 1}>
              <rect x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} fill={b.strong ? 'color-mix(in srgb, var(--ns-sodium) 14%, transparent)' : 'none'}
                style={{ stroke: b.color }} strokeWidth={b.strong ? sw * 1.8 : sw} strokeDasharray={b.dashed ? `${sw * 3} ${sw * 2}` : undefined} />
              {b.text && (
                <g transform={`translate(${b.x1} ${Math.max(0, b.y1 - fs * 1.25)})`}>
                  <rect width={fs * 1.25} height={fs * 1.25} rx={fs * 0.2} style={{ fill: b.color }} />
                  <text x={fs * 0.625} y={fs * 0.95} fontSize={fs} fontWeight={800} textAnchor="middle" style={{ fill: 'var(--ns-bg0)' }}>{b.text}</text>
                </g>)}
            </g>
          ))}
        </svg>)}
    </figure>
  )
}

/** the phone's readings at the shutter, in one small line */
function Readings({ r }: { r: Reading }) {
  const na = pt('not available')
  const tilt = r.pitch_deg == null ? na : Math.abs(r.pitch_deg) < 0.5 ? pt('level') : pt(r.pitch_deg > 0 ? '{d}° up' : '{d}° down', { d: Math.abs(r.pitch_deg).toFixed(0) })
  return (
    <p className="t-small ink3 mt-5" data-pole-readings>
      {pt('GPS')}: {r.lat == null || r.lon == null ? na : `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}${r.accuracy_m != null ? ` ± ${Math.round(r.accuracy_m)} m` : ''}`}
      {' · '}{pt('Compass')}: {r.heading_deg == null ? na : `${r.heading_deg.toFixed(0)}°`}{' · '}{pt('Tilt')}: {tilt}
    </p>
  )
}

/** the live camera inside the app (no gallery): a full-screen viewfinder and one big shutter. At the shutter: the
 *  readings, then the frame at the camera's own resolution, turned upright by how the phone was held. A re-check shows
 *  the pole's last photo faded over the view (adjustable), to line up the same view. */
function CaptureCamera({ read, onShot, onClose, overlay }: { read: () => Reading; onShot: (s: Shot) => void; onClose: () => void; overlay: PoleShot | null }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(0)
  const [fade, setFade] = useState(0.4)
  const [overlayOk, setOverlayOk] = useState(true)
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false
    setErr(null); setReady(false)
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) { setErr(pt('The camera needs the app’s secure (https) address.')); return }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (stop) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => undefined) }
      })
      .catch((e: DOMException) => setErr(pt(e?.name === 'NotAllowedError' ? 'Camera is not allowed. Allow it in the browser’s site settings, then try again.' : 'The camera could not start. Close other camera apps and try again.')))
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [tries])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const shoot = async () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const reading = read()                                       // the moment of capture
    setBusy(true)
    try {
      const vw = v.videoWidth, vh = v.videoHeight, turn = reading.rotation_deg
      const c = document.createElement('canvas')
      c.width = turn % 180 ? vh : vw; c.height = turn % 180 ? vw : vh
      const g = c.getContext('2d')!
      g.translate(c.width / 2, c.height / 2); g.rotate((turn * Math.PI) / 180); g.drawImage(v, -vw / 2, -vh / 2)
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9))
      if (!blob) throw new Error()
      onShot({ blob, url: URL.createObjectURL(blob), reading, width: c.width, height: c.height })
    } catch { setErr(pt('The photo couldn’t be made. Try again.')) } finally { setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={pt('Pole capture')} data-pole-camera>
      <div className="relative min-h-0 flex-1">
        <video ref={video} playsInline muted onLoadedMetadata={() => setReady(true)} className="absolute inset-0 size-full object-cover" aria-label={pt('Camera view')} />
        {overlay && overlayOk && <img src={photoUrl(overlay.capture_id, overlay.photo_v)} alt="" onError={() => setOverlayOk(false)} data-pole-overlay
          className="pointer-events-none absolute inset-0 size-full object-cover" style={{ opacity: fade }} />}
      </div>
      <p className="pointer-events-none absolute inset-x-0 top-0 px-5 pt-5 text-center text-[16px] font-[600] text-white" style={{ textShadow: '0 1px 4px rgb(0 0 0 / 0.8)' }}>
        {pt(overlay ? 'Line up the same view as the last photo.' : 'Point the camera at the pole and take the photo.')}</p>
      {!ready && !err && <div className="absolute inset-0 flex items-center justify-center text-white/80"><Loader2 className="size-10 animate-spin" /></div>}
      {err && (
        <div className="absolute inset-x-6 top-1/3 rounded-[var(--ns-r-sheet)] bg-white/95 p-5 text-center text-[17px] text-black" role="alert">
          <p>{err}</p>
          <button className="btn btn-solid tap mt-4 w-full justify-center" onClick={() => setTries((t) => t + 1)}><RotateCcw className="size-5" /> {pt('Try again')}</button>
        </div>
      )}
      {overlay && overlayOk && (
        <label className="flex items-center gap-3 px-6 pt-3 text-[14px] text-white">
          <span className="shrink-0">{pt('Last photo')}</span>
          <input type="range" min={0} max={0.9} step={0.05} value={fade} onChange={(e) => setFade(Number(e.target.value))} className="w-full" aria-label={pt('Overlay')} data-pole-overlay-fade />
        </label>)}
      <div className="flex items-center justify-between px-6 pt-4" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <button className="btn tap-icon text-white" onClick={onClose} aria-label={pt('Close the camera')}><X className="size-7" /></button>
        <button onClick={shoot} disabled={!ready || busy} aria-label={pt('Take the photo')} data-pole-shutter
          className="flex size-[84px] items-center justify-center rounded-full transition-transform active:scale-90 disabled:opacity-50"
          style={{ background: 'white', boxShadow: '0 0 0 5px rgb(255 255 255 / 0.35)' }}>
          {busy ? <Loader2 className="size-8 animate-spin text-black" /> : <Camera className="size-8 text-black" />}
        </button>
        <span className="size-12" aria-hidden />
      </div>
    </div>
  )
}
