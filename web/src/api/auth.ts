/** D69: who is signed in and what they may do (GET /auth/me). The API enforces the same rules on every request;
 *  `can` only decides what the app shows. */
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api } from './client'

export type Role = 'head' | 'zonal' | 'field'
export interface User {
  id: number; username: string; name: string; title: string | null; role: Role; role_label: string
  corporation_id: string; corporation_name: string | null; zone_id: string | null; zone_name: string | null
}
export interface Can {
  explore?: boolean; analyse?: boolean; approve_jobs?: boolean; jobs?: boolean; review?: boolean; assign?: boolean
  hood?: boolean; trust?: boolean; reports?: boolean; settings?: boolean; manage_users?: boolean; edit_street_names?: boolean
  field_list?: boolean; audit?: boolean
  /** D71: work orders (Field: only its own), creating them, the Revenue notice list */
  workorders?: boolean; create_workorders?: boolean; notices?: boolean
}
export interface Me { signed_in: boolean; offline: boolean; user: User | null; can: Can; expires_at?: number }

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), staleTime: 60_000, retry: 1 })
/** what the signed-in user may do; {} while unknown (everything hidden until the answer comes) */
export const useCan = (): Can => useMe().data?.can ?? {}

/** "North Zone AC (demo) · Zonal office · North" */
export const whoLine = (u: User) => [u.name, u.role_label, u.zone_name ?? u.corporation_name].filter(Boolean).join(' · ')

export async function signIn(username: string, password: string) {
  return api<Me>('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
}

/** drop everything cached for the last user except who-am-I and the public config (their observers stay attached) */
export function forgetUserData(qc: QueryClient) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'config' })
}

export async function signOut(qc: QueryClient) {
  try { await api('/auth/logout', { method: 'POST' }) } finally {
    forgetUserData(qc)                              // nothing of the last user stays in this browser tab's cache
    await qc.resetQueries({ queryKey: ['me'] })
  }
}
