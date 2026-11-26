/** D76: the GIS link (backend/app/gis.py): the user's personal read-only GIS access keys and the GeoPackage download. The
 *  OGC API – Features service itself is read by QGIS / ArcGIS Pro / GDAL, not by the app. */
import { useQuery } from '@tanstack/react-query'
import { api, API_URL, ApiError, plainError } from './client'

export interface GisKey { id: number; prefix: string; label: string | null; created_at: string; expires_at: string
  revoked_at: string | null; last_used_at: string | null; active: boolean }
export interface NewGisKey extends GisKey { key: string; landing: string; qgis_url: string }

export const useGisKeys = (enabled: boolean) =>
  useQuery({ queryKey: ['gis-keys'], enabled, queryFn: () => api<{ keys: GisKey[]; days: number; max_active: number }>('/gis/keys') })
export const createGisKey = (label: string) =>
  api<NewGisKey>('/gis/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: label || null }) })
export const revokeGisKey = (id: number) => api<GisKey>(`/gis/keys/${id}`, { method: 'DELETE' })

/** the service's address as a GIS program must type it (absolute, also when the app talks to /api) */
export function ogcUrl(): string {
  const base = /^https?:/.test(API_URL) ? API_URL : `${location.origin}${API_URL}`
  return `${base}/ogc`
}

/** the area's GeoPackage, with the sign-in (the same access rules as the OGC collections) */
export async function downloadGeoPackage(area: string) {
  const r = await fetch(`${API_URL}/ogc/geopackage?area=${encodeURIComponent(area)}`, { credentials: 'include' })
  if (!r.ok) throw new ApiError(plainError((await r.json().catch(() => ({})))?.detail, r.status), r.status)
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? `geo-cascadia_${area}.gpkg`
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
