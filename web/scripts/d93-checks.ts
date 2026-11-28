/** D93 click-through (API :8000 + the app on :5173): the Map's "Outside … Corporation" label clear of the key numbers
 *  (laptop 1366 × 768 + phone 390 × 844), Settings → Add user (empty "Choose …" dropdowns, the missing-fields note, the
 *  success / refusal message next to the form), City setup → Staff (same), and the OGC links keeping /api.
 *  Passwords from data/org/demo_users.local.json (never printed). Users it creates are named pytest.d93.* (is_test).
 *  npx tsx scripts/d93-checks.ts [map|phone|adduser|staff|ogc ...] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const OUT = '../docs/screenshots/d93'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
let browser: Browser
const problems: string[] = []
const ok = (cond: boolean, what: string) => { console.log(`  ${cond ? 'OK  ' : 'FAIL'} ${what}`); if (!cond) problems.push(what) }

async function open(phone = false, landscape = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: phone ? (landscape ? { width: 844, height: 390 } : { width: 390, height: 844 }) : { width: 1366, height: 768 }, ignoreHTTPSErrors: true,
    deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone })
  await ctx.addInitScript(() => { localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29')) })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push(`page error: ${e.message.slice(0, 160)}`))
  page.on('response', (r) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.url()}`) })
  return page
}
async function signIn(page: Page, user: string) {
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
  const form = page.getByRole('form', { name: 'Sign in' })
  await form.getByLabel('User name').fill(user)
  await form.getByLabel('Password', { exact: true }).fill(PW[user].password)
  await form.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
  await page.waitForTimeout(2500)
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200) }
}
type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** the label must not overlap any floating panel / key-number text on the map */
async function labelClear(page: Page, tag: string) {
  const label = page.locator('[data-outside-label]')
  await label.waitFor({ timeout: 30_000 }).catch(() => {})
  if (!(await label.count())) { ok(false, `${tag}: outside label shown`); return }
  const lb = await label.boundingBox()
  ok(!!lb, `${tag}: outside label on screen`)
  const hits = await page.evaluate((b) => {
    if (!b) return []
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll('[data-kpi-ribbon] *, [data-map-chrome] *, header *, nav *, [role="toolbar"] *'))) {
      const r = el.getBoundingClientRect(); const t = (el as HTMLElement).innerText?.trim()
      if (!t || r.width === 0 || el.children.length) continue
      if (r.x < b.x + b.width && b.x < r.x + r.width && r.y < b.y + b.height && b.y < r.y + r.height) out.push(t.slice(0, 40))
    }
    return out
  }, lb)
  ok(hits.length === 0, `${tag}: label overlaps nothing${hits.length ? ` (over: ${hits.join(' | ')})` : ''}`)
}

