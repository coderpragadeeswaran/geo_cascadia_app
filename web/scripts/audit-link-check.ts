/** D70 check: an Audit row's "Open" link opens that object's drawer on Explore, and the drawer open is itself logged.
 *  Every Google request is blocked (no map load); passwords from data/org/demo_users.local.json, never printed.
 *  npx tsx scripts/audit-link-check.ts */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.addInitScript(() => { localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29')) })
let blocked = 0
await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? (blocked++, r.abort()) : r.continue()))
const page = await ctx.newPage()
const opens: string[] = []
page.on('request', (q) => { if (q.url().endsWith('/audit/open')) opens.push(q.postData() ?? '') })
await page.goto(APP + '#/audit', { waitUntil: 'domcontentloaded' })
await page.getByLabel('User name').fill('commissioner')
await page.getByLabel('Password').fill(PW.commissioner.password)
await page.getByRole('button', { name: 'Sign in' }).click()
await page.getByRole('table', { name: 'Audit log' }).waitFor({ timeout: 90_000 })
await page.getByLabel('Action').selectOption('object.open')
await page.waitForTimeout(1500)
const row = page.getByRole('table', { name: 'Audit log' }).locator('tbody tr').filter({ hasText: 'Building on 8th Street' }).first()
console.log('row:', (await row.innerText()).replace(/\s+/g, ' ').slice(0, 160))
await row.getByRole('button', { name: /Open/ }).click()
await page.waitForTimeout(6000)
const drawer = await page.locator('body').innerText()
const m = /8th Street, Ganapathy/.test(drawer)
console.log(`after Open: page hash "${await page.evaluate(() => location.hash)}", drawer mentions 8th Street: ${m}`)
console.log(`audit/open calls from the browser: ${opens.length} -> ${opens.join(' | ')}`)
// read the newest row back through the API with the same session
const top = (await page.evaluate(async () => (await fetch('http://localhost:8000/audit?page_size=1&user=commissioner', { credentials: 'include' })).json())).rows[0]
console.log(`newest row for commissioner: #${top.id} ${top.what}`)
await browser.close()
console.log(`Google requests blocked: ${blocked}; map loads: 0`)
