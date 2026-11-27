/** D87 "Set up a city" (#/setup, Head office, laptop): six short steps with a progress bar, details on tap.
 *  1 City · 2 Boundaries · 3 Manual mode · 4 Coverage · 5 Staff · 6 Analyse. "New area in <city>" runs steps 4–6 only.
 *  Everything is decided by the server's fixed rules (backend/app/citysetup.py): ward sets are used only when they pass
 *  the five checks against the Gazette; nothing is guessed or repaired; no analysis starts without the existing
 *  confirm sheet, cost cap and approval. */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ChevronDown, CircleAlert, FileUp, Info, Loader2, Map as MapIcon,
  MapPinned, Plus, Rocket, Search, ShieldCheck, Trash2, Upload, Users, X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError } from '@/api/client'
import {
  addStaff, applyBoundaries, checkCoverage, chooseManual, estimateArea, findOutline, findStreets, keepOutline, searchBoundaries,
  uploadBoundaries, useSetupCity, type AreaPick, type Candidate, type Coverage, type Estimate, type OutlineFound, type SearchResult,
  type SetupCity, type StaffMade, type StaffRow, type StreetHit,
} from '@/api/setup'
import { Num, REDUCED, Skel } from '@/components/DueChip'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'

const STEPS = [
  { k: 'city', label: 'City', Icon: MapPinned },
  { k: 'bounds', label: 'Boundaries', Icon: MapIcon },
  { k: 'manual', label: 'Manual mode', Icon: Users },
  { k: 'coverage', label: 'Coverage', Icon: ShieldCheck },
  { k: 'staff', label: 'Staff', Icon: Users },
  { k: 'analyse', label: 'Analyse', Icon: Rocket },
] as const
type StepK = (typeof STEPS)[number]['k']
const FIELD = 'h-11 w-full min-w-0 rounded-[var(--ns-r-control)] bg-transparent px-3 text-[15px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const RING = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }
const err = (e: unknown) => (e instanceof ApiError ? e.message : 'The server didn’t answer. Try again in a minute.')

