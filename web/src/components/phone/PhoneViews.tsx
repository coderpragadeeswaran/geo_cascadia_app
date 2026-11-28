/** D87: the phone's screens for Head office and zonal offices (see PhoneApp.tsx). Each is one column, big touch
 *  targets, one decision at a time; everything is the laptop's API and permissions. */
import { useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  AlarmClock, Building2, Check, CheckCircle2, ChevronRight, Gauge, History, Inbox, LocateFixed, MapPin, MessageSquareText, ScanEye,
  Search, Siren, Target, UserRoundCheck, X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { tlParse, tlSection, useScorecard, useTimeline, useTimelineSearch, type ZoneCard } from '@/api/deadlines'
import { useAreaGeo, useAreas, useAssets, useBuildings } from '@/api/queries'
import { decideRequest, useRequests, type AnalysisRequest } from '@/api/requests'
import { useOwnerAnswers } from '@/api/setup'
import type { Building, GapProps } from '@/api/types'
import { createPractice, refreshWo, usePractice, useVisitChecks, useWoForObject, useWoList, whenText, type WorkOrder } from '@/api/workorders'
import { PracticeChip, useLiveGps } from '@/components/FieldHelper'
import { StatusBadge, useAssignees } from '@/components/WorkOrder'
import { useBack } from '@/lib/back'
import { DueChip, Num, REDUCED, Skel, Sparkline } from '@/components/DueChip'
import { GeoMini, type MiniPoint } from '@/components/GeoMini'
import { TimelineView } from '@/components/TimelineView'
import { plainFinding, useLabel } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { VisitCheckDetail } from '@/pages/VisitChecks'
import { useUi, type AskList, type Page } from '@/store/ui'
import { BottomSheet, Empty, PickOfficer, Retry } from './PhoneApp'

export default function PhoneViews({ page, section }: { page: Page; section: string | null }) {
  const role = useMe().data?.user?.role
  if (page === 'explore') return <MapList />
  if (page === 'requests') return <Approvals zonal={role === 'zonal'} />
  if (page === 'scorecard') return <Zones />
  if (page === 'timeline') return <PropertySearch section={section} />
  if (page === 'workorders') return role === 'zonal' ? <AssignWork /> : <OrdersList />
  if (page === 'visits') return <FlaggedVisits section={section} />
  if (page === 'owners') return <OwnerAnswers />
  return <Empty Icon={Inbox} title="Nothing here on the phone" text="Go back to the home screen." />
}

const go = (p: Page, s?: string) => useUi.getState().go(p, s ?? null)

// ------------------------------------------------------------------------------------------------ approvals (Head office)
function Approvals({ zonal }: { zonal: boolean }) {
  const req = useRequests()
  const esc = useWoList({ escalated: true, page_size: 50 }, !zonal)
  const [pick, setPick] = useState<AnalysisRequest | null>(null)
  const waiting = (req.data?.rows ?? []).filter((r) => r.status === 'requested')
  const others = (req.data?.rows ?? []).filter((r) => r.status !== 'requested').slice(0, 8)
  return (
    <>
      <h2 className="t-micro">{zonal ? 'Your analysis requests' : 'Analysis requests to decide'}</h2>
      {req.isPending ? <Skel className="mt-2 h-24" /> : req.isError ? <Retry text="Couldn’t load the requests." retry={() => req.refetch()} /> : (
        !waiting.length ? <p className="t-body ink2 mt-2">{zonal ? 'Nothing waiting for Head office.' : 'No requests waiting. Zonal offices ask from their map.'}</p> : (
          <ul className="gc-stagger mt-2 space-y-2">
            {waiting.map((r) => (
              <li key={r.id}>
                <button className="sheet gc-press flex min-h-[76px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => !zonal && setPick(r)} data-phone-request={r.id}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium-soft)' }}><Inbox className="size-5" style={{ color: 'var(--ns-sodium)' }} /></span>
                  <span className="min-w-0 flex-1"><span className="block text-[16.5px] font-[600] leading-snug">{r.street}</span>
                    <span className="t-small ink2 block">{r.zone_name} zone{r.ward_name ? ` · ${r.ward_name}` : ''} · {r.requested_by ?? 'zonal office'}</span>
                    {r.note && <span className="t-small ink3 block line-clamp-2">“{r.note}”</span>}</span>
                  {!zonal && <ChevronRight className="size-5 shrink-0 ink3" />}
                </button>
              </li>
            ))}
          </ul>
        ))}
      {!zonal && (
        <>
          <h2 className="t-micro mt-7">Escalated work</h2>
          {esc.isPending ? <Skel className="mt-2 h-24" /> : esc.isError ? <Retry text="Couldn’t load escalated work." retry={() => esc.refetch()} /> : (
            !esc.data.rows.length ? <p className="t-body ink2 mt-2">Nothing escalated to Head office. 🎉</p>
              : <ul className="gc-stagger mt-2 space-y-2">{esc.data.rows.map((w) => <li key={w.id}><OrderCard w={w} Icon={Siren} /></li>)}</ul>)}
        </>
      )}
      {others.length > 0 && (
        <>
          <h2 className="t-micro mt-7">Decided</h2>
          <ul className="mt-2 space-y-1.5">{others.map((r) => <li key={r.id} className="t-small ink2"><span className="text-ink">{r.street}</span> · {r.status_label}</li>)}</ul>
        </>
      )}
      <DecideSheet r={pick} onClose={() => setPick(null)} />
    </>
  )
}

function DecideSheet({ r, onClose }: { r: AnalysisRequest | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setNote(''); setErr(null) }, [r?.id])
  const decide = async (d: 'approve' | 'decline') => {
    if (!r) return
    setBusy(d); setErr(null)
    try { await decideRequest(r.id, d, note.trim()); await qc.invalidateQueries({ queryKey: ['requests'] }); onClose() }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'It didn’t save. Try again.') } finally { setBusy(null) }
  }
  return (
    <BottomSheet open={!!r} onClose={onClose} title={r?.street ?? ''} sub={r ? `${r.zone_name} zone · asked ${whenText(r.created_at)}` : undefined}>
      {r?.note && <p className="t-body mb-3">“{r.note}”</p>}
      <p className="t-small ink2">Approving puts the street on your list to analyse. The analysis itself is started from the laptop (it shows the cost first).</p>
      <label className="t-micro mt-4 block" htmlFor="dec-note">Note to the zonal office (optional)</label>
      <input id="dec-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
        className="mt-1.5 h-12 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button className="btn btn-solid tap justify-center gc-press" disabled={!!busy} onClick={() => decide('approve')} data-phone-approve><Check className="size-5" /> {busy === 'approve' ? 'Saving…' : 'Approve'}</button>
        <button className="btn btn-line tap justify-center gc-press" disabled={!!busy} onClick={() => decide('decline')}><X className="size-5" /> {busy === 'decline' ? 'Saving…' : 'Decline'}</button>
      </div>
      {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
    </BottomSheet>
  )
}

