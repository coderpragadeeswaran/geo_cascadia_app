/** D94: the phone fixes, checked live at phone size (390 × 844, touch) against `npm run preview:https` (:5173) and the
 *  API (:8000). Screenshots of every changed screen + what each step found:
 *    npx tsx scripts/phone_d94.ts [outDir]
 *  P1 welcome (zonal, field, Head office demo: steps shown, never finished, so the real phone still gets it), P2 Back
 *  (page.goBack = the phone's Back), P3 menu + "Best on a laptop", P4 sign-in in Tamil + remembered, P5 the round Ask
 *  button, P6 Ask with the keyboard (simulated: the window loses 300 px, as Chrome does with resizes-content), R3 zonal
 *  search, the zonal Practice screen, the field Practice visit. Passwords come from data/org/demo_users.local.json and
 *  are never printed. */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2] ?? '../docs/screenshots/d94'
const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const VENUE = { latitude: 13.0067, longitude: 80.2206 }          // far from Coimbatore: a venue
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const found: string[] = []
const note = (s: string) => { found.push(s); console.log(s) }
const shot = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${name}.png`) })

async function phone(browser: Browser, opts: { skipWelcome?: boolean } = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    ignoreHTTPSErrors: true, geolocation: VENUE, permissions: ['geolocation'], locale: 'en-IN' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => note(`  page error: ${e.message}`))
  // the welcome stays NOT done on the server: later contexts are told it is, so it doesn't cover what they check
  if (opts.skipWelcome) await page.route('**/me/prefs', async (r) => {
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true } })
  })
  return { ctx, page }
}

async function signIn(page: Page, user: string) {
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', user)
  await page.fill('#p', PW[user].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
}
const visible = async (page: Page, sel: string) => (await page.locator(sel).count()) > 0 && page.locator(sel).first().isVisible()

async function main() {
  const browser = await chromium.launch({ headless: process.env.HEADED !== '1' })

  // ---------------------------------------------------------------- P4 sign-in in Tamil, remembered on this device
  {
    const { ctx, page } = await phone(browser)
    await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
    await page.locator('[data-signin-lang] button[lang=ta]').click()
    await page.waitForTimeout(300)
    await shot(page, 'p4-signin-tamil')
    note(`P4 sign-in after தமிழ்: title "${await page.locator('[data-signin-form] h2').innerText()}", button "${await page.locator('[data-signin-form] button[type=submit]').innerText()}"`)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
    note(`P4 after reopening: title "${await page.locator('[data-signin-form] h2').innerText()}" (gc.lang = ${await page.evaluate(() => localStorage.getItem('gc.lang'))})`)
    await page.fill('#u', 'north.zonal'); await page.fill('#p', 'wrong-password-x')
    await page.locator('[data-signin-form] button[type=submit]').click()
    await page.locator('[data-signin-form] [role=alert]').waitFor({ timeout: 15_000 })
    note(`P4 a wrong password in Tamil: "${await page.locator('[data-signin-form] [role=alert]').innerText()}"`)
    await shot(page, 'p4-signin-tamil-error')
    await page.locator('[data-signin-lang] button[lang=en]').click()
    await ctx.close()
  }

  // ---------------------------------------------------------------- P1 the zonal office's phone welcome (not finished)
  {
    const { ctx, page } = await phone(browser)
    await signIn(page, 'north.zonal')
    await page.locator('[data-welcome]').waitFor({ timeout: 30_000 })
    for (let i = 1; i <= 3; i++) {
      await page.waitForTimeout(700)
      await shot(page, `p1-zonal-welcome-${i}`)
      note(`P1 zonal welcome ${i}: ${(await page.locator('[data-welcome]').innerText()).replace(/\s+/g, ' ').slice(0, 150)}`)
      if (i < 3) await page.locator('[data-welcome] button.btn-solid').click()
    }
    await ctx.close()                                            // never "Got it": the real phone still shows it
  }

  // ---------------------------------------------------------------- zonal: home, Ask, menu, Back, search, practice
  {
    const { ctx, page } = await phone(browser, { skipWelcome: true })
    await signIn(page, 'north.zonal')
    await page.locator('[data-phone-home]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1500)
    await shot(page, 'p5-zonal-home-ask')
    const fab = await page.locator('[data-ask-button]').boundingBox()
    note(`P5 zonal home: round Ask at x=${Math.round(fab?.x ?? -1)} y=${Math.round(fab?.y ?? -1)} ${Math.round(fab?.width ?? 0)}×${Math.round(fab?.height ?? 0)}; Ask tile gone: ${!(await visible(page, '[data-phone-tile=ask]'))}`)
    // the last tile scrolled to the end must not sit under the button
    await page.locator('#phone-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
    await page.waitForTimeout(400)
    const last = await page.locator('[data-phone-laptop-hint]').boundingBox()
    note(`P5 at the bottom: the last line ends at y=${Math.round((last?.y ?? 0) + (last?.height ?? 0))}, the Ask button starts at y=${Math.round(fab?.y ?? 0)}`)
    await shot(page, 'p5-zonal-home-bottom')
    await page.locator('#phone-scroll').evaluate((el) => el.scrollTo({ top: 0 }))

    // P3 the menu
    await page.locator('[data-phone-menu-button]').click()
    await page.locator('[data-phone-menu]').waitFor()
    await page.waitForTimeout(500)
    await shot(page, 'p3-zonal-menu')
    note(`P3 zonal menu, on this phone: ${(await page.locator('[data-phone-menu-item]').allInnerTexts()).join(' · ')}`)
    note(`P3 zonal menu, best on a laptop: ${(await page.locator('[data-laptop-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-laptop-card')))).join(' · ')}`)
    await page.locator('[data-bottom-sheet]').evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
    await page.waitForTimeout(300)
    await shot(page, 'p3-zonal-menu-laptop')
    await page.goBack()                                          // P2: Back closes the menu
    await page.waitForTimeout(600)
    note(`P2 Back with the menu open: menu closed = ${!(await visible(page, '[data-phone-menu]'))}, still home = ${await visible(page, '[data-phone-home]')}`)

    // P2 list → item → Back → list → Back → home
    await page.locator('[data-phone-tile=assign]').click()
    await page.locator('[data-phone-assign]').first().waitFor({ timeout: 20_000 })
    await page.waitForTimeout(500)
    await shot(page, 'p2-zonal-assign-list')
    note(`P2 Assign work list: ${(await page.locator('[data-phone-assign]').allInnerTexts()).map((t) => t.split('\n')[0]).join(' | ')}`)
    await page.locator('[data-phone-assign]').first().click()
    await page.locator('[data-bottom-sheet]').waitFor()
    await page.waitForTimeout(500)
    await shot(page, 'p2-zonal-assign-sheet')
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Back on the officer sheet: sheet closed = ${!(await visible(page, '[data-bottom-sheet]'))}, list still there = ${await visible(page, '[data-phone-assign]')}`)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Back on the list: home = ${await visible(page, '[data-phone-home]')}`)
    // Today and Map are screens too; the Map's two chips are tabs
    await page.locator('[data-phone-tile=today]').click(); await page.waitForTimeout(800)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Today → Back: home = ${await visible(page, '[data-phone-home]')}`)
    await page.locator('[data-phone-tile=map]').click()
    await page.locator('[data-phone-chip=discrepancy]').waitFor({ timeout: 20_000 })
    await page.locator('[data-phone-chip=discrepancy]').click(); await page.waitForTimeout(500)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Map, Differs → Back: "Not in register" selected = ${await page.locator('[data-phone-chip=no_record]').getAttribute('aria-selected')}, still the Map = ${await visible(page, '[data-phone-findings]')}`)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Map → Back: home = ${await visible(page, '[data-phone-home]')}`)

    // R3 search, zone only
    await page.locator('[data-phone-tile=search]').click()
    await page.locator('[data-phone-search]').fill('Sakthi')
    await page.waitForTimeout(2500)
    await shot(page, 'r3-zonal-search-sakthi')
    note(`R3 zonal search "Sakthi": ${await page.locator('p.t-small.ink3').first().innerText()}`)
    await page.locator('[data-phone-property]').first().click()
    await page.waitForTimeout(2500)
    await shot(page, 'r3-zonal-search-timeline')
    note(`R3 opened: ${(await page.locator('#phone-scroll').innerText()).replace(/\s+/g, ' ').slice(0, 120)}`)
    await page.goBack(); await page.waitForTimeout(800)
    await page.locator('[data-phone-search]').fill('Sanganur')
    await page.waitForTimeout(2500)
    note(`R3 zonal search "Sanganur" (a Central area): ${await page.locator('p.t-small.ink3').first().innerText()}`)
    await shot(page, 'r3-zonal-search-other-zone')
    await page.goBack(); await page.waitForTimeout(700)

    // Flagged visits (the sample visit) and the laptop page opened on the phone
    await page.locator('[data-phone-tile=visits]').click()
    await page.waitForTimeout(2500)
    await shot(page, 'sample-zonal-flagged')
    note(`Sample flagged visits: ${(await page.locator('[data-phone-visit-row]').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | ')}`)
    await page.goBack(); await page.waitForTimeout(600)
    await page.evaluate(() => { location.hash = '#/review' })
    await page.locator('[data-best-on-laptop]').waitFor({ timeout: 15_000 })
    await shot(page, 'p3-review-on-phone')
    note(`P3 #/review on the phone: ${(await page.locator('[data-best-on-laptop]').innerText()).replace(/\s+/g, ' ').slice(0, 160)}`)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Back from it: home = ${await visible(page, '[data-phone-home]')}`)

    // the zonal Practice screen: one practice for north.field1 here (the venue)
    await page.locator('[data-phone-tile=practice]').click()
    await page.locator('[data-phone-practice]').waitFor()
    await page.waitForTimeout(2500)
    await shot(page, 'practice-zonal')
    await page.locator('[data-practice-officer]', { hasText: 'North Bill Collector 1' }).click()
    await page.locator('[data-practice-make]').click()
    await page.locator('[data-phone-practice] [role=status]').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(1200)
    note(`Practice (zonal): ${await page.locator('[data-phone-practice] [role=status]').innerText()}`)
    await shot(page, 'practice-zonal-made')
    await page.goBack(); await page.waitForTimeout(700)

    // P6 Ask with the keyboard open
    await page.locator('[data-ask-button]').click()
    await page.locator('[data-ask-panel]').waitFor()
    await page.waitForTimeout(800)
    await page.locator('[data-ask-panel] textarea').click()
    await page.setViewportSize({ width: 390, height: 544 })      // the keyboard takes 300 px
    await page.waitForTimeout(800)
    await page.locator('[data-ask-panel] textarea').fill('shops not in register')
    const head = await page.locator('#ask-title').boundingBox()
    const box = await page.locator('[data-ask-panel] textarea').boundingBox()
    note(`P6 keyboard (window 390×544): Ask header top y=${Math.round(head?.y ?? -1)} (visible = ${(head?.y ?? -1) >= 0}), input bottom y=${Math.round((box?.y ?? 0) + (box?.height ?? 0))} of 544`)
    await shot(page, 'p6-ask-keyboard')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(500)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Back with Ask open: closed = ${!(await visible(page, '[data-ask-panel]'))}`)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 Back on home leaves the app: url now ${page.url().slice(0, 40)}`)
    await ctx.close()
  }

  // ---------------------------------------------------------------- field: welcome, Practice visit, Back through the steps
  {
    const { ctx, page } = await phone(browser)
    await signIn(page, 'north.field1')
    await page.locator('[data-welcome]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(700)
    await shot(page, 'p1-field-welcome-1')
    note(`P1 field welcome 1: ${(await page.locator('[data-welcome]').innerText()).replace(/\s+/g, ' ').slice(0, 140)}`)
    await ctx.close()
  }
  {
    const { ctx, page } = await phone(browser, { skipWelcome: true })
    await signIn(page, 'north.field1')
    await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(2500)
    await shot(page, 'field-home-practice-ask')
    note(`Field home: ${(await page.locator('h1').first().innerText())}; practice cards ${await page.locator('[data-practice-chip]').count()}; Ask button ${await visible(page, '[data-ask-button]')}`)
    await page.locator('[data-job-card]').filter({ has: page.locator('[data-practice-chip]') }).first().click()
    await page.locator('[data-building-visit]').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(2500)
    await shot(page, 'practice-field-look')
    note(`Practice look step: ${(await page.locator('[data-building-visit]').innerText()).replace(/\s+/g, ' ').slice(0, 170)}; photo = ${await page.locator('[data-practice-photo]').getAttribute('data-practice-photo')}`)
    await page.locator('[data-next]').click(); await page.waitForTimeout(500)
    await page.locator('[data-found=yes]').click()
    await page.locator('[data-next]').click(); await page.waitForTimeout(500)
    note(`Practice step 3: ${(await page.locator('[data-building-visit] p').first().innerText())}`)
    await shot(page, 'practice-field-floors')
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 field Back on the floors step: "${await page.locator('[data-building-visit] p').first().innerText()}"`)
    await page.goBack(); await page.waitForTimeout(700)
    note(`P2 field Back again: "${await page.locator('[data-building-visit] p').first().innerText()}"`)
    await page.goBack(); await page.waitForTimeout(900)
    note(`P2 field Back on the first step: My jobs = ${await visible(page, '[data-field-jobs]')}`)
    await shot(page, 'p2-field-back-home')
    await ctx.close()
  }

  // ---------------------------------------------------------------- Head office (the read-only demo): welcome, home, menu, approvals
  {
    const { ctx, page } = await phone(browser)
    await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => fetch('/api/auth/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'head' }), credentials: 'include' }))
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-welcome]').waitFor({ timeout: 30_000 })
    for (let i = 1; i <= 3; i++) {
      await page.waitForTimeout(700)
      await shot(page, `p1-head-welcome-${i}`)
      note(`P1 Head office welcome ${i}: ${(await page.locator('[data-welcome]').innerText()).replace(/\s+/g, ' ').slice(0, 150)}`)
      await page.locator('[data-welcome] button.btn-solid').click()    // a demo saves "done" in this browser only
    }
    await page.waitForTimeout(800)
    await shot(page, 'p5-head-home-ask')
    await page.locator('[data-phone-menu-button]').click()
    await page.locator('[data-phone-menu]').waitFor(); await page.waitForTimeout(500)
    note(`P3 Head office menu, best on a laptop: ${(await page.locator('[data-laptop-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-laptop-card')))).join(' · ')}`)
    await page.locator('[data-bottom-sheet]').evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
    await page.waitForTimeout(300)
    await shot(page, 'p3-head-menu-laptop')
    await page.goBack(); await page.waitForTimeout(600)
    await page.locator('[data-phone-tile=approvals]').click()
    await page.waitForTimeout(3000)
    await shot(page, 'sample-head-approvals')
    note(`Head office Approvals: ${(await page.locator('#phone-scroll').innerText()).replace(/\s+/g, ' ').slice(0, 260)}`)
    await ctx.close()
  }
  await browser.close()
  console.log(`\n${found.length} findings; screenshots in ${OUT}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
