/** D71 work orders and the Revenue notice list (backend/app/workorders.py). The API enforces every rule (roles, zones,
 *  one open order per object, the status steps, the photo for Visited); these hooks only fetch and send. */
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api, API_URL, ApiError, plainError } from './client'
import type { DueState } from './deadlines'
import type { OwnerSummary } from './owner'

export type WoStatus = 'open' | 'zone' | 'assigned' | 'visited' | 'notice_drafted' | 'fixed' | 'closed' | 'no_issue'
export type WoObject = 'building' | 'asset' | 'dark_stretch'
/** D75: the Field app answers Yes (confirmed) / No (not_found) / Not sure (unsure); 'different' is D72's, on older visits */
export type WoResult = 'confirmed' | 'not_found' | 'unsure' | 'different'
export interface Department { id: string; name: string; short: string; kinds: string[]; due_days: number; outcome: 'notice' | 'fixed' | 'none'; optional?: boolean; colour: string; note?: string; objection_days?: number }
export interface WoMeta {
  departments: Department[]; confirm_with_corporation: boolean; today: string
  statuses: { id: WoStatus; label: string }[]; kinds: { id: string; label: string }[]; results: { id: WoResult; label: string }[]
  /** D72: the zones an order can go to (Head office: its corporation's; Zonal office: its own) */
  zones: { id: string; name: string }[]
}
/** D72: the "Different" quick choices of a field visit */
export interface WoDetails { floors?: number; shop_to_house?: boolean; house_to_shop?: boolean; bigger?: boolean; other?: string
  /** D84: the Field helper's answers */
  use?: FieldUse; reason?: string }
/** D84: the Field helper's Use answer */
export type FieldUse = 'shop' | 'house' | 'mixed' | 'other'
/** D84: proof of visit (GPS gate + the local photo check + the zonal office's review) */
export interface Proof {
  status: 'checking' | 'verified' | 'unsure' | 'mismatch' | 'not_checked'; label: string; reason: string | null
  score: number | null; floors_system: number | null; weak_gps: boolean; front_m: number | null
  review: 'approved' | null; reviewed_by: string | null; flagged: boolean
}
export interface WorkOrder {
  id: number; number: string; corporation_id: string; corporation_name: string | null; zone_id: string; zone_name: string | null
  area: string; department: string; department_name: string; kind: string; kind_label: string; findings: string[]
  object_type: WoObject; object_id: string; street: string | null; lat: number; lon: number; title: string
  priority: 'High' | 'Medium' | 'Low'; priority_source: string | null; status: WoStatus; status_label: string; overdue: boolean
  /** D82: On track / Due soon / N days late (+ the escalation step), computed by the server */
  due?: DueState | null
  created_by: string | null; created_at: string; assigned_to: { id: number; name: string; title: string | null; department?: string | null } | null
  assigned_at: string | null; assigned_by: string | null; zone_assigned_by: string | null; zone_assigned_at: string | null
  due_date: string; field_result: WoResult | null; field_result_label: string | null
  field_details: WoDetails | null; field_details_text: string | null; question: string
  field_note: string | null; has_photo: boolean; visited_by: string | null; visited_at: string | null
  gps: { lat: number; lon: number; accuracy_m: number | null } | null
  /** D75: the on-site rule (the server's ONSITE_M): answered within it of the object, or off site / no location */
  onsite?: boolean | null; onsite_m?: number | null; onsite_label?: string | null; photo_taken_at?: string | null
  /** the rule's distance, as the server sets it (the one ONSITE_M) */
  onsite_rule_m?: number
  notice_no: string | null; notice_date: string | null; objection_due: string | null; closed_at: string | null; demo: boolean
  check: string
  /** geo-admin: the finding's ward; how the order was routed ("auto: Ward 29 · Revenue" | "chosen by …"); why it needs a person */
  ward_id?: string | null; ward_number?: number | null; ward_name?: string | null; route_rule?: string | null; auto?: boolean
  needs_person?: string | null
  /** D74: the ward border rule: the wards a person picks between (one click), or who confirmed it */
  confirm_ward?: { kind: 'border' | 'approximate'; text: string; wards: { id: string; number: number; name: string }[] } | null
  ward_confirmed_by?: string | null; ward_confirmed_at?: string | null
  /** D84 */
  proof?: Proof | null
  /** D84 (Fix 3): "Sample data - no street analysis for this zone yet" (the zone scorecard's orders) */
  sample_note?: string | null
  /** D94: a Practice visit (made at the phone's location; never a real work order, never counted) */
  practice?: boolean
}
export interface TimelineEvent { id: number; at: string; who: string | null; action: string; label: string; from: WoStatus | null; to: WoStatus | null
  from_label: string | null; to_label: string | null; details: Record<string, unknown> }
