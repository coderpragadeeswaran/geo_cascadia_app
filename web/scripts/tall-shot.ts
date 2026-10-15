/** D72: a page at 1366 px wide in one very tall window (the text wraps exactly as at 1366×768), cut into 1366×900 tiles,
 *  to look at every section for text leaving its box. Google blocked. Passwords never printed.
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/tall-shot.ts <hash> <user> <area> <outdir> [night|day] [extra-js] */
import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const [hash, user, area, out, theme = 'night', extra] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const H = Number(process.env.TALL ?? 9000)
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1366, height: H } })
await ctx.addInitScript(([m, a]) => { localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.area', JSON.stringify(a)) },
  [theme === 'day' ? 'daylight' : 'night', area])
await ctx.addInitScript('window.__name = (f) => f')
await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
const page = await ctx.newPage()
await page.goto(APP, { waitUntil: 'domcontentloaded' })
await page.getByLabel('User name').fill(user)
await page.getByLabel('Password').fill(PW[user].password)
await page.getByRole('button', { name: 'Sign in' }).click()
await page.getByRole('form', { name: 'Sign in' }).waitFor({ state: 'detached', timeout: 60_000 })
await page.goto(APP + hash, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(7000)
if (extra) { await page.evaluate(extra); await page.waitForTimeout(1500) }
// the page's own scroll box grows to its content, so one screenshot holds everything
const full = await page.evaluate(() => {
  const sc = Array.from(document.querySelectorAll('.overflow-y-auto')).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] as HTMLElement | undefined
  return sc ? sc.scrollHeight : document.body.scrollHeight
})
console.log('content height', full)
await page.screenshot({ path: `${out}/tall.png`, clip: { x: 0, y: 0, width: 1366, height: Math.min(H, full + 40) } })
await b.close()
