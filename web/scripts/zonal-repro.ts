/** geo-admin, Part 1 fix 2: reproduce "north.zonal → Explore opens an empty map".
 *  Cases: (clean) a fresh browser profile, nothing stored; (switch) the same tab: coimbatore.commissioner signs in, looks
 *  at the map, signs out from the account menu, north.zonal signs in (no reload); (switch-reload) the same, with a page
 *  reload between sign-out and sign-in (only localStorage is left from the other user).
 *  Logs every API call with its status, the camera, the drawn deck.gl layers and their object counts, and takes a
 *  screenshot of north.zonal's first screen. Google: only the Maps JS map (Street View, Places, Geocoding blocked).
 *  Passwords from data/org/demo_users.local.json (never printed).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/zonal-repro.ts [clean|switch|switch-reload …] [--out <dir>] [--theme night|day] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const args = process.argv.slice(2)
const outAt = args.indexOf('--out')
const OUT = outAt >= 0 ? args[outAt + 1] : '../docs/screenshots/geo-admin'
const themeAt = args.indexOf('--theme')
const THEME = themeAt >= 0 ? args[themeAt + 1] : 'night'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com|mapsresources-pa\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i
let mapLoads = 0
let browser: Browser

async function open(): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  // nothing stored: no area, no camera; only the theme and "tour seen" (the tour would cover the map)
  await ctx.addInitScript(([m]) => { if (!localStorage.getItem('gc.mode')) localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1') },
    [THEME === 'day' ? 'daylight' : 'night'] as const)
  await ctx.addInitScript('window.__name = (f) => f')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (MAP_HOSTS.test(u.hostname) && !NEVER.test(u.pathname + u.search)) {
      if (u.hostname === 'maps.googleapis.com' && u.pathname === '/maps/api/js') mapLoads++
      return r.continue()
    }
    return r.abort()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('    page error:', e.message.slice(0, 200)))
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`    console.${m.type()}:`, m.text().slice(0, 200)) })
  return page
}
function logApi(page: Page, tag: { on: boolean }) {
  page.on('response', (r) => {
    const u = new URL(r.url())
    if (!tag.on || u.port !== '8000') return
    console.log(`    api ${r.request().method()} ${u.pathname}${u.search} → ${r.status()}`)
  })
}
async function signIn(page: Page, user: string) {
  if (!(await page.getByLabel('User name').isVisible().catch(() => false))) await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.getByLabel('User name').fill(user)
  await page.getByLabel('Password').fill(PW[user].password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('form', { name: 'Sign in' }).waitFor({ state: 'detached', timeout: 60_000 })
}
async function signOut(page: Page) {
  await page.getByRole('button', { name: /^Account:/ }).first().click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('form', { name: 'Sign in' }).waitFor({ timeout: 30_000 })
}
async function state(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __gcMap?: { getCenter(): { toJSON(): unknown } | undefined; getZoom(): number | undefined }; __gcOverlay?: { props?: { layers?: { id: string; props: { data?: unknown } }[] } }; __gcUi?: { getState(): { area: string | null; page: string } } }
    const m = w.__gcMap
    const layers = (w.__gcOverlay?.props?.layers ?? []).filter(Boolean).map((l) => {
      const d = l.props?.data
      return `${l.id}:${Array.isArray(d) ? d.length : d ? '?' : 0}`
    })
    const ui = w.__gcUi?.getState()
    return { center: m?.getCenter()?.toJSON(), zoom: m?.getZoom(), area: ui?.area, page: ui?.page,
      mapDivs: document.querySelectorAll('[data-map-stage] .gm-style').length, layers }
  })
}
async function report(page: Page, name: string) {
  const s = await state(page)
  const top = (await page.locator('header').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 100)
  const empty = await page.getByText(/No analysed areas in/).isVisible().catch(() => false)
  console.log(`  ${name}: area=${s.area} page=${s.page} zoom=${s.zoom?.toFixed?.(2)} center=${JSON.stringify(s.center)} map divs=${s.mapDivs} empty-card=${empty}`)
  console.log(`    top bar: "${top}"`)
  console.log(`    deck layers (${s.layers.length}): ${s.layers.join(' ')}`)
  await page.screenshot({ path: `${OUT}/zonal_${name}_${THEME}.png` })
}

const CASES: Record<string, () => Promise<void>> = {
  async clean() {
    const page = await open(); const tag = { on: true }; logApi(page, tag)
    console.log('case clean: a fresh profile → north.zonal')
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(12000)
    await report(page, 'clean')
    await page.context().close()
  },
  async switch() {
    const page = await open(); const tag = { on: false }; logApi(page, tag)
    console.log('case switch: coimbatore.commissioner → sign out → north.zonal, same tab, no reload')
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(9000)
    await report(page, 'switch_before_head')
    await signOut(page)
    tag.on = true
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(12000)
    await report(page, 'switch')
    await page.context().close()
  },
  async 'switch-page'() {
    const page = await open(); const tag = { on: false }; logApi(page, tag)
    console.log('case switch-page: coimbatore.commissioner → Settings → sign out there → north.zonal → Explore (no reload)')
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(8000)
    await page.getByRole('button', { name: 'Settings' }).first().click()
    await page.waitForTimeout(1500)
    await signOut(page)
    tag.on = true
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(2500)
    console.log(`    after sign-in: url ${page.url().replace(APP, '/')}`)
    await page.getByRole('button', { name: 'Explore' }).first().click()
    await page.waitForTimeout(10000)
    await report(page, 'switch_page')
    await page.context().close()
  },
  async 'switch-reload'() {
    const page = await open(); const tag = { on: false }; logApi(page, tag)
    console.log('case switch-reload: tiruppur.commissioner → sign out → reload → north.zonal')
    await signIn(page, 'tiruppur.commissioner')
    await page.waitForTimeout(9000)
    await signOut(page)
    await page.reload({ waitUntil: 'domcontentloaded' })
    tag.on = true
    const stored = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('gc.')).map((k) => [k, (localStorage.getItem(k) ?? '').slice(0, 90)])))
    console.log('    stored by the previous user:', JSON.stringify(stored))
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(12000)
    await report(page, 'switch_reload')
    await page.context().close()
  },
}

browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const want = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out' && args[i - 1] !== '--theme')
for (const k of want.length ? want : Object.keys(CASES)) await CASES[k]()
await browser.close()
console.log(`Maps JS map loads: ${mapLoads}`)