export interface WoPlan {
  object: { type: 'polygon'; ring: [number, number][] } | { type: 'point'; lat: number; lon: number; asset?: string; uncertainty_m?: number | null }
    | { type: 'line'; coords: [number, number][] } | null
  neighbours: [number, number][][]; streets: { name: string; geometry: GeoJSON.LineString | GeoJSON.MultiLineString | null; length_m?: number | null }[]
  /** D72: the nearest analysis camera, metres ("about N m from the camera") */
  camera_m?: number | null
}
export type WoAction = 'route' | 'assign' | 'due' | 'visit' | 'notice_drafted' | 'fixed' | 'closed' | 'no_issue' | 'confirm_ward'
export interface WoDetail extends WorkOrder { timeline: TimelineEvent[]; plan: WoPlan | null; next: WoAction[]
  /** D84, buildings: the front point the GPS gate measures from, and the radius */
  front?: { lat: number; lon: number; radius_m: number }
  /** D84, buildings: what the analysis found (floors: measured only) */
  system?: { floors: number | null; use: string | null; sign: string | null }
  /** D85, buildings: the latest owner self-check link and its answer */
  owner?: OwnerSummary | null
}
export interface Count { id: string; label?: string; name?: string; n: number }
export interface WoList { total: number; page: number; page_size: number; rows: WorkOrder[]; scope: string; scope_name: string | null
  counts: { total: number; overdue: number; by_status: Count[]; by_department: Count[]; by_zone: Count[]
    /** geo-admin: the zonal office's "Needs a person" list; orders by ward */
    needs_person?: number; by_ward?: (Count & { number: number })[]
    /** D75: orders waiting for a person to confirm their ward ("Confirm ward (N)") */
    confirm_ward?: number } }
export interface WoFilters { status?: string; department?: string; zone?: string; assignee?: string; overdue?: boolean; area?: string
  ward?: string; needs_person?: boolean; confirm?: boolean
  /** D83: the "Today" card's lists: visits recorded since (ISO time), flagged visits, escalated orders */
  visited_since?: string; flagged?: boolean; escalated?: boolean
  object_type?: string; object_id?: string; page?: number; page_size?: number
  /** D94: Field only: also the officer's own Practice visits */
  practice?: boolean }
export interface MapOrder { id: number; number: string; department: string; department_name: string; kind_label: string; object_type: WoObject
  object_id: string; street: string | null; lat: number; lon: number; title: string; priority: string; status: WoStatus; status_label: string
  overdue: boolean; due_date: string; assigned_to: WorkOrder['assigned_to'] }
export interface NoticeRow { id: number; work_order: string; notice_no: string; proposed: boolean; notice_date: string; objection_due: string
  assessment_no: string | null; assessment_note: string | null; assessment_source: string; street: string | null; area: string; finding: string
  kind_label: string; verified_by: string | null; verified_on: string | null; evidence_link: string; has_photo: boolean }
export interface NoticeDoc { zone_id: string; zone_name: string; corporation_name: string | null; stage: 'ready' | 'drafted'; header: string
  objection_days: number; today: string; rows: NoticeRow[]; department: string }
export interface BulkPreview { preview: boolean; area: string; zone_id: string; zone_name: string | null; will_create: number
  by_department: { id: string; name: string; n: number; due_date: string }[]
  skipped: { object_type: WoObject; object_id: string; reason: string; why: 'duplicate' | 'nothing_to_act_on' | 'other_zone'; existing?: string }[]
  skipped_duplicates: number; skipped_nothing: number; skipped_other_zone?: number
  /** geo-admin: each finding goes to the zone of its ward; how many are assigned automatically / need a person */
  by_zone?: { id: string; name: string | null; n: number }[]; auto_assigned?: number; needs_person?: number; confirm_ward?: number
  items: { object_type: WoObject; object_id: string; title: string; street: string | null; department: string; priority: string
    zone?: string | null; ward?: string | null; route_rule?: string | null; assigned_to?: string | null }[]
  created?: { id: number; number: string; route_rule?: string | null }[] }

const qs = (f: WoFilters) => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== undefined && v !== '' && v !== false)
  .map(([k, v]) => [k, String(v)])).toString()
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const useWoMeta = () => useQuery({ queryKey: ['wo-meta'], queryFn: () => api<WoMeta>('/workorders/meta'), staleTime: 5 * 60_000 })
export const useWoList = (f: WoFilters, enabled = true) =>
  useQuery({ queryKey: ['wo', 'list', f], queryFn: () => api<WoList>(`/workorders?${qs(f)}`), enabled, placeholderData: (p) => p })
