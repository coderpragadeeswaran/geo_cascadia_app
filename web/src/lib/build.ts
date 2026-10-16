/** D75: the version stamp. The web build's own (baked in by vite.config.ts) and the server's (GET /version, served as
 *  /api/version behind the web server), with the date of the current area's data. Shown small in the account menu
 *  ("About this build"); the PDF / Excel reports carry the server's in their footer. */
import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'

export interface BuildInfo { version: string; hash: string; branch: string; dirty: boolean; built_at: string }
export interface ServerVersion extends BuildInfo { source: string; data_snapshot: string | null; area: string | null }

export const WEB_BUILD: BuildInfo | null = typeof __BUILD__ !== 'undefined' ? __BUILD__ : null

export const useServerVersion = (area: string | null, enabled = true) =>
  useQuery({ queryKey: ['version', area], enabled, staleTime: 5 * 60_000,
    queryFn: () => api<ServerVersion>(`/version${area ? `?area=${encodeURIComponent(area)}` : ''}`) })

const when = (iso: string) => {
  const d = new Date(iso)
  return isNaN(+d) ? iso : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}
/** "0.75.0 · a9f95b6 (fieldapp) · built 16 Oct 2026, 07:51" (+ " · uncommitted changes") */
export const buildLine = (b: BuildInfo) =>
  `${b.version} · ${b.hash} (${b.branch}) · built ${when(b.built_at)}${b.dirty ? ' · uncommitted changes' : ''}`
/** the app and the server come from different commits (e.g. a tab opened before an update) */
export const buildsDiffer = (a: BuildInfo | null, b: BuildInfo | null | undefined) => !!a && !!b && a.hash !== b.hash
