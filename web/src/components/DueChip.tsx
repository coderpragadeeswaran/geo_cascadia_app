/** D82: the due chip on every work order: On track / Due soon / "3 days late" (+ the escalation step on hover), and
 *  small motion helpers shared by the deadline pages (an animated number, a sparkline). Colours: on track = glacier,
 *  due soon = sodium, overdue = peony (the app's status colours). Motion respects prefers-reduced-motion. */
import { AlarmClock, CalendarCheck2, CalendarClock, CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DueState } from '@/api/deadlines'
import { cn } from '@/lib/utils'
import { trServer } from '@/lib/fieldT'

export const REDUCED = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const TONE: Record<DueState['state'], string> = {
  on_track: 'var(--ns-discrepancy)', due_soon: 'var(--ns-sodium)', overdue: 'var(--ns-no-record)', closed: 'var(--ns-ink3)',
}
const ICON = { on_track: CalendarCheck2, due_soon: CalendarClock, overdue: AlarmClock, closed: CircleCheck }

export const dueTone = (d: DueState | null | undefined) => (d ? TONE[d.state] : 'var(--ns-ink3)')

/** the chip; `size="lg"` for the phone; closed orders show nothing unless `showClosed` */
export function DueChip({ due, size = 'sm', showClosed = false, className }: { due: DueState | null | undefined; size?: 'sm' | 'lg'; showClosed?: boolean; className?: string }) {
  if (!due || (due.state === 'closed' && !showClosed)) return null
  const Icon = ICON[due.state]
  const tone = TONE[due.state]
  const solid = due.state === 'overdue'
  const title = [due.state === 'on_track' ? `On track · ${due.hint ?? ''}` : due.label, due.step_label].filter(Boolean).join(' · ')
  return (
    <span title={title} data-due={due.state}
      className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-[580] leading-none',
        size === 'lg' ? 'h-7 px-2.5 text-[13.5px]' : 'h-[22px] px-2 text-[12.5px]', className)}
      style={solid ? { background: tone, color: 'var(--ns-bg0)' } : { color: tone, boxShadow: `inset 0 0 0 1px ${tone}` }}>
      <Icon className={size === 'lg' ? 'size-4' : 'size-3.5'} aria-hidden />
      {trServer(due.label)}
    </span>
  )
}

/** a number that eases to its new value (on first show and on every change); reduced motion: the value at once */
export function Num({ v, decimals = 0, ms = 800, suffix = '' }: { v: number | null | undefined; decimals?: number; ms?: number; suffix?: string }) {
  const [shown, setShown] = useState(REDUCED || v == null ? v ?? 0 : 0)
  const from = useRef(shown)
  useEffect(() => {
    if (v == null) return
    if (REDUCED) { setShown(v); return }
    const a = from.current, t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      const x = a + (v - a) * (1 - Math.pow(1 - k, 3))
      setShown(x); from.current = x
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [v, ms])
  if (v == null) return <>—</>
  return <>{shown.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</>
}

/** a small line of weekly values (lower is better for overdue); the last point is marked; draws itself in */
export function Sparkline({ values, w = 120, h = 32, tone = 'var(--ns-sodium)', label }: { values: number[]; w?: number; h?: number; tone?: string; label: string }) {
  const max = Math.max(1, ...values)
  const pad = 3
  const pts = values.map((v, i) => [pad + (i * (w - 2 * pad)) / Math.max(1, values.length - 1), h - pad - (v / max) * (h - 2 * pad)] as const)
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="overflow-visible">
      <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} stroke="var(--ns-line-strong)" strokeWidth="1" />
      <path d={d} fill="none" stroke={tone} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" pathLength={1}
        style={REDUCED ? undefined : { strokeDasharray: 1, strokeDashoffset: 1, animation: 'gc-draw 900ms cubic-bezier(0.2,0.7,0.2,1) 150ms forwards' }} />
      {last && <circle cx={last[0]} cy={last[1]} r="3" fill={tone} />}
    </svg>
  )
}

/** skeleton block (no spinners) */
export const Skel = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-[var(--ns-r-control)] bg-line', className)} aria-hidden />
