/** D74: Analysis requests. A zonal office asks Head office to analyse a street in its zone (from the map: "Request
 *  analysis"); Head office approves or declines it, runs the existing Analyse step itself, then marks it done.
 *  Approving starts nothing (no analysis, no Street View, no cloud model). Head office: its corporation; a zonal office:
 *  its zone (the API decides). */
import { useQueryClient } from '@tanstack/react-query'
import { useMap } from '@vis.gl/react-google-maps'
import { Check, Crosshair, Loader2, MapPinPlus, X } from 'lucide-react'
import { useState } from 'react'
import { useCan, useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { decideRequest, doneRequest, useRequests, type AnalysisRequest, type ReqStatus } from '@/api/requests'
import { whenText } from '@/api/workorders'
import { useRequestPick } from '@/components/RequestAnalysis'
import { cn, fmt } from '@/lib/utils'
import { flyTo } from '@/map/camera'
import { useUi } from '@/store/ui'

const ORDER: ReqStatus[] = ['requested', 'approved', 'declined', 'done']
const TILE: Record<ReqStatus, string> = { requested: 'Waiting', approved: 'Approved', declined: 'Declined', done: 'Done' }
const TONE: Record<ReqStatus, string> = { requested: 'var(--ns-sodium)', approved: 'var(--ns-discrepancy)', declined: 'var(--ns-ink3)', done: 'var(--ns-matched)' }

export default function Requests() {
  const me = useMe().data?.user
  const can = useCan()
  const q = useRequests()
  const [f, setF] = useState<ReqStatus | null>(null)
  const head = me?.role === 'head'
  const rows = (q.data?.rows ?? []).filter((r) => !f || r.status === f)
  return (
    <div className="h-full overflow-y-auto px-5 py-7 md:px-8">
      <div className="mx-auto max-w-[1240px]">
        <div className="t-micro">Analysis requests · {head ? 'Head office' : 'Zonal office'}</div>
        <div className="mb-1 mt-2 flex flex-wrap items-end gap-4">
          <h1 className="t-display">Analysis requests</h1>
          <span className="flex-1" />
          {can.request_analysis && (
            <button className="btn btn-solid h-9" onClick={() => { useUi.getState().go('explore'); useRequestPick.getState().start() }}>
              <MapPinPlus /> Request on the map</button>
          )}
        </div>
        <p className="t-small ink2 mb-5 max-w-[880px]">
          {head
            ? 'Zonal offices ask for a street in their zone to be analysed. Approving starts nothing by itself: open the street in Analyse, run it as usual, then mark the request done.'
            : `Ask Head office to analyse a street in ${me?.zone_name ?? 'your'} zone: pick it on the map and add a note. Head office approves or declines it, and marks it done once analysed.`}
        </p>
        {q.data && (
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(5,minmax(104px,1fr))]" aria-label="Counts by status">
            <Tile label="All" n={Object.values(q.data.counts).reduce((a, b) => a + b, 0)} on={!f} onClick={() => setF(null)} />
            {ORDER.map((s) => <Tile key={s} label={TILE[s]} n={q.data.counts[s]} on={f === s} alert={s === 'requested' && head && q.data.counts[s] > 0} onClick={() => setF(f === s ? null : s)} />)}
          </div>
        )}
        {q.isPending ? <p className="t-small ink3 rule-t pt-3">Loading…</p> : q.isError ? <p className="t-small ink2 rule-t pt-3">{(q.error as Error).message}</p>
          : !rows.length ? (
            <div className="rule-t pt-6"><p className="t-body ink2">{f ? 'No requests with this status.' : head ? 'No analysis requests yet.' : 'You haven’t requested an analysis yet.'}</p></div>
          ) : (
            <ul className="flex flex-col" aria-label="Analysis requests">
              {rows.map((r) => <Row key={r.id} r={r} head={head} />)}
            </ul>
          )}
      </div>
    </div>
  )
}

