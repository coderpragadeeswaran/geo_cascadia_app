/** D69 screenshots (dev server :5173, API :8000), Night and Daylight: the sign-in page; Explore as Head office and Zonal
 *  office; Review as Zonal with "Assign to"; Field's assigned list (1366×768 and a 390×844 phone) and one item on the
 *  phone; a not-allowed page (Zonal opens Jobs); the zone settings page (Head office). Plus D69 part 1: What stands out
 *  with its "How do we know?" open, and Under the Hood › Signs read.
 *  Sign-in goes through the real form; passwords come from data/org/demo_users.local.json (git-ignored) and are never
 *  printed. Google: every host is blocked except on the two Explore shots, where the Maps JS map may load (Street View
 *  imagery, Places and Geocoding stay blocked). Prints the map loads and blocked requests.
 *  npx tsx scripts/roles-shots.ts [shot ...] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = '../docs/screenshots/roles'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

let blocked = 0, mapLoads = 0
let browser: Browser
async function open(theme: 'night' | 'day', opts: { allowMap?: boolean; phone?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: opts.phone ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    deviceScaleFactor: opts.phone ? 2 : 1, isMobile: !!opts.phone, hasTouch: !!opts.phone })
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

const SHOTS: Record<string, (theme: 'night' | 'day') => Promise<void>> = {
  async login(theme) {
    const page = await open(theme)
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    await page.getByRole('form', { name: 'Sign in' }).waitFor({ timeout: 60_000 })
    await page.waitForTimeout(800)
    await shot(page, 'login', theme)
    // a wrong password: the plain message
    await page.getByLabel('User name').fill('north.zonal'); await page.getByLabel('Password').fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    const alert = page.getByRole('alert'); await alert.waitFor({ timeout: 30_000 })
    console.log(`  login [${theme}]: wrong password says "${await alert.innerText()}"`)
    await page.context().close()
  },
  async explore(theme) {
    for (const user of ['commissioner', 'north.zonal']) {
      const page = await open(theme, { allowMap: true })
      await signIn(page, user)
      const ribbon = page.locator('[aria-label="Key figures (click to filter)"]')
      await ribbon.waitFor({ timeout: 90_000 })
      await page.waitForTimeout(9000)
      const bar = flat(await page.locator('header').first().innerText())
      const rail = flat(await page.getByRole('navigation', { name: 'Sections' }).innerText())
      console.log(`  explore ${user} [${theme}]: top bar "${bar.slice(0, 160)}" | rail: ${rail}`)
      await shot(page, `explore_${user.replace('.', '_')}`, theme)
      await page.context().close()
    }
  },
  /** D69 part 1: What stands out, "How do we know?" open (Head office; map blocked) */
  async standsout(theme) {
    const page = await open(theme)
    await signIn(page, 'commissioner')
    await page.getByRole('button', { name: /what stands out/i }).first().click({ timeout: 90_000 })
    await page.getByText('checked · about', { exact: false }).first().waitFor({ timeout: 60_000 })
    await page.getByRole('button', { name: 'How do we know?' }).first().click()
    await page.waitForTimeout(1200)
    console.log(`  stands out [${theme}]:`, flat(await page.getByText('checked · about', { exact: false }).first().innerText()))
    await shot(page, 'standsout_how', theme)
    await page.context().close()
  },
  async hoodsigns(theme) {
    const page = await open(theme)
    await signIn(page, 'commissioner', '#/hood/signs')
    const s = page.locator('[aria-label="Overture businesses inside analysed buildings"]')
    await s.waitFor({ timeout: 90_000 }); await page.waitForTimeout(2500)
    await s.scrollIntoViewIfNeeded(); await page.waitForTimeout(600)
    console.log(`  hood signs [${theme}]:`, flat(await s.innerText()))
    await page.locator('#signs').screenshot({ path: `${OUT}/hood_signs_${theme}.png` })
    await page.context().close()
  },
  async review(theme) {
    const page = await open(theme)
    await signIn(page, 'north.zonal', '#/review')
    const a = page.locator('[aria-label="Assign to"]')
    await a.waitFor({ timeout: 90_000 }); await page.waitForTimeout(2500)
    console.log(`  review zonal [${theme}]:`, flat(await a.innerText()).slice(0, 200))
    await shot(page, 'review_zonal_assign', theme)
    await page.context().close()
  },
  async field(theme) {
    for (const phone of [false, true]) {
      const page = await open(theme, { phone })
      await signIn(page, 'north.field1')
      const list = page.getByRole('list', { name: 'Assigned review items' })
      await list.waitFor({ timeout: 90_000 }); await page.waitForTimeout(1500)
      console.log(`  field ${phone ? 'phone' : '1366'} [${theme}]:`, flat(await page.locator('main').innerText()).slice(0, 220))
      await shot(page, `field_list_${phone ? 'phone' : 'desktop'}`, theme)
      if (phone) {
        await list.getByRole('button').first().click()
        await page.getByText('Not sure', { exact: true }).first().waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500)
        await shot(page, 'field_item_phone', theme)
        await page.screenshot({ path: `${OUT}/field_item_phone_full_${theme}.png`, fullPage: true })
      }
      await page.context().close()
    }
  },
  async notallowed(theme) {
    const page = await open(theme)
    await signIn(page, 'north.zonal', '#/jobs')
    const al = page.getByRole('alert').filter({ hasText: 'isn’t open to you' })
    await al.waitFor({ timeout: 60_000 }); await page.getByText('The server answered', { exact: false }).waitFor({ timeout: 30_000 })
    console.log(`  not allowed [${theme}]:`, flat(await al.innerText()))
    await shot(page, 'not_allowed_zonal_jobs', theme)
    await page.context().close()
  },
  async settings(theme) {
    const page = await open(theme)
    await signIn(page, 'commissioner', '#/settings')
    await page.getByRole('heading', { name: 'Areas and zones' }).waitFor({ timeout: 60_000 }).catch(() => {})
    await page.getByLabel(/Zone of Ward 29/).waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500)
    console.log(`  settings [${theme}]:`, flat(await page.locator('#zones').innerText()).slice(0, 260))
    await shot(page, 'settings_zones', theme)
    await page.locator('#users').scrollIntoViewIfNeeded(); await page.waitForTimeout(600)
    await shot(page, 'settings_users', theme)
    await page.context().close()
  },
}

async function main() {
  browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
  const want = process.argv.slice(2)
  for (const theme of ['night', 'day'] as const) {
    for (const [name, fn] of Object.entries(SHOTS)) {
      if (want.length && !want.includes(name)) continue
      try { await fn(theme) } catch (e) { console.log(`  ${name} [${theme}] FAILED:`, (e as Error).message.slice(0, 220)) }
    }
  }
  await browser.close()
  console.log('Google Maps JS loads:', mapLoads, '· Google requests blocked:', blocked)
}
main()
