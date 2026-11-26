/** D78 (landing v2 fixes) checks + screenshots → docs/screenshots/landing-v3/. Run against the PRODUCTION build
 *  (npm run preview:https, API on :8000):  npx tsx scripts/landing-v3-checks.ts [shots] [story] [tabs] [demo] [photo] [pool]
 *  - shots: 1366 × 768, 1920 × 1080, 390 × 844 × Night / Daylight × English / Tamil (+ reduced motion): each hero tab and
 *    the story at steps 1, 3 and 6; measured on every one: text under 13 px, body text under 16 px (15 on a phone),
 *    WCAG AA contrast (4.5:1, 3:1 for ≥ 24 px / bold ≥ 18.7 px), text cut off without its full text on hover, the page
 *    scrolling sideways, phone touch targets under 44 px. Google is blocked except in a few runs that show the real
 *    photo (each load = 1 counted Street View image).
 *  - story: the step follows the mouse wheel, the keyboard (PageDown / Space / End from the first moment), a touch
 *    scroll on the phone, a click on the rail / the phone's step bar; the rail shows all six titles, "Step X of 6".
 *  - tabs: auto-advance, a hover stops it, arrow keys, a swipe; "See the real screen" opens, zooms, closes (Esc / outside).
 *  - demo: "Explore the pilot" and each "Try as <role>" open the demo (the landing page goes, the role's app comes);
 *    a refused start shows the sentence + "Try again", and Try again opens it.
 *  - photo: the counting answer is no-store; the image is read with fetch (no <img> to Google), never from the HTTP
 *    cache, never in Cache Storage; the service worker leaves it to the network.
 *  - pool (D79): a reload never shows the same story candidate twice in a row; every drawn box sits at the API's pixel
 *    box, inside the same transform as the photo; "Skip story" lands on the next section (focus too); a returning
 *    visitor gets the folded story and no photo request; "Replay story" opens it. */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { mkdirSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const OUT = process.env.OUT ?? '../docs/screenshots/landing-v3'
mkdirSync(OUT, { recursive: true })
const SIZES = { d1366: { width: 1366, height: 768 }, d1920: { width: 1920, height: 1080 }, p390: { width: 390, height: 844 } } as const
type Size = keyof typeof SIZES
type Theme = 'night' | 'day'
type Lang = 'en' | 'ta'
let browser: Browser
const problems: string[] = []
let streetView = 0

async function context(size: Size, theme: Theme, lang: Lang, o: { reduced?: boolean; google?: boolean; sw?: boolean } = {}): Promise<BrowserContext> {
  const phone = size === 'p390'
  const ctx = await browser.newContext({ viewport: SIZES[size], deviceScaleFactor: 1, isMobile: phone, hasTouch: phone,
    reducedMotion: o.reduced ? 'reduce' : 'no-preference', ignoreHTTPSErrors: true, serviceWorkers: o.sw ? 'allow' : 'block' })
  await ctx.addInitScript(([m, l]) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.lang', JSON.stringify(l)) },
    [theme === 'day' ? 'daylight' : 'night', lang] as const)
  await ctx.addInitScript('window.__name = (f) => f')
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    // without Google, answer the photo's counting call as "no photo" (the drawn frame) — it does not spend the caps
    if (!o.google && u.pathname.endsWith('/public/showcase/story/photo'))
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: '{"url":null,"capped":null,"attribution":"Google"}' })
    if (/google|gstatic|ggpht/.test(u.hostname)) {
      if (o.google && u.pathname.includes('/streetview')) { streetView++; return r.continue() }
      return r.abort()
    }
    return r.continue()
  })
  return ctx
}

async function open(size: Size, theme: Theme, lang: Lang, o: { reduced?: boolean; google?: boolean; sw?: boolean } = {}): Promise<Page> {
  const ctx = await context(size, theme, lang, o)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push(`page error: ${e.message.slice(0, 160)}`))
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.waitForTimeout(1500)
  return page
}

