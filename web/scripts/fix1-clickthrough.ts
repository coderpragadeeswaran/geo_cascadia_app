/** Fix 1–2 quick click-through (no screenshots; Google blocked, so the base map does not load and nothing is bought):
 *  1. Head office (coimbatore.commissioner, 1366×768): top bar "Analyse" → the flow card → "Ward numbers" → Next stays
 *     off with its hint until a number is typed → 29 → Coverage (the one check) → Cost (Google / Amazon Nova / EC2) →
 *     "Start: …" shown (not pressed). The card fits the window; Esc closes it.
 *  2. City setup → "Analyse new streets" opens the same flow on the map, on its Pick step.
 *  3. Zonal office (north.zonal): "Request analysis" → ward 1 → coverage → cost → note → "Send request" → "Sent to Head
 *     office · AR-…". Test-marked (X-GC-Test-Run), so real users never see the row.
 *  4. Head office (test-marked too) → Requests: the row has Approve / Decline only → Approve → "Start on the map" → the
 *     flow opens pre-picked on Coverage (not started). No "Mark done" anywhere.
 *  5. Phone (390×844): Head office home has the Notifications tile and no second bell in the header.
 *  Passwords from data/org/demo_users.local.json (never printed).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/fix1-clickthrough.ts   (the https preview on :5173 and the API running) */
import { chromium, type Browser, type Page } from 'playwright'
import { readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com)$/
const MARK = process.env.GC_TEST_MARK ?? ''                 // the API's test-run marker (printed by the caller, never stored)
const log = (s: string) => console.log(s)
let fails = 0
const check = (ok: boolean, what: string) => { log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++ }

async function ctxOf(b: Browser, phone = false) {
  const ctx = await b.newContext({ ignoreHTTPSErrors: true, ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 768 } }),
    ...(MARK ? { extraHTTPHeaders: { 'X-GC-Test-Run': MARK } } : {}) })
  await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  return ctx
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
  for (let i = 0; i < 4; i++) { const s = page.getByRole('button', { name: /^Skip/ }); if (await s.count()) await s.first().click().catch(() => undefined); await page.waitForTimeout(300) }
  const close = page.locator('[data-today-close], [aria-label="Close today"]'); if (await close.count()) await close.first().click().catch(() => undefined)
}
async function fits(page: Page, sel: string, what: string) {
  const b = await page.locator(sel).boundingBox()
  const vw = page.viewportSize()!
  check(!!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height, `${what} fits the window (${b ? `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}×${Math.round(b.height)}` : 'missing'})`)
  const sx = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  check(!sx, `${what}: no horizontal page scroll`)
}
async function flowByWards(page: Page, ward: string) {
  const flow = page.locator('[data-analyse-flow]')
  await flow.waitFor({ timeout: 15_000 })
  check(await flow.getAttribute('data-analyse-flow') === 'pick', 'the flow opens on Pick')
  await page.locator('[data-flow-by="wards"]').click()
  const next = page.locator('[data-flow-next="coverage"]')
  check(await next.isDisabled(), 'Next is off before anything is picked')
  check((await page.locator('#flow-hint').innerText()).includes('ward'), `hint: “${await page.locator('#flow-hint').innerText()}”`)
  await page.locator('[data-flow-wards]').fill(ward)
  check(await next.isEnabled(), `Next is on after typing ward ${ward}`)
  await next.click()
  await page.locator('[data-flow-coverage]').waitFor({ timeout: 120_000 })
  log(`     coverage: ${(await page.locator('[data-flow-coverage]').innerText()).replace(/\s+/g, ' ').slice(0, 220)}`)
  await fits(page, '[data-analyse-flow]', 'coverage card')
  await page.locator('[data-flow-next="cost"]').click()
  await page.locator('[data-flow-cost] dl').waitFor({ timeout: 120_000 })
  const cost = (await page.locator('[data-flow-cost]').innerText()).replace(/\s+/g, ' ')
  check(/Google/.test(cost) && /Amazon Nova/.test(cost) && /EC2/.test(cost), `cost split: ${cost.slice(0, 200)}`)
  await fits(page, '[data-analyse-flow]', 'cost card')
}

