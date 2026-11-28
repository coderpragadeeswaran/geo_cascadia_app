/** D95: the copilot's AI status, checked live (`npm run preview:https` on :5173 + the API on :8000):
 *    npx tsx scripts/ai_status_d95.ts [outDir]
 *  Head office on the laptop (the dot in the map's top bar, its tooltip, the red notice, an Ask answer with the grey
 *  "Built-in answer (AI offline)" line), Head office on the phone, north.zonal (no dot). The GREEN and AMBER dots are drawn
 *  from a status answer faked in the browser only (`page.route`) — marked as such — because they need working keys.
 *  Passwords come from data/org/demo_users.local.json and are never printed. The welcome is answered "done" in the
 *  browser only (/me/prefs), so the real accounts keep theirs. */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2] ?? '../docs/screenshots/d95'
const APP = process.env.APP_URL ?? 'https://localhost:5173/'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const say = (s: string) => console.log(s)

async function open(browser: Browser, user: string, phone = false, fake?: object): Promise<Page> {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 }, deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone, hasTouch: phone, ignoreHTTPSErrors: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => say(`  page error: ${e.message}`))
  await page.route('**/me/prefs', async (r) => {
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true, briefing_on: false } })
  })
  if (fake) await page.route('**/ai/status', (r) => r.fulfill({ json: fake }))
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', user); await page.fill('#p', PW[user].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
  await page.waitForTimeout(phone ? 4000 : 9000)
  return page
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  {   // Head office, laptop, the real status (the keys on this laptop)
    const page = await open(browser, 'coimbatore.commissioner')
    const dot = page.locator('[data-ai-dot]')
    await dot.waitFor({ timeout: 20_000 })
    say(`Head office laptop: dot = ${await dot.getAttribute('data-ai-dot')}; notice: ${await page.locator('[data-ai-notice]').innerText().catch(() => '(none)')}`)
    await page.screenshot({ path: join(OUT, 'head-laptop-red-notice.png') })
    await dot.hover(); await page.locator('[data-ai-tip]').waitFor(); await page.waitForTimeout(400)
    say(`  tooltip: ${(await page.locator('[data-ai-tip]').innerText()).replace(/\s+/g, ' ')}`)
    await page.screenshot({ path: join(OUT, 'head-laptop-tooltip.png') })
    await page.locator('[data-ai-recheck]').click(); await page.waitForTimeout(3000)
    say(`  after Recheck now: ${(await page.locator('[data-ai-tip]').innerText()).replace(/\s+/g, ' ').slice(0, 160)}`)
    await page.mouse.move(600, 400); await page.waitForTimeout(600)
    await page.locator('[data-ai-notice] button').click(); await page.waitForTimeout(300)
    say(`  notice closed: ${(await page.locator('[data-ai-notice]').count()) === 0}`)
    await page.locator('[data-ask-button]').first().click()
    await page.locator('[data-ask-panel] textarea').fill('overdue work orders')
    await page.keyboard.press('Enter')
    await page.locator('[data-ask-fallback]').waitFor({ timeout: 60_000 })
    await page.waitForTimeout(1500)
    say(`  Ask answer: "${(await page.locator('[data-ask-answer]').last().innerText()).replace(/\s+/g, ' ').slice(0, 140)}"`)
    await page.screenshot({ path: join(OUT, 'head-ask-builtin-line.png') })
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000)
    say(`  after a reload the closed notice stays closed: ${(await page.locator('[data-ai-notice]').count()) === 0}`)
    await page.context().close()
  }
  {   // Head office, phone
    const page = await open(browser, 'coimbatore.commissioner', true)
    await page.locator('[data-ai-dot]').waitFor({ timeout: 20_000 })
    say(`Head office phone: dot = ${await page.locator('[data-ai-dot]').getAttribute('data-ai-dot')}`)
    await page.screenshot({ path: join(OUT, 'head-phone-dot.png') })
    await page.context().close()
  }
  {   // zonal office: never a dot or a notice
    const page = await open(browser, 'north.zonal')
    say(`north.zonal: dots ${await page.locator('[data-ai-dot]').count()}, notices ${await page.locator('[data-ai-notice]').count()}`)
    await page.screenshot({ path: join(OUT, 'zonal-no-dot.png') })
    await page.context().close()
  }
  const now = new Date()
  for (const [state, extra] of [['ok', { reason: 'The AWS keys work. Expiry time not known.', expires_at: null }],
    ['expiring', { reason: 'The keys expire at 22:10 (in 18 min).', expires_at: new Date(now.getTime() + 18 * 60_000).toISOString() }]] as const) {
    const fake = { offline: false, state, ...extra, checked_at: now.toISOString(), since: now.toISOString(), expired_at: null, last_known: state, fallback: false, check_every_min: 10 }
    const page = await open(browser, 'coimbatore.commissioner', false, fake)
    await page.locator('[data-ai-dot]').hover(); await page.locator('[data-ai-tip]').waitFor(); await page.waitForTimeout(400)
    say(`FAKED in the browser (${state}): dot = ${await page.locator('[data-ai-dot]').getAttribute('data-ai-dot')}; notice ${await page.locator('[data-ai-notice]').count()}`)
    await page.screenshot({ path: join(OUT, `head-laptop-${state}-FAKED.png`) })
    await page.context().close()
  }
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
