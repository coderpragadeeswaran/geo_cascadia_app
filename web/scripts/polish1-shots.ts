/** D72 (polish1) screenshots, Night and Daylight → docs/screenshots/polish1/:
 *  - each role's first screen at 1366×768 (Head office Coimbatore and Tiruppur, Zonal North, Zonal South = the empty
 *    state, Field), the Head office map with the outside-the-corporation dimming (zoomed out on the same page);
 *  - the Field app: the list and the four steps at 390×844, and the same flow on a desktop (nothing is submitted);
 *  - the account menu (Explore with a side panel open, and on a page), a page a role may not open;
 *  - Settings / Audit / Orders after the design pass, and an open list on Audit and on Settings (a native drop-down is
 *    drawn by the system outside the page and never appears in a screenshot, so the list is shown opened in place with
 *    the same option colours);
 *  - Under the Hood: the sign funnel and the Compare view that overflowed before.
 *  Sign-in through the real form; passwords from data/org/demo_users.local.json (never printed). Google: every host is
 *  blocked except on the map shots, where the Maps JS map may load (Street View, Places and Geocoding stay blocked).
 *  Prints the map loads. MSYS_NO_PATHCONV=1 npx tsx scripts/polish1-shots.ts [shot …] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = '../docs/screenshots/polish1'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
// the map itself: its script, vector tiles and the Map ID's cloud style (mapsresources-pa: styling only, no imagery)
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com|mapsresources-pa\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

let mapLoads = 0, blocked = 0
let browser: Browser
type Theme = 'night' | 'day'
async function open(theme: Theme, opts: { allowMap?: boolean; phone?: boolean; area?: string; tourSeen?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: opts.phone ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    deviceScaleFactor: opts.phone ? 2 : 1, isMobile: !!opts.phone, hasTouch: !!opts.phone })
  await ctx.addInitScript(([m, a, seen]) => {
    localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1')
    if (seen) localStorage.setItem('gc.fieldTourSeen', '1')
    if (a) localStorage.setItem('gc.area', JSON.stringify(a))
  }, [theme === 'day' ? 'daylight' : 'night', opts.area ?? '', opts.tourSeen !== false] as const)
  await ctx.addInitScript('window.__name = (f) => f')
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
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.getByLabel('User name').fill(user)
  await page.getByLabel('Password').fill(PW[user].password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('form', { name: 'Sign in' }).waitFor({ state: 'detached', timeout: 60_000 })
  if (hash) { await page.goto(APP + hash, { waitUntil: 'domcontentloaded' }) }
}
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const shot = (page: Page, name: string, theme: Theme) => page.screenshot({ path: `${OUT}/${name}_${theme}.png` })
/** a small generated JPEG for the Field photo step (says it is a test image) */
async function testPhoto(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480
    const g = c.getContext('2d')!; g.fillStyle = '#3a4152'; g.fillRect(0, 0, 640, 480)
    g.fillStyle = '#ffc27a'; g.font = '28px sans-serif'; g.fillText('TEST photo (screenshot script)', 40, 80)
    g.fillStyle = '#e6e8ee'; g.fillText('generated, not taken on site', 40, 130)
    return c.toDataURL('image/jpeg', 0.8).split(',')[1]
  })
  return { name: 'test.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') }
}
async function waitMapIdle(page: Page, ms = 9000) { await page.waitForTimeout(ms) }

