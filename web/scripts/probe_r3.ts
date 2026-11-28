/** R3 probe: does opening a job switch the field app's language? (read only: PUT /me/lang is not sent) */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const APP = 'https://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const OUT = process.argv[2] ?? '.'

async function main() {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    ignoreHTTPSErrors: true, geolocation: { latitude: 10.9925, longitude: 76.9614 }, permissions: ['geolocation'], locale: 'en-IN' })
  const page = await ctx.newPage()
  page.on('request', (r) => { if (/\/me\/lang|\/auth\/me|\/config/.test(r.url())) console.log('  request:', r.method(), r.url().replace(/.*\/api/, '')) })
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('  navigated:', f.url().replace(APP, '/')) })
  await page.route('**/me/lang', (r) => (r.request().method() === 'PUT' ? r.fulfill({ json: { lang: 'ta' } }) : r.continue()))
  await page.route('**/me/prefs', async (r) => {
    if (r.request().method() !== 'GET') return r.fulfill({ json: { ok: true } })
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true } })
  })
  await page.route('**/maps.googleapis.com/**/streetview**', (r) => r.abort())
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', 'north.field1'); await page.fill('#p', PW['north.field1'].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
  await page.locator('[data-field-jobs]').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(2500)
  const btn = () => page.locator('header button[aria-label*="English"], header button[aria-label*="தமிழுக்கு"]').first().innerText()
  console.log('My jobs: button', await btn(), '· html lang', await page.evaluate(() => document.documentElement.lang))
  console.log('--- open from the bell')
  await page.locator('[data-bell]').click(); await page.waitForTimeout(600)
  await page.evaluate(() => { const b = [...document.querySelectorAll('[data-notice]')].find((e) => /பணி|ஒதுக்க/.test(e.textContent ?? '')) as HTMLElement | undefined; b?.click() })
  await page.waitForTimeout(3000)
  console.log('From the bell: button', await btn(), '· html lang', await page.evaluate(() => document.documentElement.lang))
  await page.goBack(); await page.waitForTimeout(1500)
  console.log('--- open from the card')
  await page.locator('[data-field-job]').first().locator('button').first().click()
  await page.locator('[data-building-visit]').waitFor({ timeout: 20_000 })
  await page.waitForTimeout(2500)
  console.log('Job open: button', await btn(), '· html lang', await page.evaluate(() => document.documentElement.lang))
  await page.screenshot({ path: `${OUT}/r3-job.png`, fullPage: true })
  const english = (await page.locator('[data-building-visit]').innerText()).split('\n').filter((l) => /[A-Za-z]{3}/.test(l) && !/[஀-௿]/.test(l))
  console.log('English lines on the job screen:', english)
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
