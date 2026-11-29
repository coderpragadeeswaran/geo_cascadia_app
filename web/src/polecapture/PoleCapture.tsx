/** Pole capture (its own module). The field app's "Pole capture" tile opens a small page: New capture / My poles.
 *  New capture: the live camera (no gallery) → the photo turned upright → the boxes the detector found, each pole with its
 *  estimated position, a tick and (Part 3) what it is: a saved pole ("Same as POLE-…", by QR, or the officer chooses
 *  when unsure) or a new one → Save → the capture with each box's pole ID and, for a saved pole, the comparison.
 *  My poles: newest first, last check → a pole: its ID, QR label, history, old vs new, re-check (camera with the last
 *  photo faded over it), delete. The phone's Back goes one screen back (lib/back.ts). */
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Camera, Check, ChevronRight, Compass, ListChecks, Loader2, LocateFixed, QrCode, RotateCcw, Save, ScanSearch, Smartphone, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useBack } from '@/lib/back'
import { fieldTamil, useFieldT } from '@/lib/fieldT'
import { cropUrl, deletePole, detect, photoUrl, qrUrl, save, useMyPoles, usePole, type Capture, type Comparison, type Detect, type DetectBox,
  type DistanceKind, type MatchOption, type PoleDetail, type SaveItem, type Shot as PoleShot, type Verdict } from './api'
import { askOrientationPermission, useCaptureSensors, type Reading } from './sensors'
import { pt, ptn } from './strings'

const COLOR = { pole: 'var(--ns-sodium)', lamp_head: 'var(--ns-discrepancy)' } as const
type Shot = { blob: Blob; url: string; reading: Reading; width: number; height: number }
type Recheck = { id: string; photo: PoleShot | null }
type Screen = { k: 'hub' } | { k: 'camera'; recheck?: Recheck } | { k: 'result' } | { k: 'saved'; cap: Capture } | { k: 'list' } | { k: 'pole'; id: string }

const when = (s: string | null | undefined) => (s ? new Date(s).toLocaleString(fieldTamil() ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const day = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString(fieldTamil() ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const pct = (c: number) => `${Math.round(c * 100)}%`
function distText(kind: DistanceKind | null | undefined, d: number | null | undefined, dir?: string | null) {
  if (d == null) return '—'
  const v = d.toFixed(d < 10 ? 1 : 0)
  const s = kind === 'capped' ? pt('over {d} m (too far to measure)', { d: v }) : kind === 'estimated_base_not_visible' ? pt('about {d} m (base not visible)', { d: v }) : pt('{d} m from the camera', { d: v })
  return dir === 'no_direction' ? `${s} · ${pt('no direction (no compass)')}` : s
}
const uncText = (u: number | null | undefined) => (u == null ? pt('no GPS') : pt('within ± {d} m', { d: Math.round(u) }))
const VERDICT: Record<Verdict, { en: string; color: string }> = {
  no_change: { en: 'No change', color: 'var(--ns-discrepancy)' }, minor_change: { en: 'Minor change', color: 'var(--ns-sodium)' },
  changed: { en: 'Changed', color: 'var(--ns-no-record)' }, not_found: { en: 'Not found', color: 'var(--ns-no-record)' },
}
const REASON: Record<string, string> = {
  lamp_not_seen_now: 'lamp not seen now', lamp_seen_now: 'lamp seen now (not before)', pole_looks_different: 'pole looks different',
  pole_looks_slightly_different: 'pole looks slightly different', surroundings_changed: 'surroundings changed', pole_not_found_here: 'pole not found here',
}
const reasons = (r: string[]) => r.map((x) => pt(REASON[x] ?? x)).join(', ')
function VerdictChip({ v, score }: { v: Verdict; score?: number | null }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[13.5px] font-[600]" style={{ boxShadow: `inset 0 0 0 1.5px ${VERDICT[v].color}`, color: VERDICT[v].color }} data-verdict={v}>
      {pt(VERDICT[v].en)}{score != null && <span className="ink2 font-[500]">· {pt('similarity score {s}', { s: score })}</span>}
    </span>
  )
}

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
          <ScanSearch className="size-5" style={{ color: 'var(--ns-sodium)' }} /></span>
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
      <div className="grid gap-3" data-pole-hub>
        <BigButton icon={<Camera className="size-6" />} title={pt('New capture')} sub={pt('Take a photo of poles: each pole found gets its own ID.')} onClick={() => push({ k: 'camera' })} data="new" />
        <BigButton icon={<ListChecks className="size-6" />} title={pt('My poles')} sub={pt('The poles you saved, newest first.')} onClick={() => push({ k: 'list' })} data="mine" />
      </div>
    </Page>
  )
  if (top.k === 'list') return <Page title={pt('My poles')} onBack={back}><MyPoles onOpen={(id) => push({ k: 'pole', id })} /></Page>
  if (top.k === 'pole') return (
    <Page title={pt('Pole capture')} onBack={back}>
      <PolePage id={top.id} onOpen={(id) => push({ k: 'pole', id })} onRecheck={(rc) => push({ k: 'camera', recheck: rc })} onDeleted={pop} />
    </Page>
  )
  if (top.k === 'saved') return (
    <Page title={pt('Pole capture')} onBack={back}
      nav={<><button className="btn btn-line tap flex-1 justify-center" onClick={back}><ArrowLeft className="size-5" /> {pt('Back')}</button>
        <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => replace({ k: 'camera' })}><Camera className="size-5" /> {pt('New capture')}</button></>}>
      <SavedCapture cap={top.cap} onOpen={(id) => push({ k: 'pole', id })} />
    </Page>
  )
  // the result of a new photo: what each box is, ticks, then Save
  return shot ? <ResultPage key={det?.token ?? 'wait'} shot={shot} det={det} busy={busy} err={err} onBack={back}
    onRetake={() => replace({ k: 'camera', recheck: recheck ?? undefined })} onSave={onSave} /> : null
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

