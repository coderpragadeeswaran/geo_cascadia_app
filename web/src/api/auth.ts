/** D69: who is signed in and what they may do (GET /auth/me). The API enforces the same rules on every request;
 *  `can` only decides what the app shows. */
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { useUi } from '@/store/ui'
import { api } from './client'

export type Role = 'head' | 'zonal' | 'field' | 'platform'
export interface User {
  id: number; username: string; name: string; title: string | null; role: Role; role_label: string
  corporation_id: string; corporation_name: string | null; zone_id: string | null; zone_name: string | null
  /** D72: Field only (revenue | electrical | town_planning); the corporation's city ("Coimbatore") */
  department?: string | null; department_name?: string | null; city_name?: string | null
  /** D98 (P14): the same words in Tamil (name only when it is a zone + title name such as "North Bill Collector 1") */
  ta?: { name: string | null; title: string | null; role: string | null; zone: string | null; department: string | null; corporation: string | null } | null
  /** geo-admin: signed in with a temporary password: the app asks for a new one before anything else */
  change_required?: boolean
  /** D74: a "Try the demo" session: read only on the server */
  demo?: boolean
}
export interface Can {
  explore?: boolean; analyse?: boolean; approve_jobs?: boolean; jobs?: boolean; review?: boolean; assign?: boolean
  hood?: boolean; trust?: boolean; reports?: boolean; settings?: boolean; manage_users?: boolean; edit_street_names?: boolean
  field_list?: boolean; audit?: boolean
  /** D71: work orders (Field: only its own), creating them, the Revenue notice list */
  workorders?: boolean; create_workorders?: boolean; notices?: boolean
  /** D72: Head office sends work orders to a zone; the zonal office assigns its Field staff */
  route_workorders?: boolean; assign_workorders?: boolean
  /** geo-admin: Field staff wards / department (Head office; a zonal office its own zone); the Platform admin's page */
  field_staff?: boolean; platform?: boolean
  /** D74: analysis requests (Head office decides; a zonal office asks for a street in its zone) */
  requests?: boolean; request_analysis?: boolean; decide_requests?: boolean
  /** D82: the zone scorecard, the property timeline (Field: inside its app), the bell, the default due days */
  scorecard?: boolean; timeline?: boolean; timeline_field?: boolean; notifications?: boolean; due_days?: boolean
  /** D83: the morning briefing (Today card), the escalation steps, Settings → Connect GIS software */
  briefing?: boolean; escalation?: boolean; gis?: boolean
  /** D87: Set up a city (the wizard; Head office, laptop) */
  setup?: boolean
}
/** D72: where this user's map opens and what it dims (GET /org/frame) */
export interface Frame {
  role: Role; kind: 'corporation' | 'zone'; corporation_name: string | null; city_name: string | null
  city_box: [number, number, number, number] | null; outside_label: string | null; zone_name: string | null
  box: [number, number, number, number] | null; areas: number; empty: boolean
  /** geo-admin: the corporation's exact outline (the union of its wards) or its approximate stored square */
  outline?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null
  outline_kind?: 'wards' | 'osm' | 'approximate' | 'box' | null
  outline_note?: string | null
  /** geo-admin: a zonal office's zone outline (the union of its wards), when the corporation has ward boundaries */
  zone_outline?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null
}
export interface Me { signed_in: boolean; offline: boolean; user: User | null; can: Can; expires_at?: number; demo?: boolean }

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), staleTime: 60_000, retry: 1 })
/** what the signed-in user may do; {} while unknown (everything hidden until the answer comes) */
export const useCan = (): Can => useMe().data?.can ?? {}
/** D72: the user's own corporation / zone (Head office and Zonal office; nothing for Field or offline) */
export const useFrame = () => {
  const me = useMe().data
  const on = !!me?.signed_in && (me.user?.role === 'head' || me.user?.role === 'zonal')
  return useQuery({ queryKey: ['frame', me?.user?.id], queryFn: () => api<Frame>('/org/frame'), enabled: on, staleTime: 5 * 60_000 })
}
export const initials = (name: string) => name.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

/** "North Zone AC (demo) · Zonal office · North" */
export const whoLine = (u: User) => [u.name, u.role_label, u.zone_name ?? u.corporation_name].filter(Boolean).join(' · ')

export async function signIn(username: string, password: string) {
  return api<Me>('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
}

/** drop everything cached for the last user except who-am-I and the public config (their observers stay attached) */
export function forgetUserData(qc: QueryClient) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'config' })
}

/** D74: "Try the demo": a read-only session as the demo account of that role (Ward 29) */
export type DemoRole = 'head' | 'zonal' | 'field'
export async function startDemo(role: DemoRole) {
  return api<Me>('/auth/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })
}
/** D74: true in a demo session (read only; no Street View photo is requested) */
export const useDemo = () => !!useMe().data?.user?.demo

export async function signOut(qc: QueryClient) {
  try { await api('/auth/logout', { method: 'POST' }) } finally {
    forgetUserData(qc)                              // nothing of the last user stays in this browser tab's cache
    await qc.resetQueries({ queryKey: ['me'] })
    // geo-admin: nor their view: the next user's map must open on ITS corporation / zone (the map remounts with no
    // camera, so its opening flight frames the new user), on Explore, with nothing selected. After the sign-in page is
    // up (the map is gone), so nothing of the last user is asked for again.
    useUi.getState().forgetView()
  }
}