export const useWo = (id: number | null) =>
  useQuery({ queryKey: ['wo', 'one', id], queryFn: () => api<WoDetail>(`/workorders/${id}`), enabled: id != null })
/** the open (or latest) order of one object, for the drawer */
export const useWoForObject = (area: string | null, type: WoObject, id: string | null, enabled = true) =>
  useQuery({ queryKey: ['wo', 'object', area, type, id], enabled: enabled && !!area && !!id,
    queryFn: () => api<WoList>(`/workorders?${qs({ area: area!, object_type: type, object_id: id!, page_size: 5 })}`) })
export const useWoMap = (area: string | null, enabled: boolean) =>
  useQuery({ queryKey: ['wo', 'map', area], enabled: enabled && !!area, queryFn: () => api<{ orders: MapOrder[] }>(`/workorders/map?area=${area}`), staleTime: 30_000 })
export const useNotices = (zone: string | null, stage: 'ready' | 'drafted', enabled = true) =>
  useQuery({ queryKey: ['wo', 'notices', zone, stage], enabled,
    queryFn: () => api<NoticeDoc>(`/workorders/notices?${new URLSearchParams({ ...(zone ? { zone } : {}), stage })}`) })

export const createWo = (b: { area: string; object_type: WoObject; object_id: string; department?: string; zone_id?: string | null; assigned_to?: number | null; due_date?: string }) =>
  api<WorkOrder>('/workorders', json('POST', b))
export const bulkWo = (b: { area: string; items: { object_type: WoObject; object_id: string }[]; department?: string; zone_id?: string | null; assigned_to?: number | null; due_date?: string; preview: boolean }) =>
  api<BulkPreview>('/workorders/bulk', json('POST', b))
/** D72: the zonal office assigns one of its Field staff (of the order's department) */
export const assignWo = (id: number, user_id: number | null) => api<WorkOrder>(`/workorders/${id}/assign`, json('POST', { user_id }))
/** D72: Head office sends an order to a zone (or re-routes it) */
export const routeWo = (id: number, zone_id: string) => api<WorkOrder>(`/workorders/${id}/zone`, json('POST', { zone_id }))
/** D74: the ward border rule: the officer picks the finding's ward (one click, logged); the routing rule then runs on it */
export const confirmWardWo = (id: number, ward_id: string) => api<WorkOrder>(`/workorders/${id}/ward`, json('POST', { ward_id }))
/** D75: "Confirm ward (N)": the same ward for several orders at once (all or nothing; one audit row per order) */
export const confirmWardBulk = (ids: number[], ward_id: string) =>
  api<{ count: number; rows: WorkOrder[] }>('/workorders/ward-bulk', json('POST', { ids, ward_id }))
/** the wards every selected order offers (the bulk choice); none in common = choose row by row */
export function commonWards(rows: Pick<WorkOrder, 'confirm_ward'>[]): { id: string; name: string }[] {
  if (!rows.length) return []
  const [first, ...rest] = rows.map((w) => w.confirm_ward?.wards ?? [])
  return first.filter((x) => rest.every((ws) => ws.some((y) => y.id === x.id))).map((x) => ({ id: x.id, name: x.name }))
}

export const statusWo = (id: number, to: WoAction, note?: string) => api<WorkOrder>(`/workorders/${id}/status`, json('POST', { to, note }))
export const dueWo = (id: number, due_date: string) => api<WorkOrder>(`/workorders/${id}`, json('PATCH', { due_date }))
export const draftNotices = (zone: string | null, ids?: number[]) =>
  api<{ drafted: { id: number; work_order: string; notice_no: string }[]; notice_date: string; objection_due: string }>('/workorders/notices/draft', json('POST', { zone, ids }))
