/** D77 (landing v2) checks + screenshots → docs/screenshots/landing-v2/ (D78: the story steps through the pinned track;
 *  the D78 checks themselves are scripts/landing-v3-checks.ts):
 *  - every section at 1366 × 768, 1920 × 1080 and 390 × 844, Night and Daylight, English and Tamil, and with reduced motion
 *  - the six story steps (1366, Night, English)
 *  - measured: horizontal overflow, text cut off (an element narrower than its text with overflow hidden), touch targets
 *    under 44 px on the phone, the hero tabs auto-advancing (6 s) and staying put after a hover, arrow keys, a swipe,
 *    the numbers on the page vs GET /public/showcase.
 *  Google is blocked (D78: the story's live photo then falls back to its drawing). Needs the dev server (:5173) + API (:8000).
 *  npx tsx scripts/landing-v2-shots.ts */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const API = process.env.API_URL ?? 'http://localhost:8000'
const OUT = '../docs/screenshots/landing-v2'
mkdirSync(OUT, { recursive: true })
const SIZES = { d1366: { width: 1366, height: 768 }, d1920: { width: 1920, height: 1080 }, p390: { width: 390, height: 844 } } as const
type Size = keyof typeof SIZES
let browser: Browser
const problems: string[] = []
let googleTried = 0

async function open(size: Size, theme: 'night' | 'day', lang: 'en' | 'ta', reduced = false): Promise<Page> {
  const phone = size === 'p390'
  const ctx = await browser.newContext({ viewport: SIZES[size], deviceScaleFactor: 1, isMobile: phone, hasTouch: phone, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  await ctx.addInitScript(([m, l]) => { localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.lang', JSON.stringify(l)) },
    [theme === 'day' ? 'daylight' : 'night', lang] as const)
  await ctx.addInitScript('window.__name = (f) => f')
  await ctx.route('**/*', (r) => {
    if (/google|gstatic|ggpht/.test(new URL(r.request().url()).hostname)) { googleTried++; return r.abort() }
    return r.continue()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push(`page error: ${e.message.slice(0, 160)}`))
  await page.goto(APP, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-landing]').waitFor({ timeout: 60_000 })
  await page.waitForTimeout(3200)
  return page
}

const scrollTo = (page: Page, sel: string, block: 'start' | 'center' = 'start') =>
  page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ block: b as ScrollLogicalPosition, behavior: 'instant' as ScrollBehavior }), [sel, block] as const)

/** text cut off or anything wider than the screen, in the visible part of the page */
async function probe(page: Page, tag: string) {
  const r = await page.evaluate(() => {
    const out: string[] = []
    const root = document.querySelector('[data-landing]') as HTMLElement
    if (root.scrollWidth > root.clientWidth + 1) out.push(`page scrolls sideways (${root.scrollWidth} > ${root.clientWidth})`)
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,p,li,span,button,a,dt,dd'))) {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      if (!r.width || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"]') || el.classList.contains('sr-only')) continue
      const txt = (el.textContent ?? '').trim()
      if (!txt || el.children.length > 3) continue
      if (r.right > innerWidth + 1 && cs.position !== 'fixed') out.push(`off screen: "${txt.slice(0, 40)}" right=${Math.round(r.right)}`)
      if ((cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1 && !el.closest('.lp-city,.lp-stage,svg'))
        out.push(`cut off: "${txt.slice(0, 40)}" (${el.scrollWidth} > ${el.clientWidth})`)
    }
    return out
  })
  for (const x of r) problems.push(`${tag}: ${x}`)
}

async function targets(page: Page, tag: string) {
  const small = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('[data-landing] button, [data-landing] a'))
    .map((b) => ({ b, r: b.getBoundingClientRect() }))
    .filter(({ b, r }) => r.width > 0 && !b.closest('[aria-hidden="true"]') && (r.height < 44 || r.width < 44))
    .map(({ b, r }) => `"${(b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`))
  for (const s of small) problems.push(`${tag}: touch target under 44 px: ${s}`)
}

const SECTIONS: [string, string][] = [['hero', '#lp-title'], ['story', '#lp-story'], ['org', '#lp-org'], ['caps', '#lp-caps'], ['proof', '#lp-proof'], ['footer', 'footer']]

async function sections(size: Size, theme: 'night' | 'day', lang: 'en' | 'ta', reduced = false) {
  const page = await open(size, theme, lang, reduced)
  const tag = `${size}_${theme}_${lang}${reduced ? '_reduced' : ''}`
  for (const [name, sel] of SECTIONS) {
    if (name !== 'hero') await scrollTo(page, sel)
    else await page.evaluate(() => document.querySelector('[data-landing]')!.scrollTo({ top: 0 }))
    await page.waitForTimeout(name === 'proof' ? 1800 : 900)
    if (name === 'org' || name === 'caps') await page.evaluate(() => document.querySelector('[data-landing]')!.scrollBy({ top: -80 }))
    await probe(page, `${tag} ${name}`)
    await page.screenshot({ path: `${OUT}/${tag}_${name}.png` })
  }
  if (size === 'p390') await targets(page, tag)
  await page.context().close()
}

/** D78: the story is pinned (a tall track); step i = the middle of its stretch; the rail / step bar marks it */
const toStep = (page: Page, i: number) => page.evaluate((i) => {
  const root = document.querySelector('[data-landing]') as HTMLElement
  const tr = document.querySelector('.lp-track') as HTMLElement
  const total = tr.offsetHeight - (root.clientHeight - 64)
  root.scrollTo({ top: root.scrollTop + tr.getBoundingClientRect().top - 64 + ((i + 0.5) / 6) * total, behavior: 'instant' as ScrollBehavior })
}, i)
const current = (page: Page) => page.evaluate(() => {
  const vis = Array.from(document.querySelectorAll<HTMLElement>('.lp-rail-btn[aria-current], .lp-stepbar-btn[aria-current]')).find((e) => e.offsetParent)
  return vis ? Array.from(vis.closest('ol')!.querySelectorAll('li')).indexOf(vis.closest('li')!) : -1
})

