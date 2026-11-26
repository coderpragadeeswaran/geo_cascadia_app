#!/usr/bin/env node
/** D77: capture the landing page's role screens from the RUNNING Phase 2 app (re-run after any UI change):
 *
 *    node tools/capture_landing_shots.mjs            (from geo-cascadia-app/; the dev server must be on APP_URL)
 *    APP_URL=http://localhost:5173/ node tools/capture_landing_shots.mjs
 *
 *  Needs: the API (:8000) and the web DEV server (`npm run dev` in web/, http://localhost:5173 — the dev build exposes
 *  the map hook used to frame Ward 29). Signs in through the landing page's own "Try as <role>" buttons (read-only demo
 *  sessions; 3 per theme), so no password is used.
 *
 *  Writes web/public/landing/{head,zonal,field}-{night,day}.webp:
 *    head  = Commissioner: Explore, the map framed on the pilot ward     1366 × 768
 *    zonal = Zonal Officer (North): Work orders                            1366 × 768
 *    field = Field Officer (North): the phone's "My work" list            585 × 1266 (390 × 844 at 1.5×)
 *
 *  Google terms: Street View imagery is never stored. Every Street View / photo request is BLOCKED while capturing (the
 *  app shows its photo placeholders), any Google photo element left on the page is blurred before the shot, and the
 *  run fails (writes nothing) if a Street View request ever got through. The map's own attribution stays visible.
 *  WebP is encoded by Chromium's canvas (no image library needed). */
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(ROOT, 'web', 'package.json'))
const { chromium } = require('playwright')

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = join(ROOT, 'web', 'public', 'landing')
const QUALITY = Number(process.env.WEBP_QUALITY ?? 0.82)
const DESK = { width: 1366, height: 768 }
const PHONE = { width: 390, height: 844 }
/** the pilot ward's centre and a zoom that shows all of it at 1366 × 768 */
const FRAME = { lat: 11.0328, lng: 76.9778, zoom: 16.05 }

const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const MAP_HOSTS = /^(maps\.googleapis\.com|maps\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com|mapsresources-pa\.googleapis\.com)$/
const NEVER = /streetview|GeoPhotoService|PhotoService|photometa|SingleImageSearch|cbk|thumbnail|\/place|Place|Autocompl|Geocod|geocode/i
const PHOTO_CSS = `img[src*="streetview"], img[src*="googleusercontent"], img[src*="ggpht"], img[src*="cbk"],
  .gm-style .widget-scene, [data-sv-photo] { filter: blur(28px) !important; }`

let svPassed = 0
const roleName = { head: 'Commissioner', zonal: 'Zonal Officer', field: 'Field Officer' }

async function context(browser, theme, phone) {
  const ctx = await browser.newContext({
    viewport: phone ? PHONE : DESK, deviceScaleFactor: phone ? 1.5 : 1, isMobile: phone, hasTouch: phone,
    ignoreHTTPSErrors: true, reducedMotion: 'reduce', locale: 'en-IN',
  })
  await ctx.addInitScript((m) => {
    localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.lang', '"en"')
    localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.fieldTourSeen', '1')
  }, theme === 'day' ? 'daylight' : 'night')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (!GOOGLE.test(u.hostname)) return r.continue()
    if (MAP_HOSTS.test(u.hostname) && !NEVER.test(u.pathname + u.search)) return r.continue()
    return r.abort()
  })
  ctx.on('response', (res) => {
    const u = new URL(res.url())
    if (GOOGLE.test(u.hostname) && NEVER.test(u.pathname + u.search) && res.ok()) svPassed++
  })
  return ctx
}

/** sign in as a role's demo through the landing page's own tab + "Try as <role>" button */
async function demo(page, role) {
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.getByRole('tab', { name: roleName[role] }).click()
  await page.getByRole('button', { name: `Try as ${roleName[role]}` }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}

async function shoot(page) {
  await page.addStyleTag({ content: PHOTO_CSS })
  await page.waitForTimeout(400)
  return page.screenshot({ type: 'png' })
}

async function head(browser, theme) {
  const ctx = await context(browser, theme, false)
  const page = await ctx.newPage()
  await demo(page, 'head')
  await page.waitForFunction(() => !!window.__gcMap, null, { timeout: 60_000 }).catch(() => {
    throw new Error('No map hook: run the DEV server (npm run dev in web/) on APP_URL, not the production preview.')
  })
  // the app's own opening flight frames the corporation first: re-apply the pilot frame until it stays
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(2500)
    await page.evaluate((f) => window.__gcMap.moveCamera({ center: { lat: f.lat, lng: f.lng }, zoom: f.zoom, tilt: 0, heading: 0 }), FRAME)
    await page.waitForTimeout(2500)
    const z = await page.evaluate(() => window.__gcMap.getZoom())
    if (Math.abs(z - FRAME.zoom) < 0.05) break
  }
  await page.waitForTimeout(7000)
  const png = await shoot(page)
  await ctx.close()
  return png
}

async function zonal(browser, theme) {
  const ctx = await context(browser, theme, false)
  const page = await ctx.newPage()
  await demo(page, 'zonal')
  await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Work orders', exact: true }).first().click()
  await page.waitForTimeout(3500)
  const png = await shoot(page)
  await ctx.close()
  return png
}

async function field(browser, theme) {
  const ctx = await context(browser, theme, true)
  const page = await ctx.newPage()
  await demo(page, 'field')
  await page.waitForTimeout(4000)
  const png = await shoot(page)
  await ctx.close()
  return png
}

/** PNG -> WebP at the target width, in Chromium */
async function webp(browser, png, width) {
  const page = await browser.newPage()
  const b64 = await page.evaluate(async ({ src, width, q }) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${src}`)).blob())
    const h = Math.round((img.height * width) / img.width)
    const c = Object.assign(document.createElement('canvas'), { width, height: h })
    const x = c.getContext('2d')
    x.imageSmoothingQuality = 'high'
    x.drawImage(img, 0, 0, width, h)
    return c.toDataURL('image/webp', q).split(',')[1]
  }, { src: png.toString('base64'), width, q: QUALITY })
  await page.close()
  return Buffer.from(b64, 'base64')
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
  const out = []
  try {
    for (const theme of ['night', 'day']) {
      for (const [role, fn, w] of [['head', head, 1366], ['zonal', zonal, 1366], ['field', field, 585]]) {
        console.log(`  ${role} · ${theme}…`)
        out.push([`${role}-${theme}.webp`, await webp(browser, await fn(browser, theme), w)])
      }
    }
  } finally {
    await browser.close()
  }
  if (svPassed) throw new Error(`${svPassed} Street View request(s) got through: nothing written.`)
  for (const [name, buf] of out) {
    writeFileSync(join(OUT, name), buf)
    console.log(`  wrote web/public/landing/${name}  ${(statSync(join(OUT, name)).size / 1024).toFixed(0)} kB`)
  }
  console.log('Street View requests that got through: 0')
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1) })