async function map() {
  console.log('MAP (laptop)')
  const page = await open()
  await signIn(page, 'coimbatore.commissioner')
  await page.waitForTimeout(6000)
  await page.screenshot({ path: `${OUT}/map_laptop.png` })
  await labelClear(page, 'laptop')
  // zoomed out to the whole city too
  for (let i = 0; i < 3; i++) { await page.mouse.move(700, 450); await page.mouse.wheel(0, 500); await page.waitForTimeout(900) }
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${OUT}/map_laptop_city.png` })
  await labelClear(page, 'laptop, zoomed out')
  await page.context().close()
}
async function phone() {
  // portrait (< 640 px) shows the Map as a list (no Google map, no label); landscape 844 x 390 has the full map
  console.log('MAP (phone, landscape 844 x 390)')
  const page = await open(true, true)
  await signIn(page, 'coimbatore.commissioner')
  await page.waitForTimeout(6000)
  await page.screenshot({ path: `${OUT}/map_phone.png` })
  await labelClear(page, 'phone')
  await page.context().close()
}

async function addUser() {
  console.log('SETTINGS → ADD USER')
  const page = await open()
  await signIn(page, 'coimbatore.commissioner')
  await page.goto(`${APP}#/settings`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  const form = page.locator('[data-add-user]')
  if (!(await form.count())) {                                   // the rail's Settings button
    await page.getByRole('link', { name: /Settings/ }).first().click().catch(() => {})
  }
  await form.waitFor({ timeout: 30_000 })
  await form.scrollIntoViewIfNeeded()
  const val = (k: string) => form.locator(`[data-nu="${k}"]`).inputValue()
  ok((await val('role')) === '' && (await val('zone')) === '' && (await val('title')) === '', 'dropdowns start empty (role, zone, title)')
  ok(await form.locator('[data-nu="add"]').isDisabled(), 'Add user off while fields are missing')
  ok(/Still needed: full name, user name, password, role/.test(await form.locator('[data-nu-missing]').innerText()), 'missing-fields note')
  await page.screenshot({ path: `${OUT}/adduser_empty.png`, fullPage: false })
  const uname = `pytest.d93.${Date.now() % 100000}`
  await form.locator('[data-nu="name"]').fill('D93 Test Collector')
  await form.locator('[data-nu="username"]').fill(uname)
  await form.locator('[data-nu="password"]').fill('Strong-test-pass-93!')
  await form.locator('[data-nu="role"]').selectOption('field')
  ok(/zone, department\./.test(await form.locator('[data-nu-missing]').innerText()), 'note names zone, department (title once a department is chosen)')
  await form.locator('[data-nu="zone"]').selectOption({ index: 1 })
  await form.locator('[data-nu="department"]').selectOption('revenue')
  await form.locator('[data-nu="title"]').selectOption({ index: 1 })
  ok(await form.locator('[data-nu="add"]').isEnabled(), 'Add user on once everything is chosen')
  const sent = page.waitForRequest((r) => r.url().endsWith('/org/users') && r.method() === 'POST')
  await form.locator('[data-nu="add"]').click()
  const body = JSON.parse((await sent).postData() ?? '{}')
  ok(!!body.zone_id && body.department === 'revenue' && !!body.title, `sent exactly what is shown (zone ${body.zone_id}, ${body.department}, ${body.title})`)
  const note = form.locator('[data-nu-note]')
  await note.waitFor({ timeout: 20_000 })
  const t = await note.innerText()
  ok((await note.getAttribute('data-nu-note')) === 'ok' && t.includes(`User added: D93 Test Collector (${uname})`), `success message: "${t.slice(0, 70)}"`)
  ok((await val('name')) === '' && (await val('role')) === '', 'form cleared')
  await page.screenshot({ path: `${OUT}/adduser_ok.png` })
  // a refusal: the same user name again -> the server's sentence next to the form
  await form.locator('[data-nu="name"]').fill('D93 Test Collector')
  await form.locator('[data-nu="username"]').fill(uname)
  await form.locator('[data-nu="password"]').fill('Strong-test-pass-93!')
  await form.locator('[data-nu="role"]').selectOption('zonal')
  await form.locator('[data-nu="zone"]').selectOption({ index: 1 })
  await form.locator('[data-nu="title"]').selectOption({ index: 1 })
  await form.locator('[data-nu="add"]').click()
  await page.locator('[data-nu-note="error"]').waitFor({ timeout: 20_000 })
  const e = await page.locator('[data-nu-note="error"]').innerText()
  ok(/taken/i.test(e), `refusal shown: "${e}"`)
  await page.screenshot({ path: `${OUT}/adduser_refused.png` })
  await page.context().close()
}

