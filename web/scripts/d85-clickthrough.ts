/** D85 quick click-through (no screenshots kept in the repo; Google blocked so no Street View image is stored):
 *  1. north.zonal makes an owner link on order A in the app (Ask the owner → the share panel) and one on order B.
 *  2. The owner opens A's link at phone size, from the laptop's network address (as a phone on the Wi-Fi would): Tamil by
 *     default → "Yes, correct" → thank you + reference; reloading shows the answer, a second answer is refused.
 *  3. B's link: "Something is wrong" → floors + photo + note + phone → thank you.
 *  4. north.zonal sees both (A "Owner confirmed", B the dispute with the photo button; the bell); north.field1 too.
 *  5. north.field1 sends a building visit: "Sent ✓" at once; the photo check's result arrives later as a notification.
 *     The flagged visit is then sent back by north.zonal, so the job returns to north.field1.
 *  Passwords from data/org/demo_users.local.json (never printed).
 *  MSYS_NO_PATHCONV=1 npx tsx scripts/d85-clickthrough.ts   (the https preview on :5173 running) */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const OUT = process.env.SHOTS ?? ''
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com)$/
const log = (s: string) => console.log(s)
if (OUT) mkdirSync(OUT, { recursive: true })
const shot = async (page: Page, name: string) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function ctxOf(b: Browser, phone: boolean, extra: Parameters<Browser['newContext']>[0] = {}) {
  const ctx = await b.newContext({ ignoreHTTPSErrors: true, ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 768 } }), ...extra })
  await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  return ctx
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
}
const get = async <T,>(ctx: BrowserContext, path: string) => (await (await ctx.request.get(`${APP}api${path}`)).json()) as T

type Wo = { id: number; status: string; object_type: string; assigned_to: { id: number; name: string } | null; street: string; priority: string }

