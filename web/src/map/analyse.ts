/** Fix 1 — ONE analysis flow, on the map, for Head office and zonal offices: 1 Pick (a street clicked on the map, or ward
 *  numbers as a shortcut) → 2 Coverage (OpenStreetMap + Street View, free look-ups only: POST /setup/coverage) → 3 Cost
 *  (photos · time · Google / Amazon Nova / EC2) → Head office "Start" (POST /jobs, the cost cap and approval as before) or
 *  zonal office "Send request" (POST /requests, to Head office's Requests page). An approved request opens the same flow
 *  pre-picked (openRequest) and its Start links the job to the request.
 *  "Analyse a street": click → /jobs/preview (street + estimate) → confirm → POST /jobs → poll the job.
 *  One lookup at a time: a new click cancels the pending one. Hotfix: while the map server is still answering, the
 *  backend says "pending" (202) and the browser asks again every ~0.8 s (each ask waits up to 4 s on the server), showing
 *  "Finding street…"; the street appears by itself when it lands. Only after FIND_LIMIT_MS with no answer: "Map server is
 *  busy — try again in a minute" + Retry. Honest states: worker offline, read-only data mode, no Street View, token expired. */
import { create } from 'zustand'
import { ApiError, api } from '@/api/client'
import { insideGeometry } from '@/api/geo'
import { post } from '@/api/queries'
import type { JobEstimate } from '@/api/p5'
import type { JobFull, JobPreview } from '@/api/types'
import type { AnalysisRequest } from '@/api/requests'
import { useUi } from '@/store/ui'
import { mainLine, slice } from './trim'

const FIND_LIMIT_MS = 30_000          // give up looking for the street after this long
const DETAILS_LIMIT_MS = 90_000       // a street shown without its full name / length keeps updating this long
const ASK_TIMEOUT_MS = 10_000          // one ask (the server waits ≤ 4 s)
export type FlowStep = 'pick' | 'coverage' | 'cost'
export type PickBy = 'street' | 'wards'
export type PickError = { kind: 'busy' | 'no_road' | 'offline' | 'outside' | 'other'; message: string }
/** D72: the signed-in Head office's corporation (its city box, w s e n): a click outside it is answered here, without
 *  asking the server (which refuses it too) */
let city: { box: [number, number, number, number]; name: string; outline?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null } | null = null
export const setAnalyseCity = (c: typeof city) => { city = c }
/** geo-admin: the corporation's exact outline when known (point in polygon, as the server checks), else its box */
export const outsideCity = (lat: number, lng: number) =>
  !!city && (city.outline ? !insideGeometry(city.outline as Parameters<typeof insideGeometry>[0], lng, lat)
    : !(lng >= city.box[0] && lng <= city.box[2] && lat >= city.box[1] && lat <= city.box[3]))
export const outsideMessage = () => `This street is outside ${city?.name ?? 'your'} Corporation.`
export const BUSY = 'Map server is busy — try again in a minute.'
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((res) => {
  const t = setTimeout(res, ms)
  signal.addEventListener('abort', () => { clearTimeout(t); res() }, { once: true })
})

