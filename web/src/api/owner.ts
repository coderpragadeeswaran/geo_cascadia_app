/** D85: the citizen self-check link (backend/app/ownercheck.py). Office side: make / cancel a link on a building work
 *  order, the owner's photo, Head office's rule. Public side (no sign-in, the token is the only key): the owner's page,
 *  the street photo (counted under the photo caps), the one answer. */
import { useQuery } from '@tanstack/react-query'
import { api, API_URL, ApiError } from './client'

export type OwnerStatus = 'sent' | 'opened' | 'confirmed' | 'disputed' | 'expired' | 'revoked'
export type OwnerWhat = 'floors' | 'use' | 'not_mine' | 'other'
export type OwnerUse = 'shop' | 'house' | 'mixed' | 'other'
/** the order's latest link, as officers see it */
export interface OwnerSummary {
  id: number; ref: string; status: OwnerStatus; label: string; created_by: string | null; created_at: string; expires_at: string
  opened_at: string | null; answered_at: string | null; what: OwnerWhat[]; what_text: string | null; floors: number | null
  use: OwnerUse | null; note: string | null; phone: string | null; has_photo: boolean; active: boolean
}
/** D86: the finding the owner is asked about (backend ownercheck.compare): what the street survey recorded and what the
 *  property register shows — only values that exist; null where there is none (register = null: not in the register) */
export interface OwnerCompare {
  kind: string; kinds: string[]; corporation: string | null; ward: number | null; street: string | null; in_register: boolean
  seen: { use: string | null; floors: number | null; area_m2: number | null } | null
  register: { use: string | null; floors: number | null; area_m2: number | null; pin_m: number | null } | null
}
export const makeOwnerLink = (wid: number) =>
  api<{ url: string; street: string | null; owner: OwnerSummary; days: number; compare?: OwnerCompare }>(`/workorders/${wid}/owner-link`, { method: 'POST' })
export const revokeOwnerLink = (wid: number) => api<{ owner: OwnerSummary }>(`/workorders/${wid}/owner-link/revoke`, { method: 'POST' })
export const ownerPhoto = (wid: number) => api<{ url: string }>(`/workorders/${wid}/owner-photo`)
export type OwnerRule = 'lower_priority' | 'skip_visit'
export const useOwnerRule = (enabled = true) =>
  useQuery({ queryKey: ['owner-rule'], queryFn: () => api<{ on_confirm: OwnerRule; default: OwnerRule; days: number }>('/org/owner-check'), enabled, staleTime: 60_000 })
export const saveOwnerRule = (on_confirm: OwnerRule) =>
  api<{ on_confirm: OwnerRule; default: OwnerRule; days: number }>('/org/owner-check', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on_confirm }) })

// ------------------------------------------------------------------------------------------------ public
export interface OwnerAnswer { answer: 'confirmed' | 'disputed'; what: OwnerWhat[]; floors: number | null; use: OwnerUse | null; note: string | null; photo: boolean; at: string }
export interface OwnerPage {
  status: OwnerStatus; ref: string; expires_at: string; answer: OwnerAnswer | null
  place?: { area: string | null; corporation: string | null; zone: string | null; ward: number | null; street: string | null
    corporation_ta?: string | null; zone_ta?: string | null      // D98 (B1)
    found: { use: string | null; floors: number | null; sign: string | null; kind: string }; compare?: OwnerCompare; photo: boolean }
}
/** the public calls never send the officer's session cookie */
async function pub<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try { r = await fetch(`${API_URL}${path}`, { credentials: 'omit', cache: 'no-store', ...init }) } catch { throw new ApiError('net', 0) }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(typeof body?.detail === 'string' ? body.detail : 'error', r.status)
  return body as T
}
export const ownerPage = (token: string) => pub<OwnerPage>(`/public/owner/${encodeURIComponent(token)}`)
export const ownerStreetPhoto = (token: string) =>
  pub<{ url: string | null; capped: string | null }>(`/public/owner/${encodeURIComponent(token)}/photo`, { method: 'POST' })
export function sendOwnerAnswer(token: string, a: { answer: 'confirmed' | 'disputed'; what?: OwnerWhat[]; floors?: number | null
  use?: OwnerUse | null; note?: string; phone?: string; photo?: Blob | null }) {
  const fd = new FormData()
  fd.set('answer', a.answer)
  if (a.what?.length) fd.set('what', a.what.join(','))
  if (a.floors) fd.set('floors', String(a.floors))
  if (a.use) fd.set('use', a.use)
  if (a.note?.trim()) fd.set('note', a.note.trim())
  if (a.phone?.trim()) fd.set('phone', a.phone.trim())
  if (a.photo) fd.set('photo', a.photo, 'owner.jpg')
  return pub<{ status: OwnerStatus; ref: string; answer: OwnerAnswer }>(`/public/owner/${encodeURIComponent(token)}/answer`, { method: 'POST', body: fd })
}
