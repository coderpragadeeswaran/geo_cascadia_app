/** D84 quick click-through (no screenshots kept in the repo; Google content blocked so no Street View image is stored):
 *  1. north.field1 at 390 × 844: My jobs -> Today route -> the first building job -> the six steps with the in-app camera
 *     (Chromium's fake camera) at the building's front -> Send -> the photo check's result.
 *  2. north.zonal at 1366 × 768: Orders chip -> Visit photos to check -> the flagged visit -> Send back (the job goes back
 *     to north.field1, so the test database ends as it started, plus the history rows).
 *  Passwords from data/org/demo_users.local.json (never printed).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/d84-clickthrough.ts   (the https preview on :5173 running) */
import { chromium, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const OUT = process.env.SHOTS ?? ''                       // a scratch folder for a look by eye (optional)
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com)$/
const log = (s: string) => console.log(s)
if (OUT) mkdirSync(OUT, { recursive: true })

async function signIn(page: Page, user: string) {
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.locator('header').getByRole('button', { name: 'Sign in' }).click()
  const form = page.getByRole('form', { name: 'Sign in' })
  await form.getByLabel('User name').fill(user)
  await form.getByLabel('Password', { exact: true }).fill(PW[user].password)
  await form.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[data-landing]').waitFor({ state: 'detached', timeout: 60_000 })
}
const shot = async (page: Page, name: string) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }) }
const skipWelcome = async (page: Page) => { const s = page.getByRole('button', { name: /^Skip/ }); if (await s.count()) await s.first().click().catch(() => undefined) }