function Tile({ label, n, on, alert, onClick }: { label: string; n: number; on: boolean; alert?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cn('cursor-pointer rounded-[var(--ns-r-control)] px-3 py-2 text-left transition-colors hover:bg-line', on && 'bg-accent-soft')}
      style={{ boxShadow: `inset 0 0 0 1px ${on ? 'var(--ns-sodium)' : 'var(--ns-line-strong)'}` }}>
      <div className="t-data text-[22px] leading-none" style={alert ? { color: 'var(--ns-sodium)' } : undefined}>{fmt.format(n)}</div>
      <div className="t-small ink2 mt-1 truncate">{label}</div>
    </button>
  )
}

function Row({ r, head }: { r: AnalysisRequest; head: boolean }) {
  const qc = useQueryClient()
  const map = useMap('main')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const run = async (k: string, f: () => Promise<unknown>) => {
    setBusy(k); setErr(null)
    try { await f(); await qc.invalidateQueries({ queryKey: ['requests'] }) } catch (e) { setErr(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(null) }
  }
  /** the existing Analyse step, at the requested street (nothing is started: Head office clicks the street as usual) */
  const openAnalyse = () => {
    const ui = useUi.getState()
    ui.go('explore')
    ui.setAnalyse(true)
    if (map) flyTo(map, { center: { lat: r.lat, lng: r.lon }, zoom: 17.2, tilt: 0, heading: 0 }, { instant: ui.flat })
  }
  const showOnMap = () => {
    const ui = useUi.getState()
    ui.go('explore')
    if (map) flyTo(map, { center: { lat: r.lat, lng: r.lon }, zoom: 17.2, tilt: 0, heading: 0 }, { instant: ui.flat })
  }
  return (
    <li className="rule-t grid grid-cols-1 gap-3 py-4 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="t-data text-[15px] font-[600]">{r.number}</span>
          <span className="t-micro rounded-[var(--ns-r-hair)] px-1.5 py-0.5" style={{ color: TONE[r.status], boxShadow: `inset 0 0 0 1px ${TONE[r.status]}` }}>{r.status_label}</span>
        </div>
        <h2 className="t-title mt-1" style={{ fontSize: 19 }}>{r.street}</h2>
        <p className="t-small ink2 mt-0.5">{[r.ward_name, r.zone_name ? `${r.zone_name} zone` : null].filter(Boolean).join(' · ')}</p>
        {r.note && <p className="t-body mt-2 max-w-[720px]">“{r.note}”</p>}
        <p className="t-small ink3 mt-2">Requested by {r.requested_by ?? '—'}, {whenText(r.created_at)}
          {r.decided_by && <> · {r.status === 'declined' ? 'declined' : 'approved'} by {r.decided_by}, {whenText(r.decided_at)}</>}
          {r.done_by && <> · done by {r.done_by}, {whenText(r.done_at)}</>}</p>
        {r.decision_note && <p className="t-small ink2 mt-1">Head office: “{r.decision_note}”</p>}
      </div>
      <div className="flex flex-col gap-2 md:items-stretch">
        <button className="btn btn-line h-9 justify-center" onClick={showOnMap}><Crosshair /> Show on the map</button>
        {head && r.status === 'requested' && (
          <>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note to the zonal office (optional)" aria-label="Note to the zonal office"
              className="h-9 rounded-[var(--ns-r-control)] bg-transparent px-2.5 text-[15px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-solid h-9 justify-center" disabled={!!busy} onClick={() => run('approve', () => decideRequest(r.id, 'approve', note))}>
                {busy === 'approve' ? <Loader2 className="animate-spin" /> : <Check />} Approve</button>
              <button className="btn btn-line h-9 justify-center" disabled={!!busy} onClick={() => run('decline', () => decideRequest(r.id, 'decline', note))}>
                {busy === 'decline' ? <Loader2 className="animate-spin" /> : <X />} Decline</button>
            </div>
          </>
        )}
        {head && r.status === 'approved' && (
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-sodium h-9 justify-center" onClick={openAnalyse}>Open in Analyse</button>
            <button className="btn btn-line h-9 justify-center" disabled={!!busy} onClick={() => run('done', () => doneRequest(r.id))}>
              {busy === 'done' ? <Loader2 className="animate-spin" /> : <Check />} Mark done</button>
          </div>
        )}
        {err && <p role="alert" className="t-small" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      </div>
    </li>
  )
}
