/** D74: Zonal "Request analysis" on the map. The zonal office clicks a street inside its zone, sees its name and ward
 *  (GET /requests/check: the app's own OpenStreetMap copy, nothing asked of Google), adds a note and sends it to Head
 *  office. A point outside the zone or the corporation is refused in one plain sentence. Nothing is analysed here. */
import { useQueryClient } from '@tanstack/react-query'
import { useMap } from '@vis.gl/react-google-maps'
import { Check, Loader2, MapPinPlus, Send, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useCan } from '@/api/auth'
import { ApiError } from '@/api/client'
import { checkRequest, sendRequest, type AnalysisRequest, type RequestCheck } from '@/api/requests'
import { Tip } from '@/components/ui/tooltip'
import { useUi } from '@/store/ui'

interface PickState {
  on: boolean
  at: { lat: number; lng: number } | null
  check: RequestCheck | null
  loading: boolean
  sent: AnalysisRequest | null
  error: string | null
  start: () => void
  stop: () => void
  pick: (lat: number, lng: number) => Promise<void>
}

export const useRequestPick = create<PickState>((set, get) => ({
  on: false, at: null, check: null, loading: false, sent: null, error: null,
  start: () => { useUi.getState().setAnalyse(false); useUi.getState().closePanel(); set({ on: true, at: null, check: null, sent: null, error: null }) },
  stop: () => set({ on: false, at: null, check: null, loading: false, sent: null, error: null }),
  pick: async (lat, lng) => {
    set({ at: { lat, lng }, check: null, loading: true, sent: null, error: null })
    try {
      const c = await checkRequest(lat, lng)
      if (get().at?.lat === lat && get().at?.lng === lng) set({ check: c, loading: false })
    } catch (e) {
      set({ loading: false, error: e instanceof ApiError ? e.message : 'The server didn’t answer. Try again in a moment.' })
    }
  },
}))

/** the top bar's button (zonal office only; Head office has Analyse) */
export function RequestButton() {
  const can = useCan()
  const on = useRequestPick((s) => s.on)
  if (!can.request_analysis) return null
  return (
    <Tip label={on ? 'Leave (Esc)' : 'Ask Head office to analyse a street in your zone: click it on the map'}>
      <button data-tour="request" className={on ? 'btn btn-solid' : 'btn btn-sodium'} aria-pressed={on}
        onClick={() => (on ? useRequestPick.getState().stop() : useRequestPick.getState().start())}>
        <MapPinPlus /> Request analysis
      </button>
    </Tip>
  )
}

/** the map side: crosshair, a click picks the point, a sodium ring marks it, Esc leaves */
export function RequestController() {
  const map = useMap('main')
  const on = useRequestPick((s) => s.on)
  const at = useRequestPick((s) => s.at)
  useEffect(() => {
    if (!map || !on) return
    map.setOptions({ draggableCursor: 'crosshair' })
    const l = map.addListener('click', (e: google.maps.MapMouseEvent) => {
      if (e.latLng && !useRequestPick.getState().sent) useRequestPick.getState().pick(e.latLng.lat(), e.latLng.lng())
    })
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') useRequestPick.getState().stop() }
    window.addEventListener('keydown', esc)
    return () => { l.remove(); map.setOptions({ draggableCursor: null }); window.removeEventListener('keydown', esc) }
  }, [map, on])
  useEffect(() => {
    if (!map || !on || !at) return
    const sodium = getComputedStyle(document.documentElement).getPropertyValue('--ns-sodium').trim() || '#ffa23a'
    const ring = new google.maps.Circle({ map, center: at, radius: 14, strokeColor: sodium, strokeWeight: 3, fillColor: sodium, fillOpacity: 0.25, clickable: false })
    return () => ring.setMap(null)
  }, [map, on, at])
  // leaving Explore (another page) or signing out ends the pick
  const page = useUi((s) => s.page)
  useEffect(() => { if (page !== 'explore') useRequestPick.getState().stop() }, [page])
  return null
}

/** the card at the bottom of the map */
export function RequestCard() {
  const s = useRequestPick()
  const qc = useQueryClient()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setErr(null) }, [s.at])
  useEffect(() => { if (!s.on) setNote('') }, [s.on])
  if (!s.on) return null
  const send = async () => {
    if (!s.at) return
    setBusy(true); setErr(null)
    try {
      const r = await sendRequest(s.at.lat, s.at.lng, note)
      useRequestPick.setState({ sent: r })
      qc.invalidateQueries({ queryKey: ['requests'] })
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'The server didn’t answer. Try again in a moment.') } finally { setBusy(false) }
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-8 z-30 flex justify-center px-4" data-request-card>
      <div className="sheet pointer-events-auto w-full max-w-[520px] px-5 py-4" role="dialog" aria-label="Request analysis">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="t-micro">Request analysis</div>
            {s.sent ? (
              <h2 className="t-title mt-1" style={{ fontSize: 19 }}><Check className="mr-1 inline size-5 sodium" />Sent to Head office · {s.sent.number}</h2>
            ) : !s.at ? (
              <p className="t-body mt-1">Click the street you want analysed. It must be inside your zone.</p>
            ) : s.loading ? (
              <p className="t-body ink2 mt-1 flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Finding the street…</p>
            ) : s.check?.ok ? (
              <h2 className="t-title mt-1" style={{ fontSize: 19 }}>{s.check.street}</h2>
            ) : (
              <p className="t-body mt-1" role="alert" style={{ color: 'var(--ns-no-record)' }}>{s.check?.message ?? s.error}</p>
            )}
          </div>
          <button className="btn btn-icon -mr-2 -mt-1" aria-label="Close (Esc)" onClick={() => s.stop()}><X /></button>
        </div>
        {s.sent ? (
          <>
            <p className="t-small ink2 mt-1">{s.sent.street}{s.sent.ward_name ? ` · ${s.sent.ward_name}` : ''} · {s.sent.zone_name} zone. Head office approves or declines it; you’ll see the answer under Analysis requests.</p>
            <div className="mt-3 flex gap-2">
              <button className="btn btn-line h-9" onClick={() => { s.stop(); useUi.getState().go('requests') }}>Open Analysis requests</button>
              <button className="btn h-9" onClick={() => useRequestPick.setState({ at: null, check: null, sent: null })}>Request another</button>
            </div>
          </>
        ) : s.check?.ok ? (
          <>
            <p className="t-small ink2 mt-0.5">{[s.check.ward_name, s.check.zone_name ? `${s.check.zone_name} zone` : null].filter(Boolean).join(' · ')}{!s.check.named ? ' · the map has no name for this road' : ''}</p>
            <label className="t-micro mt-3 block" htmlFor="req-note">Note for Head office (optional)</label>
            <textarea id="req-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="Why this street? e.g. new shops since last year, complaints about dark stretches"
              className="mt-1.5 w-full resize-none rounded-[var(--ns-r-control)] bg-transparent px-3 py-2 text-[15px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
              style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
            {err && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <button className="btn btn-solid h-10 shrink-0 whitespace-nowrap px-4" disabled={busy} onClick={send}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Send to Head office</button>
              <span className="t-small ink3">Nothing is analysed until Head office approves it.</span>
            </div>
          </>
        ) : s.at && !s.loading ? (
          <p className="t-small ink2 mt-1">Click another street on the map.</p>
        ) : null}
      </div>
    </div>
  )
}