async function main() {
  const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] })
  // 1 · Head office: Analyse → wards → coverage → cost
  const hc = await ctxOf(browser)
  const hp = await hc.newPage()
  hp.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await signIn(hp, 'coimbatore.commissioner')
  const btn = hp.locator('[data-tour="analyse"]')
  let num = process.env.REQ                                   // REQ=AR-0014 resumes at step 4 with a request already sent
  if (!num) {
  check((await btn.innerText()).trim() === 'Analyse', `Head office top bar button: “${(await btn.innerText()).trim()}”`)
  check(await hp.getByRole('button', { name: /Request analysis/ }).count() === 0, 'no second “Request analysis” button for Head office')
  await btn.click()
  await fits(hp, '[data-analyse-flow]', 'pick card')
  await flowByWards(hp, '29')
  const start = hp.locator('[data-flow-start]')
  check(await start.count() === 1 && /Start/.test(await start.innerText()), `final action: “${(await start.innerText()).trim()}” (not pressed)`)
  await hp.locator('body').click({ position: { x: 300, y: 400 } }).catch(() => undefined)
  await hp.keyboard.press('Escape')
  await hp.waitForTimeout(400)
  check(await hp.locator('[data-analyse-flow]').count() === 0, 'Esc closes the flow')
  // 2 · City setup → the same flow
  await hp.goto(`${APP}#/setup`)
  await hp.locator('[data-setup-action="analyse"], button:has-text("Analyse new streets")').first().click()
  await hp.locator('[data-analyse-flow]').waitFor({ timeout: 15_000 })
  check(await hp.locator('[data-analyse-flow]').getAttribute('data-analyse-flow') === 'pick', 'City setup “Analyse new streets” opens the map flow on Pick')
  check(!(await hp.locator('[data-setup]').count()), 'no separate City setup form for it')
  await hp.keyboard.press('Escape')

  // 3 · Zonal office: Request analysis → ward 1 → Send request
  const zc = await ctxOf(browser)
  const zp = await zc.newPage()
  zp.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await signIn(zp, 'north.zonal')
  const zbtn = zp.locator('[data-tour="analyse"]')
  check((await zbtn.innerText()).trim() === 'Request analysis', `zonal top bar button: “${(await zbtn.innerText()).trim()}”`)
  await zbtn.click()
  await flowByWards(zp, '1')
  check(await zp.locator('[data-flow-start]').count() === 0, 'zonal has no Start')
  if (!MARK) { log('skip: no GC_TEST_MARK, so no request is sent'); await browser.close(); return }
  await zp.locator('#flow-note').fill('Fix 1 click-through')
  await zp.locator('[data-flow-send]').click()
  await zp.locator('[data-flow-sent]').waitFor({ timeout: 30_000 })
  const sentText = await zp.locator('[data-flow-sent]').innerText()
  num = /AR-\d+/.exec(sentText)?.[0]
  check(!!num, `sent: “${sentText.split('\n')[0]}”`)
  }

  // 4 · Head office: Requests → Approve → Start on the map (pre-picked, on Coverage)
  await hp.goto(`${APP}#/requests`)
  await hp.reload({ waitUntil: 'domcontentloaded' })
  const row = hp.locator(`li:has-text("${num}")`).first()
  await row.waitFor({ timeout: 30_000 })
  check(await hp.getByRole('button', { name: /Mark done|Open in Analyse/ }).count() === 0, 'no “Mark done” / “Open in Analyse” buttons')
  await row.getByRole('button', { name: 'Approve' }).click()
  await hp.locator(`[data-request-start="${num}"]`).waitFor({ timeout: 30_000 })
  await hp.locator(`[data-request-start="${num}"]`).click()
  await hp.locator('[data-analyse-flow="coverage"]').waitFor({ timeout: 30_000 })
  check((await hp.locator('[data-analyse-flow]').innerText()).includes(num!), `the flow opens pre-picked on Coverage for ${num}`)
  await hp.locator('[data-analyse-flow] .t-micro').first().click()
  await hp.keyboard.press('Escape')
  await hp.waitForTimeout(500)
  check(await hp.locator('[data-analyse-flow]').count() === 0, 'Esc closes the flow (pre-picked request, not started)')

  // 5 · phone: Head office home
  const pc = await ctxOf(browser, true)
  const pp = await pc.newPage()
  await signIn(pp, 'coimbatore.commissioner')
  await pp.locator('[data-phone-tile="inbox"]').waitFor({ timeout: 30_000 })
  check(await pp.locator('[data-phone-bell]').count() === 0, 'phone home: Notifications tile, no second bell in the header')
  await pp.locator('[data-phone-tile="approvals"]').click()
  await pp.waitForTimeout(800)
  check(await pp.locator('[data-phone-bell]').count() === 1, 'phone inner screen: the bell is back')
  const sx = await pp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  check(!sx, 'phone: no horizontal page scroll')
  await browser.close()
  log(fails ? `${fails} check(s) failed` : 'all checks passed')
  process.exitCode = fails ? 1 : 0
}
main().catch((e) => { console.error(e); process.exit(1) })
