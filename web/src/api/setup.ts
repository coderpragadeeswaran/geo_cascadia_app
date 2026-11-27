/** D87: "Set up a city" (backend/app/citysetup.py) and the phone's owner answers. Head office only for the wizard. */
import { useQuery } from '@tanstack/react-query'
import { api } from './client'

const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

export interface SetupZone { id: string; name: string; has_outline: boolean; wards: number; wards_mapped: number; zonal: number; field: number; areas: number }
export interface SetupCity {
  corporation: { id: string; name: string; city: string; outline_kind: string | null; outline_note: string | null; wards_source: string | null; km2: number | null; outline: GeoJSON.Geometry | null }
  gazette: { name: string; notification: string; zones: number; wards: number } | null
  boundaries: { mode: 'automatic' | 'manual'; wards_total: number; wards_mapped: number; source: string | null }
  zones: SetupZone[]
  map_data: { name: string; counts: Record<string, number> } | null
  wards_geojson: GeoJSON.FeatureCollection | null
  setup: { boundaries?: { mode: string; source?: string; at: string; note?: string | null }; outline?: { kind: string; note: string; at: string }
    coverage?: { label: string; osm_share: number | null; km_total: number; km_with: number | null; at: string }; staff?: { added: number; at: string }; updated_at?: string }
}
export interface Check { check: string; ok: boolean; detail: string; warn_only?: boolean }
export interface Candidate { key: string | null; source: string; url: string | null; date: string | null; licence: string; wards: number; zones: number
  ok: boolean; checks: Check[]; summary: string; geojson: GeoJSON.FeatureCollection }
export interface SearchResult { gazette: { wards: number; zones: number; notification: string } | null; found: Candidate[]; tried: string[]; usable: boolean }
export interface OutlineFound { found: boolean; why?: string; key?: string; relation?: number; name?: string; admin_level?: string; km2?: number; edited?: string
  flags?: string[]; overlap_with_current?: number | null; current_km2?: number | null; current_kind?: string | null; geojson?: GeoJSON.Geometry }
export interface StreetHit { name: string; length_m: number; pieces: number }
export interface AreaPick { wards?: number[]; streets?: string[] }
export interface Coverage { label: string; km2: number; osm_buildings: number; ms_buildings: number; osm_share: number | null
  street_view: { checked: number; with: number; km_total: number; km_with: number | null; newest: string | null; oldest: string | null; why: string | null }
  streets: string[]; first_street: { lat: number; lon: number; name: string | null } | null }
export interface Estimate { coverage: Coverage; km: number; images: number | null; minutes_gpu: number | null; google_usd: number | null; nova_usd: number | null
  ec2_usd: number; basis: { per_km: number | null; text: string }; cap_usd: number; start: { lat: number; lon: number; name: string | null } | null }
export interface StaffRow { name: string; role: 'zonal' | 'field'; zone_id: string; department?: string | null }
export interface StaffMade { id: number; username: string; name: string; role: string; zone: string; department: string | null }

export const useSetupCity = (enabled = true) => useQuery({ queryKey: ['setup-city'], queryFn: () => api<SetupCity>('/setup/city'), enabled, staleTime: 15_000 })
export const findOutline = () => api<OutlineFound>('/setup/outline/find', json('POST'))
export const keepOutline = (key: string) => api<{ ok: boolean }>('/setup/outline/use', json('POST', { key }))
export const searchBoundaries = (osm: boolean) => api<SearchResult>('/setup/boundaries/search', json('POST', { osm }))
export function uploadBoundaries(f: File) {
  const fd = new FormData()
  fd.set('file', f, f.name)
  return api<{ candidate: Candidate }>('/setup/boundaries/upload', { method: 'POST', body: fd })
}
export const applyBoundaries = (key: string) => api<{ mode: string; wards: number; areas: { slug: string; placed: number; of: number; zone: string | null }[] }>('/setup/boundaries/use', json('POST', { key }))
export const chooseManual = (note?: string) => api<{ mode: string }>('/setup/boundaries/manual', json('POST', { note }))
export const findStreets = (q: string) => api<{ streets: StreetHit[] }>(`/setup/streets?q=${encodeURIComponent(q)}`)
export const checkCoverage = (a: AreaPick) => api<Coverage>('/setup/coverage', json('POST', a))
export const estimateArea = (a: AreaPick) => api<Estimate>('/setup/estimate', json('POST', a))
export const addStaff = (rows: StaffRow[]) => api<{ users: StaffMade[]; passwords: string }>('/setup/staff', json('POST', { rows }))

export interface OwnerAnswerRow { work_order_id: number; number: string; street: string | null; title: string; priority: string; zone_name: string | null
  ref: string; status: 'confirmed' | 'disputed'; label: string; what_text: string | null; floors: number | null; use: string | null; note: string | null
  has_photo: boolean; answered_at: string | null }
export const useOwnerAnswers = (enabled = true) =>
  useQuery({ queryKey: ['wo', 'owner-answers'], queryFn: () => api<{ rows: OwnerAnswerRow[] }>('/owner-answers'), enabled, staleTime: 20_000 })

/** the field app's language for this user (Tamil by default for field staff) */
export const getLang = () => api<{ lang: 'en' | 'ta' }>('/me/lang')
export const putLang = (lang: 'en' | 'ta') => api<{ lang: 'en' | 'ta' }>('/me/lang', json('PUT', { lang }))
