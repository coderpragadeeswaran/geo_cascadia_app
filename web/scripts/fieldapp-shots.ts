/** D75 (branch fieldapp) screenshots → docs/screenshots/fieldapp/, Night and Daylight, with live checks:
 *  - field: the phone flow at 390 × 844 and 360 × 800 (list, Look, Answer, Add with a real camera-size photo resized in
 *    the browser, Confirm, Sent) on three NEW Ward 29 orders made for it (north.zonal creates them; the ward + department
 *    rule assigns them to north.field1): answered at the building (on site), 300 m away (off site), and with the network
 *    cut (Waiting to send (1) → sent again by itself when it is back). Measures: page overflow, buttons under 44 px,
 *    elements past the right edge, and that no work-order number, page address or "How do we know?" is on screen;
 *  - review: Orders as north.zonal (on site / off site in the list and the detail), the Audit sentences;
 *  - confirm: "Confirm ward (N)" with new border orders, a bulk choice on two of them (WO-N-0011 is left for the manual
 *    check), the per-order audit rows;
 *  - demo: Head office demo Review with the photo loaded through the server's count and the 360° note, and the Field demo
 *    phone step (both checked and logged, NOT saved: a screenshot holding a Street View photo would store it on disk); the
 *    cap message (the session's count filled to the cap by a guarded scratch tool, so no extra photo is
 *    bought), Under the Hood › Time and cost with today's demo count (Head office);
 *  - about: the account menu's "About this build" (on the 5174 server: its build has the stamp); the installability
 *    check of the manifest (Chrome DevTools protocol).
 *  The Google browser key accepts only the http://localhost:5173 referrer, so pages that load Google content are opened
 *  from 5173 and their API calls (localhost:8000) are sent to the branch's API (API_URL, default :8001). Google: Street
 *  View Static images allowed and COUNTED only where a photo must be seen to load (demo, never screenshotted); blocked in
 *  every saved screen; the Maps JS map, panoramas, Places, Geocoding blocked everywhere. Passwords from data/org/demo_users.local.json (never printed).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/fieldapp-shots.ts [field review confirm demo about] */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const GOOGLE_APP = process.env.GOOGLE_APP_URL ?? 'http://localhost:5173/'   // the referrer the browser key accepts
const APP = process.env.APP_URL ?? 'http://localhost:5174/'                  // this branch's own dev server (stamp)
const API = process.env.API_URL ?? 'http://localhost:8001'
const OUT = '../docs/screenshots/fieldapp'
const SCRATCH = process.env.SCRATCH ?? '.'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const STATIC = /^\/maps\/api\/streetview$/
type Theme = 'night' | 'day'
type Size = { width: number; height: number }
const DESK = { width: 1366, height: 768 }
const P390 = { width: 390, height: 844 }
const P360 = { width: 360, height: 800 }
let browser: Browser
let svStatic = 0
let netDown = false                     // a dropped network: every API request fails as on a phone with no signal
const report: string[] = []
const log = (s: string) => { console.log(s); report.push(s) }

async function open(theme: Theme, o: { size?: Size; google?: boolean; geo?: { latitude: number; longitude: number } | 'deny' } = {}) {
  const size = o.size ?? DESK
  const phone = size.width < 500
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone,
    ...(o.geo && o.geo !== 'deny' ? { geolocation: o.geo, permissions: ['geolocation'] } : {}) })
  await ctx.addInitScript((m) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.fieldTourSeen', '1') },
    theme === 'day' ? 'daylight' : 'night')
  await ctx.addInitScript('window.__name = (f) => f')
  await ctx.route('**/*', (r) => {
    const raw = r.request().url()
    const u = new URL(raw)
    if (u.hostname === 'localhost' && (u.port === '8000' || u.port === new URL(API).port)) {
      if (netDown) return r.abort('internetdisconnected')
      return u.port === '8000' ? r.continue({ url: raw.replace('localhost:8000', new URL(API).host) }) : r.continue()
    }
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (o.google && u.hostname === 'maps.googleapis.com' && STATIC.test(u.pathname)) { svStatic++; return r.continue() }
    return r.abort()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 160)))
  return { ctx, page, base: o.google ? GOOGLE_APP : APP }
}
const shot = (page: Page, name: string, t: Theme, full = false) => page.screenshot({ path: `${OUT}/${name}_${t}.png`, fullPage: full })