// ------------------------------------------------------------------------------------------------ zones: swipeable cards
function Zones() {
  const q = useScorecard()
  const row = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  if (q.isPending) return <Skel className="h-[360px]" />
  if (q.isError) return <Retry text="Couldn’t load the scorecard." retry={() => q.refetch()} />
  const d = q.data
  const cards: (ZoneCard | 'avg')[] = [...d.zones, ...(d.city_average ? ['avg' as const] : [])]
  const onScroll = () => { const el = row.current; if (el) setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth * 0.86))) }
  return (
    <>
      <p className="t-small ink2">{d.role === 'zonal' ? 'Your zone next to the city average.' : `${d.corporation_name ?? 'Your city'}, zone by zone.`} Swipe for the next zone.</p>
      <div ref={row} onScroll={onScroll} className="-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2" style={{ scrollbarWidth: 'none' }} data-phone-zones>
        {cards.map((c, i) => (
          <motion.article key={c === 'avg' ? 'avg' : c.id} className="sheet w-[86%] shrink-0 snap-center px-5 py-5"
            initial={REDUCED ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 4) * 0.05 }}>
            {c === 'avg' ? <AvgCard d={d} /> : <ZoneOne z={c} />}
          </motion.article>
        ))}
      </div>
      <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
        {cards.map((_, i) => <span key={i} className="h-1.5 rounded-full transition-all" style={{ width: i === at ? 18 : 6, background: i === at ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />)}
      </div>
      <p className="t-small ink3 mt-4">On time = closed on or before its due date. Counted from the work orders themselves.</p>
    </>
  )
}

function Stat({ k, v, tone, suffix }: { k: string; v: number | null | undefined; tone?: string; suffix?: string }) {
  return <div className="rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ background: 'var(--ns-bg2)' }}>
    <div className="t-micro">{k}</div>
    <div className="t-data mt-0.5 text-[24px] font-[700]" style={{ color: tone }}>{v == null ? '—' : <Num v={v} suffix={suffix} />}</div></div>
}

