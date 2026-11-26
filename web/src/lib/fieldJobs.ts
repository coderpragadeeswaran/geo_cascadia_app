/** D75: the Field app's list rules (pure; tested in test:ui): distance for "Nearest first", the order, the status chip. The
 *  on-site rule itself is the server's (workorders.ONSITE_M); these distances only sort the list. */
import type { WorkOrder } from '@/api/workorders'
import type { QueuedVisit } from './visitQueue'

export type Gps = { lat: number; lon: number; accuracy: number | null }
export type Sort = 'nearest' | 'oldest'
export type ChipTone = 'todo' | 'soon' | 'late' | 'wait' | 'done' | 'fail'

/** metres between two points (haversine) */
export function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000, r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
export const distText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)

/** oldest first = assigned earliest; nearest first = by distance from the phone (without a location: oldest first) */
export function sortJobs<T extends Pick<WorkOrder, 'id' | 'lat' | 'lon' | 'assigned_at' | 'created_at'>>(rows: T[], sort: Sort, you: Gps | null): T[] {
  const t = (w: T) => Date.parse(w.assigned_at ?? w.created_at) || 0
  const out = [...rows]
  if (sort === 'nearest' && you) out.sort((a, b) => metres(you, a) - metres(you, b) || t(a) - t(b))
  else out.sort((a, b) => t(a) - t(b) || a.id - b.id)
  return out
}

/** the card's status chip: what the person needs to know at a glance */
export function chipOf(w: Pick<WorkOrder, 'status' | 'overdue' | 'field_result' | 'status_label'> & Partial<Pick<WorkOrder, 'due'>>, q: Pick<QueuedVisit, 'state'> | undefined):
  { text: string; tone: ChipTone } {
  if (q?.state === 'failed') return { text: 'Not sent', tone: 'fail' }
  if (q) return { text: 'Waiting to send', tone: 'wait' }
  if (w.status !== 'assigned') return { text: w.field_result ? 'Sent' : w.status_label, tone: 'done' }
  // D82: "Overdue · 3 days late" / "Due tomorrow" (the server's due chip)
  if (w.overdue) return { text: w.due?.state === 'overdue' ? `Overdue · ${w.due.label}` : 'Overdue', tone: 'late' }
  if (w.due?.state === 'due_soon') return { text: w.due.label, tone: 'soon' }
  return { text: 'To visit', tone: 'todo' }
}
