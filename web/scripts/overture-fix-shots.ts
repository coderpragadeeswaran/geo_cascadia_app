/** D68 fix screenshots (dev server :5173 for the dev-only map hook, API :8000), 1366×768, Night and Daylight.
 *  Only the changed screens: area card (key numbers) + What stands out, Under the Hood › Coverage and › Signs read (the
 *  recall check), the Overture panel, the drawer (one same-business building, one with only a different-name place
 *  nearby) and the map with "Buildings not analysed (Overture)" on.
 *  Google: every Google host is blocked, except in ONE map session per theme where the Google Maps JS map may load; even
 *  there Street View photos / panoramas, Places and Geocoding requests are blocked. Prints the map loads and blocks.
 *  npx tsx scripts/overture-fix-shots.ts [shot ...]     shots: card hoodcoverage hoodsigns panel map */
import { chromium, type Page } from 'playwright'
import { mkdirSync } from 'node:fs'

type Ui = { getState(): Record<string, unknown> }
type GMap = { moveCamera(c: object): void }
const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const API = process.env.API_URL ?? 'http://127.0.0.1:8000'
const OUT = '../docs/screenshots/overture-fix'
mkdirSync(OUT, { recursive: true })
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com)$/
// never, even in the map session: Street View imagery / metadata, Places, Geocoding
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

let blocked = 0, mapLoads = 0
async function open(theme: 'night' | 'day', allowMap = false): Promise<Page> {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  await ctx.addInitScript((m) => {
    localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29'))
  }, theme === 'day' ? 'daylight' : 'night')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (allowMap && MAP_HOSTS.test(u.hostname) && !NEVER.test(u.pathname + u.search)) {
      if (u.hostname === 'maps.googleapis.com' && u.pathname === '/maps/api/js') mapLoads++
      return r.continue()
    }
    blocked++
    return r.abort()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 120)))
  return page
}
const ui = (page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => { ((window as unknown as { __gcUi: Ui }).__gcUi.getState()[f as string] as (...x: unknown[]) => void)(...(a as unknown[])) }, [fn, args] as const)
const flat = (s: string) => s.replace(/\s+/g, ' ')