function ZoneOne({ z }: { z: ZoneCard }) {
  const m = z.metrics
  return (
    <>
      <div className="flex items-baseline justify-between gap-2"><h3 className="text-[20px] font-[660]">{z.name}</h3>{z.rank && <span className="t-small ink3">#{z.rank}</span>}</div>
      {!m || !z.has_orders ? <p className="t-body ink2 mt-6">No work orders in this zone yet.</p> : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat k="On time" v={m.pct_on_time} suffix="%" tone={m.pct_on_time != null && m.pct_on_time < 60 ? 'var(--ns-no-record)' : 'var(--ns-discrepancy)'} />
            <Stat k="Overdue" v={m.overdue} tone={m.overdue ? 'var(--ns-no-record)' : undefined} />
            <Stat k="Due soon" v={m.due_soon} tone={m.due_soon ? 'var(--ns-sodium)' : undefined} />
            <Stat k="Days to close" v={m.avg_days_to_close} />
          </div>
          {z.trend.length > 1 && <div className="mt-4"><div className="t-micro mb-1">Overdue, last weeks</div><Sparkline values={z.trend.map((t) => t.overdue)} w={260} h={40} label={`Overdue trend of ${z.name}`} /></div>}
          <button className="btn btn-line tap-md mt-4 w-full justify-center gc-press" onClick={() => useUi.getState().openList({ page: 'workorders', filters: { zone: z.id, overdue: true }, label: `${z.name}: overdue` })}>
            <AlarmClock className="size-4" /> Overdue work</button>
        </>
      )}
    </>
  )
}

function AvgCard({ d }: { d: NonNullable<ReturnType<typeof useScorecard>['data']> }) {
  const a = d.city_average!
  return (
    <>
      <h3 className="flex items-center gap-2 text-[20px] font-[660]"><Gauge className="size-5 ink2" /> City average</h3>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat k="On time" v={a.pct_on_time} suffix="%" /><Stat k="Overdue" v={a.overdue} />
        <Stat k="Days to close" v={a.avg_days_to_close} /><Stat k="Zones" v={a.zones} />
      </div>
    </>
  )
}

// ------------------------------------------------------------------------------------------------ search a property → timeline
function PropertySearch({ section }: { section: string | null }) {
  const me = useMe().data?.user
  const zonal = me?.role === 'zonal'                       // D94 (R3): a zonal office searches its own zone only
  const zoneName = me?.zone_name
  const ref = tlParse(section)
  const [q, setQ] = useState('')
  const [deb, setDeb] = useState('')
  useEffect(() => { const t = setTimeout(() => setDeb(q.trim()), 250); return () => clearTimeout(t) }, [q])
  const s = useTimelineSearch(deb, !ref)
  const tl = useTimeline(ref)
  if (ref) {
    if (tl.isPending) return <div className="space-y-3"><Skel className="h-8 w-2/3" /><Skel className="h-48" /></div>
    if (tl.isError) return <Retry text="Couldn’t load this property’s story." retry={() => tl.refetch()} />
    return <TimelineView t={tl.data} big onOpenWo={(id) => go('workorders', String(id))} />
  }
  return (
    <>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 ink3" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Street, work order no. or building"
          className="h-14 w-full rounded-[var(--ns-r-control)] bg-transparent pl-11 pr-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]"
          style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} aria-label="Search a property" data-phone-search />
      </label>
      <p className="t-small ink3 mt-2">{deb ? (s.isFetching ? 'Searching…' : `${s.data?.items.length ?? 0} found`) : 'Recently active properties'}
        {zonal ? ` · ${zoneName ? `${zoneName} zone` : 'your zone'} only` : ''}</p>
      {s.isPending ? <div className="mt-2 space-y-2"><Skel className="h-16" /><Skel className="h-16" /></div> : s.isError ? <Retry text="Search didn’t work." retry={() => s.refetch()} /> : (
        !s.data.items.length ? <Empty Icon={Search} title="Nothing found" text="Try part of the street name, or a work order number like WO-N-0003." /> : (
          <ul className="gc-stagger mt-2 space-y-2">
            {s.data.items.map((it) => (
              <li key={`${it.kind}:${it.area}:${it.id}`}>
                <button className="sheet gc-press flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => go('timeline', tlSection(it.kind, it.area, it.id))} data-phone-property>
                  <History className="size-5 shrink-0 ink2" />
                  <span className="min-w-0 flex-1"><span className="block text-[16px] font-[580] leading-snug">{it.title}</span>
                    <span className="t-small ink3 block leading-snug">{[it.street, it.number, it.last_at ? whenText(it.last_at) : null].filter(Boolean).join(' · ')}</span></span>
                  <ChevronRight className="size-5 shrink-0 ink3" />
                </button>
              </li>
            ))}
          </ul>
        ))}
    </>
  )
}

