/** NOTE (D77): the landing page was replaced; the "landing" and "demo" parts below click the old "Try the demo" button and
 *  no longer run — the new page is checked by scripts/landing-v2-shots.ts.
 *  D74 (branch landing) screenshots → docs/screenshots/landing/, Night and Daylight:
 *  - landing: the signed-out start screen at 1366 × 768 and 390 × 844 (top, scrolled, Sign in panel, Try the demo, the
 *    Tamil note); measures horizontal overflow; the numbers on screen vs GET /public/showcase;
 *  - demo: Head office (Explore with the Demo badge, Settings with a refused change, Review's photo placeholder), Zonal
 *    office North (Explore, "Request analysis" picked and refused on Send), Field North at 390 × 844 and desktop (list,
 *    step 1 with no photo); counts every Street View request the page TRIED (all blocked; must be 0);
 *  - requests: north.zonal requests a street on the map (real, test copy), Head office sees the badge and the page,
 *    approves it (Open in Analyse appears; nothing is started);
 *  - border: Orders → WO-N-0011 "On the Ward 29 / Ward 30 border — confirm ward" (north.zonal; nothing clicked),
 *    What stands out › By zone and ward with the confirm line (Head office);
 *  - settings: Zones card, Areas and zones, Reset password popover (nothing saved);
 *  - polish: Zonal rail + #/hood + #/trust (Head office only), the tour's step count per role, Under the Hood sections.
 *  Sign-in through the real panel; passwords from data/org/demo_users.local.json (never printed). Google: blocked
 *  everywhere except the Maps JS map on the map shots (Street View, Places, Geocoding always blocked).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/landing-shots.ts [landing demo requests border settings polish] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const API = process.env.API_URL ?? 'http://localhost:8000'
const OUT = '../docs/screenshots/landing'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com|mapsresources-pa\.googleapis\.com)$/
const STREETVIEW = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|thumbnail/i
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|\/place|Place|Autocompl|Geocod|geocode|thumbnail/i

/** a point on a named street inside North zone (Ward 29): set from GET /requests/check before the shots */
let NAMED: [number, number] = [11.032297, 76.979093]   // Ganapathy - Avarampalayam Road, Ward 29
let mapLoads = 0
let svTried = 0
let browser: Browser
type Theme = 'night' | 'day'
const THEMES: Theme[] = ['night', 'day']
const DESK = { width: 1366, height: 768 }
const PHONE = { width: 390, height: 844 }

async function open(theme: Theme, o: { allowMap?: boolean; size?: { width: number; height: number } } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: o.size ?? DESK, deviceScaleFactor: 1, hasTouch: o.size === PHONE, isMobile: o.size === PHONE })
  await ctx.addInitScript((m) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.fieldTourSeen', '1') },
    theme === 'day' ? 'daylight' : 'night')
  await ctx.addInitScript('window.__name = (f) => f')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (STREETVIEW.test(u.pathname + u.search)) svTried++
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
const shot = (page: Page, name: string, t: Theme) => page.screenshot({ path: `${OUT}/${name}_${t}.png` })
const flat = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim()

async function landing(page: Page) {
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
}
async function signIn(page: Page, user: string) {
  await landing(page)
  await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
  const form = page.getByRole('form', { name: 'Sign in' })
  await form.getByLabel('User name').fill(user)
  await form.getByLabel('Password').fill(PW[user].password)
  await form.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}