async function main() {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--ignore-certificate-errors'] })
  // ------------------------------------------------------------------ 1 · office makes two links
  const zc = await ctxOf(browser, false)
  const zp = await zc.newPage()
  zp.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await signIn(zp, 'north.zonal')
  const list = (await get<{ rows: Wo[] }>(zc, '/workorders?page_size=200')).rows
  const field1 = list.filter((w) => w.object_type === 'building' && w.status === 'assigned' && w.assigned_to?.name?.startsWith('North Bill Collector 1'))
  const others = list.filter((w) => w.object_type === 'building' && ['zone', 'assigned'].includes(w.status) && !field1.includes(w))
  const fresh = async (ws: Wo[]) => {                      // orders whose owner has not answered yet
    const out: Wo[] = []
    for (const w of ws) { const d = await get<{ owner: { status: string } | null }>(zc, `/workorders/${w.id}`); if (!d.owner || !['confirmed', 'disputed'].includes(d.owner.status)) out.push(w) }
    return out
  }
  const fo = await fresh(field1)
  const fx = await fresh(others)
  const B = fo[0], A = fx[0] ?? fo[1], C = field1.find((w) => w !== A && w !== B)!
  if (!A || !B || !C) throw new Error('not enough open North building orders without an owner answer')
  log(`orders: A ${A.id} (${A.priority}), B ${B.id} (${B.priority}, north.field1), visit C ${C.id}`)
  await zp.goto(`${APP}#/workorders/${A.id}`)
  await zp.locator('[data-ask-owner]').click()
  await zp.locator('[data-share-panel]').waitFor()
  const msg = await zp.locator('[data-owner-message]').innerText()
  const urlA = /https:\/\/\S+#\/owner\/[\w-]+/.exec(msg)![0]
  log(`office: share panel message starts "${msg.slice(0, 48)}…"; link host ${new URL(urlA).host}; WhatsApp → ${(await zp.locator('[data-whatsapp]').getAttribute('href'))?.slice(0, 28)}…`)
  await shot(zp, 'o1_share')
  await zp.keyboard.press('Escape')
  log(`office: A status chip = ${await zp.locator('[data-owner-status]').first().getAttribute('data-owner-status')}`)
  const mk = await (await zc.request.post(`${APP}api/workorders/${B.id}/owner-link`)).json() as { url: string }
  const urlB = mk.url

  // ------------------------------------------------------------------ 2 · owner confirms A (phone, network address)
  const oc = await ctxOf(browser, true)
  const op = await oc.newPage()
  op.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await op.goto(urlA)
  await op.locator('[data-owner-yes]').waitFor({ timeout: 30_000 })
  log(`owner A: lang=${await op.locator('main').getAttribute('lang')}; found "${await op.locator('[data-owner-found]').innerText()}"`)
  await shot(op, 'o2_owner_ta')
  await op.locator('[data-owner-yes]').click()
  await op.locator('[data-owner-ref]').waitFor()
  log(`owner A: thanks, ref ${(await op.locator('[data-owner-ref] .t-data').innerText()).trim()}`)
  await op.reload()
  await op.locator('[data-owner-ref]').waitFor()
  log(`owner A: reload shows the answer; Yes button present? ${await op.locator('[data-owner-yes]').count() > 0}`)
  const token = urlA.split('#/owner/')[1]
  const again = await oc.request.post(`${APP}api/public/owner/${token}/answer`, { multipart: { answer: 'confirmed' } })
  log(`owner A: second answer -> HTTP ${again.status()}`)

  // ------------------------------------------------------------------ 3 · owner disputes B with a photo
  await op.goto(urlB.replace(/^https:\/\/[^/]+\//, APP))
  await op.locator('[data-owner-no]').waitFor({ timeout: 30_000 })
  await op.locator('[data-owner-lang]').click()                                // switch to English once
  await op.locator('[data-owner-no]').click()
  await op.locator('[data-owner-what="floors"]').click()
  await op.getByRole('button', { name: 'One floor more' }).click()
  const jpeg = await op.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d')!; g.fillStyle = '#7a6a55'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#e8d9b0'; g.fillRect(120, 140, 400, 260); return c.toDataURL('image/jpeg', 0.9).split(',')[1] })
  await op.locator('[data-owner-photo] input[type=file]').setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await op.locator('img.gc-pop').waitFor()
  await op.getByLabel('Note (optional)').fill('It has 3 floors, the top one is new.')
  await op.getByLabel('Your phone (optional)').fill('98765 43210')
  await shot(op, 'o3_owner_dispute')
  await op.locator('[data-owner-send]').click()
  await op.locator('[data-owner-ref]').waitFor()
  log(`owner B: disputed, thanks shown (lang=${await op.locator('main').getAttribute('lang')})`)
  await oc.close()

  // ------------------------------------------------------------------ 4 · office and field see both
  const a2 = await get<Wo & { owner: { status: string } }>(zc, `/workorders/${A.id}`)
  const b2 = await get<Wo & { owner: { status: string; what_text: string; has_photo: boolean; phone: string } }>(zc, `/workorders/${B.id}`)
  log(`office: A owner=${a2.owner.status}, priority ${A.priority} → ${a2.priority}; B owner=${b2.owner.status} (${b2.owner.what_text}, photo ${b2.owner.has_photo}, phone ${b2.owner.phone ? 'yes' : 'no'}), priority ${B.priority} → ${b2.priority}`)
  await zp.goto(`${APP}#/workorders/${B.id}`)
  await zp.locator('[data-owner-answer]').waitFor({ timeout: 20_000 })
  await zp.getByRole('button', { name: /owner’s photo/ }).click()
  await zp.locator('img[alt="The owner\'s photo"]').waitFor({ timeout: 20_000 })
  log('office: B shows the dispute and the owner\'s photo opens')
  await shot(zp, 'o4_office_dispute')
  const zn = await get<{ items: { kind: string; work_order_id: number }[] }>(zc, '/notifications')
  log(`office: bell owner_reply for B? ${zn.items.some((n) => n.kind === 'owner_reply' && n.work_order_id === B.id)}`)
  const tl = await get<{ events: { title: string }[] }>(zc, `/timeline/building/${(b2 as unknown as { area: string }).area}/${(b2 as unknown as { object_id: string }).object_id}`)
  log(`timeline B: ${tl.events.filter((e) => /Owner/.test(e.title)).map((e) => e.title).join(' | ')}`)
  const au = await get<{ rows: { action: string }[] }>(zc, '/audit?page_size=50')
  log(`audit: owner rows ${JSON.stringify([...new Set((au.rows ?? []).map((r) => r.action).filter((a) => a.startsWith('owner.')))])}`)

  // ------------------------------------------------------------------ 5 · field: instant Send, result later
  const fc = await ctxOf(browser, true, { permissions: ['geolocation', 'camera'], geolocation: { latitude: 11.0168, longitude: 76.9558, accuracy: 15 } })
  const fp = await fc.newPage()
  fp.on('pageerror', (e) => log(`  page error: ${e.message.slice(0, 160)}`))
  await signIn(fp, 'north.field1')
  const fnote = await get<{ items: { kind: string; work_order_id: number }[] }>(fc, '/notifications')
  log(`field: bell owner_reply for B? ${fnote.items.some((n) => n.kind === 'owner_reply' && n.work_order_id === B.id)}`)
  const det = await get<{ front: { lat: number; lon: number } }>(fc, `/workorders/${C.id}`)
  await fc.setGeolocation({ latitude: det.front.lat, longitude: det.front.lon, accuracy: 10 })
  await fp.locator(`[data-job="${C.id}"]`).click()
  await fp.locator('[data-building-visit]').waitFor()
  await fp.locator('[data-next]').click()
  await fp.locator('[data-found="yes"]').click(); await fp.locator('[data-next]').click()
  await fp.locator('[data-next]').click()
  await fp.locator('[data-use="house"]').click(); await fp.locator('[data-next]').click()
  await fp.locator('[data-camera]').click()
  await fp.waitForFunction(() => { const v = document.querySelector('[data-live-camera] video') as HTMLVideoElement | null; return !!v && v.videoWidth > 0 }, null, { timeout: 15_000 })
  await fp.locator('[data-shutter]').click()
  await fp.locator('[data-live-camera]').waitFor({ state: 'detached' })
  await fp.locator('[data-next]').click()
  await fp.getByLabel('Note').fill('D85 click-through')
  await fp.locator('[data-meter="here"]').waitFor({ timeout: 15_000 })
  const t0 = Date.now()
  await fp.locator('[data-send]').click()
  await fp.locator('[data-sent="sent"]').waitFor({ timeout: 30_000 })
  log(`field: "${await fp.locator('h1').innerText()}" after ${((Date.now() - t0) / 1000).toFixed(1)} s; "${(await fp.locator('[data-check-later]').innerText()).trim()}"`)
  await fp.locator('[data-save-state="gone"]').waitFor({ timeout: 30_000 })
  log(`field: "${(await fp.locator('[data-save-state]').innerText()).trim()}" after ${((Date.now() - t0) / 1000).toFixed(1)} s (the queue, in the background)`)
  await shot(fp, 'o5_field_sent')
  let res: { kind: string; title: string } | undefined
  for (let i = 0; i < 40 && !res; i++) {
    await sleep(3000)
    res = (await get<{ items: { kind: string; title: string; work_order_id: number }[] }>(fc, '/notifications')).items.find((n) => n.kind === 'photo_result' && n.work_order_id === C.id)
  }
  log(`field: result notification after ${((Date.now() - t0) / 1000).toFixed(0)} s: ${res ? `"${res.title}"` : 'none yet'}`)
  await fc.close()
  // tidy: the click-through's own visit goes back to north.field1
  const vc = await get<{ rows: { id: number; field_note: string | null }[] }>(zc, '/visit-checks')
  for (const r of vc.rows.filter((x) => x.field_note === 'D85 click-through' || x.field_note === 'D84 click-through')) {
    const s = await zc.request.post(`${APP}api/visit-checks/${r.id}`, { data: { decision: 'send_back', note: 'Click-through: sent back' } })
    log(`tidy: sent back ${r.id} -> HTTP ${s.status()}`)
  }
  await zc.close()
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
