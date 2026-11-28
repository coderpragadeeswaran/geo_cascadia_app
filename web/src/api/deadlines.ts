/** D82: deadlines (due days per work-order type), the bell (notifications), the zone scorecard and the property
 *  timeline (backend/app/deadlines.py, scorecard.py, timeline.py). The API enforces who sees what; these only fetch. */
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api } from './client'

/** the due chip of a work order: computed by the server from the due date (never stored) */
export interface DueState {
  state: 'on_track' | 'due_soon' | 'overdue' | 'closed'
  label: string
  days_left?: number; days_late?: number; hint?: string
  /** the escalation ladder: 1 reminder to the field officer, 2 zonal office, 3 Head office */
  step?: number; step_label?: string | null
  on_time?: boolean | null
}

export interface Notice {
  id: number; kind: 'assigned' | 'due_soon' | 'overdue' | 'escalated' | 'verified' | 'photo_check' | 'sent_back' | 'photo_result' | 'owner_reply'; title: string; body: string | null
  at: string; read: boolean; work_order_id: number | null; number: string | null; due: DueState | null
}
export interface Notices { unread: number; items: Notice[] }

/** D98 (P13): the bell follows new notifications while the app is open (laptop and phone): asked every 15 s while the
 *  page is visible, and at once when the app comes back to the front or the network returns */
export const NOTICE_POLL_MS = 15_000
export const useNotices = (enabled = true) => useQuery({
  queryKey: ['notices'], queryFn: () => api<Notices>('/notifications?limit=40'), enabled,
  refetchInterval: NOTICE_POLL_MS, refetchOnWindowFocus: 'always', refetchOnReconnect: 'always', staleTime: 10_000,
})
export const markRead = (b: { ids?: number[]; all?: boolean }) =>
  api<{ marked: number; unread: number }>('/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })

/** optimistic: the cache shows them read at once; the caller sends markRead and refreshes */
export function readLocally(qc: QueryClient, ids: number[] | 'all') {
  qc.setQueryData<Notices>(['notices'], (d) => d && {
    unread: ids === 'all' ? 0 : Math.max(0, d.unread - d.items.filter((n) => !n.read && ids.includes(n.id)).length),
    items: d.items.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, read: true } : n)),
  })
}

export interface DueKind { kind: string; label: string; department: string | null; department_name: string | null; default_days: number; days: number; custom: boolean }
export interface DueDays { kinds: DueKind[]; due_soon_days: number; ladder: { step: number; days_late: number; to: string; default?: number }[]; changed?: Record<string, string> }
export const useDueDays = (enabled = true) => useQuery({ queryKey: ['due-days'], queryFn: () => api<DueDays>('/org/due-days'), enabled, staleTime: 60_000 })
export const saveDueDays = (days: Record<string, number>) =>
  api<DueDays>('/org/due-days', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) })

/** D83: the escalation steps (days late), Head office */
export const saveEscalation = (step1: number, step2: number, step3: number) =>
  api<DueDays>('/org/escalation', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step1, step2, step3 }) })

export interface ZoneMetrics {
  total: number; open: number; overdue: number; due_soon: number; escalated: number; closed: number; closed_on_time: number
  pct_on_time: number | null; avg_days_to_close: number | null; verified_week: number
}
export interface TrendPoint { on: string; overdue: number }
export interface ZoneCard { id: string; name: string; has_orders: boolean; metrics: ZoneMetrics | null; trend: TrendPoint[]; rank?: number }
export interface Scorecard {
  role: 'head' | 'zonal'; today: string; zone_id: string | null; corporation_name: string | null; zones: ZoneCard[]
  city_average: { zones: number; pct_on_time: number | null; overdue: number; avg_days_to_close: number | null; verified_week: number; total: number; trend: TrendPoint[] } | null
  ranked_by: string; trend_marks: string[]; zones_total: number
}
export const useScorecard = () => useQuery({ queryKey: ['scorecard'], queryFn: () => api<Scorecard>('/scorecard'), staleTime: 30_000 })

export type TlKind = 'building' | 'asset' | 'dark_stretch'
export type TlCat = 'ai' | 'office' | 'field'
export interface TlEvent {
  id: number; cat: TlCat; icon: string; who: string | null; at: string | null; title: string
  details: { k: string; v: string }[]; link?: { kind: 'evidence' } | { kind: 'work_order'; id: number } | null
  photo?: { work_order_id: number }; tone?: 'no_record' | 'discrepancy' | null; future?: boolean
}
export interface TlOrder { id: number; number: string; status: string; status_label: string; due: DueState | null; due_date: string | null }
export interface Timeline {
  kind: TlKind; area: string; id: string; area_name: string | null; title: string; street: string | null
  lat: number | null; lon: number | null; minimal: boolean; orders: TlOrder[]; events: TlEvent[]; counts: Record<TlCat, number>
}
export interface TlItem { area: string; kind: TlKind; id: string; title: string; street: string | null; number: string | null; last_at: string | null }

export const useTimeline = (ref: { kind: TlKind; area: string; id: string } | null) => useQuery({
  queryKey: ['timeline', ref?.kind, ref?.area, ref?.id], enabled: !!ref, staleTime: 15_000,
  queryFn: () => api<Timeline>(`/timeline/${ref!.kind}/${encodeURIComponent(ref!.area)}/${encodeURIComponent(ref!.id)}`),
})
export const useTimelineSearch = (q: string, enabled = true) => useQuery({
  queryKey: ['timeline-search', q], enabled, placeholderData: (p) => p, staleTime: 15_000,
  queryFn: () => api<{ items: TlItem[] }>(`/timeline?${new URLSearchParams(q ? { q } : {})}`),
})

/** the Timeline page's address: #/timeline/<kind>~<area>~<id> */
export const tlSection = (kind: TlKind, area: string, id: string) => `${kind}~${area}~${id}`
export function tlParse(section: string | null): { kind: TlKind; area: string; id: string } | null {
  const m = section?.split('~')
  if (!m || m.length !== 3 || !['building', 'asset', 'dark_stretch'].includes(m[0])) return null
  return { kind: m[0] as TlKind, area: m[1], id: m[2] }
}