async function signIn(page: Page, base: string, user: string) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
  const form = page.getByRole('form', { name: 'Sign in' })
  await form.getByLabel('User name').fill(user)
  await form.getByLabel('Password').fill(PW[user].password)
  await form.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}
async function demo(page: Page, base: string, which: RegExp) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Try the demo' }).click()
  await page.getByRole('dialog', { name: 'Try the demo' }).getByRole('button', { name: which }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}
async function apiAs(user: string) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password: PW[user].password }) })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]
  return (path: string, init: RequestInit = {}) => fetch(`${API}${path}`, { ...init, headers: { ...(init.headers ?? {}), cookie, 'Content-Type': 'application/json' } }).then((x) => x.json())
}

/** a phone screen: no sideways scroll, every button ≥ 44 px, nothing past the right edge, no ids / addresses / tech text */
async function measure(page: Page, tag: string) {
  const m = await page.evaluate(() => {
    const vw = innerWidth
    const sc = document.getElementById('field-scroll')
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
    const small = [...document.querySelectorAll('.btn, [role=radio], [data-job-card]')].filter((e) => vis(e) && e.getBoundingClientRect().height < 44)
      .map((e) => `${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}px`)
    // SVG drawing parts are clipped by their own drawing (the small plan): only HTML boxes count
    const past = [...document.querySelectorAll('#field-scroll *')].filter((e) => !(e instanceof SVGElement && e.tagName !== 'svg') && vis(e) && e.getBoundingClientRect().right > vw + 0.5)
      .map((e) => `${e.tagName}:${(e.textContent || '').trim().slice(0, 24)}`)
    const text = document.body.innerText
    return { over: Math.max(document.documentElement.scrollWidth - vw, sc ? sc.scrollWidth - sc.clientWidth : 0), small, past: past.slice(0, 4),
      wo: /WO-[A-Z]-\d{3,}/.test(text), addr: /#\/\w/.test(text), how: /How do we know/i.test(text), w: /\bw\d{8,}\b/.test(text) }
  })
  const ok = !m.over && !m.small.length && !m.past.length && !m.wo && !m.addr && !m.how && !m.w
  log(`  ${tag}: ${ok ? 'OK' : 'CHECK'} · overflow ${m.over}px · buttons < 44 px: ${m.small.length ? m.small.join(', ') : 'none'} · past the edge: ${m.past.length ? m.past.join(', ') : 'none'}` +
    ` · work-order no. ${m.wo ? 'SHOWN' : 'none'} · address ${m.addr ? 'SHOWN' : 'none'} · "How do we know" ${m.how ? 'SHOWN' : 'none'} · object id ${m.w ? 'SHOWN' : 'none'}`)
}

/** a camera-size JPEG with GPS + camera EXIF (made by Python/Pillow), to send through the browser's resize */
function cameraPhoto() {
  const path = `${SCRATCH}/camera_photo.jpg`
  execFileSync('../backend/.venv/Scripts/python', ['-c', `
from PIL import Image, ImageDraw
import random
im = Image.new("RGB", (4000, 3000), (120, 110, 95)); d = ImageDraw.Draw(im)
random.seed(4)
for i in range(900):
    x, y = random.randrange(4000), random.randrange(3000); d.rectangle([x, y, x + random.randrange(20, 300), y + random.randrange(20, 300)], fill=tuple(random.randrange(256) for _ in range(3)))
ex = Image.Exif(); ex[0x010f] = "PhoneMaker"; ex[0x0110] = "Model 9"; ex.get_ifd(0x8769)[0x9003] = "2026:10:16 09:12:30"
g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (11.0, 1.0, 55.0); g[3] = "E"; g[4] = (76.0, 58.0, 30.0)
im.save(r"${path}", "JPEG", quality=92, exif=ex.tobytes())
print("ok")`])
  return path
}

// ------------------------------------------------------------------------------------------------ the field app
type Wo = { id: number; number: string; lat: number; lon: number; street: string; status: string; confirm_ward?: unknown }
const made: Record<string, Wo[]> = { field: [], border: [] }

/** orders on EXACTLY these buildings (never a search that could create others): north.zonal creates them; a border
 *  building waits for its ward ("Confirm ward"), any other is assigned by the ward + department rule */
async function makeOrders(kind: 'field' | 'border', ids: string[]) {
  const zn = await apiAs('north.zonal')
  for (const id of ids) {
    const w = await zn('/workorders', { method: 'POST', body: JSON.stringify({ area: 'ward29', object_type: 'building', object_id: id }) }) as Wo & { detail?: string }
    if (!w.id) { log(`  ${id}: not created (${w.detail})`); continue }
    made[kind].push(w)
  }
  log(`  made ${kind}: ${made[kind].map((w) => `${w.number} (${w.street}${w.confirm_ward ? ', confirm ward' : `, ${w.status}`})`).join(', ')}`)
}

async function fieldFlow(t: Theme, size: Size, tag: string, wo: Wo, how: 'onsite' | 'offsite' | 'offline' | 'none') {
  const geo = how === 'onsite' ? { latitude: wo.lat, longitude: wo.lon } : how === 'offsite' ? { latitude: wo.lat + 300 / 111195, longitude: wo.lon } : how === 'offline' ? 'deny' as const : { latitude: wo.lat + 0.004, longitude: wo.lon }
  const { ctx, page, base } = await open(t, { size, google: false, geo })
  await signIn(page, base, 'north.field1')
  await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
  await page.waitForTimeout(800)
  await shot(page, `${tag}_1_list`, t); await measure(page, `${tag} list [${t}]`)
  if (how === 'none') {                                                     // the sort: nearest needs the location
    await page.getByRole('radio', { name: /Nearest/ }).click().catch(() => undefined)
    await page.waitForTimeout(1200)
    await shot(page, `${tag}_1_list_nearest`, t)
    await page.getByRole('radio', { name: /Oldest/ }).click().catch(() => undefined)
  }
  const card = page.locator(`[data-job="${wo.id}"]`)                // this order exactly (several can share a street)
  await card.click()
  const t0 = Date.now()
  const photo = page.locator('figure img, [data-demo-cap], [role=status]').first()
  await page.locator('figure img').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => undefined)
  log(`  ${tag} [${t}]: the photo's evidence answered in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  void photo
  await page.waitForTimeout(2500)
  await shot(page, `${tag}_2_look`, t); await measure(page, `${tag} look [${t}]`)
  await page.getByRole('button', { name: /^Answer/ }).click()
  await page.waitForTimeout(500)
  await shot(page, `${tag}_3_answer`, t); await measure(page, `${tag} answer [${t}]`)
  const answer = how === 'offsite' ? 'not_found' : how === 'offline' ? 'unsure' : 'confirmed'
  await page.locator(`[data-answer=${answer}]`).click()
  await page.waitForTimeout(1500)
  if (how !== 'offline') {
    await page.locator('input[type=file]').setInputFiles(cameraPhoto())
    await page.locator('img[alt="Your photo"]').waitFor({ timeout: 20_000 })
    await page.getByLabel('Note').fill(how === 'onsite' ? 'Two floors, shop at the front.' : 'Gate locked.')
  }
  await page.waitForTimeout(600)
  await shot(page, `${tag}_4_add`, t); await measure(page, `${tag} add [${t}]`)
  await page.getByRole('button', { name: /^Next/ }).click()
  await page.waitForTimeout(800)
  await shot(page, `${tag}_5_confirm`, t); await measure(page, `${tag} confirm [${t}]`)
  if (how === 'none') { await ctx.close(); return }
  if (how === 'offline') netDown = true
  await page.locator('[data-send]').click()
  await page.locator('[data-sent]').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(600)
  const state = await page.locator('[data-sent]').getAttribute('data-sent')
  const onsite = await page.locator('[data-onsite]').getAttribute('data-onsite').catch(() => null)
  log(`  ${tag} [${t}]: after Send: ${state}${onsite ? ` · ${onsite === 'on' ? 'Answered on site ✓' : 'Answered off site'}` : ''}`)
  await shot(page, `${tag}_6_sent`, t); await measure(page, `${tag} sent [${t}]`)
  if (how === 'offline') {
    await page.getByRole('button', { name: /Back to my jobs/ }).click()
    await page.locator('[data-waiting-chip]').waitFor({ timeout: 10_000 })
    log(`  ${tag} [${t}]: list shows "${(await page.locator('[data-waiting-chip]').innerText()).replace(/\s+/g, ' ')}" and the card chip "${await page.locator('[data-chip=wait]').first().innerText()}"`)
    await shot(page, `${tag}_7_waiting`, t); await measure(page, `${tag} waiting [${t}]`)
    netDown = false
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.locator('[data-waiting-chip]').waitFor({ state: 'detached', timeout: 40_000 })
    await page.waitForTimeout(1500)
    log(`  ${tag} [${t}]: back online → sent by itself; chip gone`)
    await shot(page, `${tag}_8_resent`, t)
  }
  await ctx.close()
}

async function checkStoredPhoto(wo: Wo) {
  const zn = await apiAs('north.zonal')
  const one = await zn(`/workorders/${wo.id}`) as { has_photo: boolean; onsite: boolean; onsite_m: number; photo_taken_at: string; field_result: string }
  const p = await zn(`/workorders/${wo.id}/photo`) as { url: string }
  const img = Buffer.from(await (await fetch(p.url)).arrayBuffer())
  const f = `${SCRATCH}/stored_${wo.id}.jpg`
  writeFileSync(f, img)
  const info = execFileSync('../backend/.venv/Scripts/python', ['-c', `
from PIL import Image; im = Image.open(r"${f}"); e = im.getexif()
print(im.size, "gps:", dict(e.get_ifd(0x8825)), "make:", e.get(0x010f), "taken:", e.get_ifd(0x8769).get(0x9003))`]).toString().trim()
  log(`  ${wo.number}: answer ${one.field_result}, onsite ${one.onsite} (${one.onsite_m} m), stored photo ${Math.round(img.length / 1024)} KB ${info}`)
}

const SHOTS: Record<string, () => Promise<void>> = {
  async field() {
    await makeOrders('field', (process.env.FIELD_IDS ?? '').split(',').filter(Boolean))
    const [a, b, c] = made.field
    await fieldFlow('day', P360, 'field_360', a, 'none')
    await fieldFlow('night', P390, 'field_390', a, 'onsite')
    await fieldFlow('day', P390, 'field_390', b, 'offsite')
    await fieldFlow('night', P360, 'field_360', c, 'offline')
    // the same screens in the other theme for each size (list + look + answer; nothing sent)
    for (const [t, size, tag] of [['day', P390, 'field_390'], ['night', P360, 'field_360']] as const) {
      const { ctx, page, base } = await open(t, { size, google: true })
      await signIn(page, base, 'north.field1')
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      await page.waitForTimeout(800)
      await shot(page, `${tag}_1_list`, t); await measure(page, `${tag} list [${t}]`)
      await ctx.close()
    }
    for (const w of [a, b, c]) await checkStoredPhoto(w).catch((e) => log(`  ${w.number}: ${e.message}`))
    writeFileSync(`${SCRATCH}/made_orders.json`, JSON.stringify(made))
  },

  /** resume after `field` stopped part way: the same three orders (by number), the offline send, the other themes */
  async field2() {
    const zn = await apiAs('north.zonal')
    const nums = (process.env.FIELD_ORDERS ?? '').split(',').filter(Boolean)
    const all = await zn('/workorders?area=ward29&page_size=200') as { rows: Wo[] }
    made.field = nums.map((n) => all.rows.find((w) => w.number === n)!).filter(Boolean)
    const [a, b, c] = made.field
    log(`  resumed: ${made.field.map((w) => `${w.number} ${w.status}`).join(', ')}`)
    if (a.status === 'assigned') await fieldFlow('night', P390, 'field_390', a, 'onsite')
    if (c.status === 'assigned') await fieldFlow('night', P360, 'field_360', c, 'offline')
    for (const [t, size, tag] of [['day', P390, 'field_390'], ['night', P360, 'field_360']] as const) {
      const { ctx, page, base } = await open(t, { size, google: true })
      await signIn(page, base, 'north.field1')
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      await page.waitForTimeout(800)
      await shot(page, `${tag}_1_list_after`, t); await measure(page, `${tag} list after [${t}]`)
      await ctx.close()
    }
    for (const w of [a, b, c]) await checkStoredPhoto(w).catch((e) => log(`  ${w.number}: ${e.message}`))
    writeFileSync(`${SCRATCH}/made_orders.json`, JSON.stringify(made))
  },

  /** one more order, sent while the network is down at 360 × 800 (the "Waiting to send (1)" strip) */
  async offline() {
    await makeOrders('field', (process.env.FIELD_IDS ?? '').split(',').filter(Boolean))
    await fieldFlow('night', P360, 'field_360', made.field[0], 'offline')
  },

  async review() {
    try { Object.assign(made, JSON.parse(readFileSync(`${SCRATCH}/made_orders.json`, 'utf-8'))) } catch { /* run field first */ }
    for (const t of ['night', 'day'] as Theme[]) {
      const { ctx, page, base } = await open(t)
      await signIn(page, base, 'north.zonal')
      await page.getByRole('button', { name: 'Work orders', exact: true }).first().click()
      await page.waitForTimeout(2500)
      const w = made.field[0]
      if (w) {
        await page.getByRole('row', { name: new RegExp(w.number) }).first().click()
        await page.waitForTimeout(2000)
        await page.locator('section', { hasText: 'Field visit' }).first().scrollIntoViewIfNeeded()
        await shot(page, 'review_order_onsite', t)
      }
      const w2 = made.field[1]
      if (w2) {
        await page.getByRole('row', { name: new RegExp(w2.number) }).first().click()
        await page.waitForTimeout(2000)
        await page.locator('section', { hasText: 'Field visit' }).first().scrollIntoViewIfNeeded()
        await shot(page, 'review_order_offsite', t)
      }
      await page.getByRole('button', { name: 'Audit', exact: true }).first().click()
      await page.waitForTimeout(3000)
      const lines = await page.locator('text=/answered (on|off) site/').allInnerTexts()
      log(`  audit [${t}]: ${lines.length} rows say on site / off site, e.g. "${(lines[0] ?? '').slice(0, 140)}"`)
      await shot(page, 'review_audit', t)
      await ctx.close()
    }
  },

  async confirm() {
    const zn = await apiAs('north.zonal')
    const have = (process.env.BORDER_ORDERS ?? '').split(',').filter(Boolean)
    const all = await zn('/workorders?area=ward29&page_size=200') as { rows: Wo[] }
    made.border = have.map((n) => all.rows.find((w) => w.number === n)!).filter(Boolean)
    await makeOrders('border', (process.env.BORDER_IDS ?? '').split(',').filter(Boolean))
    const [b1, b2] = made.border
    for (const t of ['night', 'day'] as Theme[]) {
      const { ctx, page, base } = await open(t)
      await signIn(page, base, 'north.zonal')
      await page.getByRole('button', { name: 'Work orders', exact: true }).first().click()
      await page.locator('[data-confirm-list]').waitFor({ timeout: 30_000 })
      await page.waitForTimeout(1500)
      log(`  confirm [${t}]: "${(await page.locator('[data-confirm-list] button').first().innerText()).split('\n')[0]}" · rows ${await page.locator('[data-confirm-row]').count()}`)
      await shot(page, 'confirm_list', t)
      await page.getByLabel(`Select ${b1.number}`).check()
      await page.getByLabel(`Select ${b2.number}`).check()
      await page.waitForTimeout(400)
      await shot(page, 'confirm_selected', t)
      if (t === 'day') {                                                    // one real bulk choice (two of the new orders)
        const ward = page.locator('[data-bulk-bar] button.btn-sodium').first()
        const name = await ward.innerText()
        await ward.click()
        await page.locator('[data-confirm-list] [role=status]').waitFor({ timeout: 20_000 })
        log(`  confirm: bulk "${name.trim()}" for ${b1.number}, ${b2.number} → "${await page.locator('[data-confirm-list] [role=status]').innerText()}"`)
        await page.waitForTimeout(1200)
        await shot(page, 'confirm_done', t)
        await page.getByRole('button', { name: 'Audit', exact: true }).first().click()
        await page.waitForTimeout(3000)
        const lines = await page.locator('text=/confirmed together/').allInnerTexts()
        log(`  confirm: audit rows "confirmed together": ${lines.length}`)
        await shot(page, 'confirm_audit', t)
      }
      await ctx.close()
    }
  },

  async demo() {
    for (const t of ['night', 'day'] as Theme[]) {
      // Head office demo: Review with the photo (counted by the server) and the 360° note
      let { ctx, page, base } = await open(t, { google: true })
      await demo(page, base, /Head office/)
      await page.getByRole('button', { name: 'Review', exact: true }).first().click()
      await page.locator('figure img').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => undefined)
      await page.waitForTimeout(3500)
      const loaded = await page.locator('figure img').first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0).catch(() => false)
      log(`  demo Head office Review [${t}]: photo loaded ${loaded} · 360° note "${await page.locator('[data-demo-360]').first().innerText().catch(() => 'missing')}"`)
      // no screenshot here: it would hold the Street View photo (never stored on disk)
      // the cap: this session's count filled to the cap by the guarded scratch tool, then one more photo → the message
      const tok = (await ctx.cookies()).find((c) => c.name === 'gc_session')!.value
      const hash = createHash('sha256').update(tok).digest('hex')
      log('  ' + execFileSync('../backend/.venv/Scripts/python', [`${SCRATCH}/demo_cap_prefill.py`, 'fill', hash]).toString().trim())
      await page.getByRole('button', { name: 'Review', exact: true }).first().click()
      await page.keyboard.press('j'); await page.waitForTimeout(600); await page.keyboard.press('j')
      await page.locator('[data-demo-cap]').first().waitFor({ timeout: 30_000 }).catch(() => undefined)
      await page.waitForTimeout(1200)
      log(`  demo cap [${t}]: "${await page.locator('[data-demo-cap]').first().innerText().catch(() => 'not shown')}"`)
      await shot(page, 'demo_cap', t)
      log('  ' + execFileSync('../backend/.venv/Scripts/python', [`${SCRATCH}/demo_cap_prefill.py`, 'clear', hash]).toString().trim())
      await ctx.close();
      // Field demo on the phone: step Look with the photo
      ({ ctx, page, base } = await open(t, { size: P390, google: true }))
      await demo(page, base, /Field/)
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      await page.locator('[data-job-card]').first().click()
      await page.locator('figure img').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => undefined)
      await page.waitForTimeout(3000)
      await measure(page, `demo field look [${t}]`)                        // measured, not saved (the photo is Street View)
      await ctx.close()
      // Head office (signed in): Under the Hood › Time and cost with today's demo count
      ;({ ctx, page, base } = await open(t))
      await signIn(page, base, 'coimbatore.commissioner')
      await page.getByRole('button', { name: 'Under the hood', exact: true }).first().click()
      await page.locator('[data-demo-today]').waitFor({ timeout: 60_000 })
      await page.locator('[data-demo-today]').scrollIntoViewIfNeeded()
      await page.waitForTimeout(800)
      log(`  Hood [${t}]: "${(await page.locator('[data-demo-today]').innerText()).replace(/\s+/g, ' ').slice(0, 160)}"`)
      await shot(page, 'hood_demo_count', t)
      await ctx.close()
    }
  },

  /** the demo Field app on both phone sizes, Google blocked (the header and the list only: no photo bought) */
  async demofield() {
    for (const t of ['night', 'day'] as Theme[]) for (const [size, tag] of [[P390, 'demo_field_390'], [P360, 'demo_field_360']] as const) {
      const { ctx, page, base } = await open(t, { size })
      await demo(page, base, /Field/)
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      await page.waitForTimeout(800)
      await shot(page, `${tag}_list`, t); await measure(page, `${tag} list [${t}]`)
      await ctx.close()
    }
  },

  /** step Look at both phone sizes and themes, Street View blocked (the photo box shows its placeholder) */
  async look() {
    for (const t of ['night', 'day'] as Theme[]) for (const [size, tag] of [[P390, 'field_390'], [P360, 'field_360']] as const) {
      const { ctx, page, base } = await open(t, { size })
      await signIn(page, base, 'north.field1')
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      await page.locator('[data-job-card]').first().click()
      await page.getByRole('button', { name: /^Answer/ }).waitFor({ timeout: 30_000 })
      await page.waitForTimeout(2500)
      await shot(page, `${tag}_2_look`, t); await measure(page, `${tag} look [${t}]`)
      await ctx.close()
    }
  },

  /** a job already answered (WO-N-0012, on site), as the field person sees it afterwards */
  async recorded() {
    for (const t of ['night', 'day'] as Theme[]) for (const [size, tag] of [[P390, 'field_390'], [P360, 'field_360']] as const) {
      const { ctx, page, base } = await open(t, { size })
      await signIn(page, base, 'north.field1')
      await page.locator('[data-job-card]').first().waitFor({ timeout: 60_000 })
      await page.locator(`[data-job="${process.env.RECORDED_ID ?? '323'}"]`).click()
      await page.locator('[data-onsite]').waitFor({ timeout: 30_000 })
      await page.waitForTimeout(800)
      log(`  ${tag} recorded [${t}]: "${(await page.locator('[data-onsite]').innerText()).trim()}"`)
      await shot(page, `${tag}_9_recorded`, t); await measure(page, `${tag} recorded [${t}]`)
      await ctx.close()
    }
  },

  async about() {
    for (const t of ['night', 'day'] as Theme[]) {
      const { ctx, page, base } = await open(t)
      await signIn(page, base, 'coimbatore.commissioner')
      await page.waitForTimeout(2500)
      await page.getByRole('button', { name: /Open the account menu/ }).first().click()
      await page.locator('[data-about-build]').click()
      await page.locator('[data-about-build-open]').waitFor()
      await page.waitForTimeout(1500)
      log(`  about [${t}]: ${(await page.locator('[data-about-build-open]').innerText()).replace(/\s+/g, ' ')}`)
      await shot(page, 'about_build', t)
      if (t === 'night') {
        const cdp = await ctx.newCDPSession(page)
        const r = await cdp.send('Page.getInstallabilityErrors') as { installabilityErrors: { errorId: string }[] }
        const m = await cdp.send('Page.getAppManifest') as { url: string; errors: unknown[]; data?: string }
        log(`  installable: errors ${JSON.stringify(r.installabilityErrors.map((e) => e.errorId))} · manifest ${m.url} (${m.errors.length} parse errors)`)
      }
      await ctx.close()
    }
  },
}

browser = await chromium.launch()
const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS)
for (const k of which) { log(`== ${k}`); await SHOTS[k]() }
await browser.close()
log(`Street View Static images loaded by the pages: ${svStatic} (Maps JS map loads: 0, panoramas / Places / Geocoding: 0, all blocked)`)
writeFileSync(`${SCRATCH}/fieldapp_shots_${which.join('_')}.log`, report.join('\n'))