async function demo(page: Page, which: RegExp) {
  await landing(page)
  await page.getByRole('button', { name: 'Try the demo' }).click()
  await page.getByRole('dialog', { name: 'Try the demo' }).getByRole('button', { name: which }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}
async function rail(page: Page, name: string) { await page.getByRole('button', { name, exact: true }).first().click(); await page.waitForTimeout(2200) }
async function apiAs(user: string) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password: PW[user].password }) })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]
  return (path: string, init: RequestInit = {}) => fetch(`${API}${path}`, { ...init, headers: { ...(init.headers ?? {}), cookie, 'Content-Type': 'application/json' } }).then((x) => x.json())
}
/** centre the map on a point and click there (the map's own click: Request analysis picks that point) */
async function clickMapAt(page: Page, lat: number, lng: number) {
  await page.evaluate(([la, lo]) => { const m = (window as unknown as { __gcMap?: { moveCamera(o: unknown): void } }).__gcMap; m?.moveCamera({ center: { lat: la, lng: lo }, zoom: 17.2, tilt: 0, heading: 0 }) }, [lat, lng])
  await page.waitForTimeout(1800)
  const box = await page.locator('[data-map-stage]').boundingBox()
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

const SHOTS: Record<string, (t: Theme) => Promise<void>> = {
  async landing(t) {
    const show = await (await fetch(`${API}/public/showcase`)).json() as { numbers: { label: string; value: number }[] }
    for (const [size, tag] of [[DESK, 'desktop'], [PHONE, 'phone']] as const) {
      const page = await open(t, { size })
      await landing(page)
      await page.waitForTimeout(2500)
      const m = await page.evaluate(() => {
        const el = document.querySelector('[data-landing]') as HTMLElement
        const nums = [...document.querySelectorAll('[aria-label="Ward 29 key numbers"] dd')].map((d) => d.textContent)
        return { overflowX: el.scrollWidth - el.clientWidth, nums, height: el.scrollHeight }
      })
      console.log(`  landing ${tag} [${t}]: horizontal overflow ${m.overflowX}px · numbers on screen ${m.nums.join(' · ')} · API ${show.numbers.map((n) => n.value).join(' · ')} · page height ${m.height}`)
      await shot(page, `landing_${tag}`, t)
      await page.locator('[data-landing]').evaluate((e) => { e.scrollTop = e.scrollHeight })
      await page.waitForTimeout(500)
      await shot(page, `landing_${tag}_bottom`, t)
      await page.locator('[data-landing]').evaluate((e) => { e.scrollTop = 0 })
      await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
      await page.waitForTimeout(500)
      await shot(page, `landing_${tag}_signin`, t)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Try the demo' }).click()
      await page.waitForTimeout(500)
      if (tag === 'phone') await page.getByRole('dialog', { name: 'Try the demo' }).scrollIntoViewIfNeeded()
      await shot(page, `landing_${tag}_demo_choice`, t)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'தமிழ்' }).click()
      await page.waitForTimeout(300)
      console.log(`  tamil note [${tag}]: “${flat(await page.getByRole('status').first().textContent())}”`)
      if (tag === 'desktop') await page.locator('header').screenshot({ path: `${OUT}/landing_tamil_note_${t}.png` })
      await page.context().close()
    }
  },
  async demo(t) {
    // Head office
    let page = await open(t, { allowMap: true })
    await demo(page, /Head office/)
    await page.waitForTimeout(9000)
    console.log(`  demo head [${t}]: badge “${flat(await page.locator('[data-demo-badge]').first().textContent())}”`)
    await shot(page, 'demo_head_explore', t)
    await rail(page, 'Settings')
    await page.getByRole('button', { name: 'Switch off' }).first().click()
    await page.waitForTimeout(1200)
    console.log(`  demo head write: “${flat(await page.getByRole('status').first().textContent())}”`)
    await shot(page, 'demo_head_settings_refused', t)
    await rail(page, 'Review')
    await page.waitForTimeout(2500)
    console.log(`  demo photo placeholder shown: ${await page.locator('[data-demo-photo]').count()}`)
    await shot(page, 'demo_head_review_no_photo', t)
    await page.getByRole('button', { name: 'Exit demo' }).first().click()
    await page.locator('[data-landing]').waitFor({ timeout: 30_000 })
    await page.context().close()
    // Zonal office North: Request analysis on the map, refused on Send
    page = await open(t, { allowMap: true })
    await demo(page, /Zonal office/)
    await page.waitForTimeout(9000)
    await shot(page, 'demo_zonal_explore', t)
    await page.getByRole('button', { name: 'Request analysis' }).click()
    await clickMapAt(page, NAMED[0], NAMED[1])
    await page.waitForTimeout(2500)
    console.log(`  demo zonal request card: “${flat(await page.locator('[data-request-card]').textContent()).slice(0, 140)}”`)
    await page.getByRole('button', { name: 'Send to Head office' }).click().catch(() => undefined)
    await page.waitForTimeout(1200)
    console.log(`  demo zonal send: “${flat(await page.locator('[data-request-card] [role=alert]').first().textContent().catch(() => ''))}”`)
    await shot(page, 'demo_zonal_request_refused', t)
    await page.context().close()
    // Field North: phone and desktop
    for (const [size, tag] of [[PHONE, 'phone'], [DESK, 'desktop']] as const) {
      page = await open(t, { size })
      await demo(page, /Field/)
      await page.waitForTimeout(3000)
      await shot(page, `demo_field_${tag}_list`, t)
      await page.getByRole('button', { name: /8th Street, Ganapathy/ }).first().click()
      await page.locator('[data-demo-photo]').first().waitFor({ timeout: 20_000 }).catch(() => undefined)
      await page.waitForTimeout(800)
      console.log(`  demo field ${tag}: photo placeholder ${await page.locator('[data-demo-photo]').count()}, url ${page.url().replace(APP, '/')}`)
      await shot(page, `demo_field_${tag}_step1`, t)
      await page.context().close()
    }
  },
  async requests(t) {
    // north.zonal asks for a street on the map (once, Night only); Head office sees the badge, the page and approves
    let page: Page
    if (t === 'night' && !process.env.SKIP_CREATE) {
      page = await open(t, { allowMap: true })
      await signIn(page, 'north.zonal')
      await page.waitForTimeout(9000)
      await page.getByRole('button', { name: 'Request analysis' }).click()
      await page.waitForTimeout(600)
      await shot(page, 'request_zonal_start', t)
      await clickMapAt(page, 11.0168, 76.9558)              // outside North zone: refused
      await page.waitForTimeout(2500)
      console.log(`  request outside the zone: “${flat(await page.locator('[data-request-card]').textContent()).slice(0, 160)}”`)
      await shot(page, 'request_zonal_outside', t)
      await clickMapAt(page, NAMED[0], NAMED[1])
      await page.waitForTimeout(2500)
      await page.getByLabel('Note for Head office (optional)').fill('New shops on this stretch since the last survey')
      await shot(page, 'request_zonal_picked', t)
      await page.getByRole('button', { name: 'Send to Head office' }).click()
      await page.getByText(/Sent to Head office/).waitFor({ timeout: 20_000 })
      await page.waitForTimeout(500)
      console.log(`  request sent: “${flat(await page.locator('[data-request-card]').textContent()).slice(0, 160)}”`)
      await shot(page, 'request_zonal_sent', t)
      await page.context().close()
    }
    page = await open(t)
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(3000)
    await rail(page, 'Analysis requests')
    console.log(`  head requests [${t}]: rail badge “${flat(await page.getByRole('button', { name: 'Analysis requests' }).textContent())}”`)
    await shot(page, 'requests_head_waiting', t)
    if (t === 'night' && await page.getByRole('button', { name: 'Approve', exact: true }).count()) {
      await page.getByRole('button', { name: 'Approve', exact: true }).first().click()
      await page.getByRole('button', { name: 'Open in Analyse' }).first().waitFor({ timeout: 20_000 })
      await page.waitForTimeout(400)
    }
    await shot(page, 'requests_head_approved', t)
    await page.context().close()
    page = await open(t)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(2500)
    await rail(page, 'Analysis requests')
    await shot(page, 'requests_zonal', t)
    await page.context().close()
  },
  async border(t) {
    let page = await open(t)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(2500)
    await rail(page, 'Work orders')
    await page.getByRole('button', { name: /^No person/ }).click().catch(() => undefined)
    await page.waitForTimeout(1200)
    await page.getByText('WO-N-0011').first().click()
    await page.waitForTimeout(2000)
    console.log(`  WO-N-0011 [${t}]: “${flat(await page.locator('[data-confirm-ward]').textContent())}”`)
    await shot(page, 'border_wo_n_0011_confirm_ward', t)
    await page.context().close()
    page = await open(t, { allowMap: true })
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(9000)
    await page.getByRole('button', { name: /What stands out|Findings/ }).first().click().catch(() => undefined)
    await page.waitForTimeout(2500)
    const sec = page.getByRole('region', { name: 'By zone and ward' })
    await sec.scrollIntoViewIfNeeded().catch(() => undefined)
    await page.waitForTimeout(800)
    console.log(`  ward panel [${t}]: “${flat(await page.locator('[data-confirm-count]').textContent().catch(() => '(not found)'))}”`)
    await shot(page, 'border_by_zone_and_ward', t)
    await page.context().close()
  },
  async settings(t) {
    const page = await open(t)
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(2500)
    await rail(page, 'Settings')
    await page.getByRole('list', { name: 'Zones' }).waitFor({ timeout: 60_000 })
    await page.waitForTimeout(500)
    await shot(page, 'settings_zones', t)
    await page.getByRole('button', { name: 'Rename North zone' }).click()
    await page.waitForTimeout(300)
    await shot(page, 'settings_zone_rename', t)
    await page.getByRole('button', { name: 'Cancel' }).first().click()
    await page.locator('#users').scrollIntoViewIfNeeded()
    await page.getByRole('button', { name: /Reset the password of South Zone AC/ }).click()
    await page.waitForTimeout(400)
    await page.getByLabel('New temporary password').fill('weakpass')
    await page.getByLabel('New temporary password').blur()
    await page.waitForTimeout(300)
    await shot(page, 'settings_reset_password', t)
    const text = flat(await page.locator('[data-page-body]').textContent())
    console.log(`  settings [${t}]: file path or internal id on screen: ${/data\/|\.json|ccmc_|_unassigned|bcrypt/i.test(text)}`)
    await page.context().close()
  },
  async polish(t) {
    let page = await open(t)
    await signIn(page, 'north.zonal')
    await page.waitForTimeout(2500)
    const items = await page.locator('nav[aria-label="Sections"] button[aria-label]').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))
    console.log(`  zonal rail [${t}]: ${items.join(', ')}`)
    for (const h of ['hood', 'trust']) {
      await page.goto(`${APP}#/${h}`); await page.waitForTimeout(2500)
      console.log(`  zonal #/${h}: “${flat(await page.locator('[role=alert]').first().textContent())}”`)
      await shot(page, `zonal_${h}_refused`, t)
    }
    await page.goto(APP); await page.waitForTimeout(2500)
    await page.getByRole('button', { name: 'Guided tour' }).click(); await page.waitForTimeout(1500)
    console.log(`  zonal tour: “${flat(await page.locator('[role=dialog]').last().textContent()).slice(0, 120)}”`)
    await page.context().close()
    page = await open(t)
    await signIn(page, 'coimbatore.commissioner')
    await page.waitForTimeout(2500)
    await page.getByRole('button', { name: 'Guided tour' }).click(); await page.waitForTimeout(1500)
    console.log(`  head tour: “${flat(await page.locator('[role=dialog]').last().textContent()).slice(0, 120)}”`)
    await page.keyboard.press('Escape')
    await rail(page, 'Under the hood')
    await page.waitForTimeout(3000)
    const over = await page.evaluate(() => [...document.querySelectorAll('[data-page-body] *')].filter((e) => {
      const el = e as HTMLElement
      if (!el.textContent?.trim() || el.children.length) return false
      const p = el.parentElement!
      const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect()
      return r.width > 0 && (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'visible' || r.right > pr.right + 2)
    }).slice(0, 12).map((e) => `${(e.textContent ?? '').trim().slice(0, 40)} (+${Math.round(e.getBoundingClientRect().right - e.parentElement!.getBoundingClientRect().right)}px)`))
    console.log(`  hood text past its box [${t}]: ${over.length ? over.join(' | ') : 'none'}`)
    await shot(page, 'hood_top', t)
    await page.getByRole('tab', { name: /Compare all/ }).click()
    await page.waitForTimeout(3500)
    await shot(page, 'hood_compare', t)
    await page.locator('[data-page-body] *').evaluateAll((els) => els.forEach((e) => { const x = e as HTMLElement; if (x.scrollHeight > x.clientHeight + 40 && getComputedStyle(x).overflowY !== 'visible') x.scrollTop = 99999 }))
    await page.waitForTimeout(800)
    await shot(page, 'hood_compare_bottom', t)
    await page.context().close()
  },
}

;(async () => {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const want = process.argv.slice(2)
  for (const [k, f] of Object.entries(SHOTS)) {
    if (want.length && !want.includes(k)) continue
    for (const t of THEMES) {
      console.log(`${k} [${t}]`)
      try { await f(t) } catch (e) { console.log(`  FAILED ${k} [${t}]:`, (e as Error).message.split('\n')[0]) }
    }
  }
  await browser.close()
  console.log(`Google Maps JS map loads: ${mapLoads} · Street View requests tried by the page (all blocked): ${svTried}`)
})()