interface AnalyseState {
  clickAt: { lat: number; lng: number } | null
  preview: JobPreview | null
  loading: boolean
  /** performance.now() when the pending lookup started (the sheet shows elapsed seconds) */
  startedAt: number | null
  error: PickError | null
  /** the person chose "Analyse anyway" for a street that is already analysed */
  anyway: boolean
  /** review fix 10: the stretch kept after dragging the end dots, in metres along the main piece (null = whole street) */
  trim: { a: number; b: number } | null
  /** D57: also analyse the unconnected pieces of the same name (preview.elsewhere); off by default, no trimming then */
  include: boolean
  setInclude: (on: boolean) => void
  setTrim: (t: { a: number; b: number } | null) => void
  /** Fix 1: the flow's step, how the place is picked (a street on the map / ward numbers) and the wards typed */
  step: FlowStep
  by: PickBy
  wards: number[]
  /** Head office opened an approved analysis request: Start links the job to it */
  request: AnalysisRequest | null
  /** a request's trim / include, applied once its street is found again */
  restore: { trim: { a: number; b: number } | null; include: boolean } | null
  setStep: (step: FlowStep) => void
  setBy: (by: PickBy) => void
  setWards: (wards: number[]) => void
  openRequest: (r: AnalysisRequest) => void
  /** Start at a point (a ward pick's first street): the same POST /jobs as a clicked street */
  startAt: (lat: number, lng: number) => Promise<void>
  job: JobFull | null
  /** the job's planner estimate (stored when it was queued) for the honest time-left line */
  estimate: JobEstimate | null
  /** P7.2: the cost cap for the next job (US$); null = the backend default (JOB_COST_CAP_USD) */
  cap: number | null
  workerOnline: boolean
  pick: (lat: number, lng: number) => Promise<void>
  /** P7.1: look the same click up again (after "OSM lookup slow") */
  retry: () => Promise<void>
  cancelPick: () => void
  start: () => Promise<void>
  cancelJob: () => Promise<void>
  /** cost cap: a person accepts the estimate; the job goes back to the queue with the cap lifted for it */
  approveJob: () => Promise<void>
  /** a failed job goes back to the queue; the worker continues from its saved progress (no photo bought twice) */
  retryJob: () => Promise<void>
  reset: () => void
  poll: () => Promise<void>
}

let ctrl: AbortController | null = null

