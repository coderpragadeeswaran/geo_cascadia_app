/** Pole capture (its own module). The field app's "Pole capture" tile opens a small page: New capture / My poles.
 *  New capture: the live camera (no gallery) → the photo turned upright (how the phone was held) → the boxes the detector
 *  found, each pole with its estimated position and a tick → Save → the capture with each box's new pole ID.
 *  My poles: newest first → a pole: its ID, the photo with its box, a small plan (camera, the line to the pole, its
 *  likely area, other saved poles nearby). The phone's Back goes one screen back (lib/back.ts). */
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Camera, Check, ChevronRight, Compass, ListChecks, Loader2, LocateFixed, RotateCcw, Save, ScanSearch, Smartphone, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useBack } from '@/lib/back'
import { fieldTamil, useFieldT } from '@/lib/fieldT'
import { cropUrl, detect, photoUrl, save, useMyPoles, usePole, type Capture, type Detect, type DistanceKind, type PoleDetail } from './api'
import { askOrientationPermission, useCaptureSensors, type Reading } from './sensors'
import { pt, ptn } from './strings'

const COLOR = { pole: 'var(--ns-sodium)', lamp_head: 'var(--ns-discrepancy)' } as const
type Shot = { blob: Blob; url: string; reading: Reading; width: number; height: number }
type Screen = { k: 'hub' } | { k: 'camera' } | { k: 'result' } | { k: 'saved'; cap: Capture } | { k: 'list' } | { k: 'pole'; id: string }

