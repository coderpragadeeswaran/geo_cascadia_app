/** D74: every Under the Hood section of Ward 29 as its own picture (1366 × 768, Google blocked), to check by eye that no
 *  text runs out of its box. → docs/screenshots/landing/hood_<n>_<id>_<theme>.png
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/hood-sections.ts [night|day] */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const theme = process.argv[2] === 'day' ? 'day' : 'night'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.addInitScript((m) => { localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.area', JSON.stringify('ward29')) }, theme === 'day' ? 'daylight' : 'night')
await ctx.addInitScript('window.__name = (f) => f')
await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
const page = await ctx.newPage()
await page.goto(APP, { waitUntil: 'domcontentloaded' })
await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
const form = page.getByRole('form', { name: 'Sign in' })
await form.getByLabel('User name').fill('coimbatore.commissioner')
await form.getByLabel('Password').fill(PW['coimbatore.commissioner'].password)
await form.getByRole('button', { name: 'Sign in' }).click()
await form.waitFor({ state: 'detached', timeout: 60_000 })
await page.goto(APP + '#/hood', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(8000)
const ids = await page.locator('section[id]').evaluateAll((s) => s.map((x) => x.id))
console.log(ids.join(', '))
let i = 0
for (const id of ids) {
  const el = page.locator(`section[id="${id}"]`).first()
  await el.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await el.screenshot({ path: `../docs/screenshots/landing/hood_${String(++i).padStart(2, '0')}_${id}_${theme}.png` })
}
await b.close()
