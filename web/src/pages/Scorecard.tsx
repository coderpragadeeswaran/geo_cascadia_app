/** D82 Zone scorecard. Head office: every zone of its city side by side, ranked; Zonal office: its own zone next to
 *  the city average. Field: no access (the API refuses it). Everything is computed by the API from the real work
 *  orders (backend/app/scorecard.py). Tap a zone: its overdue work orders slide in. */
import { AnimatePresence, motion } from 'framer-motion'
import { AlarmClock, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarCheck2, CircleCheckBig, Medal, Timer, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/api/auth'
import { useScorecard, type Scorecard as SC, type ZoneCard } from '@/api/deadlines'
import { dayText, useWoList } from '@/api/workorders'
import { DueChip, Num, REDUCED, Skel, Sparkline } from '@/components/DueChip'
import { whoHasIt } from '@/components/WorkOrder'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'

const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th']

export default function Scorecard() {
  const me = useMe().data?.user
  const q = useScorecard()
  const [zone, setZone] = useState<ZoneCard | null>(null)
  const zonal = me?.role === 'zonal'
  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-[1240px]">
        <div className="t-micro">Zone scorecard · {zonal ? `${me?.zone_name} zone` : 'Head office'}</div>
        <h1 className="t-display mt-2">{zonal ? 'How your zone is doing' : 'How the zones are doing'}</h1>
        <p className="t-small ink2 mt-1.5 mb-6 max-w-[860px]">
          {zonal ? 'Your zone next to the city average. ' : `${q.data?.corporation_name ?? 'Your corporation'}, zone by zone. `}
          Counted from the work orders themselves: on time means closed on or before its due date. Tap a zone to see its overdue work.
        </p>
        {q.isPending ? <Loading /> : q.isError ? (
          <div className="sheet max-w-lg p-5" role="alert"><p className="t-body">Couldn’t load the scorecard.</p>
            <p className="t-small ink2 mt-1">{(q.error as Error).message}</p>
            <button className="btn btn-line mt-3" onClick={() => q.refetch()}>Try again</button></div>
        ) : zonal ? <ZonalView d={q.data} onZone={setZone} /> : <HeadView d={q.data} onZone={setZone} />}
      </div>
      <AnimatePresence>{zone && <OverdueDrawer key={zone.id} zone={zone} onClose={() => setZone(null)} />}</AnimatePresence>
    </div>
  )
}

function Loading() {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4" aria-busy="true">
      {[0, 1, 2, 3, 4].map((i) => <Skel key={i} className="h-[330px] rounded-[var(--ns-r-sheet)]" />)}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ Head office
function HeadView({ d, onZone }: { d: SC; onZone: (z: ZoneCard) => void }) {
  const ranked = d.zones.filter((z) => z.has_orders)
  const quiet = d.zones.filter((z) => !z.has_orders)
  if (!d.zones.length) return <Empty text="This corporation has no zones yet. Add them in Settings." />
  return (
    <>
      {d.city_average && <CityStrip d={d} />}
      <div className="t-micro mb-2 mt-6">Ranking · {d.ranked_by}</div>
      {ranked.length ? (
        <div className="gc-stagger grid grid-cols-[repeat(auto-fit,minmax(224px,1fr))] gap-4">
          {ranked.map((z) => <ZoneTile key={z.id} z={z} onClick={() => onZone(z)} />)}
        </div>
      ) : <Empty text="No zone has work orders yet. They appear here as soon as the first one is created." />}
      {quiet.length > 0 && (
        <div className="mt-6">
          <div className="t-micro mb-2">No work orders yet</div>
          <div className="flex flex-wrap gap-2">
            {quiet.map((z) => <span key={z.id} className="t-small rounded-full px-3 py-1.5 ink2" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>{z.name} zone</span>)}
          </div>
          <p className="t-small ink3 mt-2">These zones are not ranked: nothing has been sent to them yet.</p>
        </div>
      )}
    </>
  )
}

function CityStrip({ d }: { d: SC }) {
  const a = d.city_average!
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--ns-r-sheet)] sm:grid-cols-4" style={{ background: 'var(--ns-line)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} aria-label="City average">
      <Stat label="Closed on time" sub={`city, ${a.zones} zone${a.zones === 1 ? '' : 's'} with work`} v={a.pct_on_time} suffix="%" Icon={CircleCheckBig} tone="var(--ns-discrepancy)" />
      <Stat label="Overdue per zone" sub="average, today" v={a.overdue} decimals={1} Icon={AlarmClock} tone={a.overdue > 0 ? 'var(--ns-no-record)' : 'var(--ns-discrepancy)'} />
      <Stat label="Days to close" sub="average, closed orders" v={a.avg_days_to_close} decimals={1} Icon={Timer} />
      <Stat label="Visits verified" sub="per zone, last 7 days" v={a.verified_week} decimals={1} Icon={CalendarCheck2} />
    </section>
  )
}

