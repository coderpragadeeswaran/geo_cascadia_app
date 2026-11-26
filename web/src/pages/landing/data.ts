/** D77: the landing page's data (public API only) and small helpers. Never a typed number: everything shown comes from
 *  GET /public/showcase (key numbers, the drawing) and GET /public/showcase/story (the story building, the corporation's
 *  zones and wards). */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { type DemoRole, forgetUserData, type Me, startDemo } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { useUi } from '@/store/ui'

export interface Showcase {
  area: string; streets: number; assets?: number; poles?: number; streetlights?: number
  numbers: { key: string; label: string; value: number }[]
  drawing: { outline: number[][][]; streets: number[][][]; buildings: { s: 'n' | 'd' | 'm'; p: number[][] }[]; dark: number[][][] }
}
export interface Story {
  offline: boolean; area: string; assets: number
  story: null | {
    building: string; street: string; lat: number; lon: number; footprint: number[][]; match_status: string
    boxes: { cls: string; target: boolean; box: [number, number, number, number] }[]
    order: { number: string; zone: string | null; ward: number | null; department: string; created: string | null
      assigned: string | null; visited: string | null; result: string; photo: boolean }
  }
  org: null | { corporation: string; city: string; zones: string[]; wards: number | null
    /** D78: each zone's outline (lon/lat rings, simplified) and the pilot's zone */
    shapes?: { name: string; rings: number[][][] }[]; pilot_zone?: string | null }
  /** D78: real work orders of the pilot zone behind the Zonal / Field mini-screens (no names) */
  orders?: Order[]
}
export interface Order {
  number: string; kind: string; street: string | null; ward: number | null; department: string; status: string
  result: string | null; due: string | null; assigned: string | null; visited: string | null
  assignee_role: 'field' | 'zonal' | null; demo_field: boolean
}

export const useShowcase = () =>
  useQuery({ queryKey: ['showcase'], queryFn: () => api<Showcase>('/public/showcase'), staleTime: 5 * 60_000, retry: 1 })
export const useStory = () =>
  useQuery({ queryKey: ['showcase-story'], queryFn: () => api<Story>('/public/showcase/story'), staleTime: 5 * 60_000, retry: 1 })

/** D78: the story building's live Street View photo. Asked once per page view, only when the story is near (each answer
 *  is one counted Street View image, backend/app/showcase.py). The answer is a Google URL the browser loads directly;
 *  the image is never kept by the app (the service worker never touches another site, sw/policy.js). url null = keep
 *  the drawing (cap reached, Google refused, offline) — no error is shown. */
export const useStoryPhoto = (enabled: boolean) =>
  useQuery({
    queryKey: ['showcase-story-photo'], enabled, staleTime: Infinity, gcTime: Infinity, retry: false,
    queryFn: () => api<{ url: string | null; capped: string | null }>('/public/showcase/story/photo', { method: 'POST' }),
  })

export const num = (sc: Showcase | undefined, key: string) => sc?.numbers.find((n) => n.key === key)?.value

/** lon/lat -> SVG x/y (north up; equirectangular with the latitude's cosine, exact enough at ward scale) */
export function projector(pts: number[][], W = 1000) {
  const lo0 = Math.min(...pts.map((p) => p[0])), lo1 = Math.max(...pts.map((p) => p[0]))
  const la0 = Math.min(...pts.map((p) => p[1])), la1 = Math.max(...pts.map((p) => p[1]))
  const k = Math.cos((((la0 + la1) / 2) * Math.PI) / 180)
  const s = W / Math.max(1e-9, (lo1 - lo0) * k)
  const H = (la1 - la0) * s
  const xy = (p: number[]) => [(p[0] - lo0) * k * s, (la1 - p[1]) * s] as const
  const path = (ring: number[][], close = false) => `M${ring.map((p) => xy(p).map((v) => v.toFixed(1)).join(',')).join('L')}${close ? 'Z' : ''}`
  return { W, H, xy, path }
}

export function useReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)'
  const [r, setR] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const f = () => setR(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return r
}

/** true once the element has been on screen (stays true) */
export function useSeen<T extends Element>(margin = '0px 0px -15% 0px') {
  const ref = useRef<T | null>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [seen, margin])
  return [ref, seen] as const
}

/** "Try as <role>" / "Explore the pilot": a read-only demo session of that role (the API refuses every change in it, D74).
 *  D78 (the "Explore the pilot" fix): the app switches only once the browser has really KEPT the session — GET /auth/me
 *  is asked with the new cookie and must answer signed in as that demo; before, the app switched on the sign-in answer
 *  alone, and a session the browser did not keep (or a page reload in between, lib/pwa.ts) put the visitor back on
 *  the landing page with the button reset and no word. Any failure is now a sentence with "Try again". One start at a
 *  time (a second click while one runs is ignored). */
export type DemoFail = { role: DemoRole; kind: 'server' | 'cookie' | 'limit' | 'other'; text: string }
export function useTryDemo() {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [fail, setFail] = useState<DemoFail | null>(null)
  const running = useRef(false)
  const go = async (role: DemoRole) => {
    if (running.current) return
    running.current = true
    setBusy(role); setFail(null)
    const failed = (f: DemoFail) => { running.current = false; setBusy(null); setFail(f) }
    try {
      await startDemo(role)
      const me = await api<Me>('/auth/me', { cache: 'no-store' })
      if (!me.signed_in || !me.user?.demo || me.user.role !== role) return failed({ role, kind: 'cookie', text: '' })
      forgetUserData(qc)
      useUi.getState().forgetView()
      qc.setQueryData(['me'], me)                     // the app takes over (this page unmounts)
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0
      // no answer = the server; 429 = too many; anything else says the server's own sentence (English) or a plain one
      failed({ role, kind: st === 429 ? 'limit' : st === 0 ? 'server' : 'other', text: e instanceof ApiError ? e.message : '' })
    }
  }
  return { go, busy, fail, clear: () => setFail(null) }
}
