/** D78: the hero's mini-screens — built in code (HTML / SVG), large and readable at a glance, one key moment per role,
 *  every value from the public API (never typed):
 *   - Commissioner: the corporation's zones (their real outlines, GET /public/showcase/story org.shapes) lighting up one
 *     after another, the pilot ward marked, and three big numbers (GET /public/showcase).
 *   - Zonal Officer: three of the pilot zone's real work orders; the first one replays its real assignment
 *     ("Waiting for a person" → "Assigned to Field Officer · Ward N").
 *   - Field Officer: the demo Field Officer's real jobs on a phone; the story building's order ticks to "Verified ✓"
 *     (its real result).
 *  Each plays once when its tab opens (`run`); with reduced motion it shows its final state. The real screenshots stay
 *  one tap away ("See the real screen", Lightbox). Container queries keep the text large in a small frame. */
import { Check, ClipboardList, MousePointer2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLang } from '@/lib/i18n'
import { fmt } from '@/lib/utils'
import { num, type Order, projector, type Showcase, type Story, useReducedMotion } from './data'
import { type Key, useNames, useT } from './strings'

/** a timeline of `n` beats: 0 at start, then 1..n at the given ms; the last one at once with reduced motion */
function useBeats(run: boolean, at: number[]) {
  const reduced = useReducedMotion()
  const [b, setB] = useState(0)
  useEffect(() => {
    if (!run) { setB(0); return }
    if (reduced) { setB(at.length); return }
    setB(0)
    const ts = at.map((ms, i) => setTimeout(() => setB(i + 1), ms))
    return () => ts.forEach(clearTimeout)
  }, [run, reduced]) // eslint-disable-line react-hooks/exhaustive-deps
  return b
}

const useDate = () => {
  const lang = useLang((s) => s.lang)
  return (d: string | null | undefined) => d
    ? new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short' }).format(new Date(d)) : ''
}
const kindKey = (k: string) => (`kind.${k}` as Key)