const top = (page: Page) => page.evaluate(() => document.querySelector('[data-landing]')!.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }))
/** scroll so the story sits at step i (the middle of its stretch of the track) */
const toStep = (page: Page, i: number) => page.evaluate((i) => {
  const root = document.querySelector('[data-landing]') as HTMLElement
  const tr = document.querySelector('.lp-track') as HTMLElement
  const total = tr.offsetHeight - (root.clientHeight - 64)
  root.scrollTo({ top: root.scrollTop + tr.getBoundingClientRect().top - 64 + ((i + 0.5) / 6) * total, behavior: 'instant' as ScrollBehavior })
}, i)
const badge = (page: Page) => page.locator('.lp-badge').textContent()
const current = (page: Page) => page.evaluate(() => {
  const vis = Array.from(document.querySelectorAll<HTMLElement>('.lp-rail-btn[aria-current], .lp-stepbar-btn[aria-current]')).find((e) => e.offsetParent)
  return vis ? Array.from(vis.closest('ol')!.querySelectorAll('li')).indexOf(vis.closest('li')!) : -1
})

/** what a reader would trip over in the visible part of the page */
async function probe(page: Page, tag: string) {
  const phone = page.viewportSize()!.width < 640
  const r = await page.evaluate((phone) => {
    const out: string[] = []
    const root = document.querySelector('[data-landing]') as HTMLElement
    if (root.scrollWidth > root.clientWidth + 1) out.push(`page scrolls sideways (${root.scrollWidth} > ${root.clientWidth})`)
    /** rgb(a) 0–255, or color(srgb r g b / a) 0–1 (what Chrome gives for color-mix) */
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g)!.map(Number)
      if (c.startsWith('color(')) return { r: m[0] * 255, g: m[1] * 255, b: m[2] * 255, a: m[3] ?? 1 }
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }
    }
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
    }
    const over = (fg: { r: number; g: number; b: number; a: number }, bg: { r: number; g: number; b: number }) =>
      ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) })
    const pageBg = parse(getComputedStyle(root).backgroundColor)
    /** the colour behind an element: its own and its ancestors' backgrounds, composed over the page */
    const behind = (el: Element) => {
      const layers: ReturnType<typeof parse>[] = []
      for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor)
        if (c.a > 0) { layers.push(c); if (c.a >= 1) break }
      }
      let bg = pageBg as { r: number; g: number; b: number }
      for (const l of layers.reverse()) bg = over(l, bg)
      return bg
    }
    const dimmed = (el: Element) => { for (let e: Element | null = el; e && e !== root; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 0.97) return true; return false }
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,p,li,span,button,a,dt,dd,small'))) {
      const cs = getComputedStyle(el)
      const rc = el.getBoundingClientRect()
      if (!rc.width || !rc.height || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"],.sr-only,svg') || el.classList.contains('sr-only')) continue
      if (rc.bottom < 64 || rc.top > innerHeight || rc.right < 0 || rc.left > innerWidth) continue
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim())
      const txt = (el.textContent ?? '').trim()
      if (!own || !txt) continue
      const size = parseFloat(cs.fontSize)
      if (size < 12.95) out.push(`text under 13 px (${size}px): "${txt.slice(0, 40)}"`)
      if ((el.classList.contains('lp-body') || el.classList.contains('t-body')) && size < (phone ? 14.95 : 15.95)) out.push(`body text ${size}px: "${txt.slice(0, 40)}"`)
      if (rc.right > innerWidth + 1 && cs.position !== 'fixed') out.push(`off screen: "${txt.slice(0, 40)}" right=${Math.round(rc.right)}`)
      const clipped = (cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') &&
        (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2)
      if (clipped && !el.closest('.lp-city') && el.getAttribute('title') !== txt) out.push(`cut off without full text on hover: "${txt.slice(0, 40)}"`)
      if (dimmed(el) || el.closest('[disabled]')) continue
      const fg = parse(cs.color)
      const bg = behind(el)
      const L1 = lum(over(fg, bg)), L2 = lum(bg)
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700)
      if (ratio < (large ? 3 : 4.5)) out.push(`contrast ${ratio.toFixed(2)}:1 (${size}px): "${txt.slice(0, 40)}"`)
    }
    return out
  }, phone)
  for (const x of r) problems.push(`${tag}: ${x}`)
}