const SHOTS: Record<string, (page: Page, theme: string) => Promise<void>> = {
  /** the area card: key numbers ("of about N visible from these streets") and What stands out (coverage sentence first) */
  async card(page, theme) {
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    const ribbon = page.locator('[aria-label="Key figures (click to filter)"]')
    await ribbon.getByText('visible from these streets', { exact: false }).waitFor({ timeout: 90_000 })
    await page.waitForTimeout(1500)
    console.log(`  ribbon [${theme}]:`, flat(await ribbon.innerText()).slice(0, 120))
    await page.getByRole('button', { name: /what stands out/i }).first().click({ timeout: 60_000 })
    const s = page.getByText('We checked', { exact: false }).first()
    await s.waitFor({ timeout: 60_000 })
    await page.waitForTimeout(1200)
    console.log(`  stands out [${theme}]:`, flat(await s.locator('..').innerText()).slice(0, 360))
    await page.screenshot({ path: `${OUT}/card_standsout_ward29_${theme}.png` })
  },
  async hoodcoverage(page, theme) {
    await page.goto(`${APP}#/hood/overview`, { waitUntil: 'domcontentloaded' })
    const s = page.locator('[aria-label="Buildings checked, Overture estimate"]')
    await s.waitFor({ timeout: 90_000 })
    await page.waitForTimeout(1500)
    await s.scrollIntoViewIfNeeded()
    console.log(`  hood coverage [${theme}]:`, flat(await s.innerText()).slice(0, 420))
    await s.locator('xpath=ancestor::div[@role="note"]').screenshot({ path: `${OUT}/hood_coverage_ward29_${theme}.png` })
  },
  async hoodsigns(page, theme) {
    await page.goto(`${APP}#/hood/signs`, { waitUntil: 'domcontentloaded' })
    const s = page.locator('[aria-label="Recall check against Overture Places"]')
    await s.waitFor({ timeout: 90_000 })
    await page.waitForTimeout(2500)
    await s.scrollIntoViewIfNeeded()
    await page.waitForTimeout(800)
    console.log(`  hood signs [${theme}]:`, flat(await s.innerText()).slice(0, 420))
    await page.locator('#signs').screenshot({ path: `${OUT}/hood_signs_recall_ward29_${theme}.png` })
  },
  /** Under the Hood › Businesses vs Overture Places (the near count reworded, no near pairs) */
  async panel(page, theme) {
    await page.goto(`${APP}#/hood/overture`, { waitUntil: 'domcontentloaded' })
    const s = page.locator('#overture')
    await s.waitFor({ timeout: 90_000 })
    await page.waitForTimeout(3000)
    await s.scrollIntoViewIfNeeded()
    await page.waitForTimeout(800)
    console.log(`  panel [${theme}]:`, flat(await s.innerText()).slice(0, 420))
    await s.screenshot({ path: `${OUT}/hood_overture_panel_ward29_${theme}.png` })
  },
  /** the Google map (one load): the layer on, then two drawers */
  async map(page, theme) {
    const g = await (await fetch(`${API}/areas/ward29/overture/missed`)).json() as { features: { properties: { reason: string }; geometry: { coordinates: number[][][] } }[] }
    const f = g.features.find((x) => x.properties.reason === 'overture_only') ?? g.features[0]
    const [lon, lat] = f.geometry.coordinates[0][0]
    const pl = (await (await fetch(`${API}/areas/ward29/overture`)).json()).places
    const same = pl.same_business.find((m: { ours: { kind: string } }) => m.ours.kind === 'building').ours.id as string
    const near = pl.near_different_name.find((m: { ours: { kind: string } }) => m.ours.kind === 'building').ours.id as string
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !!(window as unknown as { __gcUi?: unknown }).__gcUi && !!(window as unknown as { __gcMap?: unknown }).__gcMap, null, { timeout: 120_000 })
    await page.waitForTimeout(6000)
    await ui(page, 'setFlat', true)
    await ui(page, 'toggleLayer', 'overtureMissed')
    await page.evaluate(([la, lo]) => { (window as unknown as { __gcMap: GMap }).__gcMap.moveCamera({ center: { lat: la, lng: lo }, zoom: 17.6, tilt: 0, heading: 0 }) }, [lat, lon] as const)
    await page.waitForTimeout(8000)
    const n = await page.evaluate(async (u) => (await (await fetch(u)).json()).features.length, `${API}/areas/ward29/overture/missed`).catch(() => null)
    console.log(`  map [${theme}]: layer on, ${n} visible missed outlines served; centred on ${f.properties.reason} at ${lat.toFixed(5)},${lon.toFixed(5)}`)
    await page.screenshot({ path: `${OUT}/map_overture_missed_ward29_${theme}.png` })
    await ui(page, 'toggleLayer', 'overtureMissed')
    for (const [tag, id] of [['same', same], ['near', near]] as const) {
      await ui(page, 'select', { kind: 'building', id })
      await page.waitForTimeout(6000)
      const body = flat(await page.locator('body').innerText())
      const line = body.match(/Also in Overture Places:[^·]{0,60}/)?.[0] ?? '(no Overture line)'
      console.log(`  drawer ${tag} ${id} [${theme}]:`, line, '· "names differ" shown:', /names differ|another business here/i.test(body))
      // bring the row where the Overture line is (or would be) into view: "Sign text" sits just above it
      const anchor = tag === 'same' ? page.getByText('Also in Overture Places:', { exact: false }).first() : page.getByText('Sign text', { exact: false }).first()
      await anchor.scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(1000)
      await page.screenshot({ path: `${OUT}/drawer_${tag}_${id}_${theme}.png` })
      await ui(page, 'select', null)
      await page.waitForTimeout(800)
    }
  },
}

async function main() {
  const want = process.argv.slice(2)
  for (const theme of ['night', 'day'] as const) {
    for (const [name, fn] of Object.entries(SHOTS)) {
      if (want.length && !want.includes(name)) continue
      const page = await open(theme, name === 'map')
      try { await fn(page, theme) } catch (e) { console.log(`  ${name} [${theme}] FAILED:`, (e as Error).message.slice(0, 200)) }
      await page.context().browser()?.close()
    }
  }
  console.log('Google Maps JS loads:', mapLoads, '· Google requests blocked:', blocked)
}
main()
