/** D74: one tall Under the Hood section (default "routing") as successive 1366 × 768 viewport pictures, to check by eye.
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/hood-scroll.ts [section id] [night|day] */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const id = process.argv[2] ?? 'routing'
const theme = process.argv[3] === 'day' ? 'day' : 'night'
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
const sc = await page.evaluate((sid) => {
  const sec = document.getElementById(sid)!
  let p: HTMLElement | null = sec.parentElement
  while (p && !(p.scrollHeight > p.clientHeight + 40 && getComputedStyle(p).overflowY !== 'visible')) p = p.parentElement
  const top = sec.getBoundingClientRect().top - (p?.getBoundingClientRect().top ?? 0) + (p?.scrollTop ?? 0)
  return { top, h: sec.getBoundingClientRect().height }
}, id)
for (let k = 0, y = sc.top - 10; y < sc.top + sc.h; k++, y += 640) {
  await page.evaluate(([sid, yy]) => {
    let p: HTMLElement | null = document.getElementById(sid as string)!.parentElement
    while (p && !(p.scrollHeight > p.clientHeight + 40 && getComputedStyle(p).overflowY !== 'visible')) p = p.parentElement
    if (p) p.scrollTop = yy as number
  }, [id, y])
  await page.waitForTimeout(700)
  await page.screenshot({ path: `../docs/screenshots/landing/hood_${id}_part${k + 1}_${theme}.png` })
}
console.log(`section ${id}: ${Math.round(sc.h)} px tall`)
await b.close()