function BigButton({ icon, title, sub, onClick, data }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void; data: string }) {
  return (
    <button className="sheet gc-press flex min-h-[92px] w-full items-center gap-3.5 px-4 py-4 text-left" onClick={onClick} data-pole-hub-btn={data}>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}>{icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[19px] font-[640]">{title}</span><span className="t-small ink2 block">{sub}</span></span>
      <ChevronRight className="size-5 shrink-0 ink3" />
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
  return pt('Not sure it is the same pole')
}

function ResultPage({ shot, det, busy, err, onBack, onRetake, onSave }: { shot: Shot; det: Detect | null; busy: boolean; err: string | null
  onBack: () => void; onRetake: () => void; onSave: (items: SaveItem[], notFound: boolean) => void }) {
  const [picks, setPicks] = useState<Record<number, Pick>>(() => (det ? initial(det) : {}))
  const [open, setOpen] = useState<number | null>(null)
  const poles = det?.boxes.filter((b) => b.cls === 'pole') ?? []
  const set = (n: number, p: Partial<Pick>) => setPicks((x) => ({ ...x, [n]: { ...x[n], ...p } }))
  const usedBy = (pid: string, n: number) => poles.find((b) => b.n !== n && picks[b.n]?.on && picks[b.n]?.choice === 'match' && picks[b.n]?.pole_id === pid)
  const ticked = poles.filter((b) => picks[b.n]?.on)
  const undecided = ticked.some((b) => picks[b.n]?.choice == null)
  const items: SaveItem[] = ticked.filter((b) => picks[b.n]?.choice).map((b) => ({ n: b.n, choice: picks[b.n].choice!, pole_id: picks[b.n].choice === 'match' ? picks[b.n].pole_id : undefined }))
  const rc = det?.recheck
  const notFound = !!rc && !rc.found
  const boxLabel = (b: DetectBox) => {
    if (b.cls !== 'pole') return label(b.cls, b.n)
    const p = picks[b.n]
    return p?.choice === 'match' ? p.pole_id! : p?.choice === 'new' ? `${label('pole', b.n)} · ${pt('New pole')}` : `${label('pole', b.n)} · ?`
  }
  const W = det?.width ?? shot.width, H = det?.height ?? shot.height
  return (
    <Page title={rc ? `${pt('Re-check')} · ${rc.pole_id}` : pt('Pole capture')} onBack={onBack}
      nav={<>{!(det && det.poles > 0) && !notFound && <button className="btn btn-line tap flex-1 justify-center" onClick={onBack}><ArrowLeft className="size-5" /> {pt('Back')}</button>}
        <button className={`btn tap flex-1 justify-center ${det && !det.poles && !notFound ? 'btn-solid' : 'btn-line'}`} onClick={onRetake} disabled={busy} data-pole-retake><RotateCcw className="size-5" /> {pt('Retake')}</button>
        {notFound && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => onSave(items, true)} disabled={busy || undecided} data-pole-notfound>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />} {pt('Save as not found')}</button>}
        {!notFound && det && det.poles > 0 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => onSave(items, false)} disabled={busy || !ticked.length || undecided} data-pole-save>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />} {pt('Save')} ({ticked.length})</button>}</>}>
      <BoxPhoto src={shot.url} W={W} H={H} label={pt('Your photo with the poles found')}
        items={(det?.boxes ?? []).map((b) => ({ ...b, color: COLOR[b.cls], text: boxLabel(b), faint: b.cls === 'pole' && !picks[b.n]?.on, dashed: b.cls === 'pole' && !picks[b.n]?.on }))} />
      {busy && !det && <p className="t-body mt-4 flex items-center gap-2" role="status"><Loader2 className="size-5 animate-spin" style={{ color: 'var(--ns-sodium)' }} /> {pt('Finding the poles…')}</p>}
      {err && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      {notFound && <p role="alert" className="sheet t-body mt-4 px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }} data-pole-notfound-msg>
        {pt('Pole not found here: possibly removed or hidden. Please check.')}</p>}
      {det && (det.poles > 0
        ? <>
          <h1 className="t-title mt-4" style={{ fontSize: 24 }} data-pole-count>{ptn(det.poles, '{n} pole found', '{n} poles found')}</h1>
          <p className="t-small ink2 mt-0.5">{pt('Check each pole: a saved pole or a new one. Untick a box that is not a pole.')}</p>
          <ul className="mt-3 space-y-2" aria-label={pt('Poles')}>
            {poles.map((b) => {
              const p = picks[b.n] ?? { on: false, choice: null }, pos = b.position, d = b.decision
              const chosen = d?.options.find((o) => o.pole_id === p.pole_id)
              const choosing = p.on && (p.choice == null || open === b.n)
              return (
                <li key={b.n} className="sheet px-3 py-2.5" style={p.on ? { boxShadow: `inset 0 0 0 1.5px ${COLOR.pole}` } : undefined} data-pole-row={b.n}>
                  <div className="flex items-start gap-3">
                    <button role="checkbox" aria-checked={p.on} aria-label={label('pole', b.n)} onClick={() => set(b.n, { on: !p.on })} data-pole-tick={b.n}
                      className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[6px]" style={p.on ? { background: COLOR.pole, color: 'var(--ns-bg0)' } : { boxShadow: 'inset 0 0 0 2px var(--ns-line-strong)' }}>
                      {p.on && <Check className="size-5" strokeWidth={3} />}</button>
                    <div className="min-w-0 flex-1">
                      <span className="block text-[16.5px] font-[600]">{label('pole', b.n)} · {pct(b.conf)}</span>
                      {pos && <span className="t-small ink2 block">{distText(pos.distance_kind, pos.distance_m, pos.direction_kind)} · {uncText(pos.uncertainty_m)}</span>}
                      {p.on && !choosing && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2" data-pole-decision={p.choice === 'match' ? p.pole_id : 'new'}>
                          <span className="text-[16px] font-[640]" style={{ color: p.choice === 'match' ? 'var(--ns-discrepancy)' : 'var(--ns-sodium)' }}>
                            {p.choice === 'match' ? pt('Same as {id}', { id: p.pole_id! }) : pt('New pole')}</span>
                          {p.choice === 'match' && chosen && <span className="t-small ink2">· {pt('similarity score {s}', { s: chosen.similarity })}</span>}
                          {p.choice === 'match' && d?.kind === 'qr' && d.pole_id === p.pole_id && <span className="t-small inline-flex items-center gap-1 ink2"><QrCode className="size-4" /> {pt('by QR')}</span>}
                          {d && (d.options.length > 0 || p.choice === 'match') && d.kind !== 'qr' && <button className="link t-small" onClick={() => setOpen(b.n)}>{pt('Change')}</button>}
                        </div>)}
                    </div>
                  </div>
                  {choosing && d && (
                    <div className="mt-2.5" data-pole-ask={b.n}>
                      <p className="text-[15.5px] font-[600]">{d.options.length > 1 ? pt('Same as {a} or {b}, or New pole?', { a: d.options[0].pole_id, b: d.options[1].pole_id })
                        : d.options.length === 1 ? pt('Same as {a}, or New pole?', { a: d.options[0].pole_id }) : pt('Choose which pole it is.')}</p>
                      {d.kind === 'ask' && <p className="t-small ink2 mt-0.5">{askWhy(d, d.options.find((o) => o.pole_id === d.suggested) ?? d.options[0])}</p>}
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {d.options.map((o) => {
                          const taken = usedBy(o.pole_id, b.n)
                          const sel = p.choice === 'match' && p.pole_id === o.pole_id
                          return (
                            <button key={o.pole_id} disabled={!!taken} onClick={() => { set(b.n, { choice: 'match', pole_id: o.pole_id }); setOpen(null) }} data-pole-option={o.pole_id}
                              className="flex flex-col items-stretch gap-1 rounded-[var(--ns-r-control)] p-1.5 text-left disabled:opacity-40"
                              style={{ boxShadow: `inset 0 0 0 ${sel ? 2 : 1}px ${sel ? COLOR.pole : 'var(--ns-line-strong)'}` }}>
                              <Img src={cropUrl(o.pole_id)} className="h-[84px] w-full rounded-[6px] object-cover" />
                              <span className="t-data text-[12px] font-[640] leading-tight">{o.pole_id.replace(/^POLE-/, '')}</span>
                              <span className="t-small ink2 leading-tight" style={{ fontSize: 12 }}>{pt('similarity score {s}', { s: o.similarity })}</span>
                              {o.dist_m != null && <span className="t-small ink3 leading-tight" style={{ fontSize: 12 }}>{pt('{d} m away', { d: Math.round(o.dist_m) })}</span>}
                              {taken && <span className="t-small ink3 leading-tight" style={{ fontSize: 12 }}>{pt('Used by {p}', { p: label('pole', taken.n) })}</span>}
                            </button>
                          )
                        })}
                        <button onClick={() => { set(b.n, { choice: 'new', pole_id: undefined }); setOpen(null) }} data-pole-option="new"
                          className="flex min-h-[84px] items-center justify-center rounded-[var(--ns-r-control)] p-2 text-center text-[15px] font-[640]"
                          style={{ boxShadow: `inset 0 0 0 ${p.choice === 'new' ? 2 : 1}px ${p.choice === 'new' ? COLOR.pole : 'var(--ns-line-strong)'}`, color: 'var(--ns-sodium)' }}>{pt('New pole')}</button>
                      </div>
                    </div>)}
                </li>
              )
            })}
          </ul>
          {det.lamp_heads > 0 && <p className="t-body ink2 mt-3">{ptn(det.lamp_heads, '{n} lamp head', '{n} lamp heads')}</p>}
        </>
        : !notFound && <h1 className="t-title mt-4" style={{ fontSize: 22, color: 'var(--ns-no-record)' }} data-pole-none>{pt('No pole found – try again closer')}</h1>)}
      <Readings r={shot.reading} />
      {det && <p className="t-small ink3 mt-3">{pt('Checked in {s} s', { s: (det.seconds + det.match_seconds).toFixed(1) })}</p>}
    </Page>
  )
}

