/** D70 screenshots (dev server :5173, API :8000), 1366×768, Night and Daylight: the Audit page as Head office and as
 *  Zonal office; filters applied; the integrity check result; the Explore top bar with a side panel open.
 *  Sign-in goes through the real form; passwords come from data/org/demo_users.local.json (git-ignored), never printed.
 *  Google: every host is blocked except on the top-bar shot, where the Maps JS map may load (Street View imagery, Places
 *  and Geocoding stay blocked). Prints the map loads and blocked requests.
 *  npx tsx scripts/audit-shots.ts [shot ...] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = '../docs/screenshots/audit'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

let blocked = 0, mapLoads = 0
let browser: Browser
async function open(theme: 'night' | 'day', opts: { allowMap?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 })
  await ctx.addInitScript((m) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29')) },
    theme === 'day' ? 'daylight' : 'night')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (opts.allowMap && MAP_HOSTS.test(u.hostname) && !NEVER.test(u.pathname + u.search)) {
      if (u.hostname === 'maps.googleapis.com' && u.pathname === '/maps/api/js') mapLoads++
      return r.continue()
    }
    blocked++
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
const flat = (s: string) => s.replace(/\s+/g, ' ')
const shot = (page: Page, name: string, theme: string) => page.screenshot({ path: `${OUT}/${name}_${theme}.png` })
async function auditPage(page: Page, user: string) {
  await signIn(page, user, '#/audit')
  const t = page.getByRole('table', { name: 'Audit log' })
  await t.waitFor({ timeout: 90_000 })
  await page.waitForTimeout(1500)
  return t
}

const SHOTS: Record<string, (theme: 'night' | 'day') => Promise<void>> = {
  async head(theme) {
    const page = await open(theme)
    const t = await auditPage(page, 'commissioner')
    const rows = await t.locator('tbody tr').count()
    console.log(`  audit head [${theme}]: ${flat(await page.locator('h1').innerText())} | ${flat(await page.getByText(/ entries/).first().innerText())} | rows shown ${rows}`)
    console.log(`    first rows: ${(await t.locator('tbody tr').evaluateAll((xs) => xs.slice(0, 4).map((x) => (x as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 150)))).join(' || ')}`)
    const rail = flat(await page.getByRole('navigation', { name: 'Sections' }).innerText())
    console.log(`    rail: ${rail}`)
    await shot(page, 'audit_head', theme)
    await page.context().close()
  },
  async zonal(theme) {
    const page = await open(theme)
    const t = await auditPage(page, 'north.zonal')
    console.log(`  audit zonal [${theme}]: ${flat(await page.getByText(/ entries/).first().innerText())} | lead: ${flat(await page.locator('h1 + p').innerText()).slice(0, 120)}`)
    console.log(`    zones in Who: ${[...new Set(await t.locator('tbody tr td:nth-child(2)').evaluateAll((xs) => xs.map((x) => (x as HTMLElement).innerText.replace(/\s+/g, ' '))))].slice(0, 8).join(' | ')}`)
    await shot(page, 'audit_zonal', theme)
    await page.context().close()
  },
  async filtered(theme) {
    const page = await open(theme)
    await auditPage(page, 'commissioner')
    await page.getByLabel('Result').selectOption('denied')
    await page.waitForTimeout(1800)
    console.log(`  filtered: Result = Refused [${theme}]: ${flat(await page.getByText(/ entries/).first().innerText())}`)
    const results = await page.getByRole('table', { name: 'Audit log' }).locator('tbody tr td:nth-child(4)').allInnerTexts()
    console.log(`    results column: ${[...new Set(results.map((x) => x.trim()))].join(', ')}`)
    await shot(page, 'audit_filtered', theme)
    await page.context().close()
  },
  async integrity(theme) {
    const page = await open(theme)
    await auditPage(page, 'commissioner')
    await page.getByRole('button', { name: 'Check log integrity' }).click()
    const s = page.getByRole('status').filter({ hasText: /Intact|Broken/ })
    await s.waitFor({ timeout: 90_000 }); await page.waitForTimeout(600)
    console.log(`  integrity [${theme}]: ${flat(await s.innerText()).slice(0, 200)}`)
    await shot(page, 'audit_integrity', theme)
    await page.context().close()
  },
  /** D70 follow-up: test activity hidden by default; Head office's "Show test activity" */
  async testtoggle(theme) {
    const page = await open(theme)
    await auditPage(page, 'commissioner')
    const foot = async () => flat(await page.getByText(/entries/).last().innerText())
    console.log(`  test activity [${theme}] default: ${await foot()}`)
    await page.getByLabel('Show test activity').check()
    await page.waitForTimeout(2000)
    console.log(`    ticked: ${await foot()}`)
    await shot(page, 'audit_show_test', theme)
    await page.context().close()
    const z = await open(theme)
    await auditPage(z, 'north.zonal')
    console.log(`    north.zonal sees the box: ${await z.getByLabel('Show test activity').count() > 0}`)
    await z.context().close()
  },
  async field(theme) {
    if (theme === 'day') return
    const page = await open(theme)
    await signIn(page, 'north.field1', '#/audit')
    await page.waitForTimeout(2500)
    console.log(`  field opens #/audit: ${flat(await page.locator('body').innerText()).slice(0, 120)}`)
    await page.context().close()
  },
  async topbar(theme) {
    const page = await open(theme, { allowMap: true })
    await signIn(page, 'north.zonal')
    await page.locator('[aria-label="Key figures (click to filter)"]').waitFor({ timeout: 90_000 })
    await page.waitForTimeout(6000)
    await page.getByRole('button', { name: /what stands out/i }).first().click({ timeout: 60_000 })
    await page.waitForTimeout(2500)
    const who = page.locator('header [aria-label^="Signed in as"]').first()
    const box = await who.boundingBox()
    console.log(`  top bar with a panel open [${theme}]: "${flat(await who.innerText())}" width ${Math.round(box?.width ?? 0)} px; hover: "${await who.locator('[title]').first().getAttribute('title')}"`)
    await shot(page, 'topbar_panel_open', theme)
    await page.locator('header').first().screenshot({ path: `${OUT}/topbar_panel_open_header_${theme}.png` })
    await page.context().close()
  },
}

browser = await chromium.launch()
const want = process.argv.slice(2)
for (const [k, fn] of Object.entries(SHOTS)) {
  if (want.length && !want.includes(k)) continue
  for (const theme of ['night', 'day'] as const) {
    try { await fn(theme) } catch (e) { console.log(`  ${k} [${theme}] FAILED: ${(e as Error).message.slice(0, 200)}`) }
  }
}
await browser.close()
console.log(`Google map loads: ${mapLoads}; Google requests blocked: ${blocked}`)
