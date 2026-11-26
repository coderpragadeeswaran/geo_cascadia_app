/* D76: the service worker (built into /sw.js by vite.config.ts with the policy above and this build's file list).
 * It keeps ONLY the app shell so the installed app opens at once, also with no connection; answers waiting to be sent stay
 * in the app's own queue (lib/visitQueue.ts), not here. A new build waits until the person taps "New version — tap to
 * update" (the app posts SKIP_WAITING); it never replaces a running app silently. */
/* global self, caches, BUILD, PRECACHE, cachePolicy, SHELL_FILES */
const CACHE = 'gc-shell-' + BUILD

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL_FILES.concat(PRECACHE))))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gc-shell-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (e) => {
  const r = e.request
  const how = cachePolicy(r.url, r.method, self.location.origin, r.mode)
  if (how === 'network') return                                         // the browser fetches it; nothing is stored
  if (how === 'cache') {
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)) }
      return res
    })))
    return
  }
  // the shell: the network first (a deploy shows at once), the kept index.html when offline
  e.respondWith(fetch(r).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/index.html', copy)) }
    return res
  }).catch(() => caches.match('/index.html').then((hit) => hit || new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GEO-CASCADIA</title>' +
    '<body style="background:#070a14;color:#e9ecf5;font:17px system-ui;padding:24px">No connection — your answers will send when you’re back online.</body>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))))
})