const when = (s: string | null | undefined) => (s ? new Date(s).toLocaleString(fieldTamil() ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const pct = (c: number) => `${Math.round(c * 100)}%`
function distText(kind: DistanceKind | null | undefined, d: number | null | undefined, dir?: string | null) {
  if (d == null) return '—'
  const v = d.toFixed(d < 10 ? 1 : 0)
  const s = kind === 'capped' ? pt('over {d} m (too far to measure)', { d: v }) : kind === 'estimated_base_not_visible' ? pt('about {d} m (base not visible)', { d: v }) : pt('{d} m from the camera', { d: v })
  return dir === 'no_direction' ? `${s} · ${pt('no direction (no compass)')}` : s
}
const uncText = (u: number | null | undefined) => (u == null ? pt('no GPS') : pt('within ± {d} m', { d: Math.round(u) }))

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
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url) }, [shot])

  const onShot = async (s: Shot) => {
    setShot(s); setDet(null); setErr(null); setBusy(true); replace({ k: 'result' })
    try { setDet(await detect(s.blob, { ...s.reading, width: s.width, height: s.height })) }
    catch (e) { setErr(errText(e, 'The photo couldn’t be checked. Try again.')) } finally { setBusy(false) }
  }
  const onSave = async (keep: number[]) => {
    if (!det) return
    setBusy(true); setErr(null)
    try {
      const cap = await save(det.token, keep)
      await qc.invalidateQueries({ queryKey: ['pole-capture'] })
      replace({ k: 'saved', cap })
    } catch (e) { setErr(errText(e, 'It didn’t save. Try again.')) } finally { setBusy(false) }
  }

  if (top.k === 'camera') return <CaptureCamera read={read} onClose={back} onShot={(s) => void onShot(s)} />
  if (top.k === 'hub') return (
    <Page title={pt('Pole capture')} onBack={back}>
      <div className="grid gap-3" data-pole-hub>
        <BigButton icon={<Camera className="size-6" />} title={pt('New capture')} sub={pt('Take a photo of poles: each pole found gets its own ID.')} onClick={() => push({ k: 'camera' })} data="new" />
        <BigButton icon={<ListChecks className="size-6" />} title={pt('My poles')} sub={pt('The poles you saved, newest first.')} onClick={() => push({ k: 'list' })} data="mine" />
      </div>
    </Page>
  )
  if (top.k === 'list') return <Page title={pt('My poles')} onBack={back}><MyPoles onOpen={(id) => push({ k: 'pole', id })} /></Page>
  if (top.k === 'pole') return <Page title={pt('Pole capture')} onBack={back}><PolePage id={top.id} onOpen={(id) => push({ k: 'pole', id })} /></Page>
  if (top.k === 'saved') return (
    <Page title={pt('Pole capture')} onBack={back}
      nav={<><button className="btn btn-line tap flex-1 justify-center" onClick={back}><ArrowLeft className="size-5" /> {pt('Back')}</button>
        <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => replace({ k: 'camera' })}><Camera className="size-5" /> {pt('New capture')}</button></>}>
      <SavedCapture cap={top.cap} onOpen={(id) => push({ k: 'pole', id })} />
    </Page>
  )
  // the result of a new photo: boxes with ticks, then Save
  return shot ? <ResultPage shot={shot} det={det} busy={busy} err={err} onBack={back} onRetake={() => replace({ k: 'camera' })} onSave={onSave} /> : null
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
function ResultPage({ shot, det, busy, err, onBack, onRetake, onSave }: { shot: Shot; det: Detect | null; busy: boolean; err: string | null
  onBack: () => void; onRetake: () => void; onSave: (keep: number[]) => void }) {
  const [off, setOff] = useState<Set<number>>(new Set())
  const poles = det?.boxes.filter((b) => b.cls === 'pole') ?? []
  const keep = poles.filter((b) => !off.has(b.n)).map((b) => b.n)
  const toggle = (n: number) => setOff((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x })
  const W = det?.width ?? shot.width, H = det?.height ?? shot.height
  return (
    <Page title={pt('Pole capture')} onBack={onBack}
      nav={<>{!(det && det.poles > 0) && <button className="btn btn-line tap flex-1 justify-center" onClick={onBack}><ArrowLeft className="size-5" /> {pt('Back')}</button>}
        <button className={`btn tap flex-1 justify-center ${det && !det.poles ? 'btn-solid' : 'btn-line'}`} onClick={onRetake} disabled={busy} data-pole-retake><RotateCcw className="size-5" /> {pt('Retake')}</button>
        {det && det.poles > 0 && <button className="btn btn-solid tap flex-[2] justify-center" onClick={() => onSave(keep)} disabled={busy || !keep.length} data-pole-save>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />} {pt('Save')} ({keep.length})</button>}</>}>
      <BoxPhoto src={shot.url} W={W} H={H} label={pt('Your photo with the poles found')}
        items={(det?.boxes ?? []).map((b) => ({ ...b, color: COLOR[b.cls], text: `${label(b.cls, b.n)} · ${pct(b.conf)}`, faint: b.cls === 'pole' && off.has(b.n), dashed: b.cls === 'pole' && off.has(b.n) }))} />
      {busy && !det && <p className="t-body mt-4 flex items-center gap-2" role="status"><Loader2 className="size-5 animate-spin" style={{ color: 'var(--ns-sodium)' }} /> {pt('Finding the poles…')}</p>}
      {err && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      {det && (det.poles > 0
        ? <>
          <h1 className="t-title mt-4" style={{ fontSize: 24 }} data-pole-count>{ptn(det.poles, '{n} pole found', '{n} poles found')}</h1>
          <p className="t-small ink2 mt-0.5">{pt('Untick a box that is not a pole, then Save.')}</p>
          <ul className="mt-3 space-y-2" aria-label={pt('Poles')}>
            {poles.map((b) => {
              const on = !off.has(b.n), pos = b.position
              return (
                <li key={b.n}>
                  <button role="checkbox" aria-checked={on} onClick={() => toggle(b.n)} data-pole-tick={b.n}
                    className="sheet flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left" style={on ? { boxShadow: `inset 0 0 0 1.5px ${COLOR.pole}` } : undefined}>
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-[6px]" style={on ? { background: COLOR.pole, color: 'var(--ns-bg0)' } : { boxShadow: 'inset 0 0 0 2px var(--ns-line-strong)' }}>
                      {on && <Check className="size-5" strokeWidth={3} />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-[600]">{label('pole', b.n)} · {pct(b.conf)}</span>
                      {pos && <span className="t-small ink2 block">{distText(pos.distance_kind, pos.distance_m, pos.direction_kind)} · {uncText(pos.uncertainty_m)}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {det.lamp_heads > 0 && <p className="t-body ink2 mt-3">{ptn(det.lamp_heads, '{n} lamp head', '{n} lamp heads')}</p>}
        </>
        : <h1 className="t-title mt-4" style={{ fontSize: 22, color: 'var(--ns-no-record)' }} data-pole-none>{pt('No pole found – try again closer')}</h1>)}
      <Readings r={shot.reading} />
      {det && <p className="t-small ink3 mt-3">{pt('Checked in {s} s', { s: det.seconds.toFixed(1) })}</p>}
    </Page>
  )
}

const label = (cls: 'pole' | 'lamp_head', n: number) => pt(cls === 'pole' ? 'Pole {n}' : 'Lamp head {n}', { n })

// ------------------------------------------------------------------------------------------------ a saved capture
function SavedCapture({ cap, onOpen }: { cap: Capture; onOpen: (id: string) => void }) {
  const saved = cap.boxes.filter((b) => b.pole_id)
  return (
    <>
      <BoxPhoto src={photoUrl(cap.capture.id)} W={cap.capture.width} H={cap.capture.height} label={pt('Your photo with the poles found')}
        items={cap.boxes.map((b) => ({ ...b, color: COLOR[b.cls], text: b.pole_id ?? (b.cls === 'pole' ? pt('Not saved') : label(b.cls, b.n)), faint: !b.pole_id, dashed: b.cls === 'pole' && !b.pole_id }))} />
      <h1 className="t-title mt-4" style={{ fontSize: 24 }} data-pole-saved>{ptn(saved.length, '{n} pole saved', '{n} poles saved')}</h1>
      <ul className="mt-3 space-y-2">
        {saved.map((b) => (
          <li key={b.pole_id}>
            <button className="sheet flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => onOpen(b.pole_id!)} aria-label={`${pt('Open the pole')} ${b.pole_id}`}>
              <span className="min-w-0 flex-1">
                <span className="t-data block text-[17px] font-[640]">{b.pole_id}</span>
                <span className="t-small ink2 block">{pct(b.conf)} · {distText(b.distance_kind, b.distance_m, b.direction_kind)} · {uncText(b.uncertainty_m)}</span>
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
          <button className="sheet flex min-h-[76px] w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => onOpen(p.id)}>
            <img src={cropUrl(p.id)} alt="" className="h-[60px] w-[44px] shrink-0 rounded-[6px] object-cover" style={{ background: 'var(--ns-bg1)' }} loading="lazy" />
            <span className="min-w-0 flex-1">
              <span className="t-data block text-[17px] font-[640]">{p.id}</span>
              <span className="t-small ink2 block">{when(p.created_at)} · {pct(p.conf)}</span>
              <span className="t-small ink2 block">{distText(p.distance_kind, p.distance_m, p.direction_kind)} · {uncText(p.uncertainty_m)}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 ink3" />
          </button>
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------------------------------------ one pole
function PolePage({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const q = usePole(id)
  if (q.isPending) return <p className="t-body ink2"><Loader2 className="mr-2 inline size-5 animate-spin" />{pt('Loading…')}</p>
  if (q.isError) return <p className="t-body">{q.error instanceof ApiError ? q.error.message : pt('Couldn’t load this. Try again.')}</p>
  const d = q.data, p = d.pole
  return (
    <div data-pole-detail>
      <h1 className="t-data text-[30px] font-[700] leading-tight" data-pole-id>{p.id}</h1>
      <p className="t-small ink2 mt-1">{pt('Saved')} {when(p.created_at)} · {pt('Confidence')} {pct(p.conf)}</p>
      <div className="mt-3">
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
      <h2 className="t-micro mt-6">{pt('Map: the camera, the line to the pole, and the area it is likely in')}</h2>
      {p.lat != null && p.lon != null ? <MiniMap d={d} onOpen={onOpen} /> : <p className="t-body ink2 mt-2">{pt('No position: the phone had no GPS for this photo.')}</p>}
      {d.nearby.length > 0 && (
        <>
          <h2 className="t-micro mt-6">{pt('Other saved poles nearby')}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {d.nearby.map((n) => <li key={n.id}><button className="btn btn-line t-data h-10" onClick={() => onOpen(n.id)}>{n.id}</button></li>)}
          </ul>
        </>)}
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
interface Item { cls: 'pole' | 'lamp_head'; n: number; x1: number; y1: number; x2: number; y2: number; color: string; text: string; faint?: boolean; dashed?: boolean; strong?: boolean }
/** the photo with its boxes, in the photo's own pixels (the SVG has the photo's size as its viewBox) */
function BoxPhoto({ src, W, H, items, label: aria }: { src: string; W: number; H: number; items: Item[]; label: string }) {
  const fs = Math.max(14, Math.round(W / 34)), sw = Math.max(3, Math.round(W / 300))
  return (
    <figure className="relative w-full overflow-hidden rounded-[var(--ns-r-sheet)]" style={{ aspectRatio: `${W} / ${H}`, background: 'var(--ns-bg1)' }} aria-label={aria}>
      <img src={src} alt="" className="absolute inset-0 size-full" />
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden data-pole-boxes>
        {[...items].sort((a, b) => Number(!!a.strong) - Number(!!b.strong)).map((b) => {
          const ty = b.y1 - fs * 0.35 < fs ? b.y1 + fs * 1.05 : b.y1 - fs * 0.35
          const o = b.faint ? 0.45 : 1
          return (
            <g key={`${b.cls}${b.n}`} opacity={o}>
              <rect x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} fill={b.strong ? 'color-mix(in srgb, var(--ns-sodium) 14%, transparent)' : 'none'}
                style={{ stroke: b.color }} strokeWidth={b.strong ? sw * 1.8 : sw} strokeDasharray={b.dashed ? `${sw * 3} ${sw * 2}` : undefined} />
              <text x={b.x1 + sw} y={ty} fontSize={b.strong ? fs * 1.15 : fs} fontWeight={700} style={{ fill: b.color, paintOrder: 'stroke', stroke: 'rgb(0 0 0 / 0.85)', strokeWidth: fs / 5 }}>{b.text}</text>
            </g>
          )
        })}
      </svg>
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
 *  readings, then the frame at the camera's own resolution, turned upright by how the phone was held. */
function CaptureCamera({ read, onShot, onClose }: { read: () => Reading; onShot: (s: Shot) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(0)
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
      <video ref={video} playsInline muted onLoadedMetadata={() => setReady(true)} className="min-h-0 flex-1 object-cover" aria-label={pt('Camera view')} />
      <p className="pointer-events-none absolute inset-x-0 top-0 px-5 pt-5 text-center text-[16px] font-[600] text-white" style={{ textShadow: '0 1px 4px rgb(0 0 0 / 0.8)' }}>
        {pt('Point the camera at the pole and take the photo.')}</p>
      {!ready && !err && <div className="absolute inset-0 flex items-center justify-center text-white/80"><Loader2 className="size-10 animate-spin" /></div>}
      {err && (
        <div className="absolute inset-x-6 top-1/3 rounded-[var(--ns-r-sheet)] bg-white/95 p-5 text-center text-[17px] text-black" role="alert">
          <p>{err}</p>
          <button className="btn btn-solid tap mt-4 w-full justify-center" onClick={() => setTries((t) => t + 1)}><RotateCcw className="size-5" /> {pt('Try again')}</button>
        </div>
      )}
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
