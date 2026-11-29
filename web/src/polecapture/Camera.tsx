/** Pole capture: the live camera (no gallery), a full-screen viewfinder and one big shutter.
 *  - While it is open the browser's page zoom is blocked (viewport maximum-scale 1, pinch / double-tap / iOS gestures
 *    prevented, touch-action none), so the shutter and the controls always stay on screen; restored on leaving.
 *  - Camera zoom instead: pinch on the view, or 1× / 2× / 3×. The camera's own zoom (MediaStreamTrack "zoom") when the
 *    phone offers it; otherwise digital zoom: the view shows the centre crop and the photo is that same centre crop.
 *  - At the shutter: the readings, then the frame (or its centre crop), turned upright by how the phone was held; the
 *    zoom factor goes with the photo (the server divides the field of view by it for the pole positions).
 *  A re-check shows the pole's last photo faded over the view (adjustable), to line up the same view. */
import { Camera as CameraIcon, Loader2, RotateCcw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { photoUrl, type Shot as PoleShot } from './api'
import type { Reading } from './sensors'
import { pt } from './strings'

export type Shot = { blob: Blob; url: string; reading: Reading; width: number; height: number; zoom: number; zoom_kind: ZoomKind }
type ZoomKind = 'camera' | 'digital'
const STEPS = [1, 2, 3]
const DIGITAL_MAX = 3

/** no page zoom while the camera is open (restored on unmount) */
function useNoPageZoom() {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    const before = meta?.getAttribute('content') ?? null
    meta?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover')
    const multi = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault() }
    let last = 0
    const dbl = (e: TouchEvent) => { const t = Date.now(); if (t - last < 300) e.preventDefault(); last = t }
    const stop = (e: Event) => e.preventDefault()
    document.addEventListener('touchmove', multi, { passive: false })
    document.addEventListener('touchstart', multi, { passive: false })
    document.addEventListener('touchend', dbl, { passive: false })
    document.addEventListener('gesturestart', stop as EventListener, { passive: false } as AddEventListenerOptions)
    document.addEventListener('gesturechange', stop as EventListener, { passive: false } as AddEventListenerOptions)
    document.addEventListener('dblclick', stop)
    const bodyTouch = document.body.style.touchAction
    document.body.style.touchAction = 'none'
    return () => {
      if (meta) { if (before == null) meta.removeAttribute('content'); else meta.setAttribute('content', before) }
      document.removeEventListener('touchmove', multi)
      document.removeEventListener('touchstart', multi)
      document.removeEventListener('touchend', dbl)
      document.removeEventListener('gesturestart', stop as EventListener)
      document.removeEventListener('gesturechange', stop as EventListener)
      document.removeEventListener('dblclick', stop)
      document.body.style.touchAction = bodyTouch
    }
  }, [])
}

type ZoomCaps = { min: number; max: number; step: number }