async function ogc() {
  console.log('OGC LINKS through /api')
  const page = await open()
  await signIn(page, 'coimbatore.commissioner')
  // a string, not a function: tsx adds __name() to named inner functions, which the page doesn't have
  const r = await page.evaluate(`(async () => {
    const k = await (await fetch('/api/gis/keys', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'pytest.d93 link check' }) })).json();
    const seen = [];
    const get = async (u) => { const res = await fetch(u); seen.push(res.status + ' ' + (res.headers.get('content-type') || '').split(';')[0] + ' ' + u.replace(/key=[^&]+/, 'key=…')); return res.ok ? res.json() : null; };
    const land = await get(k.qgis_url);
    const coll = await get(land.links.find((l) => l.rel === 'data').href);
    const b = coll.collections.find((c) => /building/.test(c.id));
    const items = await get(b.links.find((l) => l.rel === 'items').href + '&limit=2');
    const self = await get(items.links.find((l) => l.rel === 'self').href);
    const noKey = await fetch('/api/ogc/collections', { credentials: 'omit' }).then((x) => x.json());
    await fetch('/api/gis/keys/' + k.id, { method: 'DELETE', credentials: 'include' });
    return { qgis: k.qgis_url.replace(/key=[^&]+/, 'key=…'), seen, n: self && self.features ? self.features.length : 0, refusal: noKey.detail };
  })()`) as { qgis: string; seen: string[]; n: number; refusal: string }
  console.log('   ', r.qgis); r.seen.forEach((s: string) => console.log('   ', s))
  ok(r.qgis.includes('/api/ogc'), 'the key link has /api')
  ok(r.seen.every((s: string) => /^200 application\/(geo\+)?json .*\/api\/ogc/.test(s)), 'every followed link is JSON under /api/ogc')
  ok((r.n ?? 0) > 0, `items returned features (${r.n})`)
  ok(/Settings → Connect GIS software/.test(r.refusal ?? ''), `refusal: "${r.refusal}"`)
  await page.context().close()
}

