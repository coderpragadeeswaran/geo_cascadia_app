/* D76: what the service worker may keep on the phone — the app shell only (pure; the build inlines it into /sw.js, and
 * scripts/test-ui.ts tests it). Never an API answer (personal fields, findings), never anything from another site (Google
 * Street View photos and maps, Supabase photos, tiles), never a non-GET request.
 *   'shell'   the app itself (index.html): network first, the kept copy when there is no connection
 *   'cache'   hashed build files (/assets/…), icons, the manifest: kept copy first
 *   'network' everything else: straight to the network, never stored */
export const SHELL_FILES = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png',
  '/icon-maskable-192.png', '/icon-maskable-512.png', '/apple-touch-icon.png']

export function cachePolicy(url, method, origin, mode) {
  if (method !== 'GET') return 'network'
  let u
  try { u = new URL(url) } catch (e) { return 'network' }
  if (u.origin !== origin) return 'network'                                   // Google, Supabase, the API on another port
  const p = u.pathname
  if (/streetview|maps\/api|\/storage\/v1\//i.test(p)) return 'network'        // belt and braces: never a photo
  if (p === '/api' || p.startsWith('/api/') || p.startsWith('/ogc') || p.startsWith('/sw.js')) return 'network'
  if (mode === 'navigate') return 'shell'                                     // opening the app (also /?app=1 from the icon)
  if (u.search && !p.startsWith('/assets/')) return 'network'                 // a query = data, not the shell
  if (p === '/' || p === '/index.html') return 'shell'
  if (p.startsWith('/assets/')) return 'cache'
  if (SHELL_FILES.indexOf(p) >= 0) return 'cache'
  return 'network'
}
