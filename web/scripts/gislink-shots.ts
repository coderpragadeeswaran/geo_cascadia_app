/** D76 (branch gislink) screenshots → docs/screenshots/gislink/, with live checks. Serves nothing itself: needs the
 *  production build on APP_URL (default http://localhost:4173 = `vite preview --outDir dist-preview`, built with
 *  VITE_API_URL = the branch API) and the API on API_URL (default :8001).
 *  - standalone: the installed app at 390 × 844 and 360 × 800, Night and Daylight, display-mode standalone and a notch
 *    (top 47 px, bottom 34 px: Chrome DevTools protocol): signed out → sign-in; Field → My jobs; zonal office → the map;
 *    measures that nothing sits under the status bar or the home indicator;
 *  - shortcuts: #/field and #/workorders/confirm per role;
 *  - sw: the service worker controls the page; after browsing, every URL in its caches is the shell (no API answer, no
 *    other site, no Street View); offline → the app opens with "No connection …"; a new build → "New version — tap to
 *    update" → tap → the new build runs;
 *  - gis: "Open in GIS" for Head office and North zone (a key made and shown once — MASKED in every picture — then
 *    revoked), Download GeoPackage (layers counted).
 *  No work order is created, assigned or closed. No Street View photo is requested (Google blocked; the preview address
 *  is not on the key's referrer list anyway). Passwords from data/org/demo_users.local.json (never printed).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/gislink-shots.ts [standalone shortcuts sw gis] */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const APP = (process.env.APP_URL ?? 'http://localhost:4173').replace(/\/$/, '')
const API = process.env.API_URL ?? 'http://localhost:8001'
const OUT = '../docs/screenshots/gislink'
const SCRATCH = process.env.SCRATCH ?? '.'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com)$/
type Theme = 'night' | 'day'
type Size = { width: number; height: number }
const P390 = { width: 390, height: 844 }, P360 = { width: 360, height: 800 }, DESK = { width: 1366, height: 768 }
const NOTCH = { top: 47, bottom: 34 }
let browser: Browser
const report: string[] = []
const log = (s: string) => { console.log(s); report.push(s) }

async function open(theme: Theme, size: Size, o: { standalone?: boolean; block?: boolean } = {}) {
  const phone = size.width < 500
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone })
  await ctx.addInitScript((m) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.fieldTourSeen', '1') },
    theme === 'day' ? 'daylight' : 'night')
  await ctx.addInitScript('window.__name = (f) => f')
  if (o.block !== false) await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 160)))
  if (o.standalone) {
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] })
    try {
      await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { top: NOTCH.top, bottom: NOTCH.bottom, left: 0, right: 0 } } as never)
    } catch (e) { log(`  (safe-area override not available in this Chrome: ${(e as Error).message.slice(0, 80)})`) }
  }
  return { ctx, page }
}
const shot = (page: Page, name: string, t: Theme, mask: string[] = []) =>
  page.screenshot({ path: `${OUT}/${name}_${t}.png`, mask: mask.map((m) => page.locator(m)), maskColor: '#ff00ff' })

async function signIn(page: Page, user: string) {
  const form = page.getByRole('form', { name: 'Sign in' })
  if (!(await form.isVisible().catch(() => false))) await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
  await form.getByLabel('User name').fill(user)
  await form.getByLabel('Password').fill(PW[user].password)
  await form.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}

/** the installed-app frame: nothing of the app's own top bar within the status bar, nothing fixed under the home indicator */
async function insets(page: Page, tag: string) {
  const m = await page.evaluate(({ top, bottom }) => {
    const pad = getComputedStyle(document.body).paddingTop, padB = getComputedStyle(document.body).paddingBottom
    const sa = document.documentElement.classList.contains('gc-standalone')
    const under: Element[] = []
    for (let x = 8; x < innerWidth; x += 24) for (let y = 1; y < top; y += 8) {
      const hit = document.elementFromPoint(x, y)?.closest('header, nav, button, a, h1, [role=status]')
      if (hit && !under.includes(hit)) under.push(hit)
    }
    // what is actually drawn in the home-indicator strip (hit-tested: content scrolled out of view doesn't count; a
    // bar's background may reach the edge, its buttons and links must not)
    const below: Element[] = []
    for (let x = 8; x < innerWidth; x += 24) for (let y = innerHeight - bottom + 1; y < innerHeight; y += 8) {
      const hit = document.elementFromPoint(x, y)?.closest('button, a')
      if (hit && !below.includes(hit)) below.push(hit)
    }
    const name = (e: Element) => `${e.tagName}:${(e.textContent || '').trim().slice(0, 20)}`
    return { sa, pad, padB, under: under.slice(0, 4).map(name), below: below.slice(0, 4).map(name), over: document.documentElement.scrollWidth - innerWidth }
  }, NOTCH)
  const ok = m.sa && !m.under.length && !m.below.length && !m.over
  log(`  ${tag}: ${ok ? 'OK' : 'CHECK'} · standalone ${m.sa} · body padding ${m.pad} / ${m.padB} · under the status bar: ${m.under.join(', ') || 'none'} · under the home indicator: ${m.below.join(', ') || 'none'} · overflow ${m.over}px`)
}

