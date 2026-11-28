/** D1–D5 (29 Nov): questions' streets in Tamil, assigning the same person, the assign dropdown's placeholder / current
 *  value, plain words on the timeline. Phone 390 × 844 and laptop 1366 × 768:  npx tsx scripts/check_d1_d5.ts [outDir]
 *  Nothing is changed: the same-person choice is refused by the app (no timeline entry), no other assign is made, no
 *  notification is opened, PUT /me/lang is answered in the browser. Passwords from data/org/demo_users.local.json. */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2] ?? '../docs/screenshots/d1-d5'
const APP = 'https://localhost:5173/'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const note = (s: string) => console.log(s)
const shot = (p: Page, n: string) => p.screenshot({ path: join(OUT, `${n}.png`) })

async function open(browser: Browser, size: 'phone' | 'laptop') {
  const ctx = await browser.newContext(size === 'phone'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, geolocation: { latitude: 10.9925, longitude: 76.9614 }, permissions: ['geolocation'] }
    : { viewport: { width: 1366, height: 768 }, ignoreHTTPSErrors: true, geolocation: { latitude: 10.9925, longitude: 76.9614 }, permissions: ['geolocation'] })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => note(`  page error: ${e.message}`))
  await page.route('**/me/lang', (r) => (r.request().method() === 'PUT' ? r.fulfill({ json: { lang: 'ta' } }) : r.fulfill({ json: { lang: 'ta' } })))
  await page.route('**/me/prefs', async (r) => {
    if (r.request().method() !== 'GET') return r.fulfill({ json: { ok: true } })
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true } })
  })
  await page.route('**/maps.googleapis.com/**/streetview**', (r) => r.abort())
  return { ctx, page }
}
async function signIn(page: Page, user: string) {
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', user); await page.fill('#p', PW[user].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
}

async function main() {
  const browser = await chromium.launch()
  // D1: the field app in Tamil, the questions at the bottom
  for (const size of ['phone', 'laptop'] as const) {
    const { ctx, page } = await open(browser, size)
    await signIn(page, 'north.field1')
    await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 })
    const q = page.locator('ul[aria-label="உங்கள் மண்டல அலுவலகத்தின் கேள்விகள்"], ul[aria-label]').last()
    await q.scrollIntoViewIfNeeded(); await page.waitForTimeout(2500)
    await q.scrollIntoViewIfNeeded()
    await shot(page, `d1-${size}-questions`)
    const rows = await q.locator('li').allInnerTexts()
    note(`[${size}] D1 questions: ${rows.length}, with the English street below: ${await q.locator('[data-place-name-en]').count()}; first: ${(rows[0] ?? '').replace(/\n/g, ' / ')}`)
    await ctx.close()
  }
  // D2 on the phone: WO-N-0113 (538), Assign: who has it now, the same person again
  {
    const { ctx, page } = await open(browser, 'phone')
    await signIn(page, 'north.zonal')
    await page.locator('[data-phone-home]').waitFor({ timeout: 30_000 })
    await page.evaluate(() => { location.hash = '#/workorders/538' })
    await page.locator('[data-phone-assign-open]').waitFor({ timeout: 20_000 })
    await page.locator('[data-phone-assign-open]').click()
    await page.locator('[data-bottom-sheet]').waitFor(); await page.waitForTimeout(1500)
    note(`D2 phone sheet: "${(await page.locator('[data-bottom-sheet] p.t-small').first().innerText())}", marked now: ${await page.locator('[data-phone-officer-now]').count()}`)
    await page.locator('[data-phone-officer-now]').first().click(); await page.waitForTimeout(800)
    await shot(page, 'd2-phone-same-person')
    note(`D2 phone, same person tapped: "${await page.locator('[data-phone-assign-info]').innerText()}"`)
    await ctx.close()
  }
  // D2 / D4 / D5 on the laptop
  {
    const { ctx, page } = await open(browser, 'laptop')
    await signIn(page, 'north.zonal')
    await page.locator('nav[aria-label=Sections]').waitFor({ timeout: 40_000 })
    await page.evaluate(() => { location.hash = '#/workorders/538' })
    const sel = page.getByLabel('Assign to')
    await sel.waitFor({ timeout: 20_000 }); await page.waitForTimeout(1500)
    await sel.scrollIntoViewIfNeeded()
    await shot(page, 'd4-laptop-assign-current')
    note(`D4 laptop WO-N-0113: shown "${await sel.evaluate((s: HTMLSelectElement) => s.options[s.selectedIndex]?.text)}"; options: ${JSON.stringify(await sel.evaluate((s: HTMLSelectElement) => [...s.options].map((o) => o.text)))}`)
    // an order with nobody yet (status "With zone"), if there is one
    const rows = await page.request.get(`${APP}api/workorders?status=zone&page_size=5`).then((r) => r.json()) as { rows: { id: number; number: string }[] }
    if (rows.rows[0]) {
      await page.evaluate((id) => { location.hash = `#/workorders/${id}` }, rows.rows[0].id)
      await page.waitForTimeout(2500)
      const s2 = page.getByLabel('Assign to')
      if (await s2.count()) { await s2.scrollIntoViewIfNeeded(); await shot(page, 'd4-laptop-assign-nobody')
        note(`D4 laptop ${rows.rows[0].number} (nobody yet): shown "${await s2.evaluate((s: HTMLSelectElement) => s.options[s.selectedIndex]?.text)}"`) }
    }
    // D5: WO-N-0011's timeline
    const w = await page.request.get(`${APP}api/workorders?q=WO-N-0011&page_size=5`).then((r) => r.json()) as { rows: { id: number; number: string }[] }
    const id = w.rows.find((x) => x.number === 'WO-N-0011')?.id
    if (id) {
      await page.evaluate((x) => { location.hash = `#/workorders/${x}` }, id)
      await page.locator('ol[aria-label=Timeline]').waitFor({ timeout: 20_000 }); await page.waitForTimeout(1000)
      await page.locator('ol[aria-label=Timeline]').scrollIntoViewIfNeeded()
      await shot(page, 'd5-laptop-timeline')
      note(`D5 WO-N-0011 timeline: ${(await page.locator('ol[aria-label=Timeline] li').allInnerTexts()).map((t) => t.split('\n')[0]).join(' | ')}`)
    }
    await ctx.close()
  }
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
