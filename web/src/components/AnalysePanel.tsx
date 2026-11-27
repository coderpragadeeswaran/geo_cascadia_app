/** Fix 1 — the ONE analysis flow, on the map, for Head office and zonal offices (CLAUDE.md §9.4.1, design pass B §3).
 *  A card docked on the right walks through three steps with Back / Next:
 *    1 Pick      — click a street with a blue Street View line (the snapped street is drawn, end dots trim it, "continues
 *                  elsewhere" can be included, "Already analysed in …" offers Open), or type ward numbers (a shortcut).
 *                  Next stays off until something is picked, with a plain hint why.
 *    2 Coverage  — OpenStreetMap buildings against Microsoft's footprints, and Street View km from free metadata look-ups
 *                  (POST /setup/coverage: the one source of these numbers, also used by City setup). No photo is bought.
 *    3 Cost      — photos, time, and Google / Amazon Nova / EC2 separately (a street: the pipeline's own camera planner,
 *                  P7.2; wards: the measured per-km rates). Then by role: Head office "Start" (POST /jobs, cost cap and
 *                  approval as before) — or a zonal office "Send request" (POST /requests → Head office's Requests page).
 *  Head office opens an approved request here pre-picked (Requests → "Start on the map"); its Start links the job.
 *  After Start the job card shows honest states (no worker online is "queued, waiting", never a spinner); when done the
 *  map flies to the new area. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMap } from '@vis.gl/react-google-maps'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Building2, Check, Loader2, Map as MapIcon, Rocket, Send, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMe } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import type { JobEstimate, PlanStatus } from '@/api/p5'
import { post, useAreas } from '@/api/queries'
import { sendRequest, type AnalysisRequest } from '@/api/requests'
import { checkCoverage, estimateArea, type AreaPick, type Coverage } from '@/api/setup'
import { REDUCED } from '@/components/DueChip'
import { deviceWord, JOB_STAGES, jobStatus, minutesParts, planSlowText, planTooSlow, shortArea, STAGE_PLAIN, stageLine, timeLeft } from '@/lib/labels'
import { cn, fmt } from '@/lib/utils'
import { checkedLines, pickedLines, streetKey, useAnalyse, type FlowStep } from '@/map/analyse'
import { flyToBounds } from '@/map/MapView'
import { mainLine, MIN_STRETCH_M, slice } from '@/map/trim'
import { useUi } from '@/store/ui'

const STAGES = JOB_STAGES
const card = 'sheet pointer-events-auto w-[min(470px,92vw)] px-5 py-4'
const STEPS: { k: FlowStep; label: string }[] = [{ k: 'pick', label: 'Pick' }, { k: 'coverage', label: 'Coverage' }, { k: 'cost', label: 'Cost' }]
const errText = (e: unknown) => (e instanceof ApiError ? e.message.replace(/^Not allowed:\s*/, '') : 'The server didn’t answer. Try again in a moment.')

/** extras F4: "outside this area" when most of the continuation lies beyond the analysed area the click is in */
export function continuesText(el: { outside_area?: { name: string } | null }) {
  return el.outside_area ? 'This street continues outside this area' : 'This street continues elsewhere'
}

/** P7.2: the estimate for what will be analysed, from the pipeline's own camera planner. The preview starts planning the
 *  whole street; a trimmed stretch is planned again (debounced) while the end dots move. Planning runs on the backend
 *  (free Street View metadata calls + OpenStreetMap), so the sheet polls it and keeps the last finished estimate,
 *  dimmed, meanwhile. Start never waits for it. */