async function staff() {
  console.log('CITY SETUP → STAFF (dropdowns + messages, nothing created)')
  const page = await open()
  await signIn(page, 'coimbatore.commissioner')
  await page.goto(`${APP}#/setup`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  await page.locator('[data-action="staff"], button:has-text("Add staff")').first().click({ timeout: 30_000 })
  const box = page.locator('[data-setup-staff]')
  await box.waitFor({ timeout: 20_000 })
  ok((await box.locator('[data-staff-role]').first().inputValue()) === '', 'staff role starts empty')
  ok((await box.locator('[data-staff-zone]').first().inputValue()) === '', 'staff zone starts empty')
  ok(await page.locator('[data-setup-add-staff]').isDisabled(), 'Add off while empty')
  ok(/Still needed: full name, role/.test(await page.locator('[data-staff-missing]').innerText()), 'staff missing note')
  await box.getByLabel('Full name').first().fill('D93 Staff Check')
  await box.locator('[data-staff-role]').first().selectOption('field')
  ok(/zone, department/.test(await page.locator('[data-staff-missing]').innerText()), 'staff note names zone, department')
  await page.screenshot({ path: `${OUT}/setup_staff.png` })
  await page.context().close()
}

/** Platform admin → Add a new corporation: Tiruchirappalli not offered, "Trichy" refused, then Find and add for a new
 *  small city (CITY, default Hosur; it CREATES that corporation in the test database). */
async function city() {
  console.log('CITY SETUP → NEW CORPORATION')
  const page = await open()
  await signIn(page, 'platform.admin')
  await page.locator('[data-add-corporation]').click({ timeout: 30_000 })
  const input = page.locator('[data-new-city]')
  await input.waitFor({ timeout: 20_000 })
  await page.waitForTimeout(1500)
  const list = await page.getByText(/Not on the platform yet/).innerText()
  console.log('   ', list.slice(0, 160))
  ok(!/Tiruchirappalli|Coimbatore|Madurai|Salem|Tiruppur/.test(list), 'cities already on the platform are not offered')
  await input.fill('Trichy')
  await page.locator('[data-new-city-add]').click()
  const refusal = page.getByText(/already on the platform/)
  await refusal.waitFor({ timeout: 30_000 })
  ok(/Tiruchirappalli City Municipal Corporation is already on the platform/.test(await refusal.innerText()), `duplicate refused: "${(await refusal.innerText()).slice(0, 90)}"`)
  await page.screenshot({ path: `${OUT}/city_duplicate.png` })
  const name = process.env.CITY ?? 'Hosur'
  await input.fill(name)
  const t0 = Date.now()
  await page.locator('[data-new-city-add]').click()
  const done = await Promise.race([
    page.locator('[data-new-city-result]').waitFor({ timeout: 240_000 }).then(() => 'added'),
    page.getByText(/Map server busy/).waitFor({ timeout: 240_000 }).then(() => 'busy'),
  ])
  console.log(`    ${name}: ${done} after ${Math.round((Date.now() - t0) / 1000)} s`)
  if (done === 'added') console.log('   ', (await page.locator('[data-new-city-result]').innerText()).replace(/\s+/g, ' ').slice(0, 400))
  ok(done === 'added', `Find and add ${name}`)
  await page.screenshot({ path: `${OUT}/city_added.png` })
  await page.context().close()
}

/** Run after the API sat idle (nothing else calling it) for 10 minutes: sign-in, Map, Orders and an OGC link must all
 *  load on the first try: no 5xx / 503, and no answer served from the offline copy (`offline: true`). */
async function idle() {
  console.log('AFTER 10 IDLE MINUTES: sign-in, Map, Orders, OGC on the first try')
  const page = await open()
  const bad: string[] = []
  page.on('response', async (r) => {
    if (!r.url().includes('/api/')) return
    if (r.status() >= 500) { bad.push(`${r.status()} ${new URL(r.url()).pathname}`); return }
    if ((r.headers()['content-type'] ?? '').includes('json')) {
      const b = await r.json().catch(() => null) as { offline?: boolean } | null
      if (b && b.offline === true) bad.push(`offline copy: ${new URL(r.url()).pathname}`)
    }
  })
  const t0 = Date.now()
  await signIn(page, 'coimbatore.commissioner')
  await page.waitForTimeout(5000)
  ok(!(await page.getByText(/didn.t answer|database is offline|offline data/i).count()), `Map loaded (${Math.round((Date.now() - t0) / 1000)} s incl. sign-in), no "didn't answer"`)
  await page.screenshot({ path: `${OUT}/idle_map.png` })
  await page.locator('[data-rail="workorders"]').click()
  await page.waitForTimeout(5000)
  ok(!(await page.getByText(/didn.t answer|database is offline|couldn.t load/i).count()), 'Orders loaded')
  await page.screenshot({ path: `${OUT}/idle_orders.png` })
  const r = await page.evaluate(`(async () => {
    const k = await (await fetch('/api/gis/keys', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'pytest.d93 idle check' }) })).json();
    const a = await fetch(k.qgis_url.replace('/ogc?', '/ogc/collections/buildings/items?limit=1&'));
    const n = a.ok ? (await a.json()).features.length : 0;
    await fetch('/api/gis/keys/' + k.id, { method: 'DELETE', credentials: 'include' });
    return { status: a.status, n };
  })()`) as { status: number; n: number }
  ok(r.status === 200 && r.n === 1, `OGC items link: ${r.status}, ${r.n} feature`)
  ok(bad.length === 0, `no failed or offline answers${bad.length ? `: ${bad.join(', ')}` : ''}`)
  await page.context().close()
}

const ALL: Record<string, () => Promise<void>> = { map, phone, adduser: addUser, staff, ogc, city, idle }
;(async () => {
  browser = await chromium.launch()
  const pick = process.argv.slice(2)
  for (const k of pick.length ? pick : Object.keys(ALL)) {
    try { await ALL[k]() } catch (e) { problems.push(`${k}: ${(e as Error).message.split('\n')[0]}`); console.log(`  FAIL ${k}: ${(e as Error).message.split('\n')[0]}`) }
  }
  await browser.close()
  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join('\n- ')}` : '\nall checks passed')
  process.exit(problems.length ? 1 : 0)
})()