export const woPhoto = (id: number) => api<{ url: string; expires_in: number }>(`/workorders/${id}/photo`)
/** D75: one field answer as the phone keeps it until it is sent (web/src/lib/visitQueue.ts) */
export interface VisitPayload {
  result: WoResult; note: string; photo: Blob | null; photoTakenAt?: string | null
  gps?: { lat: number; lon: number; accuracy: number | null } | null; details?: WoDetails | null
  /** the phone's id for this answer: a resend of one that already arrived is answered, not refused */
  clientId: string
  /** D84: the Field helper's building visit (GPS gate on the server, live photo required, the photo check) */
  proof?: boolean; floors?: number | null; use?: FieldUse | null; reason?: string | null
}
export function visitWo(id: number, v: VisitPayload) {
  const fd = new FormData()
  fd.set('result', v.result)
  fd.set('client_id', v.clientId)
  if (v.result === 'different' && v.details) fd.set('details', JSON.stringify(v.details))
  if (v.note.trim()) fd.set('note', v.note.trim())
  if (v.photo) fd.set('photo', v.photo, 'visit.jpg')
  if (v.photo && v.photoTakenAt) fd.set('photo_taken_at', v.photoTakenAt)
  if (v.proof) {
    fd.set('proof', 'true')
    if (v.floors) fd.set('floors', String(v.floors))
    if (v.use) fd.set('use', v.use)
    if (v.reason?.trim()) fd.set('reason', v.reason.trim())
  }
  if (v.gps) { fd.set('gps_lat', String(v.gps.lat)); fd.set('gps_lon', String(v.gps.lon)); if (v.gps.accuracy != null) fd.set('gps_accuracy_m', String(v.gps.accuracy)) }
  return api<WorkOrder & { already?: boolean }>(`/workorders/${id}/visit`, { method: 'POST', body: fd })
}

/** every cached work-order answer is stale after a change */
export const refreshWo = (qc: QueryClient) => qc.invalidateQueries({ queryKey: ['wo'] })

/** download a notice list (PDF / Excel) with the session cookie; the download itself is logged by the API */
export async function downloadNotices(zone: string | null, stage: 'ready' | 'drafted', ext: 'pdf' | 'xlsx') {
  const r = await fetch(`${API_URL}/workorders/notices.${ext}?${new URLSearchParams({ ...(zone ? { zone } : {}), stage })}`, { credentials: 'include' })
  if (!r.ok) throw new ApiError(plainError((await r.json().catch(() => ({})))?.detail, r.status), r.status)
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? `notice_list.${ext}`
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** the department's colour token (map markers, chips): Revenue peony, Electrical sodium, Town Planning glacier */
export const deptColor = (dept: string) => dept === 'revenue' ? 'var(--ns-no-record)' : dept === 'electrical' ? 'var(--ns-sodium)' : 'var(--ns-discrepancy)'
export const STATUS_ORDER: WoStatus[] = ['open', 'zone', 'assigned', 'visited', 'notice_drafted', 'fixed', 'closed', 'no_issue']
export const dayText = (iso: string | null | undefined) => iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const whenText = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'

// ------------------------------------------------------------------------------------------------ D84 proof of visit
export interface VisitProofRule { radius_m: number; default_m: number; min_m: number; max_m: number }
export const useVisitProof = (enabled = true) =>
  useQuery({ queryKey: ['visit-proof'], queryFn: () => api<VisitProofRule>('/org/visit-proof'), enabled, staleTime: 60_000 })
export const saveVisitProof = (radius_m: number) =>
  api<VisitProofRule>('/org/visit-proof', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ radius_m }) })
export interface StreetView { pano_id: string; heading: number; pitch: number; fov: number }
export interface VisitCheck extends WorkOrder { street_views: StreetView[]; system_use: string | null }
export const useVisitChecks = (enabled = true) =>
  useQuery({ queryKey: ['wo', 'visit-checks'], queryFn: () => api<{ rows: VisitCheck[]; decided: VisitCheck[]; total: number }>('/visit-checks'),
    enabled, staleTime: 15_000, refetchInterval: 30_000 })
export const decideVisitCheck = (id: number, decision: 'approve' | 'send_back', note?: string) =>
  api<WorkOrder>(`/visit-checks/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision, note: note || null }) })
/** where the day's route starts when the phone's location is off (zone office, else the centre of the wards) */
export const useFieldStart = (enabled = true) =>
  useQuery({ queryKey: ['field-start'], queryFn: () => api<{ lat: number | null; lon: number | null; label: string | null }>('/field/start'),
    enabled, staleTime: 3_600_000 })

// ------------------------------------------------------------------------------------------------ D94 the Practice visit
/** a zonal office's (its zone) or a field officer's (its own) latest Practice visits */
export const usePractice = (enabled = true) =>
  useQuery({ queryKey: ['wo', 'practice'], queryFn: () => api<{ rows: WorkOrder[] }>('/practice'), enabled, staleTime: 15_000 })
/** a Practice visit at the phone's location: the zonal office for one of its field officers, a field officer for themself */
export const createPractice = (b: { lat: number; lon: number; accuracy_m?: number | null; assigned_to?: number | null }) =>
  api<WorkOrder>('/practice', json('POST', b))
