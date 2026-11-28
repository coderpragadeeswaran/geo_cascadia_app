/** D84: the Field helper (phone first, one task per screen, big targets, high contrast outdoors).
 *
 *  - TodayRoute: the officer's jobs in an efficient order (lib/route.ts: nearest-neighbour + 2-opt on straight-line
 *    distance from the phone, else the zone office / centre of the wards), "N visits · ~X km", a small plan with
 *    numbered stops, "Start route" (Google Maps directions by a plain link, no paid API).
 *  - LiveCamera: the photo is taken inside the app with the camera (getUserMedia); no gallery picker.
 *  - useLiveGps + DistanceMeter: "You're 120 m away", live; the server checks the same rule again.
 *  - BuildingVisit: the building job, one step per screen: look -> this is it / can't find it -> floors -> use ->
 *    photo -> note + send. Works with the phone's send queue (lib/visitQueue.ts).
 *  - D98 (P12): the answers given (this is it / can't find it + why, floors, use, the note) are kept on this phone per job
 *    until the visit is delivered: after Back, or a visit the server refused (e.g. too far), the job opens where it was;
 *    only the photo is taken again. */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, ArrowRight, Bell, Building2, Camera, Check, CircleHelp, Home, Loader2, LocateFixed, Minus, Navigation,
  Plus, RotateCcw, Route, Search, Send, ShieldCheck, Signal, Store, X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { refreshWo, useFieldStart, type FieldUse, type WoDetail, type WorkOrder } from '@/api/workorders'
import { EvidenceViews } from '@/components/EvidenceViews'
import { OwnerSays } from '@/components/AskOwner'
import { REDUCED } from '@/components/DueChip'
import { metres, type Gps } from '@/lib/fieldJobs'
import { resizePhoto, type ResizedPhoto } from '@/lib/photoResize'
import { directionsUrl, planRoute } from '@/lib/route'
import { queueVisit, useQueuedState } from '@/lib/useVisitQueue'
import { newClientId } from '@/lib/visitQueue'
import { cn } from '@/lib/utils'
import { ft, ftn, fDist, trServer } from '@/lib/fieldT'
import { useBack } from '@/lib/back'
import { useConfig } from '@/api/queries'
import { PlaceName } from '@/lib/placeNames'

// ------------------------------------------------------------------------------------------------ live GPS
export type LiveGps = { state: 'asking' } | { state: 'ok'; gps: Gps; at: number } | { state: 'off'; why: string }

/** the phone's position, kept up to date while the screen is open (watchPosition) */
export function useLiveGps(on = true): LiveGps {
  const [g, setG] = useState<LiveGps>({ state: 'asking' })
  useEffect(() => {
    if (!on) return
    if (typeof window === 'undefined' || !window.isSecureContext || !navigator.geolocation) {
      setG({ state: 'off', why: ft('Location needs the app’s secure (https) address.') })
      return
    }
    const id = navigator.geolocation.watchPosition(
      (p) => setG({ state: 'ok', gps: { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null }, at: Date.now() }),
      (e) => setG((cur) => cur.state === 'ok' ? cur : { state: 'off', why: ft(e.code === 1 ? 'Location is not allowed for this app.' : 'Location is not available right now.') }),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 })
    return () => navigator.geolocation.clearWatch(id)
  }, [on])
  return g
}

export type Near = { ok: boolean; weak: boolean; m: number | null; radius: number }
export function nearness(g: LiveGps, front: { lat: number; lon: number; radius_m: number } | undefined): Near {
  const radius = front?.radius_m ?? 50
  if (g.state !== 'ok' || !front) return { ok: false, weak: false, m: null, radius }
  const m = metres(g.gps, front)
  const weak = g.gps.accuracy == null || g.gps.accuracy > radius
  return { ok: m <= radius || weak, weak, m, radius }
}