async function story() {
  const page = await open('d1366', 'night', 'en')
  for (let i = 0; i < 6; i++) {
    await toStep(page, i)
    await page.waitForTimeout(1700)
    const on = await current(page)
    if (on !== i) problems.push(`story: step ${i + 1} centred but step ${on + 1} is active`)
    await page.screenshot({ path: `${OUT}/story_step${i + 1}_d1366_night.png` })
  }
  await page.context().close()
  const ph = await open('p390', 'day', 'ta')
  for (const i of [1, 4, 5]) {
    await toStep(ph, i)
    await ph.waitForTimeout(1700)
    await ph.screenshot({ path: `${OUT}/story_step${i + 1}_p390_day_ta.png` })
  }
  await ph.context().close()
}

const selected = (page: Page) => page.locator('[role="tab"][aria-selected="true"]').textContent()

async function tabs() {
  // auto-advance, then a hover stops it for good
  const page = await open('d1366', 'night', 'en')
  await page.mouse.move(5, 700)
  const a = await selected(page)
  await page.waitForTimeout(6600)
  const b = await selected(page)
  if (a === b) problems.push(`tabs: no auto-advance after 6.6 s (${a})`)
  console.log(`  auto-advance: ${a} -> ${b}`)
  await page.locator('.lp-stage').hover()
  const c = await selected(page)
  await page.waitForTimeout(13_000)
  const d = await selected(page)
  if (c !== d) problems.push(`tabs: still advancing after a hover (${c} -> ${d})`)
  console.log(`  after hover 13 s: ${c} -> ${d}`)
  // arrow keys
  await page.getByRole('tab', { name: 'Commissioner' }).click()
  await page.keyboard.press('ArrowRight')
  const e = await selected(page)
  await page.keyboard.press('End')
  const f = await selected(page)
  await page.keyboard.press('ArrowRight')
  const g = await selected(page)
  console.log(`  keys: → ${e}, End ${f}, → ${g}`)
  if (e !== 'Zonal Officer' || f !== 'Field Officer' || g !== 'Commissioner') problems.push(`tabs: keys gave ${e} / ${f} / ${g}`)
  const focused = await page.evaluate(() => document.activeElement?.getAttribute('role'))
  if (focused !== 'tab') problems.push('tabs: focus left the tabs after an arrow key')
  for (const r of ['Commissioner', 'Zonal Officer', 'Field Officer']) {
    await page.getByRole('tab', { name: r }).click()
    await page.waitForTimeout(900)
    await page.locator('#lp-tab-head').evaluate((el) => el.closest('.relative')?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }))
    await page.screenshot({ path: `${OUT}/hero_tab_${r.split(' ')[0].toLowerCase()}_d1366_night.png` })
  }
  await page.context().close()

  // reduced motion: no auto-advance
  const rm = await open('d1366', 'day', 'en', true)
  const h = await selected(rm)
  await rm.waitForTimeout(7000)
  const i = await selected(rm)
  if (h !== i) problems.push(`tabs: auto-advance with reduced motion (${h} -> ${i})`)
  console.log(`  reduced motion 7 s: ${h} -> ${i}`)
  await rm.context().close()

  // a swipe on the phone
  const ph = await open('p390', 'night', 'en')
  await scrollTo(ph, '.lp-stage', 'center')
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
  console.log(`  swipe left: ${j} -> ${k}`)
  if (j === k) problems.push('tabs: a swipe did not change the role')
  await ph.screenshot({ path: `${OUT}/hero_swiped_p390_night.png` })
  await ph.context().close()
}

async function numbers() {
  const sc = await (await fetch(`${API}/public/showcase`)).json() as { numbers: { key: string; value: number }[]; assets: number }
  const want = [sc.numbers.find((n) => n.key === 'buildings_analysed')!.value, sc.assets,
    sc.numbers.find((n) => n.key === 'unmatched_properties')!.value, sc.numbers.find((n) => n.key === 'streetlight_gaps')!.value]
  const page = await open('d1366', 'night', 'en')
  await scrollTo(page, '#lp-proof')
  await page.waitForTimeout(2200)
  const got = await page.locator('#lp-proof').locator('xpath=ancestor::section').locator('.sr-only').allTextContents()
  console.log(`  proof numbers on page ${got.join(' · ')}  API ${want.join(' · ')}`)
  if (got.map((x) => Number(x.replace(/,/g, ''))).join() !== want.join()) problems.push(`proof: page ${got} vs API ${want}`)
  await page.context().close()
}

async function main() {
  browser = await chromium.launch()
  try {
    const only = process.argv.slice(2)
    const want = (p: string) => !only.length || only.includes(p)
    if (want('sections')) {
      for (const size of Object.keys(SIZES) as Size[]) for (const theme of ['night', 'day'] as const) await sections(size, theme, 'en')
      for (const size of Object.keys(SIZES) as Size[]) await sections(size, size === 'd1920' ? 'day' : 'night', 'ta')
      await sections('d1366', 'night', 'en', true)
      await sections('p390', 'day', 'en', true)
    }
    if (want('story')) await story()
    if (want('tabs')) await tabs()
    if (want('numbers')) await numbers()
  } finally {
    await browser.close()
  }
  console.log(`Google requests the landing page tried: ${googleTried}`)
  console.log(problems.length ? `PROBLEMS (${problems.length}):\n  ${[...new Set(problems)].join('\n  ')}` : 'No problems found.')
}
main().catch((e) => { console.error(e); process.exit(1) })