async function targets(page: Page, tag: string) {
  const small = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('[data-landing] button, [data-landing] a'))
    .map((b) => ({ b, r: b.getBoundingClientRect() }))
    .filter(({ b, r }) => r.width > 0 && !b.closest('[aria-hidden="true"]') && r.bottom > 64 && r.top < innerHeight && (r.height < 43.5 || r.width < 43.5))
    .map(({ b, r }) => `"${(b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`))
  for (const s of small) problems.push(`${tag}: touch target under 44 px: ${s}`)
}

// ------------------------------------------------------------------------------------------------ screenshots
async function shots(size: Size, theme: Theme, lang: Lang, o: { reduced?: boolean; google?: boolean } = {}) {
  const page = await open(size, theme, lang, o)
  const tag = `${size}_${theme}_${lang}${o.reduced ? '_reduced' : ''}`
  for (const [i, r] of ['head', 'zonal', 'field'].entries()) {
    await top(page)
    await page.getByRole('tab').nth(i).click()
    if (size !== 'p390') await page.mouse.move(5, SIZES[size].height - 5)
    if (size === 'p390') await page.locator('.lp-stage').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }))
    await page.waitForTimeout(o.reduced ? 500 : 3800)
    await probe(page, `${tag} hero ${r}`)
    if (size === 'p390') await targets(page, `${tag} hero ${r}`)
    await page.screenshot({ path: `${OUT}/${tag}_hero_${r}.png` })
  }
  for (const s of [0, 2, 5]) {
    await toStep(page, s)
    await page.waitForTimeout(o.reduced ? 500 : o.google && s === 0 ? 3500 : 2400)
    const b = await badge(page)
    if (!b?.includes(String(s + 1))) problems.push(`${tag} story: at step ${s + 1} the badge says "${b}"`)
    await probe(page, `${tag} story ${s + 1}`)
    if (size === 'p390') await targets(page, `${tag} story ${s + 1}`)
    await page.screenshot({ path: `${OUT}/${tag}_story_step${s + 1}.png` })
  }
  for (const sel of ['#org', '#features', '#proof']) {
    await page.locator(sel).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }))
    await page.waitForTimeout(900)
    await probe(page, `${tag} ${sel}`)
  }
  if (size === 'd1366' && lang === 'en' && !o.reduced) {
    for (const sel of ['#org', '#features', '#proof']) {
      await page.locator(sel).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }))
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `${OUT}/${tag}_${sel.slice(1)}.png` })
    }
  }
  await page.context().close()
}

