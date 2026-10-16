/** geo-admin: exact city / zone / ward geography (GET /org/wards, /org/geography, /areas/{slug}/wards) and the
 *  Platform admin's corporations and "Add a city". Every ward / zone comes from a rule on the server (a point inside a
 *  ward, the Gazette's lists); the app only shows it. */
import { useQuery } from '@tanstack/react-query'
import { useMe } from './auth'
import { api } from './client'

export interface WardRef { id: string; number: number; name: string; zone_id: string | null; zone_name: string | null; has_shape: boolean }
export interface OrgWards { corporation_id: string; wards_source: string | null; has_shapes: boolean; wards: WardRef[] }
type Geometry = { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] }
export interface Geography {
  wards_source: string | null
  zones: { id: string; name: string; ord: number; geometry: Geometry; label_at: [number, number] }[]
  wards: { id: string; number: number; zone_id: string | null; geometry: Geometry; label_at: [number, number] }[]
}
export interface WardCount {
  id: string | null; name: string; number?: number; zone?: string | null; buildings: number; not_in_register: number; differ: number
  poles_streetlights: number; not_in_asset_register: number; dark_stretches: number; businesses: number
}
export interface AreaWards {
  area: string
  /** "building:<id>" | "asset:<id>" | "business:<id>" | "dark_stretch:<id>" -> its ward */
  objects: Record<string, { ward: string | null; number: number | null; rule: string; share?: number; confirm?: string }>
  /** D74: the ward border rule: findings whose ward a person confirms before a work order is routed */
  confirm_ward?: { border: number; approximate: number; text: string }
  rules: Record<string, number>
  by_ward: WardCount[]
  by_zone: WardCount[]
  area_zone: { zone_id: string; zone_name: string | null; rule: string | null; share: number | null } | null
}

const officeRole = (r?: string) => r === 'head' || r === 'zonal'

export const useOrgWards = () => {
  const me = useMe().data
  return useQuery({ queryKey: ['org-wards', me?.user?.id], queryFn: () => api<OrgWards>('/org/wards'),
    enabled: officeRole(me?.user?.role), staleTime: 10 * 60_000 })
}

/** the "Zones" / "Wards" map layers (fetched only when one of them is on) */
export const useGeography = (on: boolean) => {
  const me = useMe().data
  return useQuery({ queryKey: ['org-geography', me?.user?.id], queryFn: () => api<Geography>('/org/geography'),
    enabled: on && officeRole(me?.user?.role), staleTime: 30 * 60_000 })
}

export const useAreaWards = (slug: string | null) => {
  const me = useMe().data
  return useQuery({ queryKey: ['area-wards', slug], queryFn: () => api<AreaWards>(`/areas/${slug}/wards`),
    enabled: !!slug && officeRole(me?.user?.role), staleTime: 60_000 })
}

/** the ward of one object of the area (null: no ward, or not known yet) */
export const wardOf = (w: AreaWards | undefined, kind: 'building' | 'asset' | 'business' | 'dark_stretch', id: string) =>
  w?.objects[`${kind}:${id}`]?.ward ?? null

/** a point inside a GeoJSON (Multi)Polygon (outer rings minus holes): the same rule as the server's point-in-polygon check */
export function insideGeometry(g: Geometry | null | undefined, lng: number, lat: number): boolean {
  if (!g) return false
  const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as number[][][][]
  const inRing = (ring: number[][]) => {
    let inside = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j]
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }
  return polys.some(([outer, ...holes]) => inRing(outer) && !holes.some(inRing))
}

// ------------------------------------------------------------------------------------------------ Platform admin
export interface Corporation {
  id: string; name: string; city: string; outline_kind: string | null; outline_note: string | null; wards_source: string | null
  km2: number | null; zones: number; wards: number; wards_with_shape: number; head_users: number; created_at: string | null
  created_by: string | null; gazette: { notification: string; wards_total: number; zones: number } | null
}
export interface CheckItem { key: string; ok: boolean; state: 'ok' | 'flag' | 'missing'; label: string; detail: string }
export interface AddCityResult {
  corporation: { id: string; name: string; city: string }
  summary: string
  checks: CheckItem[]
  head_user: { id: number; username: string; name: string; temporary_password: string; shown_once: boolean }
  map_data: { label: string; why: string; command: string; readme: string; db_mb: number; db_limit_mb: number; db_check: string }
}
export const useCorporations = () =>
  useQuery({ queryKey: ['platform-corporations'], queryFn: () => api<{ corporations: Corporation[]; db_mb: number; db_limit_mb: number }>('/platform/corporations'),
    staleTime: 30_000 })
