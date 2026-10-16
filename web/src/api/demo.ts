/** D75: Street View photos in the demo. A demo session never builds a Street View URL itself: it asks the server for each
 *  view (POST /demo/photo), which counts it against the caps (backend/app/demophotos.py) and answers the live Google URL,
 *  or "capped". The browser then loads the photo from Google as the signed-in app does; nothing is stored. */
import { useQuery } from '@tanstack/react-query'
import { api } from './client'

export interface DemoPhoto { url: string | null; capped: 'session' | 'day' | null; text?: string }
export interface DemoPhotoView { pano_id: string; heading: number; pitch?: number | null; fov?: number | null }
export const DEMO_CAP_TEXT = 'Demo photo limit reached — sign in for full access.'

const body = (v: DemoPhotoView, size: string) =>
  ({ pano_id: v.pano_id, heading: Math.round(v.heading * 10) / 10, pitch: Math.round((v.pitch ?? 0) * 10) / 10, fov: Math.round((v.fov ?? 90) * 10) / 10, size })

/** one photo view for a demo session (null view = not asked). The answer is kept for the session: the same view is
 *  asked (and counted) once. */
export const useDemoPhoto = (v: DemoPhotoView | null, size: '640x640' | '640x400' = '640x640') => {
  const b = v ? body(v, size) : null
  return useQuery({
    queryKey: ['demo-photo', b], enabled: !!b, staleTime: Infinity, gcTime: Infinity, retry: 1,
    queryFn: () => api<DemoPhoto>('/demo/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
  })
}

/** the same, imperatively (the drive panel preloads the next photo) */
export const demoPhotoUrl = (v: DemoPhotoView, size: '640x640' | '640x400' = '640x640') =>
  api<DemoPhoto>('/demo/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(v, size)) })

/** Head office: today's demo photo count (Under the Hood › Time and cost) */
export interface DemoToday { day: string; served: number; sessions: number; capped_sessions: number; per_day: number; per_session: number }
export const useDemoToday = (enabled: boolean) =>
  useQuery({ queryKey: ['demo-today'], enabled, staleTime: 60_000, queryFn: () => api<DemoToday>('/demo/photos/today') })
