/** D77: the landing page's data (public API only) and small helpers. Never a typed number: everything shown comes from
 *  GET /public/showcase (key numbers, the drawing) and GET /public/showcase/story (the story building, the corporation's
 *  zones and wards). */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { type DemoRole, forgetUserData, startDemo } from '@/api/auth'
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
  org: null | { corporation: string; city: string; zones: string[]; wards: number | null }
}

export const useShowcase = () =>
  useQuery({ queryKey: ['showcase'], queryFn: () => api<Showcase>('/public/showcase'), staleTime: 5 * 60_000, retry: 1 })
export const useStory = () =>
  useQuery({ queryKey: ['showcase-story'], queryFn: () => api<Story>('/public/showcase/story'), staleTime: 5 * 60_000, retry: 1 })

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

/** "Try as <role>": a read-only demo session of that role (the API refuses every change in it, D74) */
export function useTryDemo() {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const go = async (role: DemoRole) => {
    setBusy(role); setErr(null)
    try {
      const me = await startDemo(role)
      forgetUserData(qc)
      useUi.getState().forgetView()
      qc.setQueryData(['me'], me)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '')
      setBusy(null)
    }
  }
  return { go, busy, err }
}