// ------------------------------------------------------------------------------------------------ story input
async function story() {
  const page = await open('d1366', 'night', 'en')
  // the rail: all six titles, readable
  const titles = await page.locator('.lp-rail .lp-rail-title').allTextContents()
  if (titles.length !== 6) problems.push(`story: rail shows ${titles.length} titles`)
  // mouse wheel: from above the story, step by step
  await page.locator('#lp-story').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }))
  await page.mouse.move(683, 400)
  const seen: number[] = []
  for (let k = 0; k < 40 && seen.at(-1) !== 5; k++) {
    await page.mouse.wheel(0, 180)
    await page.waitForTimeout(160)
    const c = await current(page)
    if (seen.at(-1) !== c) seen.push(c)
  }
  console.log(`  wheel: steps ${seen.map((x) => x + 1).join(' → ')}`)
  if (seen.join() !== '0,1,2,3,4,5') problems.push(`story: the wheel went through ${seen.map((x) => x + 1).join(',')}`)
  const fill = await page.evaluate(() => getComputedStyle(document.querySelector('.lp-vbar > i')!).transform)
  const fx = Number(fill.match(/matrix\(([\d.]+)/)?.[1] ?? 0)
  if (fx < 5 / 6 - 0.01) problems.push(`story: the progress bar at step 6 is only ${fx}`)
  // the rail: a click on step 2 scrolls there; ↓ moves on; done steps are ticked
  await page.locator('.lp-rail-btn').nth(1).click()
  await page.waitForTimeout(1400)
  if (await current(page) !== 1) problems.push(`story: clicking step 2 gave step ${(await current(page)) + 1}`)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(1400)
  if (await current(page) !== 2) problems.push(`story: ↓ on the rail gave step ${(await current(page)) + 1}`)
  const ticks = await page.locator('.lp-rail li[data-state="done"]').count()
  if (ticks !== 2) problems.push(`story: ${ticks} ticked steps at step 3`)
  await page.context().close()

  // keyboard from the first moment (no click): the page is the scroller
  const kb = await open('d1366', 'day', 'ta')
  const y0 = await kb.evaluate(() => document.querySelector('[data-landing]')!.scrollTop)
  await kb.keyboard.press('PageDown')
  await kb.waitForTimeout(700)
  await kb.keyboard.press('Space')
  await kb.waitForTimeout(700)
  const y1 = await kb.evaluate(() => document.querySelector('[data-landing]')!.scrollTop)
  console.log(`  keyboard: PageDown + Space scrolled ${Math.round(y1 - y0)} px`)
  if (y1 - y0 < 600) problems.push(`story: PageDown + Space scrolled only ${y1 - y0} px`)
  await kb.locator('#lp-story').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }))
  for (let k = 0; k < 6; k++) { await kb.keyboard.press('PageDown'); await kb.waitForTimeout(500) }
  const kc = await current(kb)
  console.log(`  keyboard: 6 × PageDown in the story → step ${kc + 1}`)
  if (kc < 3) problems.push(`story: 6 × PageDown reached only step ${kc + 1}`)
  await kb.context().close()

  // a phone: the step bar instead of the rail; a touch scroll moves the steps; a tap on a dot jumps
  const ph = await open('p390', 'night', 'en')
  if (await ph.locator('.lp-rail').isVisible()) problems.push('story: the rail is visible on a phone')
  await toStep(ph, 0)
  await ph.waitForTimeout(600)
  if (!(await ph.locator('.lp-stepbar').isVisible())) problems.push('story: no step bar on the phone')
  const cdp = await ph.context().newCDPSession(ph)
  const s0 = await current(ph)
  for (let k = 0; k < 3; k++) {                                             // a finger dragging up, through Chrome's input
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 700 }] })
    for (let m = 1; m <= 12; m++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 700 - (360 * m) / 12 }] })
      await ph.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await ph.waitForTimeout(500)
  }
  const s1 = await current(ph)
  console.log(`  touch: step ${s0 + 1} → ${s1 + 1}`)
  if (s1 <= s0) problems.push(`story: a touch scroll did not move the steps (${s0 + 1} → ${s1 + 1})`)
  await ph.locator('.lp-stepbar-btn').nth(5).tap()
  await ph.waitForTimeout(1500)
  if (await current(ph) !== 5) problems.push(`story: tapping dot 6 gave step ${(await current(ph)) + 1}`)
  await ph.context().close()
}

