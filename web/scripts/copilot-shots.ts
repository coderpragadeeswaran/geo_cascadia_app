/** D91 screenshots of the assistant (API :8000 + the app on :5173, https preview or dev): the start screen (one greeting
 *  line, the slim attention strip, one row of chips), a short answer with its list collapsed and then opened, the
 *  "them" conversation (off-topic line, narrowing, the confirm card with the real routing), the separate Earlier chats
 *  panel, "Why this colour?" for a selected building, a zonal refusal with its next-step button, and the field officer's
 *  phone sheet. Night and Daylight at 1366 × 768, the phone at 390 × 844. Google is blocked (no Street View requests: the
 *  photos show their icons). Sign-in through the real form; passwords from data/org/demo_users.local.json (never printed).
 *  npx tsx scripts/copilot-shots.ts [shot ...] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const OUT = '../docs/screenshots/copilot'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/

let browser: Browser
const errors: string[] = []
async function open(theme: 'night' | 'day', phone = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 }, ignoreHTTPSErrors: true,
    deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone })
  await ctx.addInitScript((m) => {
    localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29'))
  }, theme === 'day' ? 'daylight' : 'night')
  await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  page.on('response', (r) => { if (r.status() >= 500 && /\/copilot\//.test(r.url())) errors.push(`${r.status()} ${r.url()}`) })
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
  const s = page.getByRole('button', { name: /^Skip/ }); if (await s.count()) await s.first().click().catch(() => undefined)
  await page.waitForTimeout(1500)
  // the first-login welcome / briefing may be open: Escape closes them
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200) }
}
async function openAsk(page: Page) {
  if (await page.locator('[data-ask-panel]').count()) return
  const tile = page.locator('[data-phone-tile="ask"]')
  if (await tile.count()) await tile.first().click()
  else await page.locator('[data-ask-button]').first().click()
  await page.locator('[data-ask-panel]').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(500)
}
async function ask(page: Page, q: string) {
  const n = await page.locator('[data-ask-answer]').count()
  await page.locator('[data-ask-input]').fill(q)
  await page.keyboard.press('Enter')
  await page.locator('[data-ask-answer]').nth(n).waitFor({ timeout: 90_000 })
  await page.waitForTimeout(1300)
}
const shot = (page: Page, name: string, theme: string) => page.screenshot({ path: `${OUT}/${name}_${theme}.png` })
const said = async (page: Page) => (await page.locator('[data-ask-text]').last().innerText().catch(() => '')).replace(/\s+/g, ' ')

const SHOTS: Record<string, (theme: 'night' | 'day') => Promise<void>> = {
  async head(theme) {
    const page = await open(theme)
    await signIn(page, 'coimbatore.commissioner')
    await openAsk(page)
    await page.locator('[data-ask-chip]').first().waitFor({ timeout: 15_000 })
    console.log(`  start: "${(await page.locator('[data-ask-hello]').innerText()).trim()}" · nudge strip ${await page.locator('[data-ask-nudge]').count()} · chips ${await page.locator('[data-ask-chip]').count()} · voice toggle in header ${await page.getByRole('button', { name: 'Voice settings' }).count()}`)
    await shot(page, '01_start', theme)
    await ask(page, 'Shops not in register')
    console.log(`  answer: "${await said(page)}" · cost line ${await page.locator('[data-ask-cost]').count()} · photos before opening ${await page.locator('[data-ask-answer] img').count()}`)
    await shot(page, '02_answer_collapsed', theme)
    await page.locator('[data-ask-collapse]').last().click()
    await page.waitForTimeout(700)
    await shot(page, '03_answer_open', theme)
    await page.locator('[data-ask-collapse]').last().click()
    await ask(page, 'how about eating chicken')
    console.log(`  off topic: "${await said(page)}"`)
    await ask(page, 'only on Sakthi Main Road')
    console.log(`  narrowed: "${await said(page)}"`)
    await ask(page, 'send them to North zone')
    console.log(`  confirm: "${(await page.locator('[data-ask-confirm-title]').last().innerText()).trim()}" · "${(await page.locator('[data-ask-undo-note]').last().innerText()).trim()}"`)
    await shot(page, '04_them_confirm', theme)
    await page.locator('[data-ask-cancel]').last().click()
    await page.getByRole('button', { name: 'Earlier chats' }).click()
    await page.locator('[data-ask-history]').waitFor()
    await page.waitForTimeout(900)
    await shot(page, '05_history_panel', theme)
    await page.getByRole('button', { name: 'Back to the chat' }).click()
    await page.waitForTimeout(500)
    // select a building through the answer's own list, then "Why this colour?"
    await page.getByRole('button', { name: 'New chat' }).click()
    await ask(page, 'Shops not in register')
    await page.locator('[data-ask-collapse]').last().click()
    await page.locator('[data-ask-item]').first().click()
    await page.waitForTimeout(400)
    await page.locator('[data-ask-collapsed-body] button', { hasText: 'Open' }).first().click()
    await page.waitForTimeout(2500)
    await openAsk(page)
    const chip = page.locator('[data-ask-chip]', { hasText: 'Why this colour?' })
    console.log(`  selected building: "Why this colour?" chip ${await chip.count()}`)
    if (await chip.count()) {
      const n = await page.locator('[data-ask-answer]').count()
      await chip.first().click()
      await page.locator('[data-ask-answer]').nth(n).waitFor({ timeout: 90_000 })
      await page.waitForTimeout(1500)
      console.log(`  why: "${await said(page)}"`)
      await shot(page, '06_why_colour', theme)
    }
    await page.context().close()
  },
  async zonal(theme) {
    const page = await open(theme)
    await signIn(page, 'north.zonal')
    await openAsk(page)
    await ask(page, 'approve requests')
    console.log(`  zonal refusal: "${await said(page)}" · next buttons ${await page.locator('[data-ask-next] [data-ask-chip]').count()}`)
    await shot(page, '07_zonal_refusal', theme)
    await page.context().close()
  },
  async field(theme) {
    const page = await open(theme, true)
    await signIn(page, 'north.field1')
    await openAsk(page)
    console.log(`  field start: "${(await page.locator('[data-ask-hello]').innerText()).trim()}"`)
    await shot(page, '08_field_phone_start', theme)
    await ask(page, 'Next job')
    await ask(page, 'show me the zone scorecard')
    console.log(`  field refusal: "${await said(page)}"`)
    await shot(page, '09_field_phone_answers', theme)
    await page.context().close()
  },
}

async function main() {
  browser = await chromium.launch()
  const want = process.argv.slice(2)
  for (const [name, fn] of Object.entries(SHOTS)) {
    if (want.length && !want.includes(name)) continue
    for (const theme of ['night', 'day'] as const) {
      if (theme === 'day' && name !== 'head') continue                  // Daylight: the main flow; the others in Night
      console.log(`${name} · ${theme}`)
      try { await fn(theme) } catch (e) { errors.push(`${name}/${theme}: ${(e as Error).message.slice(0, 200)}`) }
    }
  }
  await browser.close()
  console.log(errors.length ? `errors:\n  ${errors.join('\n  ')}` : 'no page errors, no failed assistant call')
}
void main()