function Stat({ label, sub, v, suffix, decimals = 0, Icon, tone }: { label: string; sub: string; v: number | null; suffix?: string; decimals?: number; Icon: typeof Timer; tone?: string }) {
  return (
    <div className="px-5 py-4" style={{ background: 'var(--ns-bg1)' }}>
      <div className="flex items-center gap-1.5 t-small ink2"><Icon className="size-4" style={{ color: tone ?? 'var(--ns-ink3)' }} />{label}</div>
      <div className="t-figure mt-2" style={{ fontSize: 30, color: tone }}>{v == null ? <span className="ink3">—</span> : <Num v={v} decimals={decimals} suffix={suffix} />}</div>
      <div className="t-small ink3 mt-1 text-[13px]">{v == null ? 'nothing closed yet' : sub}</div>
    </div>
  )
}

function Gauge({ pct, size = 92 }: { pct: number | null; size?: number }) {
  const r = size / 2 - 7, c = 2 * Math.PI * r
  const tone = pct == null ? 'var(--ns-ink3)' : pct >= 80 ? 'var(--ns-discrepancy)' : pct >= 50 ? 'var(--ns-sodium)' : 'var(--ns-no-record)'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ns-line-strong)" strokeWidth="7" />
        {pct != null && <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: REDUCED ? c * (1 - pct / 100) : c }} animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={{ duration: REDUCED ? 0 : 1.1, ease: [0.2, 0.7, 0.2, 1], delay: 0.15 }} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="t-figure" style={{ fontSize: 22, color: tone }}>{pct == null ? '—' : <Num v={pct} suffix="%" />}</span>
        <span className="t-small ink3 text-[12px] leading-none">on time</span>
      </div>
    </div>
  )
}

function ZoneTile({ z, onClick, big = false, label }: { z: ZoneCard; onClick?: () => void; big?: boolean; label?: string }) {
  const m = z.metrics!
  const first = z.rank === 1
  return (
    <button onClick={onClick} data-zone={z.id} aria-label={`${z.name} zone: ${m.pct_on_time ?? 'no'} percent closed on time, ${m.overdue} overdue. Show its overdue work.`}
      className={cn('gc-press group flex cursor-pointer flex-col rounded-[var(--ns-r-sheet)] p-5 text-left', big && 'p-6')}
      style={{ background: 'var(--ns-bg1)', boxShadow: `inset 0 0 0 ${first ? 1.5 : 1}px ${first ? 'var(--ns-sodium)' : 'var(--ns-line-strong)'}` }}>
      <div className="flex items-center gap-2">
        {z.rank != null && (
          <span className="t-data inline-flex h-6 items-center gap-1 rounded-full px-2 text-[12.5px]"
            style={first ? { background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' } : { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)', color: 'var(--ns-ink2)' }}>
            {first && <Medal className="size-3.5" />}{ORD[z.rank - 1] ?? `#${z.rank}`}</span>)}
        <span className="t-title min-w-0 flex-1 truncate" style={{ fontSize: big ? 22 : 19 }}>{label ?? `${z.name} zone`}</span>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <Gauge pct={m.pct_on_time} size={big ? 108 : 92} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Line k="Overdue" v={<b className="t-data text-[17px]" style={{ color: m.overdue ? 'var(--ns-no-record)' : 'var(--ns-discrepancy)' }}><Num v={m.overdue} /></b>} />
          <Line k="Due soon" v={<span className="t-data text-[15px]" style={{ color: m.due_soon ? 'var(--ns-sodium)' : undefined }}><Num v={m.due_soon} /></span>} />
          <Line k="Days to close" v={<span className="t-data text-[15px]">{m.avg_days_to_close == null ? '—' : <Num v={m.avg_days_to_close} decimals={1} />}</span>} />
          <Line k="Visits, 7 days" v={<span className="t-data text-[15px]"><Num v={m.verified_week} /></span>} />
        </div>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 pt-3" style={{ borderTop: '1px solid var(--ns-line)' }}>
        <div>
          <div className="t-small ink3 text-[12.5px]">Overdue, last 4 weeks</div>
          <Sparkline values={z.trend.map((t) => t.overdue)} tone={m.overdue ? 'var(--ns-no-record)' : 'var(--ns-discrepancy)'}
            label={`Overdue work orders each week: ${z.trend.map((t) => t.overdue).join(', ')}`} />
        </div>
        <span className="t-small sodium inline-flex items-center gap-1 whitespace-nowrap opacity-80 transition-opacity group-hover:opacity-100">
          {m.overdue ? `${m.overdue} overdue` : 'Open'} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
      </div>
      <div className="t-small ink3 mt-2 text-[12.5px]">{m.total} work order{m.total === 1 ? '' : 's'} · {m.open} open · {m.closed} closed{m.escalated ? ` · ${m.escalated} escalated` : ''}</div>
    </button>
  )
}