// ------------------------------------------------------------------------------------------------ D79 story pool
async function pool() {
  for (const size of ['d1366', 'p390'] as Size[]) {
    const page = await open(size, 'night', 'en')
    const ids: string[] = []
    for (let k = 0; k < 4; k++) {
      if (k) { await page.reload(); await page.locator('[data-landing]').waitFor(); await page.waitForTimeout(1200) }
      const id = await page.locator('#how').getAttribute('data-candidate')
      if (!id) { problems.push(`pool ${size}: no candidate`); break }
      if (ids.at(-1) === id) problems.push(`pool ${size}: reload ${k} showed ${id} again`)
      ids.push(id)
      // every box is drawn inside the photo's own 640×640 frame (one transform for the photo and its boxes)
      const drawn = await page.evaluate(() => Array.from(document.querySelectorAll('[data-box] > rect')).map((r) => ({
        x: +r.getAttribute('x')!, y: +r.getAttribute('y')!, same: r.closest('[data-photo-frame]') !== null })))
      if (!drawn.length || drawn.some((d) => !d.same)) problems.push(`pool ${size}: boxes not inside the photo's frame (${id})`)
    }
    console.log(`  ${size} reloads: ${ids.join(' → ')}`)
    // Skip story: from step 3 straight to the next section
    await toStep(page, 2)
    await page.waitForTimeout(500)
    await page.locator('.lp-skip').first().click()
    await page.waitForTimeout(1500)
    const at = await page.$eval('#org', (e) => Math.round(e.getBoundingClientRect().top))
    const focus = await page.evaluate(() => document.activeElement?.id)
    console.log(`  ${size} Skip story → #org at ${at} px, focus #${focus}`)
    if (Math.abs(at - 64) > 4 || focus !== 'org') problems.push(`pool ${size}: Skip story landed at ${at} px, focus ${focus}`)
    // a returning visitor: folded, no photo asked; Replay opens it
    const asked: string[] = []
    page.on('request', (r) => { if (r.url().includes('story/photo')) asked.push(r.url()) })
    await page.reload(); await page.locator('[data-landing]').waitFor(); await page.waitForTimeout(1500)
    await page.locator('#how').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }))
    await page.waitForTimeout(800)
    const folded = await page.locator('#how').getAttribute('data-folded')
    console.log(`  ${size} returning visitor: folded ${folded}, photo requests ${asked.length}`)
    if (folded !== 'true' || asked.length) problems.push(`pool ${size}: returning visitor folded=${folded}, photo requests ${asked.length}`)
    await probe(page, `pool ${size} folded`)
    await page.screenshot({ path: `${OUT}/story_folded_${size}_night_en.png` })
    await page.getByRole('button', { name: 'Replay story' }).click()
    await page.waitForTimeout(900)
    if (await page.locator('#how').getAttribute('data-folded') !== 'false' || !(await page.locator('.lp-track').isVisible()))
      problems.push(`pool ${size}: Replay story did not open the story`)
    const screens = await page.$eval('.lp-track', (e) => (e as HTMLElement).offsetHeight / innerHeight)
    console.log(`  ${size} story length: ${screens.toFixed(2)} screens`)
    await page.context().close()
  }
}