export const useAnalyse = create<AnalyseState>((set, get) => ({
  clickAt: null, preview: null, loading: false, startedAt: null, error: null, anyway: false, job: null, estimate: null, cap: null, workerOnline: false, trim: null,
  include: false, step: 'pick', by: 'street', wards: [], request: null, restore: null,
  setStep: (step) => set({ step }),
  setBy: (by) => { ctrl?.abort('cancelled'); ctrl = null; set({ by, step: 'pick', clickAt: null, preview: null, loading: false, startedAt: null, error: null, anyway: false, trim: null, include: false }) },
  setWards: (wards) => set({ wards }),
  openRequest: (r) => {
    const ui = useUi.getState()
    ui.go('explore')
    ui.setAnalyse(true)
    get().reset()
    const wards = r.pick?.by === 'wards' ? r.pick.wards ?? [] : []
    set({ request: r, by: wards.length ? 'wards' : 'street', wards, step: wards.length ? 'coverage' : 'pick',
      restore: wards.length ? null : { trim: r.pick?.trim ?? null, include: !!r.pick?.include_elsewhere } })
    if (!wards.length) void get().pick(r.lat, r.lon)
  },
  setTrim: (trim) => set({ trim }),
  setInclude: (include) => set({ include, trim: null }),
  pick: async (lat, lng) => {
    ctrl?.abort('replaced')                                       // one request at a time: a new click wins
    const mine = new AbortController()
    ctrl = mine
    const t0 = performance.now()
    if (outsideCity(lat, lng)) {                                  // D72: never analysed outside the corporation
      ctrl = null
      set({ clickAt: { lat, lng }, loading: false, startedAt: null, preview: null, error: { kind: 'outside', message: outsideMessage() } })
      return
    }
    // a click on the street already shown keeps its trim; another street starts untrimmed
    set({ clickAt: { lat, lng }, loading: true, startedAt: t0, error: null })
    try {
      for (;;) {
        const one = new AbortController()
        const kill = setTimeout(() => one.abort('timeout'), ASK_TIMEOUT_MS)
        const stop = () => one.abort('cancelled')
        mine.signal.addEventListener('abort', stop, { once: true })
        let r: JobPreview | { status: 'pending' } | null = null
        try {
          r = await post<JobPreview | { status: 'pending' }>('/jobs/preview', { lat, lon: lng }, one.signal)
        } catch (e) {
          if (mine.signal.aborted) throw e
          if (!(one.signal.aborted && one.signal.reason === 'timeout')) throw e          // a slow ask is just asked again
        } finally {
          clearTimeout(kill)
          mine.signal.removeEventListener('abort', stop)
        }
        if (ctrl !== mine) return
        if (r && r.status !== 'pending') {
          const preview = r as JobPreview
          const same = streetKey(get().preview) === streetKey(preview)
          const rs = get().restore
          set({ preview, loading: false, startedAt: null, ...(same ? {} : { trim: null, anyway: false, include: false }),
            ...(rs && preview.status !== 'partial' ? { trim: rs.trim, include: rs.include, anyway: true, restore: null, step: 'coverage' as FlowStep } : {}) })
          // the road is shown; its full name / length are still loading: keep asking quietly and swap them in
          if (preview.status !== 'partial' || performance.now() - t0 > DETAILS_LIMIT_MS) return
        } else if (performance.now() - t0 > FIND_LIMIT_MS) {
          set({ loading: false, startedAt: null, error: { kind: 'busy', message: BUSY } })
          return
        }
        await sleep(800, mine.signal)
        if (mine.signal.aborted) return
      }
    } catch (e) {
      if (ctrl !== mine) return                                   // replaced by a newer click
      if (mine.signal.aborted) { set({ loading: false, startedAt: null }); return }
      const err = e instanceof ApiError ? e : null
      set({ loading: false, startedAt: null, error: !err ? { kind: 'other', message: 'Could not look up the street.' }
        : err.status === 503 || err.status === 504 ? { kind: 'busy', message: err.offline ? 'Offline: looking up streets needs the server.' : BUSY }
          : err.status === 422 ? { kind: 'no_road', message: 'No road here. Point at a street with a blue line and click.' }
            : err.status === 0 ? { kind: 'offline', message: 'The server is not reachable.' }
              : err.status === 403 ? { kind: 'outside', message: err.message.replace(/^Not allowed:\s*/, '') }
              : err.status >= 500 ? { kind: 'other', message: 'Couldn’t prepare this street. Try again in a moment.' }
                : { kind: 'other', message: err.message } })
    } finally {
      if (ctrl === mine) ctrl = null
    }
  },
  retry: async () => { const at = get().clickAt; if (at) await get().pick(at.lat, at.lng) },
  cancelPick: () => { ctrl?.abort('cancelled'); ctrl = null; set({ loading: false, startedAt: null }) },
  start: async () => {
    const { clickAt: at, trim, preview, cap, include, request } = get()
    if (!at) return
    set({ loading: true, error: null })
    // a trimmed stretch goes with the click; the backend checks it lies on the street and builds the polygon from it
    const m = trim && preview && !include ? mainLine(preview.lines) : null
    const lines = m && trim ? { type: 'LineString', coordinates: slice(m, trim.a, trim.b) } : undefined
    try {
      const r = await post<{ job: JobFull; worker_online: boolean }>('/jobs', { lat: at.lat, lon: at.lng, ...(lines ? { lines } : {}),
        ...(include && preview?.elsewhere ? { include_elsewhere: true } : {}), ...(cap != null ? { cost_cap_usd: cap } : {}),
        ...(request ? { request_id: request.id } : {}) })
      set({ job: r.job, workerOnline: r.worker_online, loading: false, preview: null, estimate: null, step: 'pick', request: null })
      get().poll()
      useUi.getState().setAnalyse(false)
    } catch (e) {
      const offline = e instanceof ApiError && e.offline
      set({ loading: false, error: { kind: offline ? 'offline' : 'other', message: offline
        ? 'Offline data mode: the database is unreachable, so new analyses can’t be queued (read-only).'
        : !(e instanceof ApiError) ? 'Could not queue the analysis'
          : e.status === 0 ? 'The server isn’t answering. Try again in a moment.'
            : e.status >= 500 && e.status !== 503 ? 'Couldn’t queue this street. Try again in a moment.' : e.message } })
    }
  },
  startAt: async (lat, lng) => {
    const { cap, request } = get()
    set({ loading: true, error: null })
    try {
      const r = await post<{ job: JobFull; worker_online: boolean }>('/jobs', { lat, lon: lng, ...(cap != null ? { cost_cap_usd: cap } : {}),
        ...(request ? { request_id: request.id } : {}) })
      set({ job: r.job, workerOnline: r.worker_online, loading: false, preview: null, estimate: null, step: 'pick', request: null, wards: [] })
      get().poll()
      useUi.getState().setAnalyse(false)
    } catch (e) {
      set({ loading: false, error: { kind: e instanceof ApiError && e.offline ? 'offline' : 'other', message: e instanceof ApiError ? e.message : 'Could not queue the analysis' } })
    }
  },
  cancelJob: async () => {
    const j = get().job
    if (!j) return
    try {
      const r = await post<{ job: JobFull }>(`/jobs/${j.id}/cancel`, {})
      set({ job: r.job })
    } catch (e) { set({ error: { kind: 'other', message: e instanceof ApiError ? e.message : 'Could not cancel' } }) }
  },
  approveJob: async () => {
    const j = get().job
    if (!j) return
    try {
      const r = await post<{ job: JobFull; worker_online: boolean }>(`/jobs/${j.id}/approve`, {})
      set({ job: r.job, workerOnline: r.worker_online, error: null })
    } catch (e) { set({ error: { kind: 'other', message: e instanceof ApiError ? e.message : 'Could not approve' } }) }
  },
  retryJob: async () => {
    const j = get().job
    if (!j) return
    try {
      const r = await post<{ job: JobFull; worker_online: boolean }>(`/jobs/${j.id}/retry`, {})
      set({ job: r.job, workerOnline: r.worker_online, error: null })
    } catch (e) { set({ error: { kind: 'other', message: e instanceof ApiError ? e.message : 'Could not retry' } }) }
  },
  reset: () => { ctrl?.abort('cancelled'); ctrl = null; set({ clickAt: null, preview: null, loading: false, startedAt: null, error: null, anyway: false, trim: null, include: false, step: 'pick', by: 'street', wards: [], request: null, restore: null }) },
  poll: async () => {
    const j = get().job
    if (!j) return
    try {
      const r = await api<{ job: JobFull; worker_online: boolean; estimate: JobEstimate | null }>(`/jobs/${j.id}`)
      set({ job: r.job, workerOnline: r.worker_online, estimate: r.estimate })
    } catch { /* keep last state */ }
  },
}))