// ------------------------------------------------------------------------------------------------ Commissioner
export function MiniHead({ sc, st, run }: { sc?: Showcase; st?: Story; run: boolean }) {
  const t = useT()
  const beat = useBeats(run, [300, 900, 1500, 2100, 2700, 3400])
  const names = useNames()
  const shapes = st?.org?.shapes ?? []
  const pilot = st?.org?.pilot_zone ?? null
  const g = useMemo(() => {
    if (!shapes.length) return null
    const pts = shapes.flatMap((z) => z.rings.flat())
    const P = projector(pts, 1000)
    const zones = shapes.map((z) => {
      const all = z.rings.flat()
      // the label at the biggest ring's middle
      const ring = [...z.rings].sort((a, b) => b.length - a.length)[0]
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length
      const [x, y] = P.xy([cx, cy])
      return { name: z.name, d: z.rings.map((r) => P.path(r, true)).join(''), x, y, n: all.length }
    })
    const ward = sc?.drawing?.outline?.length ? sc.drawing.outline.map((r) => P.path(r, true)).join('') : ''
    const wpts = sc?.drawing?.outline?.flat() ?? []
    const wc = wpts.length ? P.xy([wpts.reduce((s, p) => s + p[0], 0) / wpts.length, wpts.reduce((s, p) => s + p[1], 0) / wpts.length]) : null
    return { P, zones, ward, wc }
  }, [shapes, sc])
  const stats: { k: Key; v: number | undefined; c: string }[] = [
    { k: 'p.buildings', v: num(sc, 'buildings_analysed'), c: 'var(--ns-ink)' },
    { k: 'p.notIn', v: num(sc, 'unmatched_properties'), c: 'var(--ns-no-record)' },
    { k: 'p.dark', v: num(sc, 'streetlight_gaps'), c: 'var(--ns-prio-high)' },
  ]
  return (
    <div className="lp-mini" data-run={run}>
      <div className="lp-mini-bar">
        <span className="lp-mini-logo" aria-hidden />
        <span className="truncate font-[650]" title={st?.org?.corporation ?? ''}>{st?.org?.city || 'Coimbatore'}</span>
        <span className="ink3 max-[460px]:hidden">· {t('role.head')}</span>
        <span className="lp-mini-pill ml-auto">{shapes.length ? t('mini.allZones', { n: shapes.length }) : '—'}</span>
      </div>
      <div className="lp-mini-head">
        <div className="lp-mini-stats">
          {stats.map((s, i) => (
            <div key={s.k} className="lp-mini-stat" data-on={beat > i}>
              <span className="lp-mini-num" style={{ color: s.c }}>{s.v == null ? '—' : fmt.format(s.v)}</span>
              <span className="lp-mini-label">{t(s.k)}</span>
            </div>
          ))}
        </div>
        <div className="lp-mini-map">
          {g ? (
            <div className="relative mx-auto h-full" style={{ aspectRatio: `${g.P.W} / ${g.P.H}`, maxWidth: '100%' }}>
              <svg viewBox={`-20 -20 ${g.P.W + 40} ${g.P.H + 40}`} className="absolute inset-0 h-full w-full" aria-hidden>
                {g.zones.map((z, i) => (
                  <path key={z.name} d={z.d} className="lp-zone" data-on={beat > i} data-pilot={z.name === pilot}
                    strokeWidth={6} strokeLinejoin="round" />
                ))}
                {g.ward && <path d={g.ward} className="lp-ward" data-on={beat >= Math.min(6, g.zones.length + 1)} strokeWidth={9} />}
              </svg>
              {g.zones.map((z, i) => (
                <span key={z.name} className="lp-zone-label" data-on={beat > i}
                  style={{ left: `${((z.x + 20) / (g.P.W + 40)) * 100}%`, top: `${((z.y + 20) / (g.P.H + 40)) * 100}%` }}>{t('v.zone', { zone: names.zone(z.name) })}</span>
              ))}
              {g.wc && (
                <span className="lp-ward-label" data-on={beat >= Math.min(6, g.zones.length + 1)}
                  style={{ left: `${((g.wc[0] + 20) / (g.P.W + 40)) * 100}%`, top: `${((g.wc[1] + 20) / (g.P.H + 40)) * 100}%` }}>
                  {t('mini.pilot', { area: st?.story?.order.ward != null ? t('v.ward', { n: st.story.order.ward }) : st?.area ?? '' })}
                </span>
              )}
            </div>
          ) : <div className="lp-skel rounded-lg" />}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ Zonal Officer
export function MiniZonal({ st, run }: { st?: Story; run: boolean }) {
  const t = useT()
  const date = useDate()
  const beat = useBeats(run, [700, 1500, 2100])
  const orders = st?.orders ?? []
  const open = orders.filter((o) => o.status === 'assigned')
  const cards = (open.length >= 3 ? open : orders).slice(0, 3)
  const names = useNames()
  const zone = names.zone(st?.org?.pilot_zone ?? st?.story?.order.zone ?? '')
  return (
    <div className="lp-mini" data-run={run}>
      <div className="lp-mini-bar">
        <ClipboardList className="size-[1.1em] shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
        <span className="truncate font-[650]">{t('mini.zonalTitle', { zone })}</span>
        <span className="ink3 ml-auto shrink-0 max-[460px]:hidden">{t('role.zonal')}</span>
      </div>
      <div className="lp-mini-cards">
        {cards.length ? cards.map((o, i) => (
          <ZonalCard key={o.number} o={o} live={i === 0} beat={beat} date={date} />
        )) : [0, 1, 2].map((i) => <div key={i} className="lp-mini-card lp-skel" />)}
      </div>
      <div className="lp-cursor" data-beat={beat} aria-hidden><MousePointer2 className="size-6" fill="var(--ns-ink)" /></div>
    </div>
  )
}

function ZonalCard({ o, live, beat, date }: { o: Order; live: boolean; beat: number; date: (d: string | null) => string }) {
  const t = useT()
  const names = useNames()
  const assigned = !live || beat >= 2
  return (
    <div className="lp-mini-card" data-live={live} data-done={live && assigned}>
      <div className="flex items-center gap-2">
        <span className="lp-mini-mono">{o.number}</span>
        <span className="lp-mini-dept">{names.dept(o.department)}</span>
      </div>
      <p className="lp-mini-kind">{t(kindKey(o.kind))}</p>
      {(() => { const line = `${o.street ?? ''}${o.ward != null ? ` · ${t('v.ward', { n: o.ward })}` : ''}`; return <p className="lp-mini-street" title={line}>{line}</p> })()}
      <div className="mt-auto pt-2">
        {assigned ? (
          <span className="lp-mini-status ok"><Check className="size-[1em]" strokeWidth={3} aria-hidden />
            {o.assignee_role === 'field'
              ? <><span className="lp-long">{t('mini.assignedField')}</span><span className="lp-short">{t('mini.assigned')}</span></>
              : t('mini.assigned')}
          </span>
        ) : (
          <span className="lp-mini-status wait" data-press={beat === 1}>{t('mini.waiting')}</span>
        )}
        {o.due && <span className="lp-mini-due">{t('mini.due', { d: date(o.due) })}</span>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ Field Officer
export function MiniField({ st, run }: { st?: Story; run: boolean }) {
  const t = useT()
  const date = useDate()
  const beat = useBeats(run, [900, 1700])
  const jobs = (st?.orders ?? []).filter((o) => o.demo_field).slice(0, 4)
  const lang = useLang((s) => s.lang)
  const today = new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())
  return (
    <div className="lp-mini lp-mini-phone" data-run={run}>
      <div className="lp-mini-phonehead">
        <p className="text-[1.25em] font-[680] leading-tight">{t('mini.myJobs')}</p>
        <p className="ink3 text-[max(13px,0.85em)]">{today} · {t('mini.jobs', { n: jobs.length })}</p>
      </div>
      <ul className="lp-mini-jobs">
        {jobs.length ? jobs.map((o, i) => {
          const live = i === 0 && o.result === 'confirmed'
          const done = live && beat >= 2
          return (
            <li key={o.number} className="lp-mini-job" data-live={live} data-press={live && beat === 1} data-done={done}>
              <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                <p className="lp-mini-kind min-w-[6em] flex-1">{t(kindKey(o.kind))}</p>
                {done ? (
                  <span className="lp-mini-status ok shrink-0"><Check className="size-[1em]" strokeWidth={3} aria-hidden />{t('v.verified')}</span>
                ) : (
                  <span className="lp-mini-due shrink-0">{t('mini.due', { d: date(o.due) })}</span>
                )}
              </div>
              <p className="lp-mini-street" title={o.street ?? ''}>{o.street}</p>
            </li>
          )
        }) : [0, 1, 2].map((i) => <li key={i} className="lp-mini-job lp-skel h-14" />)}
      </ul>
    </div>
  )
}