export function CaptureCamera({ read, onShot, onClose, overlay }: { read: () => Reading; onShot: (s: Shot) => void; onClose: () => void; overlay: PoleShot | null }) {
  useNoPageZoom()
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const [caps, setCaps] = useState<ZoomCaps | null>(null)          // the camera's own zoom, when the phone offers it
  const [zoom, setZoomState] = useState(1)                          // the factor shown (1 = widest)
  const [err, setErr] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(0)
  const [fade, setFade] = useState(0.4)
  const [overlayOk, setOverlayOk] = useState(true)
  const kind: ZoomKind = caps ? 'camera' : 'digital'
  const maxZoom = caps ? Math.max(1, caps.max / caps.min) : DIGITAL_MAX

  const setZoom = (z: number) => {
    const f = Math.max(1, Math.min(maxZoom, z))
    setZoomState(f)
    const t = track.current
    if (caps && t) {
      const raw = Math.min(caps.max, Math.max(caps.min, Math.round((caps.min * f) / caps.step) * caps.step))
      void t.applyConstraints({ advanced: [{ zoom: raw } as MediaTrackConstraintSet] }).catch(() => undefined)
    }
  }

  useEffect(() => {
    let stream: MediaStream | null = null, stop = false
    setErr(null); setReady(false); setCaps(null); setZoomState(1)
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) { setErr(pt('The camera needs the app’s secure (https) address.')); return }
    const base = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }
    // ask for the camera's zoom too (Chrome on Android); a browser that refuses it gets the plain request
    navigator.mediaDevices.getUserMedia({ video: { ...base, zoom: true } as MediaTrackConstraints, audio: false })
      .catch(() => navigator.mediaDevices.getUserMedia({ video: base as MediaTrackConstraints, audio: false }))
      .then((s) => {
        if (stop) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        const t = s.getVideoTracks()[0]
        track.current = t ?? null
        const z = (t?.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number; max: number; step?: number } } | undefined)?.zoom
        if (z && z.max > z.min) setCaps({ min: z.min || 1, max: z.max, step: z.step || 0.1 })
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => undefined) }
      })
      .catch((e: DOMException) => setErr(pt(e?.name === 'NotAllowedError' ? 'Camera is not allowed. Allow it in the browser’s site settings, then try again.' : 'The camera could not start. Close other camera apps and try again.')))
    return () => { stop = true; track.current = null; stream?.getTracks().forEach((t) => t.stop()) }
  }, [tries])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  // pinch on the view: two pointers, the zoom follows the change of their distance
  const pts = useRef(new Map<number, [number, number]>())
  const pinch = useRef<{ d: number; z: number } | null>(null)
  const dist = () => { const [a, b] = [...pts.current.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) }
  const down = (e: React.PointerEvent) => {
    pts.current.set(e.pointerId, [e.clientX, e.clientY])
    if (pts.current.size === 2) pinch.current = { d: dist(), z: zoom }
  }
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return
    pts.current.set(e.pointerId, [e.clientX, e.clientY])
    if (pts.current.size === 2 && pinch.current && pinch.current.d > 0) setZoom(pinch.current.z * (dist() / pinch.current.d))
  }
  const up = (e: React.PointerEvent) => { pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = null }

  const shoot = async () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const reading = read()                                       // the moment of capture
    setBusy(true)
    try {
      const vw = v.videoWidth, vh = v.videoHeight, turn = reading.rotation_deg
      // the camera's own zoom: the frame is already zoomed; digital zoom: the same centre crop as on screen
      const z = kind === 'digital' ? zoom : 1
      const sw = Math.round(vw / z), sh = Math.round(vh / z), sx = Math.round((vw - sw) / 2), sy = Math.round((vh - sh) / 2)
      const c = document.createElement('canvas')
      c.width = turn % 180 ? sh : sw; c.height = turn % 180 ? sw : sh
      const g = c.getContext('2d')!
      g.translate(c.width / 2, c.height / 2); g.rotate((turn * Math.PI) / 180); g.drawImage(v, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh)
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9))
      if (!blob) throw new Error()
      onShot({ blob, url: URL.createObjectURL(blob), reading, width: c.width, height: c.height, zoom: +zoom.toFixed(2), zoom_kind: kind })
    } catch { setErr(pt('The photo couldn’t be made. Try again.')) } finally { setBusy(false) }
  }
  const label = `${zoom < 1.05 ? 1 : zoom.toFixed(zoom % 1 < 0.05 || zoom % 1 > 0.95 ? 0 : 1)}×`
  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-black" style={{ touchAction: 'none' }} role="dialog" aria-modal="true" aria-label={pt('Pole capture')} data-pole-camera>
      <div className="relative min-h-0 flex-1 overflow-hidden" style={{ touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-pole-camera-view>
        <video ref={video} playsInline muted onLoadedMetadata={() => setReady(true)} className="absolute inset-0 size-full object-cover" aria-label={pt('Camera view')}
          style={kind === 'digital' && zoom > 1 ? { transform: `scale(${zoom})`, transformOrigin: 'center' } : undefined} />
        {overlay && overlayOk && <img src={photoUrl(overlay.capture_id, overlay.photo_v)} alt="" onError={() => setOverlayOk(false)} data-pole-overlay
          className="pointer-events-none absolute inset-0 size-full object-cover" style={{ opacity: fade }} />}
        <span className="pointer-events-none absolute right-3 top-14 rounded-full bg-black/55 px-2.5 py-1 text-[15px] font-[700] text-white" data-pole-zoom>{label}</span>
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
      <div className="flex items-center justify-center gap-2 pt-3" role="group" aria-label={pt('Zoom')} data-pole-zoom-steps>
        {STEPS.filter((s) => s <= Math.max(1, Math.floor(maxZoom + 0.01))).map((s) => (
          <button key={s} onClick={() => setZoom(s)} className="h-10 min-w-[52px] rounded-full px-3 text-[15px] font-[700]"
            style={Math.abs(zoom - s) < 0.05 ? { background: 'white', color: 'black' } : { background: 'rgb(255 255 255 / 0.18)', color: 'white' }}>{s}×</button>))}
        <span className="ml-1 text-[12px] text-white/70">{pt(kind === 'camera' ? 'camera zoom' : 'digital zoom')}</span>
      </div>
      <div className="flex shrink-0 items-center justify-between px-6 pt-3" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <button className="btn tap-icon text-white" onClick={onClose} aria-label={pt('Close the camera')}><X className="size-7" /></button>
        <button onClick={shoot} disabled={!ready || busy} aria-label={pt('Take the photo')} data-pole-shutter
          className="flex size-[84px] items-center justify-center rounded-full transition-transform active:scale-90 disabled:opacity-50"
          style={{ background: 'white', boxShadow: '0 0 0 5px rgb(255 255 255 / 0.35)' }}>
          {busy ? <Loader2 className="size-8 animate-spin text-black" /> : <CameraIcon className="size-8 text-black" />}
        </button>
        <span className="size-12" aria-hidden />
      </div>
    </div>
  )
}