/** "You're 120 m away" — a bar that fills as the officer walks up to the building's front */
export function DistanceMeter({ g, near }: { g: LiveGps; near: Near }) {
  const here = near.m != null && near.m <= near.radius
  const fill = near.m == null ? 0 : Math.max(0.06, Math.min(1, near.radius / Math.max(near.m, near.radius)))
  const tone = here ? 'var(--ns-discrepancy)' : near.weak ? 'var(--ns-sodium)' : 'var(--ns-no-record)'
  const text = g.state === 'asking' ? ft('Finding where you are…') : g.state === 'off' ? g.why
    : here ? ft('You’re at the building') : near.m != null ? ft('You’re {d} away', { d: fDist(near.m) }) : '—'
  return (
    <div className="sheet px-4 py-3" role="status" aria-live="polite" data-meter={here ? 'here' : near.weak ? 'weak' : 'far'}>
      <div className="flex items-center gap-2.5">
        {g.state === 'asking' ? <Loader2 className="size-5 shrink-0 animate-spin ink2" /> : here ? <Check className="size-5 shrink-0" style={{ color: tone }} />
          : <LocateFixed className="size-5 shrink-0" style={{ color: tone }} />}
        <span className="flex-1 text-[18px] font-[620]">{text}</span>
        {g.state === 'ok' && g.gps.accuracy != null && <span className="t-small ink3 inline-flex items-center gap-1"><Signal className="size-4" />{ft('±{n} m', { n: Math.round(g.gps.accuracy) })}</span>}
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full" style={{ background: 'var(--ns-line-strong)' }} aria-hidden>
        <motion.div className="h-full rounded-full" style={{ background: tone }} initial={false}
          animate={{ width: `${Math.round(fill * 100)}%` }} transition={REDUCED ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }} />
      </div>
      {g.state === 'ok' && !here && (
        <p className="t-small ink2 mt-2">{near.weak ? ft('Weak GPS: you can send, the visit is marked “weak GPS”.') : ft('Walk within {r} m of the building’s front to send.', { r: near.radius })}</p>
      )}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ the live camera
/** the camera, inside the app: a full-screen viewfinder and one big shutter. No gallery. */
export function LiveCamera({ onShot, onClose }: { onShot: (p: ResizedPhoto) => void; onClose: () => void }) {
  useBack(true, onClose, { level: 50, always: true })                 // D94: the phone's Back closes the camera
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false
    setErr(null); setReady(false)
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) { setErr(ft('The camera needs the app’s secure (https) address.')); return }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (stop) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => undefined) }
      })
      .catch((e: DOMException) => setErr(ft(e?.name === 'NotAllowedError' ? 'Camera is not allowed. Allow it in the browser’s site settings, then try again.' : 'The camera could not start. Close other camera apps and try again.')))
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
    setBusy(true)
    try {
      const c = document.createElement('canvas')
      c.width = v.videoWidth; c.height = v.videoHeight
      c.getContext('2d')!.drawImage(v, 0, 0)
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92))
      if (!blob) throw new Error(ft('The photo couldn’t be made. Try again.'))
      onShot(await resizePhoto(new File([blob], 'visit.jpg', { type: 'image/jpeg', lastModified: Date.now() })))
    } catch (e) { setErr(e instanceof Error ? e.message : ft('The photo couldn’t be made. Try again.')) } finally { setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={ft('Camera')} data-live-camera>
      <video ref={video} playsInline muted onLoadedMetadata={() => setReady(true)} className="min-h-0 flex-1 object-cover" aria-label={ft('Camera view')} />
      {!ready && !err && <div className="absolute inset-0 flex items-center justify-center text-white/80"><Loader2 className="size-10 animate-spin" /></div>}
      {err && (
        <div className="absolute inset-x-6 top-1/3 rounded-[var(--ns-r-sheet)] bg-white/95 p-5 text-center text-[17px] text-black" role="alert">
          <p>{err}</p>
          <button className="btn btn-solid tap mt-4 w-full justify-center" onClick={() => setTries((t) => t + 1)}><RotateCcw className="size-5" /> {ft('Try again')}</button>
        </div>
      )}
      <div className="flex items-center justify-between px-6 pt-4" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <button className="btn tap-icon text-white" onClick={onClose} aria-label={ft('Close the camera')}><X className="size-7" /></button>
        <button onClick={shoot} disabled={!ready || busy} aria-label={ft('Take the photo')} data-shutter
          className="flex size-[78px] items-center justify-center rounded-full transition-transform active:scale-90 disabled:opacity-50"
          style={{ background: 'white', boxShadow: '0 0 0 5px rgb(255 255 255 / 0.35)' }}>
          {busy ? <Loader2 className="size-8 animate-spin text-black" /> : <Camera className="size-8 text-black" />}
        </button>
        <span className="size-12" aria-hidden />
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ today's route
type Stop = WorkOrder & { lat: number; lon: number }

export function useTodayRoute(jobs: WorkOrder[], you: Gps | null, locOff: boolean) {
  const start = useFieldStart(locOff)
  const from = you ?? (start.data?.lat != null ? { lat: start.data.lat, lon: start.data.lon as number } : null)
  const fromLabel = you ? 'you' : start.data?.label ?? null    // 'you' is worded by TodayRoute
  const plan = useMemo(() => planRoute(from, jobs.filter((j) => j.lat != null && j.lon != null) as Stop[]), [from?.lat, from?.lon, jobs])  // eslint-disable-line react-hooks/exhaustive-deps
  return { ...plan, from, fromLabel }
}

/** a small plan: the start, the numbered stops, the straight-line path between them (no second Google map) */
export function RouteMini({ from, order, onPick }: { from: { lat: number; lon: number } | null; order: Stop[]; onPick?: (id: number) => void }) {
  const W = 340, H = 180, PAD = 22
  const pts = [...(from ? [from] : []), ...order]
  if (!pts.length) return null
  const kx = Math.cos((pts[0].lat * Math.PI) / 180)
  const xs = pts.map((p) => p.lon * kx), ys = pts.map((p) => p.lat)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const span = Math.max(maxX - minX, (maxY - minY) * (W / H), 1e-4)
  const s = (W - PAD * 2) / span
  const ox = (W - (maxX - minX) * s) / 2, oy = (H - (maxY - minY) * s) / 2
  const P = (p: { lat: number; lon: number }) => [ox + (p.lon * kx - minX) * s, H - (oy + (p.lat - minY) * s)] as const
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${P(p)[0].toFixed(1)},${P(p)[1].toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-[var(--ns-r-control)]" style={{ background: 'var(--ns-bg2)', height: 180 }}
      role="img" aria-label={ft('Route with {n} stops', { n: order.length })} data-route-mini>
      <path d={path} fill="none" stroke="var(--ns-sodium)" strokeWidth={2.5} strokeLinejoin="round" strokeDasharray="1000"
        strokeDashoffset={REDUCED ? 0 : 1000} style={REDUCED ? undefined : { animation: 'gc-draw 1.1s cubic-bezier(0.2,0.7,0.2,1) forwards' }} opacity={0.85} />
      {from && (() => { const [x, y] = P(from); return (
        <g aria-hidden><rect x={x - 7} y={y - 7} width={14} height={14} transform={`rotate(45 ${x} ${y})`} fill="var(--ns-discrepancy)" stroke="var(--ns-bg0)" strokeWidth={2} /></g>) })()}
      {order.map((o, i) => { const [x, y] = P(o); return (
        <g key={o.id} className={onPick ? 'cursor-pointer' : undefined} onClick={() => onPick?.(o.id)}>
          <circle cx={x} cy={y} r={12} fill="var(--ns-bg0)" stroke="var(--ns-sodium)" strokeWidth={2.5} />
          <text x={x} y={y + 4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--ns-ink)" className="t-data">{i + 1}</text>
        </g>) })}
    </svg>
  )
}

export function TodayRoute({ order, metresTotal, from, fromLabel, onOpen }: { order: Stop[]; metresTotal: number
  from: { lat: number; lon: number } | null; fromLabel: string | null; onOpen: (id: number) => void }) {
  if (!order.length) return null
  const km = metresTotal / 1000
  const startUrl = directionsUrl(order[order.length - 1], order.slice(0, -1), 'driving')
  return (
    <section className="sheet gc-rise mt-4 p-4" aria-label={ft("Today's route")} data-today-route>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[20px] font-[660]">{ft('Today')}</h2>
        <span className="t-data text-[15px] ink2">{ftn(order.length, '{n} visit · ~{km} km', '{n} visits · ~{km} km', { km: km < 10 ? km.toFixed(1) : Math.round(km) })}</span>
      </div>
      <p className="t-small ink3 mt-0.5">{fromLabel === 'you' ? ft('Shortest order from you, in a straight line') : fromLabel ? ft('Shortest order from {x}, in a straight line', { x: fromLabel }) : ft('Shortest order, in a straight line')}</p>
      <div className="mt-3"><RouteMini from={from} order={order} onPick={onOpen} /></div>
      <a className="btn btn-solid tap mt-3 w-full justify-center gc-press" href={startUrl} target="_blank" rel="noreferrer" data-start-route>
        <Route className="size-5" /> {ft('Start route')}</a>
    </section>
  )
}

// ------------------------------------------------------------------------------------------------ the building job
const USES: { id: FieldUse; label: string; Icon: typeof Store }[] = [
  { id: 'shop', label: 'Shop', Icon: Store }, { id: 'house', label: 'House', Icon: Home },
  { id: 'mixed', label: 'Mixed', Icon: Building2 }, { id: 'other', label: 'Other', Icon: CircleHelp },
]
const USE_FROM_SYSTEM: Record<string, string> = { commercial: 'Shop / business', residential: 'House', mixed: 'Mixed', institutional: 'Institution',
  industrial: 'Industrial', under_construction: 'Being built', other: 'Other' }
const REASONS = ['Building is gone', 'Can’t reach it', 'Wrong place on the map', 'Other']

type Found = 'yes' | 'no' | null
type Sent = { key: string; weak: boolean }

// ------------------------------------------------------------------------------------------------ D98 (P12): answers kept
type Draft = { step: number; found: Found; reason: string | null; reasonText: string; floors: number; use: FieldUse | null; note: string; at: number }
const draftKey = (userId: number | undefined, woId: number) => `gc-visit-draft:${userId ?? 0}:${woId}`
function readDraft(k: string): Draft | null {
  try { const d = JSON.parse(localStorage.getItem(k) ?? 'null'); return d && typeof d.step === 'number' ? d as Draft : null } catch { return null }
}
/** forget a job's kept answers (its visit was delivered, or it is no longer the officer's to visit) */
export function dropVisitDraft(userId: number | undefined, woId: number) { try { localStorage.removeItem(draftKey(userId, woId)) } catch { /* private mode */ } }

export function BuildingVisit({ w, onBack }: { w: WoDetail; onBack: () => void }) {
  const me = useMe().data?.user
  const g = useLiveGps()
  const near = nearness(g, w.front)
  const dk = draftKey(me?.id, w.id)
  // D98 (P12): reopened after Back or a refused send: the answers given, and the step it was on (at most the photo,
  // which is always taken again)
  const [d0] = useState(() => readDraft(dk))
  const [step, setStep] = useState(() => (d0 ? Math.min(d0.step, d0.found === 'no' ? 2 : 4) : 0))
  const [dir, setDir] = useState(1)
  const [found, setFound] = useState<Found>(d0?.found ?? null)
  const [reason, setReason] = useState<string | null>(d0?.reason ?? null)
  const [reasonText, setReasonText] = useState(d0?.reasonText ?? '')
  const [floors, setFloors] = useState<number>(d0?.floors ?? w.system?.floors ?? 1)
  const [use, setUse] = useState<FieldUse | null>(d0?.use ?? null)
  const [photo, setPhoto] = useState<ResizedPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  const [note, setNote] = useState(d0?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  const [clientId] = useState(newClientId)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  useEffect(() => { document.getElementById('field-scroll')?.scrollTo({ top: 0 }) }, [step, sent])
  useEffect(() => {                                    // D98 (P12): kept on the phone as they are given (never the photo)
    if (found == null && step === 0) return
    try { localStorage.setItem(dk, JSON.stringify({ step, found, reason, reasonText, floors, use, note, at: Date.now() } satisfies Draft)) } catch { /* private mode */ }
  }, [dk, step, found, reason, reasonText, floors, use, note])
  useBack(step > 0 && !sent, () => { setDir(-1); setMsg(null); setStep((s) => Math.max(0, s - 1)) }, { key: step, level: 20, always: true })   // D94
  // the screens in order; "Can't find it" skips floors and use
  const screens = found === 'no' ? ['look', 'found', 'photo', 'send'] as const : ['look', 'found', 'floors', 'use', 'photo', 'send'] as const
  const screen = screens[Math.min(step, screens.length - 1)]
  const go = (d: number) => { setDir(d); setMsg(null); setStep((s) => Math.max(0, Math.min(screens.length - 1, s + d))) }
  const canNext = screen === 'look' || (screen === 'found' && (found === 'yes' || (found === 'no' && !!reason && (reason !== 'Other' || !!reasonText.trim()))))
    || screen === 'floors' || (screen === 'use' && !!use) || (screen === 'photo' && !!photo)
  const shot = (p: ResizedPhoto) => { if (preview) URL.revokeObjectURL(preview); setPhoto(p); setPreview(URL.createObjectURL(p.blob)); setCamera(false) }
  const send = async () => {
    if (!me || !photo || !found || g.state !== 'ok') return
    setBusy(true); setMsg(null)
    try {
      // D85 (Fix 2): into the phone's send queue and "Sent ✓" at once; the queue delivers it in the background
      await queueVisit({ key: clientId, woId: w.id, userId: me.id, street: w.street, payload: {
        result: found === 'yes' ? 'confirmed' : 'not_found', note, clientId, photo: photo.blob, photoTakenAt: photo.takenAt,
        gps: g.gps, proof: true, floors: found === 'yes' ? floors : null, use: found === 'yes' ? use : null,
        reason: found === 'no' ? (reason === 'Other' ? reasonText.trim() : reason) : null } })
      setSent({ key: clientId, weak: !!g.gps.accuracy && g.gps.accuracy > (w.front?.radius_m ?? 50) })
    } catch { setMsg(ft('It couldn’t be saved on this phone. Try again.')) } finally { setBusy(false) }
  }
  if (sent) return <VisitSent w={w} sent={sent} onBack={onBack} onDelivered={() => dropVisitDraft(me?.id, w.id)} />
  const slide = REDUCED ? {} : { initial: { opacity: 0, x: dir * 28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: dir * -28 }, transition: { duration: 0.22, ease: [0.2, 0.7, 0.2, 1] as const } }
  return (
    <div data-building-visit data-practice={w.practice ? '' : undefined}>
      <div className="flex items-center gap-2">
        <button className="btn tap-md -ml-2" onClick={onBack}><ArrowLeft className="size-5" /> {ft('My jobs')}</button>
        {w.practice && <><span className="flex-1" /><PracticeChip /></>}
      </div>
      <div className="mt-2 flex items-center justify-center gap-2" aria-label={ft('Step {n} of {m}', { n: step + 1, m: screens.length })} role="progressbar" aria-valuemin={1} aria-valuemax={screens.length} aria-valuenow={step + 1}>
        {screens.map((s, i) => (
          <motion.span key={s} className="h-2.5 rounded-full" initial={false}
            animate={{ width: i === step ? 28 : 10, background: i <= step ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }}
            transition={REDUCED ? { duration: 0 } : { duration: 0.25 }} />
        ))}
      </div>
      <div className="relative mt-4 min-h-[50vh] overflow-x-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={screen} {...slide}>
            {screen === 'look' && <LookStep w={w} />}
            {screen === 'found' && (
              <>
                <Q>{ft('Is this the building?')}</Q>
                <div className="mt-4 grid gap-3">
                  <Big on={found === 'yes'} tone="var(--ns-discrepancy)" Icon={Check} onClick={() => { setFound('yes'); setReason(null) }} data="yes">{ft('This is the building')}</Big>
                  <Big on={found === 'no'} tone="var(--ns-no-record)" Icon={Search} onClick={() => setFound('no')} data="no">{ft('Can’t find it')}</Big>
                </div>
                {found === 'no' && (
                  <div className="gc-rise mt-5">
                    <p className="t-micro">{ft('Why?')}</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {REASONS.map((r) => (
                        <button key={r} onClick={() => setReason(r)} aria-pressed={reason === r}
                          className={cn('btn tap-md min-h-[56px] justify-center whitespace-normal text-center gc-press', reason === r ? 'btn-solid' : 'btn-line')}>{ft(r)}</button>
                      ))}
                    </div>
                    {reason === 'Other' && <input value={reasonText} onChange={(e) => setReasonText(e.target.value)} maxLength={200} placeholder={ft('Say why in a few words')} aria-label={ft('Why you can’t find it')}
                      className="mt-2 h-14 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[17px] outline-none" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />}
                  </div>
                )}
              </>
            )}
            {screen === 'floors' && (
              <>
                <Q>{ft('How many floors?')}</Q>
                <p className="t-small ink2 mt-1">{ft('Count from the street, the ground floor too.')}</p>
                <div className="mt-6 flex items-center justify-center gap-5" role="group" aria-label={ft('Floors')}>
                  <button className="btn btn-line flex items-center justify-center gc-press" style={{ width: 76, height: 76, borderRadius: 999, padding: 0 }} aria-label={ft('One floor less')}
                    onClick={() => setFloors((f) => Math.max(1, f - 1))} disabled={floors <= 1}><Minus style={{ width: 36, height: 36 }} /></button>
                  <motion.span key={floors} className="t-data w-[96px] text-center" style={{ fontSize: 64, fontWeight: 700, lineHeight: 1, color: 'var(--ns-ink)' }} aria-live="polite"
                    initial={REDUCED ? false : { scale: 0.8, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} data-floors={floors}>{floors}</motion.span>
                  <button className="btn btn-line flex items-center justify-center gc-press" style={{ width: 76, height: 76, borderRadius: 999, padding: 0 }} aria-label={ft('One floor more')}
                    onClick={() => setFloors((f) => Math.min(60, f + 1))}><Plus style={{ width: 36, height: 36 }} /></button>
                </div>
                {w.system?.floors != null && <p className="t-small ink3 mt-5 text-center">{ft('The system saw {n}.', { n: w.system.floors })}</p>}
              </>
            )}
            {screen === 'use' && (
              <>
                <Q>{ft('What is it used for?')}</Q>
                <div className="mt-4 grid grid-cols-2 gap-3" role="radiogroup" aria-label={ft('Use')}>
                  {USES.map(({ id, label, Icon }) => (
                    <button key={id} role="radio" aria-checked={use === id} onClick={() => setUse(id)} data-use={id}
                      className={cn('btn flex flex-col items-center justify-center gc-press', use === id ? 'btn-solid' : 'btn-line')}
                      style={{ height: 116, gap: 10, fontSize: 19, ...(use === id ? {} : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }) }}>
                      <Icon style={{ width: 36, height: 36 }} />{ft(label)}
                    </button>
                  ))}
                </div>
              </>
            )}
            {screen === 'photo' && (
              <>
                <Q>{ft(found === 'no' ? 'Photo of the spot' : 'Photo of the signboard or front')}</Q>
                <div className="mt-3"><DistanceMeter g={g} near={near} /></div>
                {!photo ? (
                  <button onClick={() => setCamera(true)} data-camera
                    className="mt-3 flex h-[180px] w-full flex-col items-center justify-center gap-3 rounded-[var(--ns-r-sheet)] text-[19px] font-[600] gc-press"
                    style={{ background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 2px var(--ns-sodium)' }}>
                    <span className="flex size-[72px] items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}><Camera className="size-9" /></span>
                    {ft('Open camera')}
                  </button>
                ) : (
                  <>
                    {preview && <img src={preview} alt={ft('Your photo')} className="gc-pop mt-3 max-h-[44vh] w-full rounded-[var(--ns-r-sheet)] object-contain" style={{ background: 'var(--ns-bg1)' }} />}
                    <button className="btn btn-line tap mt-3 w-full justify-center" onClick={() => setCamera(true)}><RotateCcw className="size-5" /> {ft('Retake')}</button>
                  </>
                )}
                <p className="t-small ink3 mt-3 flex items-center gap-1.5"><ShieldCheck className="size-4" /> {ft('Taken now with the camera; time and place are saved with it.')}</p>
              </>
            )}
            {screen === 'send' && (
              <>
                <Q>{ft('Anything to add?')}</Q>
                <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={ft('Optional note')} aria-label={ft('Note')}
                  className="mt-3 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
                <div className="sheet mt-3 flex flex-wrap items-center gap-2 px-4 py-3 text-[16px]">
                  {preview && <img src={preview} alt="" className="h-14 w-20 rounded-[var(--ns-r-control)] object-cover" />}
                  <span className="font-[600]">{ft(found === 'yes' ? 'Found' : 'Not found')}</span>
                  {found === 'yes' && <span className="ink2">· {ftn(floors, '{n} floor', '{n} floors')} · {ft(USES.find((u) => u.id === use)?.label ?? '')}</span>}
                  {found === 'no' && <span className="ink2">· {reason === 'Other' ? reasonText : ft(reason ?? '')}</span>}
                </div>
                <div className="mt-3"><DistanceMeter g={g} near={near} /></div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      {msg && <p role="alert" className="t-body mt-4" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
      <div className="h-28" aria-hidden />
      <nav className="fixed inset-x-0 bottom-0 z-20 px-4 pt-3 sm:px-6" aria-label={ft('Steps')}
        style={{ background: 'linear-gradient(transparent, var(--ns-bg0) 28%)', paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto flex max-w-[680px] gap-3">
          {step > 0 && <button className="btn btn-line tap flex-1 justify-center gc-press" onClick={() => go(-1)} aria-label={ft('Back')}><ArrowLeft className="size-5" /></button>}
          {screen !== 'send'
            ? <button className="btn btn-solid tap flex-[3] justify-center gc-press" onClick={() => go(1)} disabled={!canNext} data-next>
                {ft(screen === 'look' ? 'I’m here' : 'Next')} <ArrowRight className="size-5" /></button>
            : <button className="btn btn-solid tap flex-[3] justify-center gc-press" onClick={send} disabled={busy || !near.ok || !photo} data-send>
                {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />} {ft('Send')}</button>}
        </div>
      </nav>
      {camera && <LiveCamera onShot={shot} onClose={() => setCamera(false)} />}
    </div>
  )
}

const Q = ({ children }: { children: React.ReactNode }) => <p className="text-[25px] font-[660] leading-tight" style={{ fontStretch: '92%' }}>{children}</p>

function Big({ on, tone, Icon, onClick, children, data }: { on: boolean; tone: string; Icon: typeof Check; onClick: () => void; children: React.ReactNode; data: string }) {
  return (
    <button role="radio" aria-checked={on} onClick={onClick} data-found={data}
      className={cn('btn tap tap-lg w-full justify-start gap-4 text-left text-[20px] gc-press', on ? 'btn-solid' : 'btn-line')}
      style={{ height: 80, ...(on ? {} : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }) }}>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: on ? 'rgb(0 0 0 / 0.14)' : `color-mix(in srgb, ${tone} 18%, transparent)` }}>
        <Icon className="size-7" style={on ? undefined : { color: tone }} /></span>
      {children}
    </button>
  )
}

/** 1 · look for this building: the street photo (live, the capped photo path, never stored), its sign, what the system found */
function LookStep({ w }: { w: WoDetail }) {
  const s = w.system
  const use = s?.use ? ft(USE_FROM_SYSTEM[s.use] ?? s.use) : null
  return (
    <>
      <Q>{ft('Look for this building')}</Q>
      {/* D98 (P11): the street in Tamil, large, English small below (Tamil screens) */}
      <div className="t-body ink2 mt-1">{w.practice ? ft('Practice: the building in front of the spot where this was made.')
        : <PlaceName en={w.street} fallback={ft('This place')} className="text-[20px] font-[620] text-ink" />}</div>
      {w.practice ? <PracticePhoto lat={w.lat} lon={w.lon} />
        : <div className="mt-3"><EvidenceViews plain kind="building" id={w.object_id} at={{ lat: w.lat, lng: w.lon }} target="building" maxPhoto={640} area={w.area} /></div>}
      {s?.sign && <p className="mt-3 rounded-[var(--ns-r-control)] px-3 py-2.5 text-[18px] font-[620]" style={{ background: 'var(--ns-bg2)' }}>“{s.sign}”</p>}
      <OwnerSays w={w} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Fact k={ft('Use')}>{use ?? '—'}</Fact>
        <Fact k={ft('Floors')}>{s?.floors != null ? String(s.floors) : '—'}</Fact>
      </div>
      <a className="btn btn-line tap mt-3 w-full justify-center gc-press" href={directionsUrl(w.front ?? w)} target="_blank" rel="noreferrer" data-gmaps>
        <Navigation className="size-5" /> {ft('Navigate')}</a>
    </>
  )
}
const Fact = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="sheet px-3 py-2.5"><span className="t-micro block">{k}</span><span className="text-[19px] font-[620]">{children}</span></div>
)

/** after Send: the answer is with the zonal office; the photo check's result arrives a little later */
function VisitSent({ w, sent, onBack, onDelivered }: { w: WoDetail; sent: Sent; onBack: () => void; onDelivered: () => void }) {
  // D85 (Fix 2): "Sent ✓" at once. The phone's queue delivers the visit (Saving… → Saved), then the photo check runs on
  // the server in the background; its result comes as a notification (the bell) and on the place's history.
  const qc = useQueryClient()
  const q = useQueuedState(sent.key)
  useEffect(() => { if (q.state === 'gone') { onDelivered(); void refreshWo(qc) } }, [q.state, qc])   // eslint-disable-line react-hooks/exhaustive-deps
  const line = q.state === 'gone' ? ft(w.practice ? 'Practice saved. Nothing goes to your zonal office.' : 'Saved with your zonal office.') : q.state === 'failed' ? ft('Not sent: {m}', { m: q.message ?? ft('it was refused.') })
    : q.tries > 0 ? ft('No signal right now — it goes by itself when the network is back.') : ft('Saving…')
  return (
    <div className="flex flex-col items-center pt-10 text-center" data-sent={q.state === 'failed' ? 'failed' : 'sent'}>
      <span className="gc-pop flex size-20 items-center justify-center rounded-full"
        style={{ background: q.state === 'failed' ? 'color-mix(in srgb, var(--ns-no-record) 22%, transparent)' : 'color-mix(in srgb, var(--ns-discrepancy) 22%, transparent)' }}>
        {q.state === 'failed' ? <X className="size-10" style={{ color: 'var(--ns-no-record)' }} /> : <Check className="size-10" style={{ color: 'var(--ns-discrepancy)' }} />}</span>
      {w.practice && <div className="mt-4"><PracticeChip /></div>}
      <h1 className="t-title mt-5" style={{ fontSize: 26 }}>{ft(q.state === 'failed' ? 'Not sent' : 'Sent ✓')}</h1>
      <p className="t-body ink2 mt-2 inline-flex max-w-[420px] items-center gap-2" data-save-state={q.state}>
        {q.state === 'waiting' && q.tries === 0 && <Loader2 className="size-4 animate-spin" />}{w.street ?? ft('This place')}: {line}</p>
      {q.state !== 'failed' && w.object_type === 'building' && <p className="t-small ink3 mt-3 inline-flex max-w-[420px] items-center gap-1.5" data-check-later>
        <Bell className="size-4 shrink-0" /> {ft('The photo is checked in the background. You’ll get a message with the result.')}</p>}
      {sent.weak && <p className="t-small ink3 mt-1">{ft('Saved with weak GPS.')}</p>}
      <button className="btn btn-solid mt-8 tap w-full max-w-[420px] justify-center gc-press" onClick={onBack}><Home className="size-5" /> {ft('Back to my jobs')}</button>
    </div>
  )
}

/** "Verified ✓" / "Checking the photo…" / "Your zonal office will check the photo" (+ weak GPS) */
export function ProofLine({ p, big, practice }: { p: NonNullable<WorkOrder['proof']>; big?: boolean; practice?: boolean }) {
  const tone = p.status === 'verified' || p.review === 'approved' ? 'var(--ns-discrepancy)' : p.status === 'checking' ? 'var(--ns-ink2)'
    : p.status === 'not_checked' ? 'var(--ns-ink2)' : 'var(--ns-sodium)'
  const text = p.review === 'approved' || p.status === 'verified' ? trServer(p.label) : p.status === 'checking' ? ft('Photo check running — you’ll get a message')
    : p.status === 'not_checked' ? ft('Visit saved') : practice ? `${trServer(p.label)} · ${ft('Practice')}` : ft('Your zonal office will check the photo')
  return (
    <p className={cn('mt-3 inline-flex flex-wrap items-center justify-center gap-2 font-[620]', big ? 'text-[18px]' : 'text-[16px]')} style={{ color: tone }} data-proof={p.status}>
      {p.status === 'checking' ? null : p.status === 'verified' || p.review === 'approved' ? <ShieldCheck className="size-5" /> : null}
      {text}{p.weak_gps && <span className="t-small ink3 font-[500]">{ft('· weak GPS')}</span>}
    </p>
  )
}

// ------------------------------------------------------------------------------------------------ D94: Practice
/** "PRACTICE": on every Practice visit screen and card */
export const PracticeChip = () => (
  <span className="inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-[13px] font-[700] uppercase tracking-[0.06em]"
    style={{ background: 'color-mix(in srgb, var(--ns-sodium) 22%, transparent)', color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' }} data-practice-chip>{ft('Practice')}</span>
)

/** a Practice visit's street photo: Google's Street View nearest to the spot (live, by the browser, never stored; no
 *  analysed building exists there), or a plain line when Google has none */
function PracticePhoto({ lat, lon }: { lat: number; lon: number }) {
  const key = useConfig().data?.maps_js_key
  const [bad, setBad] = useState(false)
  const src = key ? `https://maps.googleapis.com/maps/api/streetview?size=640x480&location=${lat},${lon}&radius=60&source=outdoor&fov=90&return_error_code=true&key=${encodeURIComponent(key)}` : null
  if (!src || bad) return <p className="sheet t-body ink2 mt-3 px-4 py-4" data-practice-photo="none">{ft('No street photo here. Look at the building in front of you.')}</p>
  return (
    <figure className="mt-3 overflow-hidden rounded-[var(--ns-r-control)] bg-black" data-practice-photo="ok">
      <img src={src} alt={ft('Street View near the practice spot')} className="w-full" onError={() => setBad(true)} referrerPolicy="strict-origin-when-cross-origin" />
      <figcaption className="t-small px-3 py-1.5" style={{ background: 'var(--ns-bg1)', color: 'var(--ns-ink3)' }}>{ft('Nearest Street View · © Google')}</figcaption>
    </figure>
  )
}