// ------------------------------------------------------------------------------------------------ zonal: assign work
function AssignWork() {
  const preset = useUi((s) => (s.listPreset?.page === 'workorders' ? s.listPreset : null))
  const [filters] = useState(() => preset?.filters ?? null)
  useEffect(() => { if (preset) useUi.setState({ listPreset: null }) }, [preset])
  const list = useWoList(filters ? { ...filters, page_size: 100 } : { status: 'zone', page_size: 100 })
  const [pick, setPick] = useState<WorkOrder | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t) }, [toast])
  const rows = list.data?.rows ?? []
  return (
    <>
      <p className="t-small ink2">{filters ? (preset?.label ?? 'Work orders').replace(/^Ask: /, 'From Ask: ') : 'Work waiting for a field officer. Tap one, then pick who goes.'}</p>
      {list.isPending ? <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-[84px]" />)}</div>
        : list.isError ? <Retry text="Couldn’t load the work orders." retry={() => list.refetch()} />
          : !rows.length ? <div className="mt-3"><Empty Icon={CheckCircle2} title="Everything is assigned" text="New work from Head office appears here." /></div> : (
            <ul className="gc-stagger mt-3 space-y-2">
              {rows.map((w) => (
                <li key={w.id}>
                  <button className="sheet gc-press flex min-h-[84px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => (w.status === 'zone' ? setPick(w) : go('workorders', String(w.id)))} data-phone-assign={w.id}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16.5px] font-[600] leading-snug">{w.street ?? '—'}</span>
                      <span className="t-small ink2 block line-clamp-2">{w.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2"><span className="t-small ink3">{w.department_name}</span><DueChip due={w.due} /></span>
                    </span>
                    {w.status === 'zone' ? <span className="btn btn-line h-10 shrink-0 px-3"><UserRoundCheck className="size-4" /> Assign</span> : <ChevronRight className="size-5 shrink-0 ink3" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
      {pick && <PickOfficer open={!!pick} onClose={() => setPick(null)} w={pick} onDone={(n) => setToast(`Assigned to ${n}`)} />}
      {toast && <div role="status" className="sheet gc-rise fixed inset-x-4 bottom-6 z-[90] flex items-center gap-2 px-4 py-3" style={{ background: 'var(--ns-bg2)' }}><Check className="size-5" style={{ color: 'var(--ns-discrepancy)' }} />{toast}</div>}
    </>
  )
}

/** Head office: a work-order list (from Today, a zone's overdue work) */
function OrdersList() {
  const preset = useUi((s) => (s.listPreset?.page === 'workorders' ? s.listPreset : null))
  const [p] = useState(() => preset)
  useEffect(() => { if (preset) useUi.setState({ listPreset: null }) }, [preset])
  const list = useWoList({ ...(p?.filters ?? { overdue: true }), page_size: 100 })
  return (
    <>
      <p className="t-small ink2">{(p?.label ?? 'Overdue work').replace(/^Ask: /, 'From Ask: ')}</p>
      {list.isPending ? <div className="mt-3 space-y-2"><Skel className="h-20" /><Skel className="h-20" /></div>
        : list.isError ? <Retry text="Couldn’t load the work orders." retry={() => list.refetch()} />
          : !list.data.rows.length ? <div className="mt-3"><Empty Icon={CheckCircle2} title="Nothing here" text="No work orders in this list right now." /></div>
            : <ul className="gc-stagger mt-3 space-y-2">{list.data.rows.map((w) => <li key={w.id}><OrderCard w={w} Icon={Building2} /></li>)}</ul>}
    </>
  )
}

function OrderCard({ w, Icon }: { w: WorkOrder; Icon: typeof Building2 }) {
  return (
    <button className="sheet gc-press flex min-h-[76px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => go('workorders', String(w.id))} data-phone-wo={w.id}>
      <Icon className="size-5 shrink-0 ink2" />
      <span className="min-w-0 flex-1"><span className="block text-[16px] font-[600] leading-snug">{w.street ?? '—'}</span>
        <span className="t-small ink2 block line-clamp-1">{w.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2"><span className="t-small ink3">{w.zone_name} · {w.department_name}</span><DueChip due={w.due} /></span></span>
      <ChevronRight className="size-5 shrink-0 ink3" />
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ flagged visits
function FlaggedVisits({ section }: { section: string | null }) {
  const q = useVisitChecks()
  const want = section ? Number(section) : null
  const rows = q.data?.rows ?? []
  const cur = want ? rows.find((r) => r.id === want) : null
  if (q.isPending) return <div className="space-y-2"><Skel className="h-20" /><Skel className="h-20" /></div>
  if (q.isError) return <Retry text="Couldn’t load the visits." retry={() => q.refetch()} />
  if (cur) return <div className="-mx-1" data-phone-visit><VisitCheckDetail r={cur} /></div>
  if (!rows.length) return <Empty Icon={ScanEye} title="Nothing to check" text="Every visit photo matched its building, or has been decided." />
  return (
    <>
      <p className="t-small ink2">The officer’s photo didn’t look like the street photo. Compare them, then approve or send back.</p>
      <ul className="gc-stagger mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.id}>
            <button className="sheet gc-press flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => go('visits', String(r.id))} data-phone-visit-row={r.id}>
              <span className="size-3 shrink-0 rounded-full" style={{ background: r.proof?.status === 'mismatch' ? 'var(--ns-no-record)' : 'var(--ns-sodium)' }} />
              <span className="min-w-0 flex-1"><span className="block text-[16px] font-[600]">{r.street ?? r.title}</span>
                <span className="t-small ink3 block">{r.proof?.status === 'mismatch' ? 'Doesn’t match' : 'Unsure'} · {r.visited_by ?? 'Field officer'} · {whenText(r.visited_at)}</span></span>
              <ChevronRight className="size-5 shrink-0 ink3" />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

// ------------------------------------------------------------------------------------------------ owner answers
function OwnerAnswers() {
  const q = useOwnerAnswers()
  if (q.isPending) return <div className="space-y-2"><Skel className="h-24" /><Skel className="h-24" /></div>
  if (q.isError) return <Retry text="Couldn’t load the owner answers." retry={() => q.refetch()} />
  const rows = q.data.rows
  if (!rows.length) return <Empty Icon={MessageSquareText} title="No owner answers yet" text="When an owner answers an “Ask the owner” link, it appears here." />
  return (
    <ul className="gc-stagger space-y-2" data-phone-owners>
      {rows.map((r) => (
        <li key={r.ref}>
          <button className="sheet gc-press w-full px-4 py-3 text-left" style={{ boxShadow: `inset 4px 0 0 ${r.status === 'disputed' ? 'var(--ns-no-record)' : 'var(--ns-discrepancy)'}` }}
            onClick={() => go('workorders', String(r.work_order_id))} data-phone-owner={r.status}>
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-[640]" style={{ color: r.status === 'disputed' ? 'var(--ns-no-record)' : 'var(--ns-discrepancy)' }}>{r.status === 'disputed' ? 'Something is wrong' : 'Confirmed'}</span>
              <span className="t-small ink3">{r.answered_at ? whenText(r.answered_at) : ''}</span></span>
            <span className="mt-1 block text-[16px] font-[600] leading-snug">{r.street ?? '—'}</span>
            <span className="t-small ink2 block line-clamp-2">{r.status === 'disputed' ? [r.what_text, r.floors ? `${r.floors} floors` : null, r.use ? `used as ${r.use}` : null].filter(Boolean).join(' · ') : r.title}</span>
            {r.note && <span className="t-small ink3 mt-0.5 block line-clamp-2">“{r.note}”</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------------------------------------ the map, list first
type Chip = 'no_record' | 'discrepancy'
const TONE: Record<Chip, string> = { no_record: 'var(--ns-no-record)', discrepancy: 'var(--ns-discrepancy)' }

function MapList() {
  // D92: "Open list" from the assistant: exactly its answer (e.g. its 6 shops), highlighted on the mini map
  const ask = useUi((s) => s.filter.ask)
  return ask ? <AskMapList ask={ask} /> : <FindingsList />
}

function AskMapList({ ask }: { ask: AskList }) {
  const area = useUi((s) => s.area)
  const b = useBuildings(area)
  const a = useAssets(area)
  const g = useAreaGeo(ask.gaps.length ? area : null)
  const label = useLabel
  const [sel, setSel] = useState<Building | null>(null)
  const bs = useMemo(() => { const ids = new Set(ask.buildings); return (b.data ?? []).filter((x) => ids.has(x.id)) }, [b.data, ask.buildings])
  const as = useMemo(() => { const ids = new Set(ask.assets); return (a.data ?? []).filter((x) => ids.has(x.id)) }, [a.data, ask.assets])
  const gs = useMemo(() => { const ids = new Set(ask.gaps); return (g.data?.features ?? []).filter((f) => f.properties.kind === 'streetlight_gap' && ids.has(String(f.properties.id)))
    .map((f) => ({ p: f.properties as GapProps, c: (f.geometry as GeoJSON.LineString).coordinates })).sort((x, y) => y.p.length_m - x.p.length_m) }, [g.data, ask.gaps])
  const pts: MiniPoint[] = [
    ...bs.slice(0, 300).map((x) => ({ lat: x.lat, lon: x.lon, tone: (x.id === sel?.id ? 'sodium' : x.match_status === 'no_record' ? 'no_record' : x.match_status === 'discrepancy' ? 'discrepancy' : 'matched') as MiniPoint['tone'], shape: 'dot' as const })),
    ...as.slice(0, 300).map((x) => ({ lat: x.lat, lon: x.lon, tone: (x.type === 'pole' ? 'pole' : 'sodium') as MiniPoint['tone'], shape: 'dot' as const })),
    ...gs.map(({ c }) => { const m = c[Math.floor(c.length / 2)] ?? [0, 0]; return { lat: m[1], lon: m[0], tone: 'sodium' as const, shape: 'dot' as const } }),
  ]
  const n = bs.length + as.length + gs.length
  const loading = b.isPending || a.isPending || (ask.gaps.length > 0 && g.isPending)
  const clear = () => useUi.getState().setFilter({ ask: null }, { kpi: null })
  useEffect(() => () => { if (useUi.getState().filter.ask) useUi.getState().setFilter({ ask: null }, { kpi: null }) }, [])   // leaving: the plain list next time
  return (
    <>
      <div className="gc-rise flex items-center gap-2 rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-sodium-soft)' }} role="status" data-phone-ask-list>
        <span className="t-small min-w-0 flex-1">From Ask: <b className="font-[600]">{ask.label}</b> · <span className="t-data">{n}</span></span>
        <button className="btn h-9 shrink-0" onClick={clear}><X className="size-4" /> Show all</button>
      </div>
      <div className="sheet mt-3 overflow-hidden" data-phone-map-preview>
        {loading ? <Skel className="h-[180px]" /> : <GeoMini area={area} points={pts} height={180} label={`${ask.label}: ${n}`} legend={false} fit="items" />}
      </div>
      {loading ? <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-16" />)}</div>
        : !n ? <div className="mt-3"><Empty Icon={MapPin} title="Nothing in this list" text="These places are not in this area any more." /></div> : (
          <ul className="mt-3 space-y-2" data-phone-findings>
            {bs.slice(0, 300).map((x) => (
              <li key={x.id}>
                <button className="sheet gc-press flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setSel(x)} data-phone-finding={x.id}>
                  <span className="size-3 shrink-0 rounded-full" style={{ background: x.match_status === 'no_record' ? TONE.no_record : x.match_status === 'discrepancy' ? TONE.discrepancy : 'var(--ns-matched)' }} />
                  <span className="min-w-0 flex-1"><span className="block text-[16px] font-[580] leading-snug">{x.attributes?.name?.value ?? (x.attributes?.use?.value ? label(x.attributes.use.value) : 'Building')}</span>
                    <span className="t-small ink3 block leading-snug">{x.street ?? '—'}{x.attributes?.floors?.value ? ` · ${x.attributes.floors.value} floors` : ''}</span></span>
                  <ChevronRight className="size-5 shrink-0 ink3" />
                </button>
              </li>
            ))}
            {as.slice(0, 300).map((x) => (
              <li key={x.id} className="sheet flex min-h-[64px] items-center gap-3 px-4 py-3" data-phone-finding={x.id}>
                <span className="size-3 shrink-0 rounded-full" style={{ background: x.type === 'pole' ? 'var(--ns-ink3)' : 'var(--ns-sodium)' }} />
                <span className="min-w-0 flex-1"><span className="block text-[16px] font-[580] leading-snug">{x.type === 'pole' ? 'Pole, no lamp seen' : 'Streetlight'}</span>
                  <span className="t-small ink3 block leading-snug">{x.street ?? '—'}</span></span>
              </li>
            ))}
            {gs.map(({ p }) => (
              <li key={p.id} className="sheet flex min-h-[64px] items-center gap-3 px-4 py-3" data-phone-finding={p.id}>
                <span className="size-3 shrink-0 rounded-full" style={{ background: 'var(--ns-sodium)' }} />
                <span className="min-w-0 flex-1"><span className="block text-[16px] font-[580] leading-snug">{Math.round(p.length_m)} m without a streetlight</span>
                  <span className="t-small ink3 block leading-snug">{p.street ?? '—'}</span></span>
              </li>
            ))}
          </ul>
        )}
      <FindingSheet b={sel} area={area} onClose={() => setSel(null)} />
    </>
  )
}

function FindingsList() {
  const areas = useAreas()
  const area = useUi((s) => s.area)
  const b = useBuildings(area)
  const label = useLabel
  const [chip, setChip] = useState<Chip>('no_record')
  const [sel, setSel] = useState<Building | null>(null)
  useBack(chip !== 'no_record', () => { setChip('no_record'); setSel(null) })     // D94: tab → previous tab
  const rows = useMemo(() => (b.data ?? []).filter((x) => x.match_status === chip).sort((x, y) => (x.street ?? '').localeCompare(y.street ?? '')), [b.data, chip])
  const counts = useMemo(() => ({ no_record: (b.data ?? []).filter((x) => x.match_status === 'no_record').length, discrepancy: (b.data ?? []).filter((x) => x.match_status === 'discrepancy').length }), [b.data])
  const pts: MiniPoint[] = rows.slice(0, 300).map((x) => ({ lat: x.lat, lon: x.lon, tone: x.id === sel?.id ? 'sodium' : chip, shape: 'dot', legend: chip === 'no_record' ? 'Not in the register' : 'Differs from the register' }))
  const name = areas.data?.find((a) => a.slug === area)?.name ?? 'Area'
  return (
    <>
      {(areas.data?.length ?? 0) > 1 && (
        <select value={area ?? ''} onChange={(e) => { useUi.getState().setArea(e.target.value); setSel(null) }} aria-label="Area"
          className="h-12 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }}>
          {areas.data!.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
        </select>
      )}
      <div className="sheet mt-3 overflow-hidden" data-phone-map-preview>
        {b.isPending ? <Skel className="h-[180px]" /> : <GeoMini area={area} points={pts} height={180} label={`${name}: ${rows.length} buildings`} legend={false} fit="items" />}
      </div>
      <div className="mt-3 flex gap-2" role="tablist" aria-label="Show">
        {(['no_record', 'discrepancy'] as Chip[]).map((c) => (
          <button key={c} role="tab" aria-selected={chip === c} onClick={() => { setChip(c); setSel(null) }}
            className={cn('btn tap-md flex-1 justify-center gc-press', chip === c ? 'btn-solid' : 'btn-line')} data-phone-chip={c}>
            <span className="size-2.5 rounded-full" style={{ background: TONE[c] }} />{c === 'no_record' ? 'Not in register' : 'Differs'} <span className="t-data">{counts[c]}</span></button>
        ))}
      </div>
      {b.isPending ? <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-16" />)}</div>
        : b.isError ? <Retry text="Couldn’t load this area." retry={() => b.refetch()} />
          : !rows.length ? <div className="mt-3"><Empty Icon={MapPin} title="Nothing in this list" text="This area has no buildings of this kind." /></div> : (
            <ul className="mt-3 space-y-2" data-phone-findings>
              {rows.slice(0, 200).map((x) => (
                <li key={x.id}>
                  <button className="sheet gc-press flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setSel(x)} data-phone-finding={x.id}>
                    <span className="size-3 shrink-0 rounded-full" style={{ background: TONE[chip] }} />
                    <span className="min-w-0 flex-1"><span className="block text-[16px] font-[580] leading-snug">{x.attributes?.name?.value ?? (x.attributes?.use?.value ? label(x.attributes.use.value) : 'Building')}</span>
                      <span className="t-small ink3 block leading-snug">{x.street ?? '—'}{x.attributes?.floors?.value ? ` · ${x.attributes.floors.value} floors` : ''}</span></span>
                    <ChevronRight className="size-5 shrink-0 ink3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
      <FindingSheet b={sel} area={area} onClose={() => setSel(null)} />
    </>
  )
}

function FindingSheet({ b, area, onClose }: { b: Building | null; area: string | null; onClose: () => void }) {
  const label = useLabel
  const wo = useWoForObject(area, 'building', b?.id ?? null, !!b)
  const order = wo.data?.rows?.[0] ?? null
  const reg = b?.register
  return (
    <BottomSheet open={!!b} onClose={onClose} title={b ? (b.attributes?.name?.value ?? (b.attributes?.use?.value ? label(b.attributes.use.value) : 'Building')) : ''} sub={b?.street ?? undefined}>
      {b && (
        <>
          <dl className="grid grid-cols-2 gap-2">
            <Fact k="We saw">{[b.attributes?.use?.value ? label(b.attributes.use.value) : null, b.attributes?.floors?.value ? `${b.attributes.floors.value} floors` : null].filter(Boolean).join(' · ') || '—'}</Fact>
            <Fact k="Register (sample)">{b.match_status === 'no_record' ? 'Not in the register' : [reg?.record_use ? label(reg.record_use) : null, reg?.record_floors ? `${reg.record_floors} floors` : null].filter(Boolean).join(' · ') || '—'}</Fact>
          </dl>
          {(b.reasons ?? []).length > 0 && <p className="t-small ink2 mt-3">{(b.reasons ?? []).map(plainFinding).join('; ')}</p>}
          <div className="mt-4 grid gap-2">
            {order && <button className="btn btn-solid tap justify-center gc-press" onClick={() => { onClose(); go('workorders', String(order.id)) }}>Work order · {order.status_label}</button>}
            {area && <button className="btn btn-line tap justify-center gc-press" onClick={() => { onClose(); go('timeline', tlSection('building', area, b.id)) }}><History className="size-5" /> View timeline</button>}
          </div>
          <p className="t-small ink3 mt-3">Street View evidence and review are on the laptop.</p>
        </>
      )}
    </BottomSheet>
  )
}

const Fact = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-bg2)' }}><dt className="t-micro">{k}</dt><dd className="m-0 mt-0.5 text-[15px] font-[560]">{children}</dd></div>)

// ------------------------------------------------------------------------------------------------ D94 the Practice visit (zonal)
/** the zonal office makes a Practice visit for one of its field officers, here, at the phone's own location: on the
 *  officer's phone it runs every real step (route, look, floors, use, live camera, GPS within the radius, photo check),
 *  labelled "Practice", and is never counted anywhere */
export function PracticeView() {
  const qc = useQueryClient()
  const me = useMe().data?.user
  const g = useLiveGps()
  const who = useAssignees(null, !!me?.zone_id, { zone: me?.zone_id })
  const list = usePractice()
  const [pick, setPick] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const users = who.data?.users ?? []
  useEffect(() => { if (pick == null && users.length === 1) setPick(users[0].id) }, [users, pick])
  const make = async () => {
    if (g.state !== 'ok' || pick == null) return
    setBusy(true); setMsg(null)
    try {
      const w = await createPractice({ lat: g.gps.lat, lon: g.gps.lon, accuracy_m: g.gps.accuracy, assigned_to: pick })
      setMsg({ ok: true, text: `${w.number} is on ${w.assigned_to?.name ?? 'the officer'}’s phone, at the top of My jobs, labelled Practice.` })
      await refreshWo(qc)
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'It didn’t save. Try again.' }) } finally { setBusy(false) }
  }
  return (
    <div data-phone-practice>
      <p className="t-body">A practice job for a field officer, <b className="font-[620]">right where you stand</b>. On their phone it runs every real step: route, look for the building, floors, use, live camera, the GPS check and the photo check.</p>
      <p className="t-small ink2 mt-2">Labelled “Practice” everywhere. Never a real work order: not in Orders, the scorecard, Today or any count.</p>
      <h2 className="t-micro mt-5">Who practises</h2>
      {who.isPending ? <Skel className="mt-2 h-14" /> : !users.length ? <p className="t-body ink2 mt-2">No field officer in your zone yet.</p> : (
        <ul className="mt-2 space-y-2" role="radiogroup" aria-label="Who practises">
          {users.map((u) => (
            <li key={u.id}>
              <button role="radio" aria-checked={pick === u.id} onClick={() => setPick(u.id)} data-practice-officer={u.id}
                className={cn('sheet gc-press flex min-h-[56px] w-full items-center gap-3 px-4 text-left', pick === u.id && 'ring-2 ring-[var(--ns-sodium)]')}>
                <span className="min-w-0 flex-1"><span className="block truncate text-[16px] font-[580]">{u.name}</span>{u.title && <span className="t-small ink3 block truncate">{u.title}</span>}</span>
                {pick === u.id && <Check className="size-5" style={{ color: 'var(--ns-sodium)' }} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      <h2 className="t-micro mt-5">Where</h2>
      <p className="t-body mt-1 flex items-center gap-2" data-practice-gps={g.state}><LocateFixed className="size-5 shrink-0 ink2" />
        {g.state === 'ok' ? `Here, your phone’s location${g.gps.accuracy != null ? ` (±${Math.round(g.gps.accuracy)} m)` : ''}` : g.state === 'asking' ? 'Finding where you are…' : g.why}</p>
      <button className="btn btn-solid tap mt-4 w-full justify-center gc-press" disabled={busy || g.state !== 'ok' || pick == null} onClick={make} data-practice-make>
        <Target className="size-5" /> {busy ? 'Saving…' : 'Make a practice visit here'}</button>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className="t-body mt-3" style={{ color: msg.ok ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>{msg.text}</p>}
      <h2 className="t-micro mt-7">Recent practice visits</h2>
      {list.isPending ? <Skel className="mt-2 h-16" /> : !(list.data?.rows.length) ? <p className="t-small ink2 mt-2">None yet.</p> : (
        <ul className="mt-2 space-y-2" data-practice-list>
          {list.data.rows.map((w) => (
            <li key={w.id} className="sheet px-4 py-3">
              <span className="flex flex-wrap items-center gap-2"><PracticeChip /><span className="t-data text-[14px]">{w.number}</span><StatusBadge s={w.status} label={w.status_label} noDue /></span>
              <span className="mt-1 block text-[15.5px] font-[580]">{w.assigned_to?.name ?? '—'} · {w.street ?? 'Practice spot'}</span>
              <span className="t-small ink3 block">{w.proof ? w.proof.label : w.status === 'assigned' ? `Made ${whenText(w.created_at)}` : w.status_label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
