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
/** D79: one candidate of the story pool. Every box is the detector's own, in pixels of the 640×640 view it ran on
 *  (the same view the photo is loaded at). `crop` = the top-left corner of the window the frame shows: `wide` the
 *  640×480 band (4:3 frame), `square` the 480×480 square (phone). */
export interface StoryBox { role: 'building' | 'sign' | 'pole' | 'streetlight'; cls: string; target: boolean; conf: number
  box: [number, number, number, number]; text?: string }
export interface StoryOrder { number: string; kind: string; zone: string | null; ward: number | null; department: string
  created: string | null; assigned: string | null; visited: string | null; result: string | null; photo: boolean }
export interface StoryItem {
  id: string; building: string; street: string; lat: number; lon: number; footprint: number[][]; match_status: string
  boxes: StoryBox[]; crop: { wide: [number, number]; square: [number, number] }
  register: { status: string; differs: string[] }
  /** the building's REAL work order, or null; example = steps 5–6 are labelled "Example flow" (no real visit) */
  order: StoryOrder | null; example: boolean
  /** where the building is really placed (its order's zone / ward, else the ward boundaries) */
  route: { zone: string | null; ward: number | null }
  date?: string | null
}
export interface Story {
  offline: boolean; area: string; assets: number
  story: null | StoryItem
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
/** D79: browser memory for the story (wrapped: private mode / blocked storage just forgets) */
const LAST = 'gc.story.last', SEEN = 'gc.story.seen'
const get = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const set = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* not kept */ } }
export const storyMemory = {
  last: () => get(LAST), setLast: (id: string) => set(LAST, id),
  seen: () => get(SEEN) === '1', setSeen: () => set(SEEN, '1'),
}

/** D79: a random approved story candidate per page view, not the one this browser saw last (?not=) */
export const useStory = () =>
  useQuery({
    queryKey: ['showcase-story'], staleTime: 5 * 60_000, retry: 1,
    queryFn: async () => {
      const last = storyMemory.last()
      const d = await api<Story>(`/public/showcase/story${last ? `?not=${encodeURIComponent(last)}` : ''}`, { cache: 'no-store' })
      if (d.story) storyMemory.setLast(d.story.id)
      return d
    },
  })

/** D78 → D79: the story candidate's live Street View photo. Asked once per page view, only when the story is near (each
 *  answer is one counted Street View image, backend/app/showcase.py). The answer is a Google URL the browser loads
 *  directly; the image is never kept by the app (the service worker never touches another site, sw/policy.js). url null
 *  = keep the drawing (cap reached, Google refused, offline) — no error is shown. */
export const useStoryPhoto = (id: string | null) =>
  useQuery({
    queryKey: ['showcase-story-photo', id], enabled: !!id, staleTime: Infinity, gcTime: Infinity, retry: false,
    queryFn: () => api<{ url: string | null; capped: string | null }>('/public/showcase/story/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }),
  })

/** D78: the photo is read with fetch(…, { cache: 'no-store' }) — the browser's HTTP cache does not keep it (Google
 *  answers "max-age=86400", which an <img> would honour), the service worker never sees another site, nothing goes to
 *  disk — and shown from an in-memory blob URL that is revoked when the story leaves the page. null until it has
 *  arrived, and for good when Google refuses (404 for a retired panorama, a refused key, no network): the drawing stays. */
export function useLivePhoto(url: string | null) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!url) return
    const ac = new AbortController()
    let made: string | null = null
    fetch(url, { cache: 'no-store', mode: 'cors', credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin', signal: ac.signal })
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? r.blob() : null))
      .then((b) => { if (b && !ac.signal.aborted) { made = URL.createObjectURL(b); setSrc(made) } })
      .catch(() => undefined)
    return () => { ac.abort(); if (made) URL.revokeObjectURL(made); setSrc(null) }
  }, [url])
  return src
}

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
