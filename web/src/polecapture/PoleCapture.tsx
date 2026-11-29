/** Pole capture, Part 1 (its own module): the field app's "Pole capture" tile → the live camera (no gallery) → the
 *  photo with the poles and lamp heads the detector found (POST /pole-capture/detect, nothing saved yet), with the
 *  phone's GPS, compass and tilt at the moment of capture. The phone's Back goes one screen back (lib/back.ts). */
import { ArrowLeft, Camera, Compass, Loader2, LocateFixed, RotateCcw, ScanSearch, Smartphone, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { useBack } from '@/lib/back'
import { useFieldT } from '@/lib/fieldT'
import { askOrientationPermission, useCaptureSensors, type Reading } from './sensors'
import { pt, ptn } from './strings'

interface Box { cls: 'pole' | 'lamp_head'; conf: number; x1: number; y1: number; x2: number; y2: number; n: number }
interface Result { model: string; width: number; height: number; poles: number; lamp_heads: number; boxes: Box[]; seconds: number; meta: Reading & { width: number | null; height: number | null } }
type Shot = { blob: Blob; url: string; reading: Reading; width: number; height: number }

const COLOR = { pole: 'var(--ns-sodium)', lamp_head: 'var(--ns-discrepancy)' } as const

/** the home-screen tile (field staff only) and the screens it opens */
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
      {open && <PoleCaptureFlow onClose={() => setOpen(false)} />}
    </section>
  )
}

function PoleCaptureFlow({ onClose }: { onClose: () => void }) {
  useFieldT()                                                     // follow the EN / தமிழ் switch
  const [shot, setShot] = useState<Shot | null>(null)
  const [res, setRes] = useState<Result | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const read = useCaptureSensors(!shot)
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url) }, [shot])
  const retake = () => { setShot(null); setRes(null); setErr(null) }
  // Back: from the result → home (as the Back button); from the camera → home
  useBack(true, onClose, { level: 30, always: true })

  const send = async (s: Shot) => {
    setBusy(true); setErr(null)
    const fd = new FormData()
    fd.append('photo', s.blob, 'pole.jpg')
    fd.append('meta', JSON.stringify({ ...s.reading, width: s.width, height: s.height }))
    try { setRes(await api<Result>('/pole-capture/detect', { method: 'POST', body: fd })) }
    catch (e) { setErr(e instanceof ApiError && e.status && e.status !== 503 ? e.message : e instanceof ApiError && e.status === 503 ? pt('Pole capture is not working on the server right now.') : pt('The photo couldn’t be checked. Try again.')) }
    finally { setBusy(false) }
  }

  if (!shot) return <CaptureCamera read={read} onClose={onClose} onShot={(s) => { setShot(s); void send(s) }} />
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" style={{ background: 'var(--ns-bg0)' }} role="dialog" aria-modal="true" aria-label={pt('Pole capture')} data-pole-result>
      <header className="sticky top-0 z-10 flex h-[60px] items-center gap-1 px-2.5" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <button className="btn tap-md -ml-1" onClick={onClose}><ArrowLeft className="size-5" /> {pt('Back')}</button>
        <span className="ml-1 min-w-0 truncate text-[18px] font-[640]">{pt('Pole capture')}</span>
      </header>
      <main className="mx-auto w-full max-w-[680px] px-4 pb-36 pt-4">
        <Photo shot={shot} res={res} />
        {busy && <p className="t-body mt-4 flex items-center gap-2" role="status"><Loader2 className="size-5 animate-spin" style={{ color: 'var(--ns-sodium)' }} /> {pt('Finding the poles…')}</p>}
        {err && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
        {res && (
          <>
            {res.poles > 0
              ? <h1 className="t-title mt-4" style={{ fontSize: 24 }} data-pole-count>{ptn(res.poles, '{n} pole found', '{n} poles found')}</h1>
              : <h1 className="t-title mt-4" style={{ fontSize: 22, color: 'var(--ns-no-record)' }} data-pole-none>{pt('No pole found – try again closer')}</h1>}
            {res.lamp_heads > 0 && <p className="t-body ink2 mt-1">{ptn(res.lamp_heads, '{n} lamp head', '{n} lamp heads')}</p>}
            {res.boxes.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label={pt('Poles')}>
                {res.boxes.map((b) => (
                  <li key={`${b.cls}${b.n}`} className="t-small inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-[580]" style={{ boxShadow: `inset 0 0 0 1.5px ${COLOR[b.cls]}` }}>
                    <span className="size-2.5 rounded-full" style={{ background: COLOR[b.cls] }} aria-hidden />{label(b)} · {Math.round(b.conf * 100)}%</li>
                ))}
              </ul>)}
          </>
        )}
        <Readings r={shot.reading} />
        {res && <p className="t-small ink3 mt-3">{pt('Checked in {s} s', { s: res.seconds.toFixed(1) })}</p>}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-10 px-4 pt-3" style={{ background: 'var(--ns-bg1)', borderTop: '1px solid var(--ns-line)', paddingBottom: 'calc(14px + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto flex max-w-[680px] gap-3">
          <button className="btn btn-line tap flex-1 justify-center" onClick={onClose}><ArrowLeft className="size-5" /> {pt('Back')}</button>
          <button className={`btn tap flex-[2] justify-center ${res && !res.poles ? 'btn-solid' : 'btn-line'}`} onClick={retake} disabled={busy} data-pole-retake><RotateCcw className="size-5" /> {pt('Retake')}</button>
        </div>
      </nav>
    </div>
  )
}

const label = (b: Box) => pt(b.cls === 'pole' ? 'Pole {n}' : 'Lamp head {n}', { n: b.n })

/** the photo with its boxes, in the photo's own pixels (the SVG has the photo's size as its viewBox) */
function Photo({ shot, res }: { shot: Shot; res: Result | null }) {
  const W = res?.width ?? shot.width, H = res?.height ?? shot.height
  const fs = Math.max(14, Math.round(W / 34)), sw = Math.max(3, Math.round(W / 300))
  return (
    <figure className="relative w-full overflow-hidden rounded-[var(--ns-r-sheet)]" style={{ aspectRatio: `${W} / ${H}`, background: 'var(--ns-bg1)' }} aria-label={pt('Your photo with the poles found')}>
      <img src={shot.url} alt="" className="absolute inset-0 size-full" />
      {res && (
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden data-pole-boxes>
          {res.boxes.map((b) => {
            const ty = b.y1 - fs * 0.35 < fs ? b.y1 + fs * 1.05 : b.y1 - fs * 0.35
            return (
              <g key={`${b.cls}${b.n}`}>
                <rect x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} fill="none" style={{ stroke: COLOR[b.cls] }} strokeWidth={sw} />
                <text x={b.x1 + sw} y={ty} fontSize={fs} fontWeight={700} style={{ fill: COLOR[b.cls], paintOrder: 'stroke', stroke: 'rgb(0 0 0 / 0.85)', strokeWidth: fs / 5 }}>
                  {label(b)} · {Math.round(b.conf * 100)}%</text>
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

/** the live camera inside the app (no gallery): a full-screen viewfinder and one big shutter; the readings are taken
 *  at the shutter, the frame at the camera's own resolution */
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
      const c = document.createElement('canvas')
      c.width = v.videoWidth; c.height = v.videoHeight
      c.getContext('2d')!.drawImage(v, 0, 0)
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