const SHOTS: Record<string, (t: Theme) => Promise<void>> = {
  /** each role's first screen (the map ones load Google's map once each) */
  async first(t) {
    for (const [user, map] of [['coimbatore.commissioner', true], ['tiruppur.commissioner', true], ['north.zonal', true], ['south.zonal', true]] as const) {
      const page = await open(t, { allowMap: map, area: 'ward29' })            // a previous user's area: the app must not use it
      await signIn(page, user)
      await waitMapIdle(page, 11000)
      const cam = await page.evaluate(() => { const m = (window as unknown as { __gcMap?: { getCenter(): { toJSON(): unknown } | undefined; getZoom(): number | undefined; setZoom(z: number): void } }).__gcMap; return m ? { c: m.getCenter()?.toJSON(), z: m.getZoom() } : null })
      const top = flat(await page.locator('header').first().innerText().catch(() => ''))
      console.log(`  first ${user} [${t}]: camera ${JSON.stringify(cam)} | top bar "${top.slice(0, 120)}"`)
      await shot(page, `first_${user.replace('.', '_')}`, t)
      if (user === 'coimbatore.commissioner') {                                 // the dimming and its label, zoomed out
        await page.evaluate(() => { const m = (window as unknown as { __gcMap?: { getCenter(): { toJSON(): unknown } | undefined; getZoom(): number | undefined; setZoom(z: number): void } }).__gcMap; if (m) m.setZoom((m.getZoom() ?? 11) - 1.3) })
        await page.waitForTimeout(3500)
        await shot(page, 'head_outside_dimming', t)
        // Analyse: a click outside the corporation
        await page.getByRole('button', { name: /Analyse/ }).first().click()
        await page.waitForTimeout(600)
        const box = page.locator('[data-map-stage]')
        const bb = await box.boundingBox()
        if (bb) await page.mouse.click(bb.x + 40, bb.y + bb.height - 120)
        await page.waitForTimeout(1500)
        const msg = flat(await page.locator('[role="status"]').filter({ hasText: 'outside' }).first().innerText().catch(() => '(no message)'))
        console.log(`  Analyse outside [${t}]: "${msg}"`)
        await shot(page, 'head_analyse_outside', t)
      }
      await page.context().close()
    }
    const page = await open(t)
    await signIn(page, 'north.field1', '#/hood')                                 // an old address: Field still lands on #/field
    await page.waitForTimeout(3500)
    console.log(`  first north.field1 [${t}]: url ${page.url()}`)
    await shot(page, 'first_north_field1', t)
    await page.context().close()
  },
  /** Field: the list and the four steps on a phone, then on a desktop; nothing is submitted */
  async field(t) {
    for (const phone of [true, false]) {
      const page = await open(t, { phone })
      await signIn(page, 'north.field1')
      await page.waitForTimeout(2500)
      const tag = phone ? 'phone' : 'desktop'
      await shot(page, `field_${tag}_list`, t)
      await page.getByRole('list', { name: 'Site visits to do' }).getByRole('button').first().click()
      await page.getByText('Step 1 of 4').waitFor({ timeout: 60_000 }); await page.waitForTimeout(2500)
      await shot(page, `field_${tag}_step1_find`, t)
      const head = flat(await page.locator('main').innerText()).slice(0, 160)
      console.log(`  field ${tag} [${t}] step 1: "${head}"`)
      await page.getByRole('button', { name: /^Next/ }).click(); await page.waitForTimeout(600)
      await shot(page, `field_${tag}_step2_answer`, t)
      await page.getByRole('radio', { name: 'Different' }).click()
      await page.getByRole('button', { name: 'More floors' }).click()
      await page.getByRole('button', { name: 'One floor more' }).click()
      await page.getByRole('button', { name: 'Now a shop' }).click()
      await page.waitForTimeout(400)
      await shot(page, `field_${tag}_step2_different`, t)
      await page.getByRole('button', { name: /^Next/ }).click(); await page.waitForTimeout(600)
      await shot(page, `field_${tag}_step3_photo`, t)
      await page.getByRole('button', { name: /^Next/ }).click(); await page.waitForTimeout(600)
      const miss = flat(await page.locator('#wo-missing').innerText().catch(() => '(none)'))
      const dis = await page.getByRole('button', { name: /Submit visit/ }).isDisabled()
      console.log(`  field ${tag} [${t}] step 4 without a photo: submit disabled ${dis} · "${miss}"`)
      await shot(page, `field_${tag}_step4_missing`, t)
      await page.getByRole('button', { name: 'Take a photo (step 3)' }).click()   // the missing-item link goes back to step 3
      await page.locator('input[type=file]').setInputFiles(await testPhoto(page))
      await page.waitForTimeout(600)
      await shot(page, `field_${tag}_step3_photo_taken`, t)
      await page.getByRole('button', { name: /^Next/ }).click(); await page.waitForTimeout(600)
      console.log(`  field ${tag} [${t}] step 4 with the photo: submit disabled ${await page.getByRole('button', { name: /Submit visit/ }).isDisabled()}`)
      await shot(page, `field_${tag}_step4_ready`, t)
      await page.context().close()
    }
    // the short tour (first visit) and the Electrical user's list
    const page = await open(t, { phone: true, tourSeen: false })
    await signIn(page, 'north.electrical1')
    await page.waitForTimeout(2500)
    await shot(page, 'field_phone_tour', t)
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    await shot(page, 'field_phone_electrical_list', t)
    await page.context().close()
  },
  /** the account menu on Explore with a side panel open (map blocked) and on Orders; a page a role may not open */
  async account(t) {
    const page = await open(t)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(4000)
    await page.getByRole('button', { name: 'What stands out' }).click().catch(() => {})
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: /Account:/ }).first().click()
    await page.waitForTimeout(600)
    const box = await page.getByRole('dialog').first().boundingBox().catch(() => null)
    console.log(`  account menu [${t}]: panel ${JSON.stringify(box)} (fits 1366×768: ${!!box && box.x + box.width <= 1366 && box.y + box.height <= 768})`)
    await shot(page, 'account_menu_explore_panel', t)
    await page.keyboard.press('Escape')
    await page.goto(APP + '#/workorders', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500)
    await page.getByRole('button', { name: /Account:/ }).first().click(); await page.waitForTimeout(600)
    await shot(page, 'account_menu_orders', t)
    await page.keyboard.press('Escape')
    for (const h of ['hood', 'trust', 'jobs', 'settings']) {
      await page.goto(APP + `#/${h}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1200)
      console.log(`  north.zonal #/${h} [${t}]: "${flat(await page.getByRole('alert').first().innerText().catch(() => '?'))}"`)
    }
    await shot(page, 'not_allowed_zonal_settings', t)
    const rail = flat(await page.getByRole('navigation', { name: 'Sections' }).innerText())
    console.log(`  north.zonal rail [${t}]: ${rail}`)
    await page.context().close()
  },
  /** Settings / Audit / Orders after the design pass, with an open list on Audit and Settings */
  async pages(t) {
    const page = await open(t)
    await signIn(page, 'coimbatore.commissioner', '#/settings')
    await page.waitForTimeout(3000)
    await shot(page, 'settings', t)
    await page.locator('#add-user').scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
    await shot(page, 'settings_add_user', t)
    await page.evaluate(() => { const s = document.querySelector('select[aria-label^="Department of"]') as HTMLSelectElement | null; if (s) { s.size = s.options.length; s.style.height = 'auto' } })
    await page.locator('select[aria-label^="Department of"]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
    await shot(page, 'settings_list_open', t)
    await page.goto(APP + '#/audit', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(3500)
    await shot(page, 'audit', t)
    await page.evaluate(() => { const s = Array.from(document.querySelectorAll('select')).find((x) => x.getAttribute('aria-label') === 'Role') as HTMLSelectElement | undefined; if (s) { s.size = s.options.length; s.style.height = 'auto'; s.style.position = 'relative'; s.style.zIndex = '5' } })
    await page.waitForTimeout(300)
    await shot(page, 'audit_role_list_open', t)
    await page.goto(APP + '#/workorders', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(3500)
    await shot(page, 'orders_head', t)
    await page.getByRole('row').filter({ hasText: 'WO-N-0007' }).click(); await page.waitForTimeout(2500)
    await shot(page, 'orders_head_detail', t)
    await page.goto(APP + '#/workorders/notices', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(3000)
    await shot(page, 'notice_list', t)
    await page.context().close()
    const z = await open(t)
    await signIn(z, 'north.zonal', '#/workorders')
    await z.waitForTimeout(3500)
    await shot(z, 'orders_zonal', t)
    await z.getByRole('row').filter({ hasText: 'WO-N-0001' }).click(); await z.waitForTimeout(2500)
    await shot(z, 'orders_zonal_detail', t)
    const opts = await z.locator('select[aria-label="Assign to"] option').allInnerTexts().catch(() => [])
    console.log(`  orders zonal WO-N-0001 (Revenue) [${t}]: assign-to offers ${JSON.stringify(opts)}`)
    await z.context().close()
  },
  /** Under the Hood: the sign funnel (Ward 29) and the Compare view after the fixes */
  async hood(t) {
    const page = await open(t, { area: 'ward29' })
    await signIn(page, 'coimbatore.commissioner', '#/hood/signs')
    await page.waitForTimeout(5000)
    await shot(page, 'hood_signs_funnel_after', t)
    await page.goto(APP + '#/hood/compare', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(4000)
    await page.evaluate(() => document.querySelectorAll('.overflow-y-auto').forEach((e) => { (e as HTMLElement).scrollTop = 0 }))
    await page.mouse.wheel(0, 240); await page.waitForTimeout(600)
    await shot(page, 'hood_compare_after', t)
    await page.context().close()
    const tr = await open(t, { area: 'trichy_bharathidasan_salai' })
    await signIn(tr, 'trichy.commissioner', '#/hood/osm')
    await tr.waitForTimeout(5000)
    await shot(tr, 'hood_osm_after_trichy', t)
    await tr.context().close()
  },
}

const want = process.argv.slice(2)
browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })   // deck.gl needs the GPU
for (const [name, fn] of Object.entries(SHOTS)) {
  if (want.length && !want.includes(name)) continue
  for (const t of ['night', 'day'] as const) {
    console.log(`${name} [${t}]`)
    await fn(t)
  }
}
await browser.close()
console.log(`Google Maps JS loads: ${mapLoads} · blocked Google requests: ${blocked}`)