function usePlanEstimate() {
  const preview = useAnalyse((s) => s.preview)
  const trim = useAnalyse((s) => s.trim)
  const clickAt = useAnalyse((s) => s.clickAt)
  const include = useAnalyse((s) => s.include && !!s.preview?.elsewhere)
  const [st, setSt] = useState<PlanStatus | null>(null)
  const [last, setLast] = useState<JobEstimate | null>(null)
  const [nonce, setNonce] = useState(0)
  const main = useMemo(() => mainLine(preview?.lines), [preview])
  const stretch = trim && main ? slice(main, Math.round(trim.a), Math.round(trim.b)) : null
  const stretchKey = stretch ? JSON.stringify(stretch) : null
  useEffect(() => { setLast(null) }, [preview])
  // which planning to follow: the preview's (whole street) or a trimmed stretch's
  useEffect(() => {
    if (!preview) { setSt(null); return }
    if ((!stretchKey && !include) || !clickAt) { setSt(nonce ? null : preview.plan_estimate); if (!nonce) return }
    let off = false
    const t = setTimeout(() => {
      // D57: both pieces included → the backend plans the clicked piece + the rest of the name (no trim then)
      post<PlanStatus>('/jobs/plan-estimate', { lat: clickAt!.lat, lon: clickAt!.lng, ...(include ? { include_elsewhere: true } : {}),
        ...(stretchKey && !include ? { lines: { type: 'LineString', coordinates: JSON.parse(stretchKey) } } : {}) })
        .then((r) => { if (!off) setSt(r) }).catch(() => { if (!off) setSt({ key: '', status: 'failed', error: 'Could not plan this stretch.' }) })
    }, stretchKey ? 600 : 0)
    return () => { off = true; clearTimeout(t) }
  }, [preview, stretchKey, clickAt, nonce, include])
  // poll while planning
  useEffect(() => {
    if (st?.status === 'done' && st.estimate) setLast(st.estimate)
    if (st?.status !== 'running' || !st.key || planTooSlow(st)) return      // F3: stop waiting after PLAN_WAIT_S
    const t = setTimeout(() => {
      api<PlanStatus>(`/jobs/plan-estimate/${st.key}`).then((r) => setSt((cur) => (cur?.key === r.key ? r : cur))).catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [st])
  return { st, est: st?.status === 'done' ? st.estimate ?? null : last, busy: st?.status === 'running' && !planTooSlow(st),
    slow: planTooSlow(st), retry: () => setNonce((n) => n + 1) }
}

/** P7.2: the job's cost cap (default from the backend, $2). Above it the worker pauses the job for approval before any
 *  photo is bought; the estimate says which side of the cap it is on. */
function CostCap({ total, fallback }: { total: number | null; fallback: number }) {
  const cap = useAnalyse((s) => s.cap) ?? fallback
  const [text, setText] = useState(cap.toFixed(2))
  useEffect(() => { setText(cap.toFixed(2)) }, [cap])
  const commit = () => {
    const v = Number(text)
    if (Number.isFinite(v) && v > 0 && v <= 100) useAnalyse.setState({ cap: Math.round(v * 100) / 100 })
    else setText(cap.toFixed(2))
  }
  const over = total != null && total > cap
  return (
    <div className="t-small mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
      <label htmlFor="cost-cap" className="ink2">Cost cap $</label>
      <input id="cost-cap" inputMode="decimal" className="t-data w-[72px] rounded-[var(--ns-r-control)] bg-transparent px-2 py-0.5"
        style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} value={text} onChange={(e) => setText(e.target.value)}
        onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} aria-describedby="cost-cap-note" />
      <span id="cost-cap-note" className={over ? '' : 'ink3'} style={over ? { color: 'var(--ns-sodium)' } : undefined}>
        {over ? 'Over the cap: waits for your approval first.' : 'Over it, it waits for your approval.'}</span>
    </div>
  )
}

const DOCK_W = 360
/** the compact card's time: "≈ 3 min", "< 1 min" (never "0") */
function minutesShort(m: number | null | undefined) {
  const [v, u] = minutesParts(m)
  return v === '—' ? v : `${v.startsWith('<') ? v : `≈ ${v}`} ${u.startsWith('minute') ? 'min' : u}`
}
const usd = (v: number | null | undefined, small = false) => (v == null ? '—' : `$${v.toFixed(small && v > 0 && v < 0.01 ? 4 : 2)}`)
const parseWards = (t: string) => [...new Set(t.split(/[^\d]+/).filter(Boolean).map(Number).filter((n) => n > 0 && n <= 300))].sort((a, b) => a - b)

/** what the coverage check and the ward estimate are asked about (one key per pick, so a new pick checks again) */
function usePickBody(): AreaPick | null {
  const by = useAnalyse((s) => s.by)
  const wards = useAnalyse((s) => s.wards)
  const p = useAnalyse((s) => s.preview)
  const trim = useAnalyse((s) => s.trim)
  const include = useAnalyse((s) => s.include)
  return useMemo(() => {
    if (by === 'wards') return wards.length ? { wards } : null
    const lines = p && p.status !== 'partial' ? checkedLines(p, trim, include) : null
    return lines ? { lines, name: p!.street } : null
  }, [by, wards, p, trim, include])
}

export function AnalysePanel() {
  const on = useUi((s) => s.analyse)
  const a = useAnalyse()
  const qc = useQueryClient()
  const map = useMap('main')
  const status = a.job?.status
  useEffect(() => {
    if (!status || !['queued', 'running', 'needs_approval', 'expired_token'].includes(status)) return
    const t = setInterval(() => useAnalyse.getState().poll(), 4000)
    return () => clearInterval(t)
  }, [status])
  // done: the new area joins the list, the map flies there and the job card closes (the area's own card takes over)
  const doneSlug = status === 'done' ? a.job?.area_slug ?? null : null
  useEffect(() => {
    if (!doneSlug) return
    let off = false
    qc.invalidateQueries({ queryKey: ['jobs'] })
    qc.refetchQueries({ queryKey: ['areas'] }).then(() => {
      if (off) return
      useUi.getState().setArea(doneSlug)
      useAnalyse.setState({ job: null, preview: null, clickAt: null, estimate: null })
    })
    return () => { off = true }
  }, [doneSlug, qc])

  const p = a.preview
  const both = a.include && !!p?.elsewhere
  // P7.1: frame the snapped street ONCE when a street is selected, so its highlight is in view beside the card. Clicking
  // the same street again, trimming it or the estimate arriving never moves the camera; only another street does.
  const fitted = useRef<string | null>(null)
  const key = streetKey(p) && `${streetKey(p)}|${both ? 'both' : 'one'}`
  useEffect(() => {
    if (!key) fitted.current = null
    if (!map || !p?.lines?.coordinates.length || !key || fitted.current === key) return
    fitted.current = key
    const pts = pickedLines(p, both)!.coordinates.flat()
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1])
    flyToBounds(map, [Math.min(...xs) - 0.0003, Math.min(...ys) - 0.0003, Math.max(...xs) + 0.0003, Math.max(...ys) + 0.0003], { maxZoom: 17.2, rightPx: DOCK_W + 32 })
  }, [map, p, key, both])
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 bottom-9 z-30 flex justify-center">
        <AnimatePresence mode="wait">{!on && a.job && <JobCard key="job" />}</AnimatePresence>
      </div>
      <div className="pointer-events-none absolute inset-0 z-30">
        <AnimatePresence>{on && <Flow key="flow" />}</AnimatePresence>
      </div>
    </>
  )
}