async function main() {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--ignore-certificate-errors'] })
  // ------------------------------------------------------------------ 1 · Field
  let ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true,
    permissions: ['geolocation', 'camera'], geolocation: { latitude: 11.0168, longitude: 76.9558, accuracy: 15 } })
  await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  let page = await ctx.newPage()
  page.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await signIn(page, 'north.field1')
  await skipWelcome(page)
  const route = page.locator('[data-today-route]')
  await route.waitFor({ timeout: 30_000 })
  log(`field: Today = "${(await route.locator('span.t-data').first().innerText()).trim()}"; stops on the plan: ${await page.locator('[data-route-mini] text').count()}`)
  log(`field: Start route -> ${(await page.locator('[data-start-route]').getAttribute('href'))?.slice(0, 70)}…`)
  await shot(page, 'f1_today')
  // the first building job in the route
  const list = await (await ctx.request.get(`${APP}api/workorders?page_size=200`)).json() as { rows: { id: number; status: string; object_type: string }[] }
  const card = page.locator('[data-job-card]')
  const ids = await card.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.job)))
  const bid = ids.find((id) => list.rows.find((r) => r.id === id && r.status === 'assigned' && r.object_type === 'building'))
  if (!bid) throw new Error('no assigned building job for north.field1')
  const det = await (await ctx.request.get(`${APP}api/workorders/${bid}`)).json() as { front: { lat: number; lon: number; radius_m: number }; system: unknown; street: string }
  log(`field: job ${bid} (${det.street}); front ${det.front.lat.toFixed(5)}, ${det.front.lon.toFixed(5)}, radius ${det.front.radius_m} m; system ${JSON.stringify(det.system)}`)
  // first: 300 m away -> the meter says so and Send stays off; the server refuses too
  await ctx.setGeolocation({ latitude: det.front.lat + 0.0027, longitude: det.front.lon, accuracy: 12 })
  await page.locator(`[data-job="${bid}"]`).click()
  await page.locator('[data-building-visit]').waitFor()
  await shot(page, 'f2_look')
  await page.locator('[data-next]').click()                                      // I'm here
  await page.locator('[data-found="yes"]').click(); await page.locator('[data-next]').click()
  await page.getByRole('button', { name: 'One floor more' }).click(); await shot(page, 'f3_floors'); await page.locator('[data-next]').click()
  await page.locator('[data-use="shop"]').click(); await shot(page, 'f4_use'); await page.locator('[data-next]').click()
  await page.locator('[data-camera]').click()
  await page.locator('[data-live-camera]').waitFor()
  await page.waitForFunction(() => { const v = document.querySelector('[data-live-camera] video') as HTMLVideoElement | null; return !!v && v.videoWidth > 0 }, null, { timeout: 15_000 })
  await shot(page, 'f5_camera')
  await page.locator('[data-shutter]').click()
  await page.locator('[data-live-camera]').waitFor({ state: 'detached', timeout: 15_000 })
  log(`field: far away the meter says "${(await page.locator('[data-meter]').innerText()).split('\n')[0]}" (${await page.locator('[data-meter]').getAttribute('data-meter')})`)
  await shot(page, 'f6_photo_far')
  await page.locator('[data-next]').click()
  log(`field: Send enabled 300 m away? ${await page.locator('[data-send]').isEnabled()}`)
  // walk to the front
  await ctx.setGeolocation({ latitude: det.front.lat, longitude: det.front.lon, accuracy: 10 })
  await page.locator('[data-meter="here"]').waitFor({ timeout: 15_000 })
  log(`field: at the front: "${(await page.locator('[data-meter]').innerText()).split('\n')[0]}"; Send enabled? ${await page.locator('[data-send]').isEnabled()}`)
  await page.getByLabel('Note').fill('D84 click-through')
  await shot(page, 'f7_send')
  await page.locator('[data-send]').click()
  await page.locator('[data-sent="sent"]').waitFor({ timeout: 30_000 })
  log(`field: sent; proof = ${await page.locator('[data-proof]').getAttribute('data-proof')}`)
  await page.locator('[data-proof]:not([data-proof="checking"])').waitFor({ timeout: 150_000 }).catch(() => undefined)
  log(`field: after the check: ${await page.locator('[data-proof]').getAttribute('data-proof')} — "${await page.locator('[data-proof]').innerText()}"`)
  await shot(page, 'f8_sent')
  const after = await (await ctx.request.get(`${APP}api/workorders/${bid}`)).json() as { proof: unknown }
  log(`field: API proof = ${JSON.stringify(after.proof)}`)
  await ctx.close()

  // ------------------------------------------------------------------ 2 · Zonal office
  ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, ignoreHTTPSErrors: true })
  await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  page = await ctx.newPage()
  page.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await signIn(page, 'north.zonal')
  await skipWelcome(page)
  const notes = await (await ctx.request.get(`${APP}api/notifications`)).json() as { items: { kind: string; title: string; work_order_id: number }[] }
  const n = notes.items.find((x) => x.kind === 'photo_check' && x.work_order_id === bid)
  log(`zonal: notification for ${bid}: ${n ? `"${n.title}"` : 'none (the visit was verified, or not flagged)'}`)
  await page.goto(`${APP}#/workorders`)
  const chip = page.locator('[data-visit-checks-chip]')
  await chip.waitFor({ timeout: 20_000 }).catch(() => undefined)
  log(`zonal: Orders chip: ${(await chip.count()) ? `"${(await chip.innerText()).trim()}"` : 'none'}`)
  // every visit this click-through made (this run's and an earlier run's) is sent back, so the jobs return to north.field1
  const vc = await (await ctx.request.get(`${APP}api/visit-checks`)).json() as { rows: { id: number; field_note: string | null }[] }
  const mine = vc.rows.filter((r) => r.field_note === 'D84 click-through').map((r) => r.id)
  log(`zonal: flagged click-through visits: ${mine.join(', ') || 'none'}`)
  for (const id of mine) {
    await page.goto(`${APP}#/visits/${id}`)
    await page.locator(`[data-visit-check="${id}"]`).waitFor({ timeout: 20_000 })
    await page.locator('[data-visit-detail]').waitFor()
    if (id === bid) { log(`zonal: detail: ${(await page.locator('[data-visit-detail] dl').innerText()).split('\n').join(' | ')}`); await shot(page, 'z1_visits') }
    await page.getByLabel('Note to the officer (optional)').fill('Click-through: please take it again from across the road')
    await page.locator('[data-send-back]').click()
    await page.locator(`[data-visit-check="${id}"]`).waitFor({ state: 'detached', timeout: 15_000 })
    const back = await (await ctx.request.get(`${APP}api/workorders/${id}`)).json() as { status: string; timeline: { action: string }[] }
    log(`zonal: ${id} sent back -> status ${back.status}; last events: ${back.timeline.slice(-3).map((e) => e.action).join(', ')}`)
  }
  await shot(page, 'z2_after')
  await ctx.close()
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