export default function Setup() {
  const q = useSetupCity()
  const [areaMode, setAreaMode] = useState<boolean | null>(null)
  const city = q.data
  const newArea = areaMode ?? (city ? city.boundaries.mode === 'automatic' : false)
  const steps = STEPS.filter((s) => !newArea || ['coverage', 'staff', 'analyse'].includes(s.k))
  const [cur, setCur] = useState<StepK>('city')
  useEffect(() => { if (!steps.some((s) => s.k === cur)) setCur(steps[0].k) }, [newArea]) // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<AreaPick>({})
  const i = steps.findIndex((s) => s.k === cur)
  const next = () => setCur(steps[Math.min(steps.length - 1, i + 1)].k)
  const prev = () => setCur(steps[Math.max(0, i - 1)].k)
  return (
    <div className="h-full overflow-y-auto px-8 py-7" data-setup>
      <div className="mx-auto max-w-[1080px]">
        <div className="t-micro">Head office · {city?.corporation.name ?? '…'}</div>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <h1 className="t-display">{newArea ? `New area in ${cityName(city)}` : 'Set up a city'}</h1>
          {city && (
            <div className="flex rounded-full p-1" style={{ background: 'var(--ns-bg2)' }} role="tablist" aria-label="What to set up">
              {[false, true].map((v) => (
                <button key={String(v)} role="tab" aria-selected={newArea === v} onClick={() => setAreaMode(v)}
                  className={cn('h-9 rounded-full px-4 text-[14px] font-[580] transition-colors', newArea === v ? 'bg-[var(--ns-bg0)] shadow' : 'ink2')}
                  data-setup-mode={v ? 'area' : 'city'}>{v ? 'New area' : 'Whole city'}</button>
              ))}
            </div>
          )}
        </div>
        <p className="t-small ink2 mt-1.5 max-w-[780px]">
          {newArea ? 'Check the coverage of new wards or streets, add the people who will work there, then estimate and start an analysis.'
            : 'Your city’s outline and exact ward boundaries, the people who work in each zone, and a first analysis — one step at a time. Nothing is spent until you start an analysis.'}
        </p>
        {q.isPending ? <div className="mt-6 space-y-3"><Skel className="h-24" /><Skel className="h-12" /><Skel className="h-[360px]" /></div>
          : q.isError ? <div className="sheet mt-6 max-w-lg p-5" role="alert"><p className="t-body">Couldn’t load your city.</p><p className="t-small ink2 mt-1">{err(q.error)}</p>
            <button className="btn btn-line mt-3" onClick={() => q.refetch()}>Try again</button></div>
            : city && (
              <>
                <ProgressCard c={city} onUpload={() => { setAreaMode(false); setCur('bounds') }} />
                <ol className="mt-6 flex items-center gap-1.5" aria-label="Steps" data-setup-steps>
                  {steps.map((s, j) => (
                    <li key={s.k} className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <button onClick={() => setCur(s.k)} className="group flex min-w-0 items-center gap-2 text-left" aria-current={s.k === cur ? 'step' : undefined} data-setup-step={s.k}>
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-[700] transition-colors"
                          style={j < i ? { background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' } : j === i ? { boxShadow: 'inset 0 0 0 2px var(--ns-sodium)', color: 'var(--ns-sodium)' } : { background: 'var(--ns-bg2)', color: 'var(--ns-ink3)' }}>
                          {j < i ? <Check className="size-4" /> : j + 1}</span>
                        <span className={cn('truncate text-[14px]', j === i ? 'font-[640] text-ink' : 'ink2 group-hover:text-ink')}>{s.label}</span>
                      </button>
                      <span className="h-1 rounded-full" style={{ background: j <= i ? 'var(--ns-sodium)' : 'var(--ns-line-strong)', transition: 'background .3s' }} aria-hidden />
                    </li>
                  ))}
                </ol>
                <AnimatePresence mode="wait">
                  <motion.section key={cur} className="sheet mt-5 p-6" initial={REDUCED ? false : { opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}
                    exit={REDUCED ? { opacity: 0 } : { opacity: 0, x: -12 }} transition={{ duration: 0.2 }} aria-label={steps[i]?.label}>
                    {cur === 'city' && <CityStep c={city} />}
                    {cur === 'bounds' && <BoundsStep c={city} onManual={next} />}
                    {cur === 'manual' && <ManualStep c={city} />}
                    {cur === 'coverage' && <CoverageStep c={city} pick={pick} setPick={setPick} />}
                    {cur === 'staff' && <StaffStep c={city} />}
                    {cur === 'analyse' && <AnalyseStep c={city} pick={pick} setPick={setPick} />}
                  </motion.section>
                </AnimatePresence>
                <div className="mt-4 flex justify-between">
                  <button className="btn btn-line h-11 gc-press" disabled={i === 0} onClick={prev}><ArrowLeft className="size-4" /> Back</button>
                  {i < steps.length - 1 && <button className="btn btn-solid h-11 gc-press" onClick={next} data-setup-next>Next: {steps[i + 1].label} <ArrowRight className="size-4" /></button>}
                </div>
              </>
            )}
      </div>
    </div>
  )
}

const cityName = (c?: SetupCity) => c?.corporation.name.replace(' City Municipal Corporation', '') ?? 'your city'

/** the city's setup card: boundaries mode and wards mapped, staff per zone, map data */
function ProgressCard({ c, onUpload }: { c: SetupCity; onUpload: () => void }) {
  const b = c.boundaries
  const staffed = c.zones.filter((z) => z.name !== 'Unassigned' && z.zonal > 0).length
  const zones = c.zones.filter((z) => z.name !== 'Unassigned').length
  const pct = b.wards_total ? b.wards_mapped / b.wards_total : 0
  return (
    <div className="sheet mt-5 grid gap-4 p-5 md:grid-cols-[1.4fr_1fr_1fr]" data-setup-card>
      <div>
        <div className="t-micro">Boundaries</div>
        <p className="mt-1 text-[17px] font-[620]" data-setup-mode-line>
          {b.mode === 'automatic' ? 'Automatic' : 'Manual mode'} · <span className="t-data"><Num v={b.wards_mapped} /></span> of {b.mode === 'manual' ? '~' : ''}{b.wards_total} wards mapped</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: 'var(--ns-bg2)' }}>
          <motion.div className="h-full rounded-full" style={{ background: b.mode === 'automatic' ? 'var(--ns-discrepancy)' : 'var(--ns-sodium)' }}
            initial={REDUCED ? false : { width: 0 }} animate={{ width: `${Math.max(2, pct * 100)}%` }} transition={{ duration: 0.8 }} /></div>
        <p className="t-small ink3 mt-1.5">{b.mode === 'automatic' ? `From ${b.source}. New findings get their ward and zone automatically.`
          : 'Zones and officers are placed by hand; automatic ward detection and auto-routing are off until exact boundaries are used.'}</p>
        {b.mode === 'manual' && <button className="btn btn-line mt-2 h-9 gc-press" onClick={onUpload} data-setup-upload-cta><Upload className="size-4" /> Upload ward boundaries</button>}
      </div>
      <div>
        <div className="t-micro">Staff</div>
        <p className="mt-1 text-[17px] font-[620]"><span className="t-data"><Num v={staffed} /></span> of {zones} zones have a zonal office</p>
        <p className="t-small ink3 mt-1">{c.zones.reduce((n, z) => n + z.field, 0)} field officers in all.</p>
      </div>
      <div>
        <div className="t-micro">Map data</div>
        <p className="mt-1 text-[17px] font-[620]">{c.map_data ? 'On this laptop' : 'Public servers'}</p>
        <p className="t-small ink3 mt-1">{c.map_data ? `${(c.map_data.counts.osm_roads ?? 0).toLocaleString('en-IN')} roads · ${(c.map_data.counts.osm_buildings ?? 0).toLocaleString('en-IN')} OSM buildings · ${(c.map_data.counts.ms_buildings ?? 0).toLocaleString('en-IN')} Microsoft footprints`
          : 'Slower the first time; the platform team can load it.'}</p>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 1 · city
function CityStep({ c }: { c: SetupCity }) {
  const qc = useQueryClient()
  const [f, setF] = useState<OutlineFound | null>(null)
  const [busy, setBusy] = useState<'find' | 'keep' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const find = async () => { setBusy('find'); setMsg(null); try { setF(await findOutline()) } catch (e) { setMsg(err(e)) } finally { setBusy(null) } }
  const keep = async () => {
    if (!f?.key) return
    setBusy('keep'); setMsg(null)
    try { await keepOutline(f.key); await qc.invalidateQueries({ queryKey: ['setup-city'] }); setMsg('Saved: the city now uses the OpenStreetMap outline.') } catch (e) { setMsg(err(e)) } finally { setBusy(null) }
  }
  const KIND: Record<string, string> = { wards: 'the union of its exact wards', osm: 'OpenStreetMap’s boundary', approximate: 'an approximate square around the city' }
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_340px]">
      <div>
        <StepHead n={1} title={cityName(c)} sub="Tamil Nadu · the city’s outer boundary" />
        <p className="t-body mt-3">Today the outline is <b className="font-[600]">{KIND[c.corporation.outline_kind ?? ''] ?? 'not set'}</b>{c.corporation.km2 ? <>, <span className="t-data">{c.corporation.km2}</span> km²</> : ''}.</p>
        {c.corporation.outline_kind !== 'wards' && (
          <button className="btn btn-solid mt-4 h-11 gc-press" disabled={!!busy} onClick={find} data-setup-find-outline>
            {busy === 'find' ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} {busy === 'find' ? 'Looking in OpenStreetMap…' : 'Find it in OpenStreetMap'}</button>
        )}
        {f && !f.found && <Note tone="warn">OpenStreetMap has no boundary for this city ({f.why}). The current outline stays.</Note>}
        {f?.found && (
          <div className="mt-4">
            <p className="t-body">OpenStreetMap: “{f.name}”, <span className="t-data">{f.km2}</span> km², edited {f.edited}.
              {f.overlap_with_current != null && <> It overlaps the current outline by <b className="font-[600]">{Math.round(f.overlap_with_current * 100)}%</b>.</>}</p>
            {!!f.flags?.length && <Note tone="warn">Check it: {f.flags.join('; ')}.</Note>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-solid h-10 gc-press" disabled={!!busy} onClick={keep}>{busy === 'keep' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Use OpenStreetMap’s outline</button>
              <button className="btn btn-line h-10" onClick={() => setF(null)}>Keep the current one</button>
            </div>
            <Details title="Why it might differ">Some OpenStreetMap city boundaries are a taluk or an older limit, not the corporation’s.
              Exact wards (next step) replace any outline with their union.</Details>
          </div>
        )}
        {msg && <Note tone="info">{msg}</Note>}
        <Details title="Adding another city">A Head office account belongs to one corporation. A new corporation is added by the platform team (“Add a city”), which also makes its first Head office user.</Details>
      </div>
      <GeoPreview layers={[{ g: c.corporation.outline, tone: 'var(--ns-ink2)', dash: true }, ...(f?.geojson ? [{ g: f.geojson, tone: 'var(--ns-sodium)' }] : []),
        ...(c.wards_geojson ? [{ g: c.wards_geojson, tone: 'var(--ns-discrepancy)', fill: true }] : [])]}
        caption={f?.geojson ? 'Grey dashed: today’s outline · orange: OpenStreetMap' : 'Today’s outline'} />
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 2 · boundaries
function BoundsStep({ c, onManual }: { c: SetupCity; onManual: () => void }) {
  const qc = useQueryClient()
  const [r, setR] = useState<SearchResult | null>(null)
  const [busy, setBusy] = useState<'search' | 'osm' | 'use' | 'upload' | 'manual' | null>(null)
  const [up, setUp] = useState<Candidate | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const run = async (osm: boolean) => { setBusy(osm ? 'osm' : 'search'); setMsg(null); try { setR(await searchBoundaries(osm)) } catch (e) { setMsg(err(e)) } finally { setBusy(null) } }
  useEffect(() => { if (c.boundaries.mode === 'manual') run(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const use = async (k: string) => {
    setBusy('use'); setMsg(null)
    try {
      const x = await applyBoundaries(k)
      setDone(`${x.wards} wards in use. ${x.areas.length ? `${x.areas.length} analysed area(s) placed again: ${x.areas.map((a) => `${a.placed} of ${a.of} findings got a ward`).join('; ')}.` : 'No analysed areas yet.'}`)
      await qc.invalidateQueries({ queryKey: ['setup-city'] }); qc.invalidateQueries({ queryKey: ['wo'] })
    } catch (e) { setMsg(err(e)) } finally { setBusy(null) }
  }
  const upload = async (file: File | null) => {
    if (!file) return
    setBusy('upload'); setMsg(null); setUp(null)
    try { setUp((await uploadBoundaries(file)).candidate) } catch (e) { setMsg(err(e)) } finally { setBusy(null) }
  }
  const manual = async () => { setBusy('manual'); try { await chooseManual(); await qc.invalidateQueries({ queryKey: ['setup-city'] }); onManual() } catch (e) { setMsg(err(e)) } finally { setBusy(null) } }
  if (c.boundaries.mode === 'automatic' && !done) return (
    <div><StepHead n={2} title="Boundaries: automatic" sub={`${c.boundaries.wards_mapped} wards from ${c.boundaries.source}`} />
      <Note tone="ok">Every new finding gets its ward and zone from these exact boundaries; border cases go to the zonal office.</Note>
      {c.wards_geojson && <div className="mt-4 max-w-[520px]"><GeoPreview layers={[{ g: c.wards_geojson, tone: 'var(--ns-discrepancy)', fill: true }]} caption={`${c.boundaries.wards_mapped} wards`} /></div>}</div>
  )
  return (
    <div>
      <StepHead n={2} title="Exact ward boundaries" sub="We look in the project’s data, OpenCity and OpenStreetMap. A set is used only if it passes every check against the Gazette." />
      {done && <Note tone="ok">{done}</Note>}
      {busy === 'search' && !r && <div className="mt-4 space-y-3"><Skel className="h-[180px]" /></div>}
      {r && !r.gazette && <Note tone="warn">{r.tried[0]}</Note>}
      {r?.found.map((x) => <CandidateCard key={x.source} x={x} busy={busy === 'use'} onUse={use} />)}
      {r && !r.found.length && r.gazette && <Note tone="warn">No ward boundaries found for this city.</Note>}
      {r && (
        <Details title={`What was looked at (${r.found.length + r.tried.length})`}>
          <ul className="list-disc pl-5">{r.found.map((x) => <li key={x.source}>{x.source}: {x.summary}</li>)}{r.tried.map((t) => <li key={t}>{t}</li>)}</ul>
        </Details>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-line h-10 gc-press" disabled={!!busy} onClick={() => run(true)} data-setup-osm>
          {busy === 'osm' ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} {busy === 'osm' ? 'Searching OpenStreetMap (up to a few minutes)…' : 'Also search OpenStreetMap'}</button>
        <label className="btn btn-line h-10 cursor-pointer gc-press" data-setup-upload>
          {busy === 'upload' ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />} Upload ward boundaries (GeoJSON)
          <input type="file" accept=".geojson,.json,application/geo+json,application/json" className="sr-only" onChange={(e) => { upload(e.target.files?.[0] ?? null); e.target.value = '' }} />
        </label>
      </div>
      {up && <CandidateCard x={up} busy={busy === 'use'} onUse={use} />}
      {msg && <Note tone="warn">{msg}</Note>}
      {r && !r.usable && !(up?.ok) && !done && (
        <div className="mt-5 rounded-[var(--ns-r-control)] p-4" style={{ background: 'var(--ns-bg2)' }} data-setup-manual-offer>
          <p className="text-[16px] font-[620]">No usable boundaries yet — the city still works</p>
          <p className="t-small ink2 mt-1">In manual mode you create zones by name and place areas and officers yourself. Work orders, visits, notices and reports all work. Upload boundaries any time to switch to automatic.</p>
          <button className="btn btn-solid mt-3 h-10 gc-press" disabled={!!busy} onClick={manual} data-setup-manual>{busy === 'manual' ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />} Continue in manual mode</button>
        </div>
      )}
    </div>
  )
}

function CandidateCard({ x, busy, onUse }: { x: Candidate; busy: boolean; onUse: (k: string) => void }) {
  const failed = x.checks.filter((c) => !c.ok && !c.warn_only)
  return (
    <div className="mt-4 grid gap-4 rounded-[var(--ns-r-control)] p-4 md:grid-cols-[1fr_300px]" style={{ boxShadow: `inset 0 0 0 1.5px ${x.ok ? 'var(--ns-discrepancy)' : 'var(--ns-line-strong)'}` }} data-setup-candidate={x.ok ? 'ok' : 'failed'}>
      <div>
        <p className="text-[18px] font-[640]"><span className="t-data"><Num v={x.wards} /></span> wards · <span className="t-data">{x.zones}</span> zones found</p>
        <p className="t-small ink2 mt-0.5">Source: {x.url ? <a className="link" href={x.url} target="_blank" rel="noreferrer">{x.source}</a> : x.source}{x.date ? ` · ${x.date}` : ''}</p>
        <ul className="mt-3 space-y-1">
          {x.checks.map((c) => (
            <li key={c.check} className="t-small flex items-start gap-2">
              {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} /> : <CircleAlert className="mt-0.5 size-4 shrink-0" style={{ color: c.warn_only ? 'var(--ns-sodium)' : 'var(--ns-no-record)' }} />}
              <span><b className="font-[600] capitalize">{c.check}</b>: {c.detail}</span></li>
          ))}
        </ul>
        {x.ok ? (
          <button className="btn btn-solid mt-4 h-11 gc-press" disabled={busy} onClick={() => x.key && onUse(x.key)} data-setup-use>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Use these boundaries</button>
        ) : <Note tone="warn">Not used: {failed.length === 1 ? 'one check failed' : `${failed.length} checks failed`}. Boundaries are never repaired or guessed — fix the file and upload it, or continue in manual mode.</Note>}
        <p className="t-small ink3 mt-2">Licence: {x.licence}</p>
      </div>
      <GeoPreview layers={[{ g: x.geojson, tone: x.ok ? 'var(--ns-discrepancy)' : 'var(--ns-sodium)', fill: true }]} caption="Preview" />
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 3 · manual mode
function ManualStep({ c }: { c: SetupCity }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const add = async () => {
    if (!name.trim()) return
    setBusy(true); setMsg(null)
    try { await api('/org/zones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim() }) }); setName(''); await qc.invalidateQueries({ queryKey: ['setup-city'] }) }
    catch (e) { setMsg(err(e)) } finally { setBusy(false) }
  }
  const auto = c.boundaries.mode === 'automatic'
  return (
    <div>
      <StepHead n={3} title={auto ? 'Manual mode: not needed' : 'Manual mode'} sub={auto ? 'This city has exact boundaries, so wards and zones are found automatically.' : 'Zones by name; you place areas, streets and officers.'} />
      {!auto && (
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {[['Works now', 'Work orders, field visits with photos, notices, reports, the scorecard and the timeline.'],
            ['You do by hand', 'Create zones, put each analysed area in a zone (Settings › Areas), and give zones their officers (next step).'],
            ['Off until boundaries', 'Automatic ward detection and auto-routing of work orders to a ward’s officer.']].map(([t, d]) => (
            <div key={t} className="rounded-[var(--ns-r-control)] p-3.5" style={{ background: 'var(--ns-bg2)' }}><p className="text-[15px] font-[620]">{t}</p><p className="t-small ink2 mt-1">{d}</p></div>
          ))}
        </div>
      )}
      <h3 className="t-micro mt-6">Zones</h3>
      <ul className="mt-2 grid gap-2 md:grid-cols-3" data-setup-zones>
        {c.zones.map((z) => (
          <li key={z.id} className="rounded-[var(--ns-r-control)] px-3.5 py-2.5" style={RING}>
            <p className="text-[15.5px] font-[600]">{z.name}</p>
            <p className="t-small ink3">{z.wards ? `${z.wards_mapped} of ${z.wards} wards mapped · ` : ''}{z.zonal} zonal · {z.field} field · {z.areas} areas</p>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex max-w-[460px] gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New zone name, e.g. Thiruparankundram" className={FIELD} style={RING} aria-label="New zone name" onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        <button className="btn btn-line h-11 shrink-0 gc-press" disabled={busy || !name.trim()} onClick={add}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add zone</button>
      </div>
      {msg && <Note tone="warn">{msg}</Note>}
      <button className="btn mt-3 h-10" onClick={() => useUi.getState().go('settings')}>Place areas in zones (Settings) <ArrowRight className="size-4" /></button>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 4 · coverage
function Picker({ c, pick, setPick }: { c: SetupCity; pick: AreaPick; setPick: (p: AreaPick) => void }) {
  const auto = c.boundaries.mode === 'automatic'
  const [by, setBy] = useState<'wards' | 'streets'>(auto ? 'wards' : 'streets')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<StreetHit[]>([])
  const [wardText, setWardText] = useState((pick.wards ?? []).join(', '))
  useEffect(() => {
    if (by !== 'streets' || q.trim().length < 2) { setHits([]); return }
    const t = setTimeout(() => { findStreets(q.trim()).then((r) => setHits(r.streets)).catch(() => setHits([])) }, 250)
    return () => clearTimeout(t)
  }, [q, by])
  const streets = pick.streets ?? []
  return (
    <div>
      <div className="flex gap-2" role="tablist">
        {(['wards', 'streets'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={by === k} disabled={k === 'wards' && !auto} onClick={() => { setBy(k); setPick({}) }}
            className={cn('btn h-9 gc-press', by === k ? 'btn-solid' : 'btn-line')} title={k === 'wards' && !auto ? 'Wards need exact boundaries (manual mode: choose streets)' : undefined}>{k === 'wards' ? 'Wards' : 'Streets'}</button>
        ))}
      </div>
      {by === 'wards' ? (
        <div className="mt-3 max-w-[460px]">
          <label className="t-micro" htmlFor="wards-in">Ward numbers</label>
          <input id="wards-in" value={wardText} placeholder="e.g. 29, 30" className={cn(FIELD, 'mt-1.5')} style={RING}
            onChange={(e) => { setWardText(e.target.value); setPick({ wards: [...new Set(e.target.value.split(/[^\d]+/).filter(Boolean).map(Number).filter((n) => n > 0 && n <= c.boundaries.wards_total))] }) }} />
          <p className="t-small ink3 mt-1">1 to {c.boundaries.wards_total}.</p>
        </div>
      ) : (
        <div className="mt-3 max-w-[560px]">
          <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 ink3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a street name" className={cn(FIELD, 'pl-9')} style={RING} aria-label="Find a street" data-setup-street-q /></label>
          {hits.length > 0 && (
            <ul className="sheet mt-1 max-h-[220px] overflow-y-auto p-1" role="listbox">
              {hits.map((h) => (
                <li key={h.name}><button className="flex w-full items-center justify-between rounded-[var(--ns-r-control)] px-3 py-2 text-left hover:bg-line" data-setup-street-hit={h.name}
                  onClick={() => { if (!streets.includes(h.name)) setPick({ streets: [...streets, h.name].slice(0, 30) }); setQ(''); setHits([]) }}>
                  <span className="text-[15px]">{h.name}</span><span className="t-small ink3 t-data">{(h.length_m / 1000).toFixed(1)} km</span></button></li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {streets.map((s) => <span key={s} className="tag inline-flex items-center gap-1">{s}<button aria-label={`Remove ${s}`} onClick={() => setPick({ streets: streets.filter((x) => x !== s) })}><X className="size-3.5" /></button></span>)}
          </div>
        </div>
      )}
    </div>
  )
}

function CoverageStep({ c, pick, setPick }: { c: SetupCity; pick: AreaPick; setPick: (p: AreaPick) => void }) {
  const [r, setR] = useState<Coverage | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const has = !!(pick.wards?.length || pick.streets?.length)
  const run = async () => { setBusy(true); setMsg(null); try { setR(await checkCoverage(pick)) } catch (e) { setMsg(err(e)) } finally { setBusy(false) } }
  return (
    <div>
      <StepHead n={4} title="Coverage check (before any spending)" sub="How much of the place the free map data shows, and where Google’s Street View car has been." />
      <div className="mt-4"><Picker c={c} pick={pick} setPick={(p) => { setPick(p); setR(null) }} /></div>
      <button className="btn btn-solid mt-4 h-11 gc-press" disabled={!has || busy} onClick={run} data-setup-check>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} {busy ? 'Checking (free Street View look-ups)…' : 'Check coverage'}</button>
      {msg && <Note tone="warn">{msg}</Note>}
      {r && <CoverageResult r={r} />}
    </div>
  )
}

function CoverageResult({ r }: { r: Coverage }) {
  const sv = r.street_view
  const svShare = sv.km_with != null && sv.km_total ? sv.km_with / sv.km_total : null
  const verdict = r.osm_share == null ? 'No building reference for this place.'
    : r.osm_share < 0.3 ? 'Buildings: few are mapped here, so the analysis will rely on the camera (outlines come only from photos and Microsoft footprints).'
      : r.osm_share < 0.7 ? 'Buildings: about half are mapped; the analysis finds the rest from photos where it can.' : 'Buildings: well mapped.'
  return (
    <motion.div className="mt-5 grid gap-3 md:grid-cols-2" initial={REDUCED ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} data-setup-coverage>
      <Meter Icon={Building2} title="Buildings on the map" value={r.osm_share} big={`${r.osm_buildings.toLocaleString('en-IN')} of about ${r.ms_buildings.toLocaleString('en-IN')}`}
        text={`OpenStreetMap outlines in ${r.label}, against Microsoft’s satellite footprints (${r.km2} km²).`} />
      <Meter Icon={MapIcon} title="Street View" value={svShare} big={sv.km_with != null ? `${sv.km_with} of ${sv.km_total} km` : `${sv.km_total} km of street`}
        text={sv.why ?? `${sv.with} of ${sv.checked} points along the streets have Street View${sv.newest ? `, photos from ${sv.oldest === sv.newest ? sv.newest : `${sv.oldest} to ${sv.newest}`}` : ''}. Free look-ups only: no photo bought.`} />
      <p className="t-small ink2 md:col-span-2">{verdict}</p>
      <Details title="How this is measured">Buildings: OpenStreetMap outlines whose centre is in the place, against Microsoft’s footprints (the same “X of about Y buildings” idea as an analysed area’s coverage line, before any analysis). Street View: one free Google metadata look-up every 100 m along the drivable streets (at most 60), times the street length.</Details>
    </motion.div>
  )
}

function Meter({ Icon, title, value, big, text }: { Icon: typeof Building2; title: string; value: number | null; big: string; text: string }) {
  const tone = value == null ? 'var(--ns-ink3)' : value < 0.3 ? 'var(--ns-no-record)' : value < 0.7 ? 'var(--ns-sodium)' : 'var(--ns-discrepancy)'
  return (
    <div className="rounded-[var(--ns-r-control)] p-4" style={{ background: 'var(--ns-bg2)' }}>
      <div className="t-micro flex items-center gap-1.5"><Icon className="size-4" /> {title}</div>
      <p className="mt-1 text-[22px] font-[680]"><span className="t-data" style={{ color: tone }}>{value == null ? '—' : <Num v={Math.round(value * 100)} suffix="%" />}</span> <span className="text-[15px] font-[560] ink2">{big}</span></p>
      <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: 'var(--ns-bg0)' }}>
        <motion.div className="h-full rounded-full" style={{ background: tone }} initial={REDUCED ? false : { width: 0 }} animate={{ width: `${Math.max(2, (value ?? 0) * 100)}%` }} transition={{ duration: 0.8 }} /></div>
      <p className="t-small ink2 mt-2">{text}</p>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 5 · staff
const DEPTS = [['revenue', 'Revenue'], ['electrical', 'Electrical'], ['town_planning', 'Town Planning']] as const
type Draft = StaffRow & { k: number }
let seq = 1

function StaffStep({ c }: { c: SetupCity }) {
  const qc = useQueryClient()
  const zones = c.zones.filter((z) => z.name !== 'Unassigned')
  const blank = (): Draft => ({ k: seq++, name: '', role: 'field', zone_id: zones[0]?.id ?? '', department: 'revenue' })
  const [rows, setRows] = useState<Draft[]>(() => [blank()])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [made, setMade] = useState<StaffMade[] | null>(null)
  const set = (k: number, p: Partial<Draft>) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...p } : r)))
  const csv = async (f: File | null) => {
    if (!f) return
    setMsg(null)
    const text = await f.text()
    const lines = text.split(/\r?\n/).map((l) => l.split(',').map((x) => x.trim())).filter((l) => l.some(Boolean))
    const head = lines[0]?.map((h) => h.toLowerCase()) ?? []
    const at = (n: string) => head.indexOf(n)
    if (at('name') < 0 || at('role') < 0 || at('zone') < 0) return setMsg('The CSV needs a header row: name, role, zone, department.')
    const byName = new Map(zones.map((z) => [z.name.toLowerCase(), z.id]))
    const out: Draft[] = []; const bad: number[] = []
    lines.slice(1).forEach((l, i) => {
      const role = (l[at('role')] ?? '').toLowerCase().startsWith('z') ? 'zonal' : 'field'
      const zone = byName.get((l[at('zone')] ?? '').toLowerCase().replace(/\s*zone$/, ''))
      const dRaw = at('department') >= 0 ? (l[at('department')] ?? '').toLowerCase().replace(/\s+/g, '_') : 'revenue'
      const dept = DEPTS.find(([id, n]) => id === dRaw || n.toLowerCase().replace(/\s+/g, '_') === dRaw)?.[0] ?? null
      if (!l[at('name')] || !zone || (role === 'field' && !dept)) { bad.push(i + 2); return }
      out.push({ k: seq++, name: l[at('name')], role, zone_id: zone, department: role === 'field' ? dept : null })
    })
    if (out.length) setRows(out)
    setMsg(bad.length ? `${out.length} people read; rows ${bad.slice(0, 8).join(', ')} skipped (name, a zone of this city, and for field staff a department).` : `${out.length} people read from the file. Check them, then add.`)
  }
  const ok = rows.filter((r) => r.name.trim().length >= 2 && r.zone_id && (r.role === 'zonal' || r.department))
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await addStaff(ok.map(({ k: _k, ...x }) => ({ ...x, department: x.role === 'field' ? x.department : null })))
      setMade(r.users); setRows([blank()]); qc.invalidateQueries({ queryKey: ['setup-city'] })
    } catch (e) { setMsg(err(e)) } finally { setBusy(false) }
  }
  return (
    <div>
      <StepHead n={5} title="Staff for each zone" sub="Zonal offices and field officers. User names are made from the zone (e.g. north.zonal, north.field1)." />
      <div className="mt-4 space-y-2" data-setup-staff>
        {rows.map((r) => (
          <div key={r.k} className="grid grid-cols-[1.4fr_0.8fr_1fr_1fr_auto] gap-2">
            <input value={r.name} onChange={(e) => set(r.k, { name: e.target.value })} placeholder="Full name" className={FIELD} style={RING} aria-label="Full name" />
            <select value={r.role} onChange={(e) => set(r.k, { role: e.target.value as 'zonal' | 'field' })} className={FIELD} style={RING} aria-label="Role">
              <option value="zonal">Zonal office</option><option value="field">Field</option></select>
            <select value={r.zone_id} onChange={(e) => set(r.k, { zone_id: e.target.value })} className={FIELD} style={RING} aria-label="Zone">
              {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
            <select value={r.department ?? ''} disabled={r.role === 'zonal'} onChange={(e) => set(r.k, { department: e.target.value })} className={FIELD} style={RING} aria-label="Department">
              {r.role === 'zonal' ? <option value="">—</option> : DEPTS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
            <button className="btn btn-icon h-11" aria-label="Remove this row" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.k !== r.k) : [blank()]))}><Trash2 className="size-4" /></button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-line h-10 gc-press" onClick={() => setRows((rs) => [...rs, blank()])}><Plus className="size-4" /> Another person</button>
        <label className="btn btn-line h-10 cursor-pointer gc-press"><FileUp className="size-4" /> From a CSV file
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { csv(e.target.files?.[0] ?? null); e.target.value = '' }} data-setup-csv /></label>
        <button className="btn btn-solid h-10 gc-press" disabled={busy || !ok.length} onClick={save} data-setup-add-staff>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Users className="size-4" />} Add {ok.length} {ok.length === 1 ? 'person' : 'people'}</button>
      </div>
      <Details title="CSV format">One row per person: <code>name, role, zone, department</code> — role <i>zonal</i> or <i>field</i>; zone as named here; department Revenue, Electrical or Town Planning (field staff only).</Details>
      {msg && <Note tone="info">{msg}</Note>}
      {made && (
        <div className="mt-4 rounded-[var(--ns-r-control)] p-4" style={{ background: 'var(--ns-bg2)' }} data-setup-made>
          <p className="text-[16px] font-[620]"><Check className="mr-1 inline size-4" style={{ color: 'var(--ns-discrepancy)' }} /> {made.length} added</p>
          <ul className="t-small mt-2 grid gap-1 md:grid-cols-2">{made.map((m) => <li key={m.id}><span className="t-data">{m.username}</span> · {m.name} · {m.zone}</li>)}</ul>
          <p className="t-small ink2 mt-2">Their passwords are kept in the office’s password file on the server laptop — not shown here, not in the audit log. Hand them over in person.</p>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ 6 · analyse
function AnalyseStep({ c, pick, setPick }: { c: SetupCity; pick: AreaPick; setPick: (p: AreaPick) => void }) {
  const [e, setE] = useState<Estimate | null>(null)
  const [busy, setBusy] = useState<'est' | 'start' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [started, setStarted] = useState<string | null>(null)
  const has = !!(pick.wards?.length || pick.streets?.length)
  const est = async () => { setBusy('est'); setMsg(null); setE(null); try { setE(await estimateArea(pick)) } catch (x) { setMsg(err(x)) } finally { setBusy(null) } }
  const start = async () => {
    if (!e?.start) return
    setBusy('start'); setMsg(null)
    try {
      const r = await api<{ job: { id: string }; notice: string | null }>('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lat: e.start.lat, lon: e.start.lon }) })
      setStarted(r.notice ? `Queued — ${r.notice.replace(/^queued — /, '')}.` : 'Queued. Follow it on the Jobs page.'); setConfirm(false)
    } catch (x) { setMsg(err(x)) } finally { setBusy(null) }
  }
  return (
    <div>
      <StepHead n={6} title="Estimate, then analyse" sub="Photos, time and cost for what you choose. Start sends it to the analysis queue with the usual cost cap and approval." />
      <div className="mt-4"><Picker c={c} pick={pick} setPick={(p) => { setPick(p); setE(null) }} /></div>
      <button className="btn btn-solid mt-4 h-11 gc-press" disabled={!has || !!busy} onClick={est} data-setup-estimate>
        {busy === 'est' ? <Loader2 className="size-4 animate-spin" /> : <Info className="size-4" />} {busy === 'est' ? 'Estimating…' : 'Estimate'}</button>
      {msg && <Note tone="warn">{msg}</Note>}
      {e && (
        <motion.div className="mt-5" initial={REDUCED ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} data-setup-est>
          <div className="grid gap-3 md:grid-cols-5">
            <Big k="Street View photos" v={e.images} />
            <Big k="Time (GPU worker)" v={e.minutes_gpu} suffix=" min" />
            <Big k="Google (Street View)" v={e.google_usd} money />
            <Big k="Amazon Nova (AI checks)" v={e.nova_usd} money decimals={3} />
            <Big k="EC2" v={e.ec2_usd} money />
          </div>
          <Details title="How is this estimated?">{e.basis.text}</Details>
          {e.google_usd != null && e.google_usd > e.cap_usd && <Note tone="warn">Above the ${e.cap_usd} cost cap: the analysis will pause and wait for your approval on the Jobs page before buying more photos.</Note>}
          {started ? <Note tone="ok">{started}</Note> : e.start && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="btn btn-solid h-11 gc-press" onClick={() => setConfirm(true)} data-setup-start><Rocket className="size-4" /> Start: {e.start.name ?? 'the first street'}</button>
              <span className="t-small ink3">One street at a time (the queue’s rule); the others stay on this list.</span>
            </div>
          )}
          {confirm && e.start && (
            <div className="mt-3 rounded-[var(--ns-r-control)] p-4" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' }} role="alertdialog" aria-label="Start the analysis?">
              <p className="text-[16px] font-[620]">Start analysing {e.start.name}?</p>
              <p className="t-small ink2 mt-1">It goes into the queue; the worker plans the real cameras first and stops above the cost cap for your approval.</p>
              <div className="mt-3 flex gap-2"><button className="btn btn-solid h-10 gc-press" disabled={busy === 'start'} onClick={start}>{busy === 'start' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Yes, start</button>
                <button className="btn btn-line h-10" onClick={() => setConfirm(false)}>Not now</button></div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}

function Big({ k, v, suffix = '', money, decimals }: { k: string; v: number | null; suffix?: string; money?: boolean; decimals?: number }) {
  return <div className="rounded-[var(--ns-r-control)] p-3.5" style={{ background: 'var(--ns-bg2)' }}>
    <div className="t-micro">{k}</div>
    <div className="t-data mt-1 text-[24px] font-[700]">{v == null ? '—' : <>{money ? '$' : ''}<Num v={v} decimals={decimals ?? (money ? 2 : 0)} suffix={suffix} /></>}</div></div>
}

// ------------------------------------------------------------------------------------------------ shared
function StepHead({ n, title, sub }: { n: number; title: string; sub: string }) {
  return <><div className="t-micro" style={{ color: 'var(--ns-sodium)' }}>Step {n}</div><h2 className="mt-1 text-[22px] font-[660]">{title}</h2><p className="t-small ink2 mt-1 max-w-[720px]">{sub}</p></>
}

function Note({ tone, children }: { tone: 'ok' | 'warn' | 'info'; children: ReactNode }) {
  const c = tone === 'ok' ? 'var(--ns-discrepancy)' : tone === 'warn' ? 'var(--ns-sodium)' : 'var(--ns-ink2)'
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'warn' ? CircleAlert : Info
  return <p className="t-small mt-3 flex items-start gap-2 rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ background: `color-mix(in srgb, ${c} 10%, transparent)` }} role={tone === 'warn' ? 'alert' : 'status'}>
    <Icon className="mt-0.5 size-4 shrink-0" style={{ color: c }} /><span>{children}</span></p>
}

function Details({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mt-3">
      <button className="t-small inline-flex items-center gap-1 ink2 hover:text-ink" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />{title}</button>
      <AnimatePresence initial={false}>{open && (
        <motion.div className="t-small ink2 mt-1.5 max-w-[760px] overflow-hidden" initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }}>{children}</motion.div>
      )}</AnimatePresence>
    </div>
  )
}

/** an SVG drawing of GeoJSON shapes (outline, ward sets): light, themed, no second map */
function GeoPreview({ layers, caption, height = 280 }: { layers: { g: GeoJSON.Geometry | GeoJSON.FeatureCollection | null; tone: string; fill?: boolean; dash?: boolean }[]; caption: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  const drawn = useMemo(() => {
    const rings: { pts: [number, number][]; i: number }[] = []
    const add = (g: GeoJSON.Geometry | null | undefined, i: number) => {
      if (!g) return
      if (g.type === 'Polygon') g.coordinates.forEach((r) => rings.push({ pts: r as [number, number][], i }))
      else if (g.type === 'MultiPolygon') g.coordinates.forEach((p) => p.forEach((r) => rings.push({ pts: r as [number, number][], i })))
      else if (g.type === 'GeometryCollection') g.geometries.forEach((x) => add(x, i))
    }
    layers.forEach((l, i) => { if (!l.g) return; if (l.g.type === 'FeatureCollection') l.g.features.forEach((f) => add(f.geometry, i)); else add(l.g, i) })
    if (!rings.length) return null
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const r of rings) for (const [x, y] of r.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180)
    const w = (x1 - x0) * k || 1e-6, h = y1 - y0 || 1e-6
    const W = 300, H = height - 24, s = Math.min(W / w, H / h) * 0.94
    const ox = (W - w * s) / 2, oy = (H - h * s) / 2
    const path = (pts: [number, number][]) => pts.map(([x, y], j) => `${j ? 'L' : 'M'}${(ox + (x - x0) * k * s).toFixed(1)},${(oy + (y1 - y) * s).toFixed(1)}`).join('') + 'Z'
    return { W, H, rings: rings.map((r) => ({ d: path(r.pts), i: r.i })) }
  }, [layers, height])
  return (
    <figure className="m-0">
      <div className="rounded-[var(--ns-r-control)] p-2" style={{ background: 'var(--ns-bg2)' }}>
        {drawn ? (
          <svg ref={ref} viewBox={`0 0 ${drawn.W} ${drawn.H}`} className="block w-full" style={{ height: height - 24 }} role="img" aria-label={caption}>
            {drawn.rings.map((r, j) => {
              const l = layers[r.i]
              return <path key={j} d={r.d} fill={l.fill ? `color-mix(in srgb, ${l.tone} 14%, transparent)` : 'none'} stroke={l.tone} strokeWidth={l.fill ? 0.7 : 1.6} strokeDasharray={l.dash ? '4 3' : undefined} strokeLinejoin="round" />
            })}
          </svg>
        ) : <div className="flex items-center justify-center ink3" style={{ height: height - 24 }}>No shape yet</div>}
      </div>
      <figcaption className="t-small ink3 mt-1">{caption}</figcaption>
    </figure>
  )
}