/** the docked card: header with the three steps, the step's body (scrolls), Back / Next or the final action */
function Flow() {
  const me = useMe().data?.user
  const zonal = me?.role === 'zonal'
  const a = useAnalyse()
  const body = usePickBody()
  const [sent, setSent] = useState<AnalysisRequest | null>(null)
  const leave = () => { useUi.getState().setAnalyse(false); a.reset() }
  // Esc leaves the flow from any step (not while typing in it)
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || (ev.target as HTMLElement)?.closest?.('input, textarea')) return
      useUi.getState().setAnalyse(false); useAnalyse.getState().reset()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const i = STEPS.findIndex((s) => s.k === a.step)
  const p = a.preview
  // what still stops "Next" on the pick step, in plain words (null = ready)
  const blocker = a.step !== 'pick' ? null
    : a.by === 'wards' ? (a.wards.length ? null : 'Type one or more ward numbers first.')
      : a.loading ? 'Finding the street…'
        : !p ? 'Click a street on the map first.'
          : p.osm_details === false ? 'Still finding the full street…'
            : (p.already?.length ?? 0) > 0 && !a.anyway ? 'This street is already analysed: open it, or choose “Analyse anyway”.' : null
  return (
    <motion.div initial={REDUCED ? false : { opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.2 }}
      className="sheet pointer-events-auto absolute right-4 top-[68px] flex max-h-[calc(100%-250px)] min-h-[260px] flex-col" style={{ width: DOCK_W }}
      role="dialog" aria-label={zonal ? 'Request analysis' : 'Analyse'} data-analyse-flow={a.step}>
      <div className="flex items-start justify-between gap-2 px-4 pt-3">
        <div className="min-w-0">
          <div className="t-micro">{zonal ? 'Request analysis' : 'Analyse'}{a.request ? ` · ${a.request.number}` : ''}</div>
          <ol className="mt-1.5 flex items-center gap-1.5" aria-label="Steps">
            {STEPS.map((s, j) => (
              <li key={s.k} className="flex items-center gap-1.5" aria-current={j === i ? 'step' : undefined}>
                <span className="t-data flex size-5 items-center justify-center rounded-full text-[11px] transition-colors duration-200"
                  style={{ background: j <= i ? 'var(--ns-sodium)' : 'transparent', color: j <= i ? 'var(--ns-bg0)' : 'var(--ns-ink3)',
                    boxShadow: j <= i ? undefined : 'inset 0 0 0 1px var(--ns-line-strong)' }}>{j < i ? <Check className="size-3" /> : j + 1}</span>
                <span className={cn('t-small', j === i ? 'font-[620]' : 'ink3')}>{s.label}</span>
                {j < STEPS.length - 1 && <span className="mx-0.5 h-px w-3" style={{ background: 'var(--ns-line-strong)' }} aria-hidden />}
              </li>
            ))}
          </ol>
        </div>
        <button className="btn btn-icon -mr-1.5" onClick={leave} aria-label="Close (Esc)"><X /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2 pt-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={a.step} initial={REDUCED ? false : { opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.16 }}>
            {a.step === 'pick' ? <PickStep zonal={zonal} zone={me?.zone_name ?? null} />
              : a.step === 'coverage' ? <CoverageStep body={body} />
                : <CostStep body={body} zonal={zonal} sent={sent} onSent={setSent} />}
          </motion.div>
        </AnimatePresence>
      </div>
      {!sent && (
        <div className="rule-t flex items-center justify-between gap-2 px-4 py-2.5">
          {i === 0 ? <button className="btn" onClick={leave}>Cancel</button>
            : <button className="btn btn-line" onClick={() => a.setStep(STEPS[i - 1].k)}><ArrowLeft className="size-4" /> Back</button>}
          {a.step === 'pick' && <NextButton to="coverage" label="Next: coverage" blocked={blocker} />}
          {a.step === 'coverage' && <CoverageNext body={body} />}
        </div>
      )}
    </motion.div>
  )
}