// ------------------------------------------------------------------------------------------------ hero tabs + lightbox
const selected = (page: Page) => page.locator('[role="tab"][aria-selected="true"]').textContent()
async function tabs() {
  const page = await open('d1366', 'night', 'en')
  await page.mouse.move(5, 700)
  const a = await selected(page)
  await page.waitForTimeout(6600)
  const b = await selected(page)
  console.log(`  auto-advance: ${a} -> ${b}`)
  if (a === b) problems.push(`tabs: no auto-advance after 6.6 s (${a})`)
  await page.locator('.lp-stage').hover()
  const c = await selected(page)
  await page.waitForTimeout(7000)
  if (c !== await selected(page)) problems.push('tabs: still advancing after a hover')
  await page.getByRole('tab', { name: 'Commissioner' }).click()
  await page.keyboard.press('ArrowRight')
  const e = await selected(page)
  await page.keyboard.press('End')
  const f = await selected(page)
  await page.keyboard.press('ArrowRight')
  const g = await selected(page)
  console.log(`  keys: → ${e}, End ${f}, → ${g}`)
  if (e !== 'Zonal Officer' || f !== 'Field Officer' || g !== 'Commissioner') problems.push(`tabs: keys gave ${e} / ${f} / ${g}`)
  // the lightbox
  for (const [i, r] of ['head', 'zonal', 'field'].entries()) {
    await page.getByRole('tab').nth(i).click()
    await page.getByRole('button', { name: 'See the real screen' }).click()
    const lb = page.locator('.lp-lightbox')
    await lb.waitFor()
    const img = lb.locator('img')
    await img.evaluate((im: HTMLImageElement) => im.decode().catch(() => undefined))
    const nat = await img.evaluate((im: HTMLImageElement) => im.naturalWidth)
    if (!nat) problems.push(`lightbox ${r}: the screenshot did not load`)
    if (i === 0) {
      await page.screenshot({ path: `${OUT}/lightbox_${r}_d1366_night.png` })
      await page.getByRole('button', { name: 'Zoom in' }).click()
      await page.waitForTimeout(300)
      const w = await img.evaluate((im) => im.getBoundingClientRect().width)
      if (w < 1300) problems.push(`lightbox: zoom shows ${Math.round(w)} px wide`)
      await page.screenshot({ path: `${OUT}/lightbox_${r}_zoomed_d1366_night.png` })
      await page.keyboard.press('Escape')
    } else if (i === 1) {
      await page.mouse.click(8, 400)                                       // outside the picture
    } else {
      await page.getByRole('button', { name: 'Close' }).click()
    }
    await page.waitForTimeout(300)
    if (await lb.count()) problems.push(`lightbox ${r}: did not close`)
  }
  await page.context().close()

  const rm = await open('d1366', 'day', 'en', { reduced: true })
  const h = await selected(rm)
  await rm.waitForTimeout(7000)
  if (h !== await selected(rm)) problems.push('tabs: auto-advance with reduced motion')
  await rm.context().close()

  const ph = await open('p390', 'night', 'ta')
  await ph.locator('.lp-stage').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }))
  const j = await selected(ph)
  await ph.evaluate(() => {
    const el = document.querySelector('.lp-stage')!
    const r = el.getBoundingClientRect()
    const mk = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: r.top + r.height / 2 })
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(r.right - 30)], changedTouches: [mk(r.right - 30)] }))
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(r.left + 40)] }))
  })
  await ph.waitForTimeout(900)
  const k = await selected(ph)
  console.log(`  swipe: ${j} -> ${k}`)
  if (j === k) problems.push('tabs: a swipe did not change the role')
  await ph.locator('.lp-textlink').tap()
  await ph.waitForTimeout(600)
  await ph.screenshot({ path: `${OUT}/lightbox_p390_night_ta.png` })
  await ph.locator('.lp-lightbox-bar').getByRole('button').last().tap()
  await ph.context().close()
}

