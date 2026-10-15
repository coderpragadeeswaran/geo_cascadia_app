/** D71 screenshots (dev server + API), 1366×768, Night and Daylight: the Work orders page as Head office and as Zonal
 *  office; the bulk-create preview; a work order's timeline; Field's list with a work order (also 390×844) and the visit
 *  form; the notice list; the map layer "Open work orders". Sign-in goes through the real form; passwords come from
 *  data/org/demo_users.local.json (git-ignored), never printed. Google: every host is blocked except on the two Explore
 *  shots (bulk preview, map layer), where the Maps JS map may load; Street View, Places and Geocoding stay blocked.
 *  Prints what each screen shows, the map loads and the blocked requests.
 *  APP_URL=http://localhost:5173/ [SERVE_FROM=http://localhost:5174] npx tsx scripts/workorders-shots.ts [shot ...] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = '../docs/screenshots/workorders'
const SERVE_FROM = process.env.SERVE_FROM?.replace(/\/$/, '') ?? ''
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
// the Maps JS map itself, with its vector tiles (part of the map load; Street View, Places, Geocoding stay blocked below)
const MAP_HOSTS = /^(maps\.googleapis\.com|mapsresources-pa\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

// a proxied request still in flight when a context closes is not an error of the screen being shot
process.on('unhandledRejection', (e) => { if (!/closed|disposed/i.test(String(e))) console.log('  unhandled:', String(e).slice(0, 160)) })
let blocked = 0, mapLoads = 0
let browser: Browser
async function open(theme: 'night' | 'day', opts: { allowMap?: boolean; phone?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: opts.phone ? { width: 390, height: 844 } : { width: 1366, height: 768 }, deviceScaleFactor: 1 })
  await ctx.addInitScript((m) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29')) },
    theme === 'day' ? 'daylight' : 'night')
  await ctx.route('**/*', async (r) => {
    const u = new URL(r.request().url())
    // SERVE_FROM: the page keeps its own origin (APP_URL, the one the Maps key's referrer rule allows) while its files come
    // from another dev server (e.g. :5174 built against the new API); Playwright fetches them and answers in its place
    if (SERVE_FROM && u.origin === new URL(APP).origin) return r.fetch({ url: SERVE_FROM + u.pathname + u.search }).then((res) => r.fulfill({ response: res })).catch(() => {})
    // ... and its API calls go through Playwright too (Chrome refuses a fulfilled page's direct calls to a loopback address)
    if (SERVE_FROM && u.hostname === 'localhost' && /^80\d\d$/.test(u.port)) return r.fetch().then((res) => r.fulfill({ response: res })).catch(() => {})
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (opts.allowMap && MAP_HOSTS.test(u.hostname) && !NEVER.test(u.pathname + u.search)) {
      if (u.hostname === 'maps.googleapis.com' && u.pathname === '/maps/api/js') mapLoads++
      return r.continue()
    }
    blocked++; if (process.env.SHOW_BLOCKED && opts.allowMap) console.log("  blocked:", u.hostname + u.pathname.slice(0, 60))
    return r.abort()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 140)))
  return page
}
async function signIn(page: Page, user: string, hash = '') {
  await page.goto(APP + hash, { waitUntil: 'domcontentloaded' })
  await page.getByLabel('User name').fill(user)
  await page.getByLabel('Password').fill(PW[user].password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('form', { name: 'Sign in' }).waitFor({ state: 'detached', timeout: 60_000 })
}
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const shot = (page: Page, name: string, theme: string) => page.screenshot({ path: `${OUT}/${name}_${theme}.png` })
async function woPage(page: Page, user: string, hash = '#/workorders') {
  await signIn(page, user, hash)
  await page.getByRole('heading', { name: 'Work orders', level: 1 }).waitFor({ timeout: 90_000 })
  await page.waitForTimeout(1800)
}
const rowsText = async (page: Page, label: string, n = 3) =>
  (await page.getByRole('table', { name: label }).locator('tbody tr').evaluateAll((xs, k) => xs.slice(0, k as number).map((x) => (x as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 170)), n)).join(' || ')

const SHOTS: Record<string, (theme: 'night' | 'day') => Promise<void>> = {
  async head(theme) {
    const page = await open(theme)
    await woPage(page, 'commissioner')
    console.log(`  head [${theme}] counts: ${flat(await page.getByLabel('Counts by status').innerText())}`)
    console.log(`    by dept/zone: ${flat(await page.getByLabel('Counts by department and zone').innerText())}`)
    console.log(`    rows: ${await rowsText(page, 'Work orders')}`)
    console.log(`    rail: ${flat(await page.getByRole('navigation', { name: 'Sections' }).innerText())}`)
    await shot(page, 'wo_head', theme)
    await page.context().close()
  },
  async zonal(theme) {
    const page = await open(theme)
    await woPage(page, 'north.zonal')
    console.log(`  zonal [${theme}] counts: ${flat(await page.getByLabel('Counts by status').innerText())}`)
    await page.getByLabel('Counts by status').getByRole('button', { name: /Overdue/ }).click()
    await page.waitForTimeout(1500)
    console.log(`    overdue only: ${await rowsText(page, 'Work orders')}`)
    await page.getByLabel('Counts by status').getByRole('button', { name: /Overdue/ }).click()
    await page.waitForTimeout(1200)
    await shot(page, 'wo_zonal', theme)
    await page.context().close()
  },
  async timeline(theme) {
    const page = await open(theme)
    await woPage(page, 'north.zonal')
    await page.getByRole('table', { name: 'Work orders' }).locator('tbody tr', { hasText: 'Notice drafted' }).first().click()
    const tl = page.getByRole('list', { name: 'Timeline' })
    await tl.waitFor({ timeout: 60_000 }); await page.waitForTimeout(1800)
    console.log(`  timeline [${theme}]: ${flat(await page.getByRole('complementary', { name: 'Work order' }).locator('h2').innerText())} | ${flat(await tl.innerText()).slice(0, 400)}`)
    await page.getByRole('complementary', { name: 'Work order' }).evaluate((el) => { el.scrollTop = el.scrollHeight })
    await page.waitForTimeout(500)
    await shot(page, 'wo_timeline', theme)
    await page.getByRole('complementary', { name: 'Work order' }).evaluate((el) => { el.scrollTop = 0 })
    await page.waitForTimeout(500)
    await shot(page, 'wo_detail_top', theme)
    await page.context().close()
  },
  async notices(theme) {
    const page = await open(theme)
    await woPage(page, 'north.zonal', '#/workorders/notices')
    await page.getByRole('table', { name: 'Notice list' }).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500)
    console.log(`  notices [${theme}]: ${flat(await page.getByRole('note').innerText())} | ${await rowsText(page, 'Notice list', 4)}`)
    await shot(page, 'notice_list', theme)
    await page.getByRole('button', { name: 'Drafted' }).click(); await page.waitForTimeout(1500)
    console.log(`    drafted: ${await rowsText(page, 'Notice list', 4)}`)
    await shot(page, 'notice_list_drafted', theme)
    await page.context().close()
  },
  async field(theme) {
    for (const phone of [false, true]) {
      const page = await open(theme, { phone })
      await signIn(page, 'north.field1')
      const l = page.getByRole('list', { name: 'Assigned work orders' })
      await l.waitFor({ timeout: 60_000 }); await page.waitForTimeout(2000)
      console.log(`  field list ${phone ? '390×844' : '1366×768'} [${theme}]: ${flat(await page.locator('main h1').first().innerText())} | ${flat(await l.innerText()).slice(0, 300)}`)
      await shot(page, phone ? 'field_list_phone' : 'field_list', theme)
      if (phone) {
        await l.getByRole('button').filter({ hasText: 'To visit' }).first().click()
        await page.getByLabel('Record the visit').waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500)
        console.log(`    item: ${flat(await page.locator('main h1').innerText())} | check: ${flat(await page.getByText('What to check').locator('..').innerText()).slice(0, 160)}`)
        await shot(page, 'field_item_phone', theme)
        await page.getByRole('radio', { name: /Confirmed/ }).click()
        await page.getByLabel('Record the visit').scrollIntoViewIfNeeded()
        await page.getByRole('button', { name: 'Mark visited' }).click()                 // no photo yet: refused in the app
        await page.waitForTimeout(600)
        console.log(`    without a photo: ${flat(await page.getByRole('alert').innerText())}`)
        await shot(page, 'field_visit_form_phone', theme)
        const body = flat(await page.locator('body').innerText())
        console.log(`    owner names on the Field page: ${/Owner \d/.test(body) ? 'FOUND' : 'none'}`)
      }
      await page.context().close()
    }
  },
  async bulk(theme) {
    const page = await open(theme, { allowMap: true })
    await signIn(page, 'north.zonal')
    await page.locator('[aria-label="Key figures (click to filter)"]').waitFor({ timeout: 90_000 })
    await page.waitForTimeout(5000)
    await page.locator('[aria-label="Key figures (click to filter)"]').getByRole('button', { name: /not in register/i }).first().click()
    const b = page.getByRole('button', { name: /Create work orders for/ })
    await b.waitFor({ timeout: 30_000 })
    console.log(`  bulk [${theme}] button: ${flat(await b.innerText())}`)
    await b.click()
    const d = page.getByRole('dialog', { name: 'Create work orders' })
    await d.getByLabel('By department').waitFor({ timeout: 60_000 }); await page.waitForTimeout(800)
    console.log(`    preview: ${flat(await d.innerText()).slice(0, 420)}`)
    await shot(page, 'bulk_preview', theme)
    await d.getByRole('button', { name: 'Cancel' }).click()                          // nothing is created
    await page.context().close()
  },
  async layer(theme) {
    const page = await open(theme, { allowMap: true })
    await signIn(page, 'commissioner')
    await page.locator('[aria-label="Key figures (click to filter)"]').waitFor({ timeout: 90_000 })
    await page.waitForTimeout(5000)
    await page.getByRole('button', { name: 'Layers' }).click()
    await page.getByRole('switch', { name: 'Open work orders' }).click()
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => (window as unknown as { __gcMap?: unknown }).__gcMap, null, { timeout: 30_000 })
    await page.evaluate(() => { const m = (window as unknown as { __gcMap: { setCenter: (c: { lat: number; lng: number }) => void; setZoom: (z: number) => void } }).__gcMap; m.setCenter({ lat: 11.0303, lng: 76.9738 }); m.setZoom(16.6) })
    await page.waitForTimeout(5000)
    const on = await page.evaluate(() => (window as unknown as { __gcUi: { getState: () => { layers: Record<string, boolean> } } }).__gcUi.getState().layers.workOrders)
    console.log(`  map layer [${theme}]: workOrders layer on = ${on}`)
    await shot(page, 'map_layer', theme)
    await page.context().close()
  },
}

browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })   // deck.gl needs the GPU (as the other map scripts)
const want = process.argv.slice(2)
for (const [k, fn] of Object.entries(SHOTS)) {
  if (want.length && !want.includes(k)) continue
  for (const theme of ['night', 'day'] as const) {
    try { await fn(theme) } catch (e) { console.log(`  ${k} [${theme}] FAILED: ${(e as Error).message.slice(0, 300)}`) }
  }
}
await browser.close()
console.log(`Google map loads: ${mapLoads}; Google requests blocked: ${blocked}`)