function NextButton({ to, label, blocked }: { to: FlowStep; label: string; blocked: string | null }) {
  return (
    <div className="flex min-w-0 flex-col items-end">
      <button className="btn btn-solid gc-press" disabled={!!blocked} onClick={() => useAnalyse.getState().setStep(to)} data-flow-next={to}
        aria-describedby={blocked ? 'flow-hint' : undefined}>{label} <ArrowRight className="size-4" /></button>
      {blocked && <span id="flow-hint" className="t-small ink3 mt-1 max-w-[220px] text-right leading-snug">{blocked}</span>}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 1 · pick
function PickStep({ zonal, zone }: { zonal: boolean; zone: string | null }) {
  const a = useAnalyse()
  const [wardText, setWardText] = useState(a.wards.join(', '))
  useEffect(() => { setWardText(a.wards.join(', ')) }, [a.by]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <div className="flex gap-1.5" role="tablist" aria-label="How to pick">
        {(['street', 'wards'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={a.by === k} onClick={() => a.by !== k && a.setBy(k)}
            className={cn('btn h-8 gc-press', a.by === k ? 'btn-solid' : 'btn-line')} data-flow-by={k}>
            {k === 'street' ? <><MapIcon className="size-4" /> On the map</> : <>Ward numbers</>}</button>
        ))}
      </div>
      {a.by === 'wards' ? (
        <div className="mt-3">
          <label className="t-micro" htmlFor="flow-wards">Ward numbers</label>
          <input id="flow-wards" value={wardText} placeholder="e.g. 29, 30" inputMode="numeric" autoFocus data-flow-wards
            className="mt-1.5 h-10 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[15px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}
            onChange={(e) => { setWardText(e.target.value); a.setWards(parseWards(e.target.value)) }} />
          <p className="t-small ink3 mt-1.5">{zonal ? `Wards of ${zone ?? 'your'} zone only. ` : ''}Every drivable street in them is checked. Needs exact ward boundaries.</p>
        </div>
      ) : <StreetPick />}
    </div>
  )
}

function StreetPick() {
  const a = useAnalyse()
  const map = useMap('main')
  const { data: areas } = useAreas()
  const p = a.preview
  const both = a.include && !!p?.elsewhere
  const trimmable = (mainLine(p?.lines)?.length ?? 0) >= MIN_STRETCH_M * 2
  const already = p?.already ?? []
  const openExisting = (slug: string, street: string) => {
    const ui = useUi.getState()
    a.reset(); ui.setAnalyse(false)
    if (ui.area !== slug) ui.setArea(slug)
    setTimeout(() => {
      useUi.getState().selectStreet(street)
      const ar = areas?.find((x) => x.slug === slug)
      if (map && ar && !p?.lines) flyToBounds(map, ar.bbox)
    }, ui.area !== slug ? 900 : 0)
  }
  if (!p) {
    return (
      <div className="mt-3" role="status" aria-live="polite">
        {a.loading && a.startedAt != null ? (
          <div className="flex items-center gap-3"><Loader2 className="size-4 shrink-0 animate-spin sodium" /><p className="flex-1">Finding street…</p>
            <button className="btn btn-line h-8" onClick={() => a.cancelPick()}>Cancel</button></div>
        ) : a.error ? (
          <div className="flex items-start gap-3">
            <p className="t-small flex-1" style={{ color: a.error.kind === 'busy' ? 'var(--ns-sodium)' : 'var(--ns-no-record)' }}>{a.error.message}</p>
            {a.error.kind === 'busy' && a.clickAt && <button className="btn btn-line h-8" onClick={() => a.retry()}>Try again</button>}
          </div>
        ) : (
          <p className="t-body">Click a street with a <b style={{ color: '#4fa3ff' }}>blue</b> Street View line on the map.</p>
        )}
      </div>
    )
  }
  return (
    <div className="mt-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="t-title">{p.street}</div>
          <div className="t-small ink2 mt-0.5">
            {both ? <><span className="t-data">{fmt.format(p.length_m + p.elsewhere!.length_m)} m</span>{p.elsewhere!.pieces > 0 && !p.elsewhere!.joins ? ` in ${p.elsewhere!.pieces + 1} separate pieces` : ' in total'}</>
              : a.trim ? <><span className="t-data">{fmt.format(Math.round(a.trim.b - a.trim.a))} m</span> of {fmt.format(p.length_m)} m · <button className="link" onClick={() => a.setTrim(null)}>whole street</button></>
                : <span className="t-data">{fmt.format(p.length_m)} m</span>} · highlighted on the map
          </div>
        </div>
        <button className="btn btn-icon -mr-1.5" onClick={() => a.reset()} aria-label="Pick another street"><X /></button>
      </div>
      {p.elsewhere && (
        <label className="t-small mt-2 flex cursor-pointer items-center gap-2">
          <button type="button" role="switch" aria-checked={both} onClick={() => a.setInclude(!both)}
            aria-label={`${continuesText(p.elsewhere)} (${fmt.format(p.elsewhere.length_m)} m) — include it?`}
            className="relative h-[18px] w-[32px] shrink-0 rounded-full transition-colors"
            style={{ background: both ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }}>
            <span className="absolute top-[2px] size-[14px] rounded-full bg-[var(--ns-bg2)] transition-[left]" style={{ left: both ? 16 : 2 }} />
          </button>
          <span>{continuesText(p.elsewhere)} (<span className="t-data">{fmt.format(p.elsewhere.length_m)} m</span>) — include it?</span>
        </label>
      )}
      <p className="t-small ink3 mt-1">{both ? 'Trimming is off while the rest of the street is included.' : trimmable ? 'Drag the orange end dots to trim. Click another street to change.' : 'Click another street to change.'}</p>
      {p.note && <p className="t-small mt-2" style={{ color: 'var(--ns-sodium)' }}>{p.note}</p>}
      {p.osm_details === false && !p.note && <p className="t-small ink2 mt-2 flex items-center gap-2" role="status"><Loader2 className="size-3.5 animate-spin sodium" /> Finding the full street…</p>}
      {a.loading && a.startedAt != null && <p className="t-small ink2 mt-2 flex items-center gap-2" role="status"><Loader2 className="size-3.5 animate-spin sodium" /> Finding street…</p>}
      {!a.loading && a.error && <p className="t-small mt-2" style={{ color: a.error.kind === 'busy' ? 'var(--ns-sodium)' : 'var(--ns-no-record)' }}>{a.error.message}</p>}
      {already.length > 0 && !a.anyway && (
        <div className="mt-3 border-l-2 pl-3" style={{ borderColor: 'var(--ns-sodium)' }}>
          <p>Already analysed in <b>{shortArea(already[0].area)}</b>{already[0].street !== p.street ? <> as <b>{already[0].street}</b></> : null}.</p>
          <p className="t-small ink3 mt-0.5">{already[0].by === 'way_ids' ? 'The same road.' : `${Math.round(already[0].overlap * 100)}% of it runs along an analysed street.`}</p>
          <div className="mt-2.5 flex gap-2">
            <button className="btn btn-solid h-8" onClick={() => openExisting(already[0].slug, already[0].street)}>Open</button>
            <button className="btn btn-line h-8" onClick={() => useAnalyse.setState({ anyway: true })}>Analyse anyway</button>
          </div>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 2 · coverage
/** one cached check per pick: Back / Next never repeats it; another street or other wards check again */
function useCoverage(body: AreaPick | null, on: boolean) {
  return useQuery({ queryKey: ['flow-coverage', body ? JSON.stringify(body) : null], queryFn: () => checkCoverage(body!), enabled: on && !!body,
    staleTime: 10 * 60_000, retry: false })
}

function CoverageStep({ body }: { body: AreaPick | null }) {
  const q = useCoverage(body, true)
  if (!body) return <p className="t-small ink2">Pick a street or wards first.</p>
  if (q.isPending) return <p className="t-small ink2 flex items-center gap-2" role="status"><Loader2 className="size-4 animate-spin sodium" /> Checking OpenStreetMap and Street View (free look-ups only)…</p>
  if (q.isError) return (
    <div role="alert"><p className="t-small" style={{ color: 'var(--ns-sodium)' }}>{errText(q.error)}</p>
      <button className="btn btn-line mt-2 h-8" onClick={() => q.refetch()}>Try again</button></div>
  )
  return <CoverageView r={q.data} />
}

/** the same two meters as City setup used, from the one coverage check (backend citysetup._coverage) */
export function CoverageView({ r }: { r: Coverage }) {
  const sv = r.street_view
  const svShare = sv.km_with != null && sv.km_total ? sv.km_with / sv.km_total : null
  const verdict = r.osm_share == null ? 'No building reference for this place.'
    : r.osm_share < 0.3 ? 'Few buildings are mapped here: the analysis will rely on the camera.'
      : r.osm_share < 0.7 ? 'About half the buildings are mapped; the analysis finds the rest from photos where it can.' : 'Buildings are well mapped here.'
  return (
    <div className="space-y-2.5" data-flow-coverage>
      <p className="t-small ink2">{r.label}</p>
      <Meter Icon={Building2} title="Buildings on the map" value={r.osm_share} big={`${fmt.format(r.osm_buildings)} of about ${fmt.format(r.ms_buildings)}`}
        text="OpenStreetMap outlines against Microsoft’s satellite footprints." />
      <Meter Icon={MapIcon} title="Street View" value={svShare} big={sv.km_with != null ? `${sv.km_with} of ${sv.km_total} km` : `${sv.km_total} km of street`}
        text={sv.why ?? `${sv.with} of ${sv.checked} points checked have Street View${sv.newest ? `, photos from ${sv.oldest === sv.newest ? sv.newest : `${sv.oldest} to ${sv.newest}`}` : ''}.`} />
      <p className="t-small">{verdict}</p>
      <p className="t-small ink3">Free look-ups only: no photo was bought.</p>
    </div>
  )
}

function Meter({ Icon, title, value, big, text }: { Icon: typeof Building2; title: string; value: number | null; big: string; text: string }) {
  const tone = value == null ? 'var(--ns-ink3)' : value < 0.3 ? 'var(--ns-no-record)' : value < 0.7 ? 'var(--ns-sodium)' : 'var(--ns-discrepancy)'
  return (
    <div className="rounded-[var(--ns-r-control)] p-3" style={{ background: 'var(--ns-bg2)' }}>
      <div className="t-micro flex items-center gap-1.5"><Icon className="size-3.5" aria-hidden />{title}</div>
      <div className="t-data mt-1 text-[17px] font-[680]">{big}</div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--ns-line-strong)' }} aria-hidden>
        <motion.div className="h-full rounded-full" style={{ background: tone }} initial={REDUCED ? false : { width: 0 }} animate={{ width: `${Math.round((value ?? 0) * 100)}%` }} transition={{ duration: 0.6 }} />
      </div>
      <p className="t-small ink3 mt-1.5 leading-snug">{text}</p>
    </div>
  )
}

/** Next on the coverage step: off while checking, after an error, or when there is no Street View at all */
function CoverageNext({ body }: { body: AreaPick | null }) {
  const q = useCoverage(body, true)
  const sv = q.data?.street_view
  const blocked = q.isPending ? 'Checking coverage…' : q.isError ? 'The coverage check didn’t finish: try again.'
    : sv && sv.km_with === 0 ? 'No Street View here: there is nothing to analyse. Pick another street.' : null
  return <NextButton to="cost" label="Next: cost" blocked={blocked} />
}

// ------------------------------------------------------------------------------------------------ 3 · cost and the final action
interface CostRow { photos: number | null; minutes: number | null; google: number | null; nova: number | null; ec2: number; basis: string | null; note?: string | null; total: number | null }

function CostStep({ body, zonal, sent, onSent }: { body: AreaPick | null; zonal: boolean; sent: AnalysisRequest | null; onSent: (r: AnalysisRequest | null) => void }) {
  const a = useAnalyse()
  const offline = useUi((s) => s.offline)
  const wards = a.by === 'wards'
  const plan = usePlanEstimate()                                        // a street: the pipeline's own camera planner
  const cov = useCoverage(body, true)
  const wq = useQuery({ queryKey: ['flow-estimate', body ? JSON.stringify(body) : null], queryFn: () => estimateArea(body!), enabled: wards && !!body,
    staleTime: 10 * 60_000, retry: false })
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const pe = plan.est
  const row: CostRow | null = wards ? (wq.data ? { photos: wq.data.images, minutes: wq.data.minutes_gpu, google: wq.data.google_usd, nova: wq.data.nova_usd,
    ec2: wq.data.ec2_usd, basis: wq.data.basis.text, total: (wq.data.google_usd ?? 0) + (wq.data.nova_usd ?? 0) } : null)
    : pe ? { photos: pe.street_view_images, minutes: pe.gpu_minutes, google: pe.street_view_usd, nova: pe.cloud_ai_usd, ec2: 0, basis: pe.basis, note: pe.note, total: pe.total_usd } : null
  const capFallback = a.preview?.cost_cap_usd ?? wq.data?.cap_usd ?? 2
  const startPt = wards ? wq.data?.start ?? null : null
  const otherStreets = wards ? Math.max(0, (cov.data?.streets.length ?? 1) - 1) : 0

  const send = async () => {
    const at = wards ? cov.data?.first_street : a.clickAt ? { lat: a.clickAt.lat, lon: a.clickAt.lng } : null
    if (!at) return
    setBusy(true); setErr(null)
    try {
      const r = await sendRequest(at.lat, at.lon, note, wards ? { by: 'wards', wards: a.wards }
        : { by: 'street', street: a.preview?.street ?? null, length_m: a.preview?.length_m ?? null, trim: a.trim, include_elsewhere: a.include })
      onSent(r)
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  if (sent) {
    return (
      <div role="status" data-flow-sent>
        <p className="t-title" style={{ fontSize: 18 }}><Check className="mr-1 inline size-5 sodium" />Sent to Head office · {sent.number}</p>
        <p className="t-small ink2 mt-1">{sent.street}{sent.ward_name ? ` · ${sent.ward_name}` : ''} · {sent.zone_name} zone. Head office approves or declines it; the answer shows on the Requests page.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-solid h-9" onClick={() => { useUi.getState().setAnalyse(false); a.reset(); useUi.getState().go('requests') }}>Open Requests</button>
          <button className="btn btn-line h-9" onClick={() => { onSent(null); a.reset() }}>Pick another</button>
        </div>
      </div>
    )
  }
  return (
    <div data-flow-cost>
      {row ? (
        <div className="space-y-1.5" aria-live="polite" style={{ opacity: !wards && plan.busy ? 0.6 : 1 }}>
          <div className="grid grid-cols-2 gap-2">
            <Big k="Street View photos" v={row.photos != null ? `≈ ${fmt.format(row.photos)}` : '—'} />
            <Big k="Time (GPU worker)" v={minutesShort(row.minutes)} />
          </div>
          <dl className="t-small grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-[var(--ns-r-control)] p-3" style={{ background: 'var(--ns-bg2)' }}>
            <dt className="ink2">Google (Street View photos)</dt><dd className="t-data text-right">≈ {usd(row.google)}</dd>
            <dt className="ink2">Amazon Nova (AI checks)</dt><dd className="t-data text-right">≈ {usd(row.nova, true)}</dd>
            <dt className="ink2">EC2 (website only)</dt><dd className="t-data text-right">{usd(row.ec2)}</dd>
          </dl>
          {!wards && plan.busy && <p className="t-small ink3">Updating for the trimmed stretch…</p>}
          {row.note && <p className="t-small" style={{ color: 'var(--ns-sodium)' }}>{row.note}</p>}
        </div>
      ) : (wards ? wq.isError : plan.st?.status === 'failed') ? (
        <div role="alert"><p className="t-small ink2">No estimate: {wards ? errText(wq.error) : plan.st?.error}</p>
          <button className="btn btn-line mt-2 h-8" onClick={() => (wards ? wq.refetch() : plan.retry())}>Try again</button></div>
      ) : !wards && plan.slow ? (
        <div className="flex items-start gap-3" role="status"><p className="t-small flex-1" style={{ color: 'var(--ns-sodium)' }}>{planSlowText(a.cap ?? capFallback)}</p>
          <button className="btn btn-line h-8" onClick={plan.retry}>Check again</button></div>
      ) : <p className="t-small ink2 flex items-center gap-2" role="status"><Loader2 className="size-3.5 animate-spin sodium" /> Estimating photos, time and cost…</p>}
      {row?.basis && (
        <details className="mt-2">
          <summary className="t-small ink3 cursor-pointer"><span className="link">How is this estimated?</span></summary>
          <p className="t-small ink3 mt-1">An estimate{a.trim && !wards ? ' for the shorter stretch' : ''}, not a measurement. {row.basis}</p>
        </details>
      )}
      {zonal ? (
        <div className="mt-3">
          <label className="t-micro block" htmlFor="flow-note">Note for Head office (optional)</label>
          <textarea id="flow-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Why here? e.g. new shops since last year, dark stretches"
            className="mt-1.5 w-full resize-none rounded-[var(--ns-r-control)] bg-transparent px-3 py-2 text-[15px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
          {err && <p role="alert" className="t-small mt-1.5" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
          <Final>
            <button className="btn btn-solid h-10 gc-press" disabled={busy || offline || !cov.data} onClick={send} data-flow-send>
              {busy ? <Loader2 className="animate-spin" /> : <Send />} {offline ? 'Offline — read-only' : 'Send request'}</button>
            <span className="t-small ink3">Nothing is analysed until Head office starts it.</span>
          </Final>
        </div>
      ) : (
        <div className="mt-2">
          <CostCap total={row?.total ?? null} fallback={capFallback} />
          {a.error && a.error.kind !== 'busy' && <p className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{a.error.message}</p>}
          <Final>
            {wards ? (
              <button className="btn btn-solid h-10 gc-press" disabled={a.loading || offline || !startPt} onClick={() => startPt && a.startAt(startPt.lat, startPt.lon)} data-flow-start>
                {a.loading ? <Loader2 className="animate-spin" /> : <Rocket />} {offline ? 'Offline — read-only' : `Start: ${startPt?.name ?? 'the first street'}`}</button>
            ) : (
              <button className="btn btn-solid h-10 gc-press" disabled={a.loading || offline || a.preview?.osm_details === false} onClick={() => a.start()} data-flow-start>
                {a.loading ? <Loader2 className="animate-spin" /> : <Rocket />} {offline ? 'Offline — read-only' : 'Start analysis'}</button>
            )}
            <span className="t-small ink3">{wards ? `One street at a time${otherStreets ? `: the other ${otherStreets} stay for the next run` : ''}.` : 'It waits for your approval above the cap.'}</span>
          </Final>
        </div>
      )}
    </div>
  )
}

function Final({ children }: { children: ReactNode }) {
  return <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">{children}</div>
}

function Big({ k, v }: { k: string; v: string }) {
  return <div className="rounded-[var(--ns-r-control)] p-2.5" style={{ background: 'var(--ns-bg2)' }}><div className="t-micro">{k}</div><div className="t-data mt-0.5 text-[18px] font-[680]">{v}</div></div>
}

function JobCard() {
  const { job, workerOnline, cancelJob, approveJob, retryJob, error, estimate } = useAnalyse()
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  if (!job) return null
  const close = () => useAnalyse.setState({ job: null, preview: null, clickAt: null, estimate: null })
  const st = jobStatus(job)
  const stageIdx = job.stage ? STAGES.indexOf(job.stage) : -1
  const elapsed = job.started_at ? Math.max(0, (Date.now() - new Date(job.started_at).getTime()) / 1000) : null
  const pe = job.plan_estimate
  const message = {
    queued: workerOnline ? 'Queued. The analysis starts in a few seconds.' : 'Queued. The analysis computer is not connected yet; it starts as soon as it is.',
    running: stageLine(job.stage, job.done, job.total),
    interrupted: 'Interrupted: the analysis computer stopped responding. It continues from where it stopped when it reconnects.',
    needs_approval: `This street needs about ${pe?.photos != null ? fmt.format(pe.photos) : 'more'} Street View photos${pe?.usd != null ? ` (about $${pe.usd.toFixed(2)})` : ''}, above the limit of ${pe?.cap_photos ?? '—'} photos or $${pe?.cap_usd ?? '—'} per street. Nothing has been bought yet.`,
    done: 'Done. Opening the new area…',
    failed: `Failed: ${job.message ?? 'unknown error'}${job.retryable ? '. Retry continues from the saved progress; photos already fetched are not bought again.' : ''}`,
    cancelled: 'Cancelled. Nothing was analysed.',
    no_street_view: `No usable Street View here${job.message ? `: ${job.message}` : ''}.`,
    expired_token: 'Paused: the analysis needs new access keys. It continues where it stopped once they are entered.',
    cancelling: 'Cancelling… the analysis stops within about 15 seconds and deletes what it saved.',
  }[st.key] ?? st.label
  const active = ['queued', 'running', 'needs_approval', 'expired_token'].includes(job.status)
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className={card} role="status" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><div className="t-micro">Analysis</div><div className="t-title mt-1 truncate">{job.street ?? 'New street'}</div></div>
        <span className="t-small shrink-0" style={{ color: st.color }}>{st.label}</span>
      </div>
      <p className="t-small ink2 mt-1">{message}</p>
      {job.note && ['running', 'interrupted'].includes(st.key) && <p className="t-small mt-0.5" style={{ color: 'var(--ns-sodium)' }}>{job.note}</p>}
      {st.key === 'running' && (
        <p className="t-small ink3 mt-0.5">
          {elapsed != null && <><span className="t-data">{fmtDuration(elapsed)}</span> so far</>}
          {job.device && <> · on a {deviceWord(job.device)}</>}
          {elapsed != null && timeLeft(elapsed, job.device, estimate) && <> · {timeLeft(elapsed, job.device, estimate)}</>}
        </p>
      )}
      {(st.key === 'running' || st.key === 'interrupted') && (
        <div className="mt-3 flex gap-1" aria-label={`Stage ${stageIdx + 1} of ${STAGES.length}`}>
          {STAGES.map((s, i) => <span key={s} title={STAGE_PLAIN[s]} className="h-1 flex-1 rounded-full" style={{ background: i < stageIdx ? 'var(--ns-sodium)' : i === stageIdx ? 'var(--ns-sodium-glow)' : 'var(--ns-line-strong)' }} />)}
        </div>
      )}
      {error && <p className="t-small mt-1.5" style={{ color: 'var(--ns-no-record)' }}>{error.message}</p>}
      <div className="mt-3 flex justify-end gap-2">
        {st.key === 'needs_approval' && <button className="btn btn-solid" onClick={() => approveJob()}>Approve and run</button>}
        {st.key === 'failed' && job.retryable && <button className="btn btn-solid" onClick={() => retryJob()}>Retry</button>}
        {active && st.key !== 'cancelling' && <button className="btn btn-line" onClick={() => cancelJob()}>{st.key === 'needs_approval' ? 'Cancel' : 'Cancel job'}</button>}
        <button className="btn" onClick={close}>{active ? 'Hide' : 'Close'}</button>
      </div>
    </motion.div>
  )
}

/** 75 s → "1 min 15 s"; 3,700 s → "1 h 2 min" */
function fmtDuration(sec: number) {
  const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`
}
