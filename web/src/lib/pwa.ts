/** D76: the installed app — the start screen per role, the service worker (registered in production builds only), the
 *  "New version — tap to update" prompt and the connection state. */
import { useEffect, useState } from 'react'

const APP_FLAG = 'gc.app'
/** opened as an installed app (Android "Install app", iOS "Add to Home Screen"): the display mode, or the manifest's
 *  start address /?app=1 (kept for this launch; some browsers don't report the display mode) */
export const isStandalone = () => {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true) return true
  try { return sessionStorage.getItem(APP_FLAG) === '1' } catch { return false }
}

/** at start: note "?app=1" (the installed app's start address and shortcuts) for this launch, take it off the address,
 *  and mark <html> so the safe-area padding applies (index.css) */
export function markInstalledLaunch() {
  if (typeof window === 'undefined') return
  const u = new URL(location.href)
  if (u.searchParams.get('app') === '1') {
    try { sessionStorage.setItem(APP_FLAG, '1') } catch { /* private mode: the display mode alone */ }
    u.searchParams.delete('app')
    history.replaceState(null, '', u.pathname + (u.search || '') + u.hash)
  }
  if (isStandalone()) document.documentElement.classList.add('gc-standalone')
}

export type Start = 'offline' | 'landing' | 'signin' | 'password' | 'platform' | 'field' | 'map'
/** where the app opens: signed out → the front page (the installed app: straight to sign-in); Field → My jobs;
 *  Head office / zonal office → the map; database down → the read-only areas */
export function startScreen(me: { signed_in: boolean; offline: boolean; user: { role: string; change_required?: boolean } | null } | undefined,
  standalone: boolean): Start {
  if (!me) return 'landing'
  if (!me.signed_in && me.offline) return 'offline'
  if (!me.signed_in || !me.user) return standalone ? 'signin' : 'landing'
  if (me.user.change_required) return 'password'
  if (me.user.role === 'platform') return 'platform'
  if (me.user.role === 'field') return 'field'
  return 'map'
}

type Listener = () => void
const state = { waiting: null as ServiceWorker | null, updating: false }
const subs = new Set<Listener>()
const emit = () => subs.forEach((f) => f())

/** register /sw.js (production build, secure page); watch for a new build waiting to take over */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext) return
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      const watch = (w: ServiceWorker | null) => {
        if (!w) return
        const check = () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { state.waiting = w; emit() } }
        check()
        w.addEventListener('statechange', check)
      }
      watch(reg.waiting)
      reg.addEventListener('updatefound', () => watch(reg.installing))
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => undefined) })
      setInterval(() => reg.update().catch(() => undefined), 30 * 60_000)
      // D78: reload only when the person tapped "New version — tap to update" (applyUpdate). The FIRST install also
      // fires controllerchange (clients.claim in sw-main.js) a few seconds after the first visit; reloading then threw
      // away whatever the page was doing — e.g. a demo being opened from "Explore the pilot" went back to the button.
      let reloaded = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (state.updating && !reloaded) { reloaded = true; location.reload() }
      })
    } catch { /* no service worker: the app works as a normal page */ }
  })
}

/** tap "New version — tap to update": the new build takes over and the page reloads */
export function applyUpdate() { state.updating = true; state.waiting?.postMessage({ type: 'SKIP_WAITING' }) }

export function useUpdateReady() {
  const [, set] = useState(0)
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  return !!state.waiting
}

export function useOnline() {
  const [on, setOn] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return on
}
