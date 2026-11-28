/** R1–R3 (29 Nov): the Tamil street name is the same name, an owner's confirmation saves the visit (when Head office
 *  chose "Skip the field visit"), the job screen stays in Tamil. Phone 390 × 844 and laptop 1366 × 768 against
 *  `npm run preview:https` + the API:  npx tsx scripts/phone_r123.ts [outDir]
 *  Read only: PUT /me/lang is answered in the browser (the saved language is not changed), nothing is sent, no notification
 *  is opened. Passwords from data/org/demo_users.local.json, never printed. */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2] ?? '../docs/screenshots/r123'
const APP = 'https://localhost:5173/'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const note = (s: string) => console.log(s)
const shot = (p: Page, n: string) => p.screenshot({ path: join(OUT, `${n}.png`) })
const TA = /[஀-௿]/

async function open(browser: Browser, size: 'phone' | 'laptop', serverLang?: 'en' | 'ta', phoneLang?: 'en' | 'ta') {
  const ctx = await browser.newContext(size === 'phone'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, geolocation: { latitude: 10.9925, longitude: 76.9614 }, permissions: ['geolocation'] }
    : { viewport: { width: 1366, height: 768 }, ignoreHTTPSErrors: true, geolocation: { latitude: 10.9925, longitude: 76.9614 }, permissions: ['geolocation'] })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => note(`  page error: ${e.message}`))
  await page.route('**/me/lang', (r) => (r.request().method() === 'PUT' ? r.fulfill({ json: { lang: 'ta' } })
    : serverLang ? r.fulfill({ json: { lang: serverLang } }) : r.continue()))
  await page.route('**/me/prefs', async (r) => {
    if (r.request().method() !== 'GET') return r.fulfill({ json: { ok: true } })
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true } })
  })
  if (phoneLang) await page.addInitScript((l) => { try { localStorage.setItem('gc.fieldLang.3', l) } catch { /* */ } }, phoneLang)
  return { ctx, page }
}

async function signIn(page: Page, user: string) {
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', user); await page.fill('#p', PW[user].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
}
const langBtn = (p: Page) => p.locator('header button[aria-label*="English"], header button[aria-label*="தமிழுக்கு"]').first().innerText()
const englishLines = async (p: Page, sel: string) => (await p.locator(sel).innerText()).split('\n')
  .filter((l) => /[A-Za-z]{3}/.test(l) && !TA.test(l))

async function main() {
  const browser = await chromium.launch()
  for (const size of ['phone', 'laptop'] as const) {
    // the server says English, this phone chose Tamil: Tamil stays (R3); a reload keeps it
    const { ctx, page } = await open(browser, size, 'en', 'ta')
    await signIn(page, 'north.field1')
    await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    note(`[${size}] R3 My jobs: language button "${await langBtn(page)}"`)
    await shot(page, `r1-${size}-jobs`)
    const names = (await page.locator('[data-place-name=ta]').allInnerTexts()).map((s) => s.replace(/\n/g, ' / '))
    note(`[${size}] R1 Sathy Main Road on the cards: ${names.filter((n) => n.includes('Sathy')).slice(0, 1).join('') || '(not on screen)'}`)
    note(`[${size}] R2 WO-N-0112 (Kattabomman Street Extention) among jobs to visit: ${(await page.locator('[data-field-jobs]').innerText()).includes('Kattabomman')}`)
    const card = page.locator('[data-field-job]').first()
    await card.locator('button').first().click()
    await page.locator('[data-building-visit]').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(3000)
    note(`[${size}] R3 job opened: language button "${await langBtn(page)}"; English lines: ${JSON.stringify(await englishLines(page, '[data-building-visit]'))}`)
    await shot(page, `r3-${size}-job-look`)
    await page.locator('[data-next]').click(); await page.waitForTimeout(400)
    await page.locator('[data-found=yes]').click(); await page.locator('[data-next]').click(); await page.waitForTimeout(400)
    const steps: string[] = []
    steps.push(...await englishLines(page, '[data-building-visit]'))
    await page.locator('[data-next]').click(); await page.waitForTimeout(400)
    steps.push(...await englishLines(page, '[data-building-visit]'))
    await page.locator('[data-use=house]').click(); await page.locator('[data-next]').click(); await page.waitForTimeout(800)
    steps.push(...await englishLines(page, '[data-building-visit]'))
    await shot(page, `r3-${size}-photo-step`)
    note(`[${size}] R3 floors / use / photo steps, English lines: ${JSON.stringify([...new Set(steps)])}`)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 }); await page.waitForTimeout(1500)
    note(`[${size}] R3 after a reload: language button "${await langBtn(page)}"`)
    await page.locator('[data-bell]').click(); await page.waitForTimeout(800)
    await shot(page, `r2-${size}-field-bell`)
    note(`[${size}] R2 bell: ${(await page.locator('[data-notice]').first().innerText()).replace(/\s+/g, ' ')}`)
    await ctx.close()
  }
  // the zonal office's laptop: the owner-confirmed order with Assign
  const { ctx, page } = await open(browser, 'laptop')
  await signIn(page, 'north.zonal')
  await page.locator('nav[aria-label=Sections]').waitFor({ timeout: 40_000 })
  await page.evaluate(() => { location.hash = '#/workorders/537' })
  await page.getByLabel('Assign to').waitFor({ timeout: 20_000 }); await page.waitForTimeout(1500)
  await shot(page, 'r2-laptop-zonal-order')
  note(`R2 zonal laptop, WO-N-0112: Assign shown = ${await page.getByLabel('Assign to').count() > 0}, chosen "${await page.getByLabel('Assign to').inputValue()}"`)
  await ctx.close()
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