const label = (cls: 'pole' | 'lamp_head', n: number) => pt(cls === 'pole' ? 'Pole {n}' : 'Lamp head {n}', { n })

// ------------------------------------------------------------------------------------------------ a saved capture
function CompareLine({ c }: { c: Comparison }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <VerdictChip v={c.verdict} score={c.score} />
      {c.reasons.length > 0 && <span className="t-small ink2">{reasons(c.reasons)}</span>}
    </span>
  )
}

function SavedCapture({ cap, onOpen }: { cap: Capture; onOpen: (id: string) => void }) {
  const saved = cap.boxes.filter((b) => b.pole_id)
  const nf = cap.capture.not_found
  return (
    <>
      <BoxPhoto src={photoUrl(cap.capture.id)} W={cap.capture.width} H={cap.capture.height} label={pt('Your photo with the poles found')}
        items={cap.boxes.map((b) => ({ ...b, color: COLOR[b.cls], text: b.pole_id ?? (b.cls === 'pole' ? pt('Not saved') : label(b.cls, b.n)), faint: !b.pole_id, dashed: b.cls === 'pole' && !b.pole_id }))} />
      {nf && cap.capture.recheck_pole_id && (
        <div className="sheet mt-4 px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }} data-pole-saved-notfound>
          <span className="t-data block text-[17px] font-[640]">{cap.capture.recheck_pole_id}</span>
          <VerdictChip v="not_found" />
          <p className="t-small ink2 mt-1">{pt('Pole not found here: possibly removed or hidden. Please check.')}</p>
        </div>)}
      {(saved.length > 0 || !nf) && <h1 className="t-title mt-4" style={{ fontSize: 24 }} data-pole-saved>{ptn(saved.length, '{n} pole saved', '{n} poles saved')}</h1>}
      <ul className="mt-3 space-y-2">
        {saved.map((b) => (
          <li key={b.pole_id}>
            <button className="sheet flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => onOpen(b.pole_id!)} aria-label={`${pt('Open the pole')} ${b.pole_id}`} data-pole-saved-row={b.pole_id}>
              <span className="min-w-0 flex-1">
                <span className="t-data block text-[17px] font-[640]">{b.pole_id}</span>
                <span className="t-small ink2 block">{b.decision === 'match' ? pt('Same pole') : pt('New pole')}{b.decided_by === 'qr' ? ` · ${pt('by QR')}` : ''} · {pct(b.conf)} · {distText(b.distance_kind, b.distance_m)}</span>
                {b.comparison && <CompareLine c={b.comparison} />}
              </span>
              <ChevronRight className="size-5 shrink-0 ink3" />
            </button>
          </li>
        ))}
      </ul>
    </>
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
          <button className="sheet flex min-h-[76px] w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(p.id)} data-pole-list-row={p.id}>
            <Img src={cropUrl(p.id)} className="h-[60px] w-[44px] shrink-0 rounded-[6px] object-cover" small />
            <span className="min-w-0 flex-1">
              <span className="t-data block text-[17px] font-[640]">{p.id}</span>
              <span className="t-small ink2 block">{when(p.created_at)} · {pct(p.conf)}</span>
              <span className="t-small ink2 block">{distText(p.distance_kind, p.distance_m, p.direction_kind)} · {uncText(p.uncertainty_m)}</span>
              {p.last_verdict
                ? <span className="mt-1 flex flex-wrap items-center gap-2"><span className="t-small ink2">{pt('Last checked {d}', { d: day(p.last_checked_at) })}</span><VerdictChip v={p.last_verdict} /></span>
                : <span className="t-small ink3 block">{pt('Last checked {d}', { d: day(p.last_checked_at ?? p.created_at) })} · {pt('First photo')}</span>}
            </span>
            <ChevronRight className="size-5 shrink-0 ink3" />
          </button>
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------------------------------------ one pole
function PolePage({ id, onOpen, onRecheck, onDeleted }: { id: string; onOpen: (id: string) => void; onRecheck: (rc: Recheck) => void; onDeleted: () => void }) {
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
  const del = async () => {
    setBusy(true); setErr(null)
    try { await deletePole(p.id); await qc.invalidateQueries({ queryKey: ['pole-capture'] }); onDeleted() }
    catch (e) { setErr(errText(e, 'It didn’t save. Try again.')) } finally { setBusy(false) }
  }
  return (
    <div data-pole-detail>
      <h1 className="t-data text-[30px] font-[700] leading-tight" data-pole-id>{p.id}</h1>
      <p className="t-small ink2 mt-1">{pt('Saved')} {when(p.created_at)} · {pt('Confidence')} {pct(p.conf)} · {ptn(p.observations, '{n} photos', '{n} photos')}</p>
      {p.last_verdict && <div className="mt-2"><VerdictChip v={p.last_verdict} score={p.last_score} /></div>}
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <button className="btn btn-solid tap justify-center" onClick={() => onRecheck({ id: p.id, photo: d.last_photo })} data-pole-recheck><Camera className="size-5" /> {pt('Re-check this pole')}</button>
        <button className="btn btn-line tap justify-center" onClick={() => setQrOpen(true)} data-pole-qr-show><QrCode className="size-5" /> {pt('Show QR')}</button>
      </div>

      {d.latest && (
        <section className="mt-6" data-pole-compare>
          <h2 className="t-micro">{pt('Compared with the photo of {d}', { d: day(d.latest.prev_at) })}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2"><VerdictChip v={d.latest.verdict} score={d.latest.score} />
            {d.latest.reasons.length > 0 && <span className="t-small ink2">{reasons(d.latest.reasons)}</span>}</div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(['prev', 'new'] as const).map((k) => {
              const s = d.latest![k]
              return (
                <figure key={k}>
                  <figcaption className="t-micro mb-1">{pt(k === 'prev' ? 'Then' : 'Now')}</figcaption>
                  {s ? <BoxPhoto src={photoUrl(s.capture_id)} W={s.width} H={s.height} label={pt(k === 'prev' ? 'Then' : 'Now')}
                    items={[{ cls: 'pole', n: 0, ...s.box, color: COLOR.pole, text: '', strong: true }]} />
                    : <NoPhoto text={pt('Pole not found here: possibly removed or hidden. Please check.')} />}
                </figure>
              )
            })}
          </div>
        </section>)}

      <h2 className="t-micro mt-6">{pt('First photo')}</h2>
      <div className="mt-2">
        <BoxPhoto src={photoUrl(d.capture.id)} W={d.capture.width} H={d.capture.height} label={p.id}
          items={d.boxes.map((b) => ({ ...b, color: COLOR[b.cls], text: b.pole_id ?? (b.cls === 'pole' ? pt('Not saved') : label(b.cls, b.n)),
            faint: b.pole_id !== p.id, dashed: b.cls === 'pole' && !b.pole_id, strong: b.pole_id === p.id }))} />
      </div>
      <dl className="sheet mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 px-4 py-3.5 text-[16px]">
        <dt className="ink2">{pt('Position')}</dt><dd className="t-data">{p.lat != null && p.lon != null ? `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}` : pt('no GPS')}</dd>
        <dt className="ink2">{pt('Uncertainty')}</dt><dd>{uncText(p.uncertainty_m)}</dd>
        <dt className="ink2">{pt('Distance from camera')}</dt><dd>{distText(p.distance_kind, p.distance_m)}</dd>
        <dt className="ink2">{pt('Direction')}</dt><dd className="t-data">{p.bearing_deg != null ? pt('{d}° from north', { d: p.bearing_deg.toFixed(0) }) : pt('no direction (no compass)')}</dd>
      </dl>

      <h2 className="t-micro mt-6">{pt('History')}</h2>
      <ul className="mt-2 space-y-1.5" data-pole-history>
        {d.history.map((h) => (
          <li key={h.capture_id} className="sheet flex flex-wrap items-center gap-2 px-3.5 py-2.5">
            <span className="t-small min-w-[110px]">{when(h.at)}</span>
            {h.first ? <span className="t-small ink2">{pt('First photo')}</span> : h.verdict ? <VerdictChip v={h.verdict} score={h.score} /> : <span className="t-small ink2">{pt('Same pole')}</span>}
            {h.kind === 'recheck' && <span className="t-small ink3">· {pt('Re-check')}</span>}
            {h.decided_by === 'qr' && <span className="t-small ink3">· {pt('by QR')}</span>}
          </li>
        ))}
      </ul>

      <h2 className="t-micro mt-6">{pt('Map: the camera, the line to the pole, and the area it is likely in')}</h2>
      {p.lat != null && p.lon != null ? <MiniMap d={d} onOpen={onOpen} /> : <p className="t-body ink2 mt-2">{pt('No position: the phone had no GPS for this photo.')}</p>}
      {d.nearby.length > 0 && (
        <>
          <h2 className="t-micro mt-6">{pt('Other saved poles nearby')}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {d.nearby.map((n) => <li key={n.id}><button className="btn btn-line t-data h-10" onClick={() => onOpen(n.id)}>{n.id}</button></li>)}
          </ul>
        </>)}

      {p.mine && (
        <section className="mt-8">
          {!ask ? <button className="btn btn-line tap w-full justify-center" style={{ color: 'var(--ns-no-record)' }} onClick={() => setAsk(true)} data-pole-delete><Trash2 className="size-5" /> {pt('Delete pole')}</button>
            : <div className="sheet px-4 py-3.5" role="alertdialog" aria-label={pt('Delete pole')} style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }}>
              <p className="t-body">{pt('Delete {id}? It is hidden from your lists and from matching; the record is kept.', { id: p.id })}</p>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-line tap flex-1 justify-center" onClick={() => setAsk(false)} disabled={busy}>{pt('Cancel')}</button>
                <button className="btn tap flex-1 justify-center" style={{ background: 'var(--ns-no-record)', color: 'var(--ns-bg0)' }} onClick={del} disabled={busy} data-pole-delete-confirm>
                  {busy ? <Loader2 className="size-5 animate-spin" /> : <Trash2 className="size-5" />} {pt('Delete')}</button>
              </div>
              {err && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
            </div>}
        </section>)}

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
    <svg viewBox={`0 0 ${W} ${Hh}`} className="sheet mt-2 block w-full" role="img" aria-label={pt('Map: the camera, the line to the pole, and the area it is likely in')} data-pole-map>
      {near.map((n) => (
        <g key={n.id} className="cursor-pointer" onClick={() => onOpen(n.id)}>
          <circle cx={X(n.xy[0])} cy={Y(n.xy[1])} r={4} style={{ fill: 'var(--ns-ink3)' }} />
          <text x={X(n.xy[0]) + 6} y={Y(n.xy[1]) - 6} fontSize={10.5} style={{ fill: 'var(--ns-ink2)' }}>{n.id.replace(/^POLE-/, '')}</text>
        </g>))}
      <circle cx={X(0)} cy={Y(0)} r={Math.max(3, unc * s)} style={{ fill: 'color-mix(in srgb, var(--ns-sodium) 18%, transparent)', stroke: 'var(--ns-sodium)' }} strokeDasharray="4 3" />
      {camXY && <line x1={X(camXY[0])} y1={Y(camXY[1])} x2={X(0)} y2={Y(0)} style={{ stroke: 'var(--ns-ink2)' }} strokeWidth={1.8} strokeDasharray="5 4" />}
      {camXY && <g><circle cx={X(camXY[0])} cy={Y(camXY[1])} r={6} style={{ fill: 'var(--ns-discrepancy)', stroke: 'var(--ns-bg0)' }} strokeWidth={2} />
        <text x={X(camXY[0]) + 8} y={Y(camXY[1]) + 14} fontSize={11.5} style={{ fill: 'var(--ns-ink)' }}>{pt('Camera')}</text></g>}
      <circle cx={X(0)} cy={Y(0)} r={6} style={{ fill: 'var(--ns-sodium)', stroke: 'var(--ns-bg0)' }} strokeWidth={2} />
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

interface Item { cls: 'pole' | 'lamp_head'; n: number; x1: number; y1: number; x2: number; y2: number; color: string; text: string; faint?: boolean; dashed?: boolean; strong?: boolean }
/** the photo with its boxes, in the photo's own pixels (the SVG has the photo's size as its viewBox) */
function BoxPhoto({ src, W, H, items, label: aria }: { src: string; W: number; H: number; items: Item[]; label: string }) {
  const [bad, setBad] = useState(false)
  useEffect(() => setBad(false), [src])
  const fs = Math.max(14, Math.round(W / 34)), sw = Math.max(3, Math.round(W / 300))
  return (
    <figure className="relative w-full overflow-hidden rounded-[var(--ns-r-sheet)]" style={{ aspectRatio: `${W} / ${H}`, background: 'var(--ns-bg1)' }} aria-label={aria}>
      {bad ? <div className="absolute inset-0"><NoPhoto /></div> : <img src={src} alt="" className="absolute inset-0 size-full" onError={() => setBad(true)} />}
      {!bad && (
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden data-pole-boxes>
          {[...items].sort((a, b) => Number(!!a.strong) - Number(!!b.strong)).map((b) => {
            const ty = b.y1 - fs * 0.35 < fs ? b.y1 + fs * 1.05 : b.y1 - fs * 0.35
            return (
              <g key={`${b.cls}${b.n}`} opacity={b.faint ? 0.45 : 1}>
                <rect x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} fill={b.strong ? 'color-mix(in srgb, var(--ns-sodium) 14%, transparent)' : 'none'}
                  style={{ stroke: b.color }} strokeWidth={b.strong ? sw * 1.8 : sw} strokeDasharray={b.dashed ? `${sw * 3} ${sw * 2}` : undefined} />
                {b.text && <text x={b.x1 + sw} y={ty} fontSize={b.strong ? fs * 1.15 : fs} fontWeight={700} style={{ fill: b.color, paintOrder: 'stroke', stroke: 'rgb(0 0 0 / 0.85)', strokeWidth: fs / 5 }}>{b.text}</text>}
              </g>
            )
          })}
        </svg>)}
    </figure>
  )
}

function Readings({ r }: { r: Reading }) {
  const na = <span className="ink3">{pt('not available')}</span>
  const tilt = r.pitch_deg == null ? na : Math.abs(r.pitch_deg) < 0.5 ? pt('level') : pt(r.pitch_deg > 0 ? '{d}° up' : '{d}° down', { d: Math.abs(r.pitch_deg).toFixed(0) })
  return (
    <dl className="sheet mt-5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2.5 px-4 py-3.5 text-[16px]" data-pole-readings>
      <dt className="flex items-center gap-2 ink2"><LocateFixed className="size-4" /> {pt('GPS')}</dt>
      <dd className="t-data">{r.lat == null || r.lon == null ? na : <>{r.lat.toFixed(6)}, {r.lon.toFixed(6)}{r.accuracy_m != null && <span className="ink2"> ± {Math.round(r.accuracy_m)} m</span>}</>}</dd>
      <dt className="flex items-center gap-2 ink2"><Compass className="size-4" /> {pt('Compass')}</dt>
      <dd className="t-data">{r.heading_deg == null ? na : pt('{d}° from north', { d: r.heading_deg.toFixed(0) })}</dd>
      <dt className="flex items-center gap-2 ink2"><Smartphone className="size-4" /> {pt('Tilt')}</dt>
      <dd className="t-data">{tilt}</dd>
    </dl>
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
        {overlay && overlayOk && <img src={photoUrl(overlay.capture_id)} alt="" onError={() => setOverlayOk(false)} data-pole-overlay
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
