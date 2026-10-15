/** geo-admin screenshots, Night and Daylight, 1366×768 → docs/screenshots/geo-admin/:
 *  - topbar: every page scrolled down under the fixed top bar (Audit, Orders, Settings, Jobs, Under the Hood, Trust,
 *    Review), with a measurement: the account badge sits in the bar, and the scrolling part starts below it;
 *  - zonal: north.zonal's first screen from a clean profile and after another user in the same tab (fix 2);
 *  - layers: the Zones and Wards layers on Coimbatore (Head office), zoomed out to the corporation;
 *  - ward: the ward filter (Ward 30 on Ward 29's area) and "What stands out" with "By zone and ward";
 *  - orders: Orders with "auto: Ward 29 · Revenue" (north.zonal) and the "Needs a person" list, with the order details;
 *  - settings: Settings with wards per Field user (Head office and the zonal office), the ward picker open;
 *  - salem: the Platform admin adds Salem (ONCE: the real run), the checklist; the temporary password is masked in the
 *    picture and kept only in the git-ignored data/org/demo_users.local.json; then the corporations list and
 *    salem.commissioner's "Choose your own password" screen (nothing submitted).
 *  Sign-in through the real form; passwords from data/org/demo_users.local.json (never printed). Google: every host is
 *  blocked except the Maps JS map on the map shots (Street View, Places, Geocoding stay blocked). Prints the map loads.
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/geo-admin-shots.ts [topbar zonal layers ward orders settings salem] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { cssVars } from '../src/design/tokens'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = '../docs/screenshots/geo-admin'
mkdirSync(OUT, { recursive: true })
const SECRETS = '../data/org/demo_users.local.json'
const PW = JSON.parse(readFileSync(SECRETS, 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com|mapsresources-pa\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

let mapLoads = 0
let browser: Browser
type Theme = 'night' | 'day'
const THEMES: Theme[] = ['night', 'day']
async function open(theme: Theme, o: { allowMap?: boolean; clean?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  await ctx.addInitScript(([m, clean]) => {
    if (!clean || !localStorage.getItem('gc.mode')) localStorage.setItem('gc.mode', JSON.stringify(m))
    localStorage.setItem('gc.tourSeen', '1')
  }, [theme === 'day' ? 'daylight' : 'night', !!o.clean] as const)
  await ctx.addInitScript('window.__name = (f) => f')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (o.allowMap && MAP_HOSTS.test(u.hostname) && !NEVER.test(u.pathname + u.search)) {
      if (u.hostname === 'maps.googleapis.com' && u.pathname === '/maps/api/js') mapLoads++
      return r.continue()
    }
    return r.abort()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 160)))
  return page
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
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const shot = (page: Page, name: string, t: Theme) => page.screenshot({ path: `${OUT}/${name}_${t}.png` })
type Cam = { getCenter(): { toJSON(): unknown } | undefined; getZoom(): number | undefined; setZoom(z: number): void; moveCamera(o: unknown): void }
const cam = (page: Page) => page.evaluate(() => { const m = (window as unknown as { __gcMap?: Cam }).__gcMap; return m ? { c: m.getCenter()?.toJSON(), z: m.getZoom() } : null })
async function goPage(page: Page, name: string) { await page.getByRole('button', { name }).first().click(); await page.waitForTimeout(2500) }

const SHOTS: Record<string, (t: Theme) => Promise<void>> = {
  /** fix 1: every page scrolled down; the account badge stays in the fixed bar, never over the content */
  async topbar(t) {
    const page = await open(t)
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(3000)
    for (const [rail, key] of [['Audit', 'audit'], ['Orders', 'orders'], ['Settings', 'settings'], ['Jobs', 'jobs'], ['Hood', 'hood'], ['Trust', 'trust'], ['Review', 'review']] as const) {
      await goPage(page, rail)
      await page.waitForTimeout(1500)
      const m = await page.evaluate(() => {
        const bar = document.querySelector('[data-page-bar]')?.getBoundingClientRect()
        const body = document.querySelector('[data-page-body]')?.getBoundingClientRect()
        const badge = document.querySelector('[data-page-bar] button[aria-label^="Account:"]')?.getBoundingClientRect()
        // scroll every scrollable element of the page down
        const sc = [...document.querySelectorAll('[data-page-body] *')].filter((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible') as HTMLElement[]
        sc.forEach((e) => { e.scrollTop = e.scrollHeight })
        return { bar: bar && [Math.round(bar.top), Math.round(bar.bottom)], body: body && Math.round(body.top), badge: badge && [Math.round(badge.top), Math.round(badge.bottom), Math.round(badge.right)], scrolled: sc.length }
      })
      await page.waitForTimeout(700)
      const covered = await page.evaluate(() => {
        const badge = document.querySelector('[data-page-bar] button[aria-label^="Account:"]')!.getBoundingClientRect()
        const el = document.elementFromPoint(badge.left + badge.width / 2, badge.top + badge.height / 2)
        // what sits under the badge's centre is the badge itself (or its children), never page content
        return !el?.closest('[data-page-bar]')
      })
      console.log(`  topbar ${key} [${t}]: bar y ${m.bar} · page starts y ${m.body} · badge y ${m.badge?.slice(0, 2)} right ${m.badge?.[2]} · scrolled ${m.scrolled} element(s) · content over the badge: ${covered}`)
      await shot(page, `topbar_${key}_scrolled`, t)
    }
    await page.context().close()
  },
  /** fix 2: north.zonal's first screen, clean profile and after another user in the same tab */
  async zonal(t) {
    let page = await open(t, { allowMap: true, clean: true })
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(12000)
    console.log(`  zonal clean [${t}]: camera ${JSON.stringify(await cam(page))} url ${page.url().replace(APP, '/')}`)
    await shot(page, 'zonal_first_clean_profile', t)
    await page.context().close()
    page = await open(t, { allowMap: true })
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(8000)
    await goPage(page, 'Settings')
    await signOut(page)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(12000)
    console.log(`  zonal after another user [${t}]: camera ${JSON.stringify(await cam(page))} url ${page.url().replace(APP, '/')}`)
    await shot(page, 'zonal_first_after_other_user', t)
    await page.context().close()
  },
  /** the Zones and Wards layers on Coimbatore */
  async layers(t) {
    const page = await open(t, { allowMap: true })
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(10000)
    await page.getByRole('button', { name: 'Layers' }).click()
    const geo = page.waitForResponse((r) => r.url().includes('/org/geography'), { timeout: 60_000 })
    await page.getByRole('switch', { name: 'Zones' }).click()
    await page.getByRole('switch', { name: 'Wards' }).click()
    await geo
    await page.keyboard.press('Escape')
    await page.evaluate(() => { const m = (window as unknown as { __gcMap?: Cam }).__gcMap; m?.moveCamera({ center: { lat: 11.012, lng: 76.962 }, zoom: 11.6, tilt: 0, heading: 0 }) })
    await page.waitForTimeout(5000)
    await shot(page, 'layers_zones_wards_corporation', t)
    await page.evaluate(() => { const m = (window as unknown as { __gcMap?: Cam }).__gcMap; m?.moveCamera({ center: { lat: 11.0325, lng: 76.977 }, zoom: 14.6, tilt: 0, heading: 0 }) })
    await page.waitForTimeout(4500)
    await shot(page, 'layers_wards_ward29', t)
    // the Layers panel with the new group
    await page.getByRole('button', { name: 'Layers' }).click()
    await page.waitForTimeout(600)
    await shot(page, 'layers_panel', t)
    await page.keyboard.press('Escape')
    // switch them off again (the toggles are kept in this browser only)
    await page.getByRole('button', { name: 'Layers' }).click()
    await page.getByRole('switch', { name: 'Zones' }).click(); await page.getByRole('switch', { name: 'Wards' }).click()
    await page.context().close()
  },
  /** the ward filter and the side panel's counts by zone and ward */
  async ward(t) {
    const page = await open(t, { allowMap: true })
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(9000)
    await page.getByRole('button', { name: 'What stands out' }).click()
    await page.waitForTimeout(1500)
    await page.getByRole('region', { name: 'By zone and ward' }).scrollIntoViewIfNeeded().catch(() => {})
    await page.locator('section[aria-label="By zone and ward"]').scrollIntoViewIfNeeded()
    await page.waitForTimeout(800)
    console.log(`  ward panel [${t}]: "${flat(await page.locator('section[aria-label="By zone and ward"]').innerText()).slice(0, 220)}"`)
    await shot(page, 'ward_side_panel_counts', t)
    await page.getByRole('button', { name: 'Close panel (Esc)' }).click()
    await page.getByRole('button', { name: 'Filter by ward' }).click()
    await page.getByRole('menuitem', { name: /Ward 30/ }).click()
    await page.waitForTimeout(3500)
    const ribbon = flat(await page.getByRole('toolbar', { name: /Key figures/ }).innerText())
    console.log(`  ward filter Ward 30 [${t}]: key numbers "${ribbon.slice(0, 140)}"`)
    await shot(page, 'ward_filter_ward30', t)
    await page.getByRole('button', { name: /Ward filter: Ward 30/ }).click()
    await page.getByRole('menuitem', { name: /Ward 29/ }).click()
    await page.waitForTimeout(3000)
    console.log(`  ward filter Ward 29 [${t}]: key numbers "${flat(await page.getByRole('toolbar', { name: /Key figures/ }).innerText()).slice(0, 140)}"`)
    await shot(page, 'ward_filter_ward29', t)
    await page.getByRole('button', { name: 'Clear the ward filter' }).click()
    await page.context().close()
  },
  /** Orders: "auto: Ward 29 · Revenue", the Needs a person list, the ward filter */
  async orders(t) {
    const page = await open(t)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(2500)
    await goPage(page, 'Orders')
    const auto = page.locator('[data-route-rule]').filter({ hasText: 'auto: Ward 29 · Revenue' }).first()
    await auto.waitFor({ timeout: 20000 })
    console.log(`  orders [${t}]: tiles "${flat(await page.getByLabel('Counts by status').innerText())}"`)
    await auto.scrollIntoViewIfNeeded()
    await page.evaluate(() => { const el = document.querySelector('[data-route-rule]'); el?.closest('tr')?.scrollIntoView({ block: 'center' }) })
    await page.waitForTimeout(500)
    await shot(page, 'orders_list_auto_label', t)
    await auto.click()
    await page.waitForTimeout(2500)
    console.log(`  order detail [${t}]: "${flat(await page.getByLabel('Work order', { exact: true }).innerText()).slice(0, 260)}"`)
    await shot(page, 'orders_detail_auto', t)
    await page.getByRole('button', { name: /^All$/ }).first().click().catch(() => {})
    await page.getByRole('button', { name: /No person/ }).first().click()
    await page.waitForTimeout(2000)
    const first = page.getByRole('table', { name: 'Work orders' }).locator('tbody tr').first()
    await first.click().catch(() => {})
    await page.waitForTimeout(2500)
    console.log(`  needs a person [${t}]: "${flat(await page.getByLabel('Work order', { exact: true }).innerText().catch(() => '')).slice(0, 260)}"`)
    await shot(page, 'orders_needs_a_person', t)
    await page.getByRole('button', { name: /^All$/ }).first().click().catch(() => {})
    await page.waitForTimeout(800)
    await page.getByLabel('Ward', { exact: true }).selectOption({ label: /Ward 29/ as unknown as string }).catch(async () => {
      const v = await page.getByLabel('Ward', { exact: true }).locator('option', { hasText: 'Ward 29' }).first().getAttribute('value')
      if (v) await page.getByLabel('Ward', { exact: true }).selectOption(v)
    })
    await page.waitForTimeout(2000)
    await shot(page, 'orders_ward_filter', t)
    await page.context().close()
  },
  /** Settings: wards per Field user (Head office, then the zonal office with the ward picker open) */
  async settings(t) {
    let page = await open(t)
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(2500)
    await goPage(page, 'Settings')
    await page.getByRole('combobox', { name: /Zone of Ward 29/ }).waitFor({ timeout: 30_000 })
    await shot(page, 'settings_head_areas_zone_rule', t)
    await page.locator('#users').scrollIntoViewIfNeeded()
    await page.waitForTimeout(800)
    await shot(page, 'settings_head_wards', t)
    await page.locator('#add-user').scrollIntoViewIfNeeded()
    await page.getByLabel('Password', { exact: true }).fill('weakpass')
    await page.getByLabel('Full name').click()
    await page.waitForTimeout(500)
    console.log(`  settings add-user password hint [${t}]: "${flat(await page.locator('#pw-rule').innerText())}"`)
    await shot(page, 'settings_head_add_user_password_rule', t)
    await page.context().close()
    page = await open(t)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(2500)
    await goPage(page, 'Settings')
    await page.getByRole('button', { name: /Wards covered by North Bill Collector 1/ }).click()
    await page.waitForTimeout(800)
    await shot(page, 'settings_zonal_ward_picker', t)
    await page.keyboard.press('Escape')
    await page.context().close()
  },
}

/** the Platform admin adds Salem: ONCE (the real run), both themes from the same screen */
async function salem() {
  const page = await open('night')
  await signIn(page, 'platform.admin')
  await page.waitForTimeout(2500)
  await shot(page, 'platform_corporations_before', 'night')
  await page.getByPlaceholder('e.g. Salem').fill('Salem')
  await page.getByPlaceholder('Full name').fill('Salem Commissioner (demo)')
  await page.getByRole('button', { name: 'Add the city' }).click()
  const result = page.getByLabel('Result')
  await result.waitFor({ timeout: 600_000 }).catch(() => {})
  if (!(await result.isVisible())) {
    console.log(`  salem: no result: "${flat(await page.locator('#add-city').innerText().catch(() => ''))}"`)
    await shot(page, 'platform_add_city_error', 'night')
    await page.context().close()
    return
  }
  // keep the temporary password ONLY in the git-ignored local file; mask it in the picture
  const pw = (await page.locator('[aria-label="Temporary password"] .select-all').innerText()).trim()
  const known = JSON.parse(readFileSync(SECRETS, 'utf-8'))
  known['salem.commissioner'] = { password: pw, role: 'Head office (temporary password, to change at the first sign-in)' }
  writeFileSync(SECRETS + '.tmp', JSON.stringify(known, null, 2) + '\n'); renameSync(SECRETS + '.tmp', SECRETS)
  await page.evaluate(() => { const el = document.querySelector('[aria-label="Temporary password"] .select-all') as HTMLElement; el.textContent = '•'.repeat(16) + '  (masked in this picture)' })
  console.log(`  salem summary: "${flat(await page.locator('[data-summary]').innerText())}"`)
  for (const li of await page.getByLabel('Checklist').locator('li').all()) console.log(`    ${flat(await li.innerText())}`)
  console.log(`  salem map data: "${flat(await page.getByLabel('Map data').innerText())}"`)
  await page.getByLabel('Result').scrollIntoViewIfNeeded()
  await shot(page, 'platform_add_city_salem', 'night')
  await page.evaluate((vars) => { for (const [k, v] of Object.entries(vars)) { if (k === 'colorScheme') document.documentElement.style.colorScheme = v; else document.documentElement.style.setProperty(k, v) } document.documentElement.dataset.mode = 'daylight' }, cssVars('daylight') as Record<string, string>)
  await page.waitForTimeout(500)
  await shot(page, 'platform_add_city_salem', 'day')
  await page.context().close()
  await salemAfter()
}

/** after Salem was added: the corporations list and salem.commissioner's first sign-in (nothing submitted) */
async function salemAfter() {
  Object.assign(PW, JSON.parse(readFileSync(SECRETS, 'utf-8')))
  for (const t of THEMES) {
    const p2 = await open(t)
    await signIn(p2, 'platform.admin')
    await p2.waitForTimeout(2500)
    await shot(p2, 'platform_corporations_after', t)
    await p2.context().close()
    const p3 = await open(t)
    await signIn(p3, 'salem.commissioner')
    await p3.waitForTimeout(1500)
    console.log(`  salem.commissioner first sign-in [${t}]: "${flat(await p3.locator('main').innerText()).slice(0, 160)}"`)
    await shot(p3, 'salem_commissioner_choose_password', t)
    await p3.context().close()
  }
}

browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })   // deck.gl needs the GPU
const want = process.argv.slice(2)
for (const k of want.length ? want : [...Object.keys(SHOTS), 'salem']) {
  if (k === 'salem') { console.log('salem'); await salem(); continue }
  if (k === 'salem-after') { console.log('salem-after'); await salemAfter(); continue }
  for (const t of THEMES) { console.log(`${k} ${t}`); await SHOTS[k](t) }
}
await browser.close()
console.log(`Maps JS map loads: ${mapLoads}`)