const Line = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-2"><span className="t-small ink2 text-[14px]">{k}</span>{v}</div>)

// ------------------------------------------------------------------------------------------------ Zonal office
function ZonalView({ d, onZone }: { d: SC; onZone: (z: ZoneCard) => void }) {
  const z = d.zones[0]
  const a = d.city_average
  if (!z || !z.has_orders) return <Empty text="No work orders in your zone yet — nothing to score. They appear here as soon as the first one is created." />
  const m = z.metrics!
  const cmp = (mine: number | null, city: number | null | undefined, higherBetter: boolean) => {
    if (mine == null || city == null) return null
    const diff = mine - city
    if (Math.abs(diff) < 0.05) return { word: 'same as the city', good: null as boolean | null }
    const better = higherBetter ? diff > 0 : diff < 0
    return { word: `${better ? 'better' : 'worse'} than the city (${Math.abs(Math.round(diff * 10) / 10)})`, good: better }
  }
  const rows = [
    { k: 'Closed on time', mine: m.pct_on_time, city: a?.pct_on_time, suffix: '%', c: cmp(m.pct_on_time, a?.pct_on_time, true), dec: 0 },
    { k: 'Overdue now', mine: m.overdue, city: a?.overdue, c: cmp(m.overdue, a?.overdue, false), dec: 0, cityDec: 1 },
    { k: 'Days to close', mine: m.avg_days_to_close, city: a?.avg_days_to_close, c: cmp(m.avg_days_to_close, a?.avg_days_to_close, false), dec: 1 },
    { k: 'Visits verified, 7 days', mine: m.verified_week, city: a?.verified_week, c: cmp(m.verified_week, a?.verified_week, true), dec: 0, cityDec: 1 },
  ]
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <ZoneTile z={z} big onClick={() => onZone(z)} label={`${z.name} zone`} />
      <section className="rounded-[var(--ns-r-sheet)] p-6" style={{ background: 'var(--ns-bg1)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} aria-label="Your zone and the city average">
        <h2 className="t-title" style={{ fontSize: 20 }}>Your zone and the city average</h2>
        <p className="t-small ink3 mt-1">{a ? `City average = the mean of the ${a.zones} zone${a.zones === 1 ? '' : 's'} with work orders.` : 'No city average yet.'}
          {z.rank != null && d.zones_total > 1 ? ` Your zone ranks ${ORD[z.rank - 1]} of ${d.zones_total}.` : ''}</p>
        <div className="gc-stagger mt-4">
          {rows.map((r) => (
            <div key={r.k} className="grid grid-cols-[minmax(0,1fr)_88px_88px] items-center gap-3 py-3 rule-t">
              <div><div className="t-body font-[560]">{r.k}</div>
                {r.c && <div className="t-small mt-0.5 inline-flex items-center gap-1" style={{ color: r.c.good == null ? 'var(--ns-ink3)' : r.c.good ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>
                  {r.c.good == null ? null : r.c.good ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}{r.c.word}</div>}</div>
              <div className="text-right"><div className="t-micro">Yours</div><div className="t-figure" style={{ fontSize: 24 }}>{r.mine == null ? '—' : <Num v={r.mine} decimals={r.dec} suffix={r.suffix} />}</div></div>
              <div className="text-right"><div className="t-micro">City</div><div className="t-figure ink2" style={{ fontSize: 24 }}>{r.city == null ? '—' : <Num v={r.city} decimals={r.cityDec ?? r.dec} suffix={r.suffix} />}</div></div>
            </div>
          ))}
        </div>
        {a && <div className="mt-4 flex flex-wrap items-end gap-8 rule-t pt-4">
          <div><div className="t-small ink3 text-[12.5px]">Your overdue, last 4 weeks</div><Sparkline values={z.trend.map((t) => t.overdue)} w={160} h={40} tone="var(--ns-no-record)" label="Your zone's overdue work orders each week" /></div>
          <div><div className="t-small ink3 text-[12.5px]">City average</div><Sparkline values={a.trend.map((t) => t.overdue)} w={160} h={40} tone="var(--ns-ink3)" label="The city average overdue each week" /></div>
        </div>}
      </section>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-[var(--ns-r-sheet)] px-5 py-6" style={{ background: 'var(--ns-bg1)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
      <CircleCheckBig className="size-6 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} /><p className="t-body">{text}</p>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ overdue list
function OverdueDrawer({ zone, onClose }: { zone: ZoneCard; onClose: () => void }) {
  const q = useWoList({ zone: zone.id, overdue: true, page_size: 100 })
  const go = useUi((s) => s.go)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const rows = (q.data?.rows ?? []).slice().sort((a, b) => (b.due?.days_late ?? 0) - (a.due?.days_late ?? 0))
  return (
    <div className="fixed inset-0 z-[60]" role="presentation">
      <motion.div className="absolute inset-0" style={{ background: 'rgb(0 0 0 / 0.3)' }} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.aside role="dialog" aria-label={`${zone.name} zone: overdue work`} aria-modal="true"
        className="absolute bottom-0 right-0 top-0 flex w-full max-w-[460px] flex-col"
        style={{ background: 'var(--ns-bg1)', borderLeft: '1px solid var(--ns-line-strong)' }}
        initial={REDUCED ? { opacity: 0 } : { x: 480 }} animate={REDUCED ? { opacity: 1 } : { x: 0 }} exit={REDUCED ? { opacity: 0 } : { x: 480 }}
        transition={{ type: 'spring', stiffness: 420, damping: 40 }}>
        <header className="flex h-[60px] shrink-0 items-center gap-2 px-5" style={{ borderBottom: '1px solid var(--ns-line)' }}>
          <AlarmClock className="size-[18px]" style={{ color: 'var(--ns-no-record)' }} />
          <h2 className="t-title flex-1" style={{ fontSize: 19 }}>{zone.name} zone · overdue</h2>
          <button className="btn btn-icon" aria-label="Close" onClick={onClose} autoFocus><X /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {q.isPending ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-[72px]" />)}</div>
            : q.isError ? <p className="t-body p-2">Couldn’t load the list. <button className="link" onClick={() => q.refetch()}>Try again</button></p>
              : !rows.length ? (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <CircleCheckBig className="size-9" style={{ color: 'var(--ns-discrepancy)' }} strokeWidth={1.5} />
                  <p className="t-body mt-3 font-[560]">No overdue work — all good ✓</p>
                </div>
              ) : (
                <ul className="gc-stagger space-y-2">
                  {rows.map((w) => (
                    <li key={w.id}>
                      <button className="gc-press flex w-full cursor-pointer items-start gap-3 rounded-[var(--ns-r-control)] px-3 py-3 text-left hover:bg-line"
                        style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} onClick={() => go('workorders', String(w.id))}>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2"><span className="t-data font-[560]">{w.number}</span><DueChip due={w.due} /></span>
                          <span className="t-body mt-1 line-clamp-2 block text-[15.5px]">{w.title}</span>
                          <span className="t-small ink3 block">{whoHasIt(w)} · was due {dayText(w.due_date)}{w.due?.step_label ? ` · ${w.due.step_label.toLowerCase()}` : ''}</span>
                        </span>
                        <ArrowRight className="mt-1 size-4 shrink-0 ink3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
        </div>
        <footer className="shrink-0 px-5 py-3" style={{ borderTop: '1px solid var(--ns-line)' }}>
          <button className="btn btn-line w-full justify-center" onClick={() => go('workorders')}>All work orders</button>
        </footer>
      </motion.aside>
    </div>
  )
}