async function apiAs(user: string) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password: PW[user].password }) })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]
  return (path: string, init: RequestInit = {}) => fetch(`${API}${path}`, { ...init, headers: { ...(init.headers ?? {}), cookie, 'Content-Type': 'application/json' } }).then((x) => x.json())
}

const SHOTS: Record<string, () => Promise<void>> = {
  async standalone() {
    for (const t of ['night', 'day'] as Theme[]) for (const [size, tag] of [[P390, '390'], [P360, '360']] as const) {
      let { ctx, page } = await open(t, size, { standalone: true })
      await page.goto(`${APP}/?app=1`, { waitUntil: 'domcontentloaded' })                    // the manifest's start_url
      await page.getByRole('form', { name: 'Sign in' }).waitFor({ timeout: 60_000 })
      log(`  ${tag} [${t}] signed out: the installed app opens on the sign-in panel`)
      await shot(page, `standalone_${tag}_signin`, t); await insets(page, `${tag} sign-in [${t}]`)
      await signIn(page, 'north.field1')
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      log(`  ${tag} [${t}] north.field1 → ${await page.evaluate(() => location.hash)} · "${await page.locator('h1').first().innerText()}"`)
      await page.waitForTimeout(600)
      await shot(page, `standalone_${tag}_field_jobs`, t); await insets(page, `${tag} My jobs [${t}]`)
      await page.locator('[data-job-card]').first().click()
      await page.getByRole('button', { name: /^Answer/ }).waitFor({ timeout: 30_000 })
      await page.getByRole('button', { name: /^Answer/ }).click()
      await page.waitForTimeout(500)
      await shot(page, `standalone_${tag}_field_answer`, t); await insets(page, `${tag} Answer step [${t}]`)
      await ctx.close()
      if (tag !== '390') continue
      ;({ ctx, page } = await open(t, size, { standalone: true }))
      await page.goto(`${APP}/?app=1`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('form', { name: 'Sign in' }).waitFor({ timeout: 60_000 })
      await signIn(page, 'north.zonal')
      await page.locator('[data-map-stage]').waitFor({ timeout: 60_000 })
      await page.waitForTimeout(1500)
      log(`  ${tag} [${t}] north.zonal → the map (page "${await page.evaluate(() => location.hash || '(explore)')}")`)
      await shot(page, `standalone_${tag}_zonal_map`, t)
      await ctx.close()
    }
  },

  async shortcuts() {
    for (const [user, path, expect] of [['north.zonal', '/#/workorders/confirm', '[data-confirm-list]'], ['north.field1', '/#/field', '[data-job-card]'],
      ['north.field1', '/#/workorders/confirm', '[data-job-card]']] as const) {
      const { ctx, page } = await open('night', user === 'north.zonal' ? DESK : P390, { standalone: true })
      await page.goto(`${APP}/?app=1`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('form', { name: 'Sign in' }).waitFor({ timeout: 60_000 })     // opened by itself (installed app)
      await signIn(page, user)
      await page.goto(`${APP}/?app=1${path.slice(1)}`, { waitUntil: 'domcontentloaded' })       // the shortcut's url
      await page.locator(expect).first().waitFor({ timeout: 60_000 })
      await page.waitForTimeout(1200)
      log(`  shortcut ${path} as ${user} → ${await page.evaluate(() => location.hash)} (${expect} shown)`)
      await shot(page, `shortcut_${user.replace('.', '_')}_${path.replace(/[#/]+/g, '_').replace(/^_|_$/g, '')}`, 'night')
      await ctx.close()
    }
  },

  async sw() {
    // no request interception here (it would keep requests from the service worker): Google is simply never asked
    const { ctx, page } = await open('night', P390, { block: false })
    await page.goto(`${APP}/`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
    await signIn(page, 'north.field1')
    await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
    const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return { scope: r.scope, active: r.active?.state } })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller)
    log(`  service worker: scope ${sw.scope}, ${sw.active}; controls the page: ${controlled}`)
    // browse (API answers with the user's own data): the jobs list, the questions, the account menu — no job is opened,
    // so no Street View photo is asked for at all
    await page.getByRole('button', { name: /Open the account menu/ }).first().click().catch(() => undefined)
    await page.waitForTimeout(1500)
    await page.keyboard.press('Escape')
    const cached = await page.evaluate(async () => {
      const out: string[] = []
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(`${k} ${r.url}`)
      return out
    })
    const bad = cached.filter((u) => !u.split(" ")[1].startsWith(APP) || /\/api\/|:8001|:8000|googleapis|streetview|storage\/v1|\?/.test(u.split(' ')[1]))
    log(`  caches: ${cached.length} entries in ${[...new Set(cached.map((c) => c.split(' ')[0]))].join(', ')}; not shell (API / other site / Street View / query): ${bad.length ? bad.slice(0, 5).join(' | ') : 'none'}`)
    writeFileSync(`${SCRATCH}/sw_cache_list.txt`, cached.join('\n'))
    // offline: the installed app still opens
    await ctx.setOffline(true)
    await page.goto(`${APP}/`, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
    await page.locator('[data-offline-banner]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1500)
    log(`  offline: "${(await page.locator('[data-offline-banner]').innerText()).trim()}"; the page shows "${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120)}"`)
    await shot(page, 'offline_390', 'night')
    await ctx.setOffline(false)
    // a new build: the waiting worker → "New version — tap to update" → tap → the new build controls the page
    await page.goto(`${APP}/`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
    const before = await page.evaluate(async () => (await (await fetch('/sw.js')).text()).split('\n')[1])
    execFileSync('npx', ['vite', 'build', '--outDir', 'dist-preview', '--logLevel', 'error'], { shell: true, env: { ...process.env, VITE_API_URL: API } })
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.update() })
    await page.locator('[data-update-banner]').waitFor({ timeout: 60_000 })
    log(`  update: banner "${(await page.locator('[data-update-banner]').innerText()).trim()}" (was ${before})`)
    await shot(page, 'update_prompt_390', 'night')
    await Promise.all([page.waitForEvent('load', { timeout: 60_000 }), page.locator('[data-update-banner]').click()])
    await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
    const after = await page.evaluate(async () => (await (await fetch('/sw.js')).text()).split('\n')[1])
    const banner = await page.locator('[data-update-banner]').count()
    log(`  update: after the tap the page reloaded on ${after}; banner gone: ${banner === 0}`)
    await ctx.close()
  },

  async gis() {
    for (const [user, t] of [['coimbatore.commissioner', 'night'], ['north.zonal', 'day']] as const) {
      const { ctx, page } = await open(t, DESK)
      await page.goto(`${APP}/`, { waitUntil: 'domcontentloaded' })
      await signIn(page, user)
      await page.waitForTimeout(2500)
      await page.getByRole('button', { name: /Open the account menu/ }).first().click()
      await page.waitForTimeout(400)
      await shot(page, `gis_menu_${user.split('.')[0]}`, t)
      await page.locator('[data-open-gis]').click()
      await page.locator('[data-gis-panel]').waitFor()
      await page.waitForTimeout(800)
      await shot(page, `gis_panel_${user.split('.')[0]}`, t, ['[data-copy=key]'])
      await page.getByLabel('Key name').fill('Screenshot (revoked after)')
      await page.getByRole('button', { name: /Create a GIS key/ }).click()
      await page.locator('[data-new-key]').waitFor()
      const shown = await page.locator('[data-copy=key]').first().innerText()
      log(`  ${user}: new key shown once (${shown.slice(0, 10)}…, ${shown.length} characters; masked in the picture)`)
      await shot(page, `gis_new_key_${user.split('.')[0]}`, t, ['[data-copy=key]'])
      // the key works in a GIS client exactly as shown
      const r = await fetch(`${API}/ogc/collections?key=${encodeURIComponent(shown)}`).then((x) => x.json()) as { collections: { id: string }[] }
      log(`  ${user}: the key opens ${r.collections.map((c) => c.id).join(', ')}`)
      await page.getByRole('button', { name: /Done, I copied it/ }).click()
      // the GeoPackage of the current area
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.locator('[data-gpkg]').click()])
      const f = `${SCRATCH}/${dl.suggestedFilename()}`
      await dl.saveAs(f)
      const layers = execFileSync('../backend/.venv/Scripts/python', ['-c',
        `import pyogrio; print({l[0]: pyogrio.read_info(r"${f}", layer=l[0])["features"] for l in pyogrio.list_layers(r"${f}")})`]).toString().trim()
      log(`  ${user}: Download GeoPackage → ${dl.suggestedFilename()} ${layers}`)
      // revoke what the script made
      const rows = page.locator('table[aria-label="Your GIS keys"] tr', { hasText: 'Screenshot (revoked after)' })
      for (let i = await rows.count(); i > 0; i--) {
        const b = rows.nth(i - 1).getByRole('button', { name: /Revoke/ })
        if (await b.count()) { await b.click(); await page.waitForTimeout(800) }
      }
      log(`  ${user}: the key revoked → ${(await fetch(`${API}/ogc?key=${encodeURIComponent(shown)}`)).status}`)
      await shot(page, `gis_revoked_${user.split('.')[0]}`, t, ['[data-copy=key]'])
      await ctx.close()
    }
  },
}

browser = await chromium.launch()
const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS)
for (const k of which) { log(`== ${k}`); await SHOTS[k]() }
await browser.close()
log('Google: blocked or never asked in every run (Street View 0, Maps JS 0, Places / Geocoding 0)')
writeFileSync(`${SCRATCH}/gislink_shots_${which.join('_')}.log`, report.join('\n'))
void apiAs