/** one street = the same OSM ways (or, for a street of an analysed area, the same name and length): a second click on it
 *  keeps the camera and the trim (P7.1) */
export const streetKey = (p: JobPreview | null | undefined) =>
  !p ? null : (p.way_ids?.length ? [...p.way_ids].sort((a, b) => a - b).join(',') : `${p.street}|${p.length_m}`)
    // D57: the way ids cover every piece of the name; two pieces of it are two streets (own camera, own trim)
    + (p.elsewhere ? `|piece ${p.length_m}` : '')
/** D57: the lines to analyse: the clicked piece, plus the rest of the same name when the person included it */
export const pickedLines = (p: JobPreview | null | undefined, include: boolean) =>
  !p?.lines ? null : include && p.elsewhere ? { ...p.lines, coordinates: [...p.lines.coordinates, ...p.elsewhere.lines.coordinates] } : p.lines

/** Fix 1: the lines the coverage check and a request use: the clicked piece (trimmed), or it plus the rest of the name */
export function checkedLines(p: JobPreview | null | undefined, trim: { a: number; b: number } | null, include: boolean): GeoJSON.LineString | GeoJSON.MultiLineString | null {
  if (!p?.lines) return null
  if (include && p.elsewhere) return pickedLines(p, true) as GeoJSON.MultiLineString
  const m = trim ? mainLine(p.lines) : null
  return m && trim ? { type: 'LineString', coordinates: slice(m, trim.a, trim.b) as GeoJSON.Position[] } : p.lines
}
