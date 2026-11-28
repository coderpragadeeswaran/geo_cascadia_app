/** D98: the phone round P7–P14 and the owner link B1–B3, checked live at phone size (390 × 844, touch) and laptop size
 *  (1366 × 768) against `npm run preview:https` (:5173) and the API (:8000):
 *    npx tsx scripts/phone_d98.ts [outDir]
 *  Nothing is answered for real: the field app's Tamil comes from a stubbed GET /me/lang (the saved language is not
 *  changed), the visit is never sent, no notification is opened (so none is marked read), the Tamil Ask answer is a
 *  stubbed /copilot/ask reply made of real orders (scratchpad ask_items.json, from the backend's own _wo_item), and the
 *  owner link made for B1 / B3 is cancelled again at the end. Passwords come from data/org/demo_users.local.json and are
 *  never printed. */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2] ?? '../docs/screenshots/d98'
const ITEMS = process.argv[3] ?? ''
const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const COIMBATORE = { latitude: 10.9925, longitude: 76.9614 }
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const note = (s: string) => console.log(s)
const shot = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${name}.png`) })
const text = async (page: Page, sel: string) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim()

async function ctxOf(browser: Browser, size: 'phone' | 'laptop', tamil = false): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(size === 'phone'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, geolocation: COIMBATORE, permissions: ['geolocation'], locale: 'en-IN' }
    : { viewport: { width: 1366, height: 768 }, ignoreHTTPSErrors: true, geolocation: COIMBATORE, permissions: ['geolocation'], locale: 'en-IN' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => note(`  page error: ${e.message}`))
  await page.route('**/me/prefs', async (r) => {                 // the welcome stays NOT done on the server
    if (r.request().method() !== 'GET') return r.fulfill({ json: { ok: true } })
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true } })
  })
  if (tamil) await page.route('**/me/lang', (r) => r.fulfill({ json: { lang: 'ta' } }))   // read and "saved": never sent
  await page.route('**/maps.googleapis.com/**/streetview**', (r) => r.abort())          // no Street View photos in checks
  return { ctx, page }
}

async function signIn(page: Page, user: string) {
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', user)
  await page.fill('#p', PW[user].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
}

async function main() {
  const browser = await chromium.launch({ headless: process.env.HEADED !== '1' })

  // ---------------------------------------------------------------- zonal office, phone: P7, P8, P13, P14 (Ask in Tamil)
  {
    const { ctx, page } = await ctxOf(browser, 'phone')
    let polls = 0
    page.on('request', (r) => { if (r.url().includes('/notifications?')) polls++ })
    await signIn(page, 'north.zonal')
    await page.locator('[data-phone-home]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1200)
    await shot(page, 'p7-zonal-home')
    note(`P7 zonal home: Menu button = ${await page.locator('[data-phone-menu-button]').count()}, "Best on a laptop" text = ${await page.getByText('Best on a laptop').count()}, `
      + `laptop hint = ${await page.getByText('best on a laptop', { exact: false }).count()}, Daylight/Night in the top bar = ${await page.locator('header [data-phone-mode]').count()}`)
    await page.locator('[data-phone-mode]').click(); await page.waitForTimeout(500)
    await shot(page, 'p7-zonal-home-daylight')
    note(`P7 after the switch: mode = ${await page.evaluate(() => document.documentElement.dataset.mode ?? document.documentElement.className)}`)
    await page.locator('[data-phone-mode]').click(); await page.waitForTimeout(300)
    await page.evaluate(() => { location.hash = '#/review' })
    await page.waitForTimeout(1500)
    note(`P7 #/review on the phone: home shown = ${await page.locator('[data-phone-home]').count() > 0}, address now "${await page.evaluate(() => location.hash)}", laptop card = ${await page.locator('[data-best-on-laptop]').count()}`)
    await page.locator('[data-phone-tile=inbox]').click()
    await page.waitForTimeout(1500)
    await shot(page, 'p8-zonal-inbox')
    note(`P8 zonal inbox: "${await text(page, '#phone-scroll p')}"; bell badge on this screen: "${await page.locator('[data-phone-bell]').getAttribute('aria-label')}"`)
    const before = polls
    await page.waitForTimeout(32_000)
    note(`P13 phone: /notifications asked ${polls - before} times in 32 s with the app open`)
    if (ITEMS) {
      const items = JSON.parse(readFileSync(ITEMS, 'utf-8'))
      await page.route('**/copilot/ask', (r) => r.fulfill({ json: { chat_id: 0, message: { id: 'd98', role: 'assistant', lang: 'ta', text: 'வடக்கு மண்டலத்தின் சில பணிகள்.',
        cards: [{ type: 'orders', headline: String(items.length), label: 'பணி ஆணைகள்', items, more: 0, list: null, why: { source: 'பணி ஆணைகள்' } }] } } }))
      await page.locator('[data-phone-ask-fab] [data-ask-button]').click()
      await page.locator('textarea').fill('வடக்கு மண்டலப் பணிகள்')
      await page.locator('textarea').press('Enter')
      await page.getByText('வடக்கு மண்டலத்தின் சில பணிகள்.').waitFor({ timeout: 15_000 })
      await page.waitForTimeout(1500)
      await page.getByText('5 பணி ஆணைகள்').first().click()            // the card opens its list
      await page.waitForTimeout(1200)
      await shot(page, 'p14-zonal-ask-tamil')
      const lines = await page.locator('li button span.t-small').allInnerTexts()
      note(`P14 zonal Ask (Tamil) order lines: ${lines.slice(0, 3).join(' | ')}`)
    }
    await ctx.close()
  }

  // ---------------------------------------------------------------- field officer, phone, Tamil: P11, P14, P9, P12
  {
    const { ctx, page } = await ctxOf(browser, 'phone', true)
    let polls = 0
    page.on('request', (r) => { if (r.url().includes('/notifications?')) polls++ })
    await signIn(page, 'north.field1')
    await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    await shot(page, 'p11-field-jobs-tamil')
    note(`P14 field header line: "${await text(page, '[data-field-me]')}"`)
    const names = await page.locator('[data-place-name=ta]').allInnerTexts()
    note(`P11 job cards with a Tamil name: ${names.length}; first: ${names.slice(0, 3).map((s) => s.replace(/\n/g, ' / ')).join(' | ')}`)
    await page.locator('header [aria-label^="Account"]').click(); await page.waitForTimeout(500)
    await shot(page, 'p14-field-account-tamil')
    note(`P14 field account menu: ${(await page.locator('[aria-label=Account] dl').innerText()).replace(/\s+/g, ' ')}`)
    await page.keyboard.press('Escape')
    await page.locator('[data-bell]').click(); await page.waitForTimeout(800)
    await shot(page, 'p9-field-bell-tamil')
    const practice = page.locator('[data-notice]').filter({ hasText: 'பயிற்சி' })
    note(`P9 practice notifications in the bell: ${await practice.count()}, with a due chip: ${await practice.locator('[data-due]').count()}; bell "${await page.locator('[data-bell]').getAttribute('aria-label')}"`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    const before = polls
    await page.waitForTimeout(32_000)
    note(`P13 field app: /notifications asked ${polls - before} times in 32 s with the app open`)
    // P12: answer three steps, leave with Back, reopen: it continues at the photo
    const card = page.locator('[data-field-job]').first()
    const street = await card.locator('[data-place-name] [lang=en]').first().innerText()
    await card.locator('button').first().click()
    await page.locator('[data-building-visit]').waitFor({ timeout: 20_000 })
    await page.locator('[data-next]').click(); await page.waitForTimeout(400)            // I'm here
    await page.locator('[data-found=yes]').click(); await page.locator('[data-next]').click(); await page.waitForTimeout(400)
    await page.locator('[data-building-visit] [role=group] button').nth(1).click(); await page.waitForTimeout(200)   // one floor more
    const floors = await page.locator('[data-floors]').getAttribute('data-floors')
    await page.locator('[data-next]').click(); await page.waitForTimeout(400)
    await page.locator('[data-use=house]').click(); await page.locator('[data-next]').click(); await page.waitForTimeout(500)
    await shot(page, 'p12-photo-step-first')
    await page.locator('[data-building-visit] button').first().click()                 // "My jobs" from the photo step
    await page.locator('[data-field-jobs]').waitFor({ timeout: 15_000 })
    await page.locator('[data-field-job]').first().locator('button').first().click()
    await page.locator('[data-building-visit]').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(600)
    await shot(page, 'p12-reopened')
    const pb = page.locator('[data-building-visit] [role=progressbar]')
    note(`P12 "${street}": floors given ${floors}, use house; reopened at step ${await pb.getAttribute('aria-valuenow')} of ${await pb.getAttribute('aria-valuemax')}, camera button shown = ${await page.locator('[data-camera]').count() > 0}`)
    await page.goBack(); await page.waitForTimeout(400)                                // back to the use step: kept?
    note(`P12 one step back: use "house" still chosen = ${await page.locator('[data-use=house][aria-checked=true]').count() > 0}`)
    await page.goBack(); await page.waitForTimeout(400)
    note(`P12 floors step: shows ${await page.locator('[data-floors]').getAttribute('data-floors')}`)
    await page.goBack(); await page.waitForTimeout(400)
    note(`P12 first question: "This is the building" still chosen = ${await page.locator('[data-found=yes][aria-checked=true]').count() > 0}`)
    await ctx.close()
  }

  // ---------------------------------------------------------------- field officer, laptop size (Tamil)
  {
    const { ctx, page } = await ctxOf(browser, 'laptop', true)
    await signIn(page, 'north.field1')
    await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    await shot(page, 'p11-field-jobs-tamil-laptop')
    note(`P11 laptop size: Tamil names ${await page.locator('[data-place-name=ta]').count()}; header "${await text(page, '[data-field-me]')}"`)
    await ctx.close()
  }

  // ---------------------------------------------------------------- zonal office, laptop: B2, B3; the owner page in Tamil: B1
  {
    const { ctx, page } = await ctxOf(browser, 'laptop')
    let polls = 0
    page.on('request', (r) => { if (r.url().includes('/notifications?')) polls++ })
    await signIn(page, 'north.zonal')
    await page.locator('nav[aria-label=Sections]').waitFor({ timeout: 40_000 })
    await page.waitForTimeout(1500)
    await page.locator('nav[aria-label=Sections] button', { hasText: 'Owners' }).click()
    await page.locator('[data-phone-owners]').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(800)
    await shot(page, 'b2-laptop-owner-answers')
    note(`B2 laptop Owner answers: ${(await page.locator('[data-phone-owner]').evaluateAll((els) => els.map((e) => e.getAttribute('data-phone-owner')))).join(', ')}`)
    await page.locator('[data-phone-owner=confirmed]').first().click()
    await page.waitForTimeout(2000)
    await shot(page, 'b2-laptop-owner-answer-opens-order')
    note(`B2 opened: ${await page.evaluate(() => location.hash)}`)
    const before = polls
    await page.waitForTimeout(32_000)
    note(`P13 laptop: /notifications asked ${polls - before} times in 32 s`)
    await page.locator('[data-bell]').first().click(); await page.waitForTimeout(800)
    await shot(page, 'b2-laptop-bell')
    note(`B2 bell: ${(await page.locator('[data-notice=owner_reply]').allInnerTexts()).slice(0, 2).map((s) => s.replace(/\s+/g, ' ')).join(' | ')}`)
    await page.keyboard.press('Escape')
    // B3: a new link on an open North building order with no owner link, then the message
    const wid = Number(process.env.D98_WID ?? 0)
    if (wid) {
      await page.evaluate((id) => { location.hash = `#/workorders/${id}` }, wid)
      await page.waitForTimeout(2500)
      await page.getByRole('button', { name: 'Ask the owner' }).click()
      await page.locator('[data-owner-message]').waitFor({ timeout: 15_000 })
      await page.waitForTimeout(600)
      await shot(page, 'b3-share-message')
      const msg = await page.locator('[data-owner-message]').innerText()
      const url = /https:\/\/\S+/.exec(msg)?.[0] ?? ''
      const own = msg.split('\n').filter((l) => l.trim() === url).length
      note(`B3 message: the link alone on its line ${own} times (Tamil + English), link = ${url.replace(/\/o\/\w+/, '/o/<token>')}, letters/digits only = ${/\/o\/[A-Za-z0-9]+$/.test(url)}`)
      const wa = await page.locator('[data-whatsapp]').getAttribute('href')
      note(`B3 WhatsApp text decodes to the same message: ${decodeURIComponent(wa!.split('text=')[1]) === msg}`)
      // B1: the owner page in Tamil, phone size, through the same address WhatsApp opens
      const ph = await ctxOf(browser, 'phone')
      await ph.page.addInitScript(() => { try { localStorage.setItem('gc.lang', 'ta') } catch { /* */ } })
      await ph.page.goto(url.replace(/^https:\/\/[^/]+/, APP.replace(/\/$/, '')), { waitUntil: 'domcontentloaded' })
      await ph.page.getByText('மண்டலம்').first().waitFor({ timeout: 20_000 })
      await ph.page.waitForTimeout(800)
      await shot(ph.page, 'b1-owner-page-tamil')
      note(`B1 owner page (Tamil): "${(await ph.page.locator('main p.t-small').first().innerText()).replace(/\s+/g, ' ')}"`)
      await ph.ctx.close()
      const rv = await page.request.post(`${APP}api/workorders/${wid}/owner-link/revoke`)
      note(`B1/B3 the check's link cancelled again: ${rv.status()}`)
    }
    await ctx.close()
  }
  await browser.close()
}

main().catch((e) => { console.error(e); process.exit(1) })