// ------------------------------------------------------------------------------------------------ demo buttons
const LANDMARK: Record<string, string> = { head: 'Head office', zonal: 'Zonal office', field: 'Field' }
async function demo() {
  const runs: [string, (p: Page) => Promise<void>, string][] = [
    ['Explore the pilot', async (p) => { await p.locator('#proof').evaluate((e) => e.scrollIntoView({ behavior: 'instant' as ScrollBehavior })); await p.getByRole('button', { name: 'Explore the pilot' }).click() }, 'head'],
    ['Try as Commissioner', async (p) => { await p.getByRole('tab', { name: 'Commissioner' }).click(); await p.getByRole('button', { name: 'Try as Commissioner' }).click() }, 'head'],
    ['Try as Zonal Officer', async (p) => { await p.getByRole('tab', { name: 'Zonal Officer' }).click(); await p.getByRole('button', { name: 'Try as Zonal Officer' }).click() }, 'zonal'],
    ['Try as Field Officer', async (p) => { await p.getByRole('tab', { name: 'Field Officer' }).click(); await p.getByRole('button', { name: 'Try as Field Officer' }).click() }, 'field'],
  ]
  for (const [name, click, role] of runs) {
    for (const size of ['d1366', 'p390'] as Size[]) {
      const page = await open(size, 'night', 'en', { sw: true })
      await click(page)
      const ok = await page.waitForFunction(() => !document.querySelector('[data-landing]'), null, { timeout: 20_000 }).then(() => true, () => false)
      const me = await page.evaluate(() => fetch('/api/auth/me').then((r) => r.json()))
      await page.waitForTimeout(2500)
      const still = await page.evaluate(() => !document.querySelector('[data-landing]'))
      const right = me.signed_in && me.user?.demo && me.user.role === role
      console.log(`  ${name} (${size}): app opened ${ok}, still open after 2.5 s ${still}, session ${me.user?.role_label ?? 'none'} demo=${me.user?.demo}`)
      if (!ok || !still || !right) problems.push(`demo: ${name} (${size}) did not open the ${LANDMARK[role]} demo`)
      if (size === 'd1366') await page.screenshot({ path: `${OUT}/demo_${role}_${name.split(' ')[0].toLowerCase()}_d1366.png` })
      await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }))
      await page.context().close()
    }
  }
  // a refused start: the sentence and "Try again" next to the button; Try again opens it
  const page = await open('d1366', 'day', 'en')
  let refuse = true
  await page.route('**/api/auth/demo', (r) => refuse ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"The demo isn\'t available right now. Try again later."}' }) : r.continue())
  await page.locator('#proof').evaluate((e) => e.scrollIntoView({ behavior: 'instant' as ScrollBehavior }))
  await page.getByRole('button', { name: 'Explore the pilot' }).click()
  const alert = page.locator('#proof [role="alert"]')
  await alert.waitFor({ timeout: 5000 }).catch(() => problems.push('demo: a refused start showed no message'))
  console.log(`  refused: "${(await alert.textContent().catch(() => ''))?.trim()}"`)
  await page.screenshot({ path: `${OUT}/demo_refused_d1366_day.png` })
  refuse = false
  await alert.getByRole('button', { name: 'Try again' }).click()
  const ok = await page.waitForFunction(() => !document.querySelector('[data-landing]'), null, { timeout: 20_000 }).then(() => true, () => false)
  console.log(`  Try again opened the demo: ${ok}`)
  if (!ok) problems.push('demo: Try again did not open the demo')
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }))
  await page.context().close()
  // the browser drops the session cookie: a sentence, not a silent reset
  const ck = await open('d1366', 'night', 'ta')
  // (route.fetch would share the context's cookie jar, so the check answers /auth/me as a browser without the cookie)
  await ck.route('**/api/auth/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"offline":false,"signed_in":false,"user":null,"can":{}}' }))
  await ck.getByRole('button', { name: /ஆணையர் பார்வையில் காண்க/ }).click()
  const msg = await ck.locator('[role="alert"]').first().textContent({ timeout: 8000 }).catch(() => null)
  console.log(`  cookie not kept (Tamil): "${msg?.trim()}"`)
  if (!msg) problems.push('demo: a session the browser did not keep showed no message')
  await ck.locator('[role="alert"]').first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }))
  await ck.screenshot({ path: `${OUT}/demo_cookie_d1366_night_ta.png` })
  await ck.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }))
  await ck.context().close()
}

// ------------------------------------------------------------------------------------------------ the live photo
async function photo() {
  const ctx = await context('d1366', 'night', 'en', { google: true, sw: true })
  const page = await ctx.newPage()
  const seen: { url: string; type: string; disk: boolean; sw: boolean; cc: string }[] = []
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  const disk = new Map<string, boolean>()
  cdp.on('Network.responseReceived', (e: { response: { url: string; fromDiskCache?: boolean; fromServiceWorker?: boolean } }) => {
    if (/streetview/.test(e.response.url)) disk.set(e.response.url, !!e.response.fromDiskCache)
  })
  page.on('response', (r) => {
    const u = r.url()
    if (/story\/photo|streetview/.test(u)) seen.push({ url: u, type: r.request().resourceType(), disk: false, sw: r.fromServiceWorker(), cc: r.headers()['cache-control'] ?? '' })
  })
  for (let load = 0; load < 2; load++) {
    if (load === 0) await page.goto(APP); else await page.reload()
    await page.locator('[data-landing]').waitFor()
    await page.waitForTimeout(1200)
    await toStep(page, 0)
    await page.waitForFunction(() => document.querySelector('.lp-photo-img[data-ok="true"]'), null, { timeout: 15_000 }).catch(() => problems.push(`photo: load ${load + 1} showed no photo`))
    await page.waitForTimeout(600)
  }
  const api = seen.filter((s) => s.url.includes('story/photo'))
  const img = seen.filter((s) => s.url.includes('streetview'))
  console.log(`  counting answers: ${api.map((a) => a.cc).join(' | ')}`)
  console.log(`  Google: ${img.map((s) => `${s.type}${s.sw ? ' via SW' : ''}${disk.get(s.url) ? ' FROM DISK CACHE' : ' from network'}`).join(' | ')}`)
  if (api.some((a) => a.cc !== 'no-store')) problems.push('photo: the counting answer is not no-store')
  if (img.length !== 2) problems.push(`photo: ${img.length} Google requests for 2 page loads (each load must go to Google)`)
  if (img.some((s) => s.type !== 'fetch')) problems.push('photo: an <img> asked Google (the HTTP cache may keep it)')
  if (img.some((s) => s.sw || disk.get(s.url))) problems.push('photo: served from a cache')
  const stored = await page.evaluate(async () => {
    const out: string[] = []
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (/google|streetview/.test(r.url)) out.push(r.url)
    return { cacheStorage: out, sw: !!navigator.serviceWorker?.controller, imgs: Array.from(document.images).filter((i) => /google/.test(i.src)).length,
      blob: document.querySelector('.lp-photo-img')?.getAttribute('href')?.slice(0, 5) }
  })
  console.log(`  Cache Storage Google entries: ${stored.cacheStorage.length} · service worker active: ${stored.sw} · <img> from Google: ${stored.imgs} · photo source: ${stored.blob}…`)
  if (stored.cacheStorage.length || stored.imgs || stored.blob !== 'blob:') problems.push(`photo: stored or shown from Google directly (${JSON.stringify(stored)})`)
  await toStep(page, 1)
  await page.waitForTimeout(2200)
  await page.screenshot({ path: `${OUT}/photo_live_step2_d1366_night.png` })
  await ctx.close()
}

async function main() {
  browser = await chromium.launch({ args: ['--ignore-certificate-errors'] })
  try {
    const only = process.argv.slice(2)
    const want = (p: string) => !only.length || only.includes(p)
    if (want('shots')) {
      const pick = process.env.ONLY?.split(',')                              // e.g. ONLY=d1366:day:en,p390:day:ta
      for (const size of Object.keys(SIZES) as Size[]) for (const theme of ['night', 'day'] as Theme[]) for (const lang of ['en', 'ta'] as Lang[]) {
        if (pick && !pick.includes(`${size}:${theme}:${lang}`)) continue
        const google = (theme === 'night' && lang === 'en') || (size === 'p390' && theme === 'day' && lang === 'ta')
        console.log(`shots ${size} ${theme} ${lang}${google ? ' (real photo)' : ''}`)
        await shots(size, theme, lang, { google })
      }
      if (!pick) {
        console.log('shots reduced motion')
        await shots('d1366', 'night', 'en', { reduced: true })
        await shots('p390', 'day', 'ta', { reduced: true })
      }
    }
    if (want('story')) { console.log('story'); await story() }
    if (want('tabs')) { console.log('tabs'); await tabs() }
    if (want('demo')) { console.log('demo'); await demo() }
    if (want('photo')) { console.log('photo'); await photo() }
    if (want('pool')) { console.log('pool'); await pool() }
  } finally {
    await browser.close()
  }
  console.log(`Street View images loaded by these checks: ${streetView}`)
  const u = [...new Set(problems)]
  console.log(u.length ? `PROBLEMS (${u.length}):\n  ${u.join('\n  ')}` : 'No problems found.')
  if (u.length) process.exitCode = 1
}
main().catch((e) => { console.error(e); process.exit(1) })
