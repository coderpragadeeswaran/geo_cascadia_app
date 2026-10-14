/** D68 screenshots (dev server :5173, API :8000), 1366×768, Night and Daylight.
 *  Owner rule for this round: NO Google calls of any kind, so every Google host is blocked in the browser — the base map
 *  and Street View photos stay blank; panels, cards and lists render from our API.
 *  npx tsx scripts/overture-shots.ts [shot ...]     shots: cost (default all) */
import { chromium, type Page } from 'playwright'
import { mkdirSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = '../docs/screenshots/overture'
mkdirSync(OUT, { recursive: true })
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/

let blocked = 0
async function open(theme: 'night' | 'day'): Promise<Page> {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  await ctx.addInitScript((m) => {
    localStorage.setItem('gc.mode', JSON.stringify(m)); localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29'))
  }, theme === 'day' ? 'daylight' : 'night')
  await ctx.route('**/*', (r) => {
    const host = new URL(r.request().url()).hostname
    if (GOOGLE.test(host)) { blocked++; return r.abort() }
    return r.continue()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 120)))
  return page
}

async function goHood(page: Page, section: string, page_ = 'hood') {
  await page.goto(`${APP}#/${page_}/${section}`, { waitUntil: 'domcontentloaded' })
  const s = page.locator(`#${section}`)
  await s.waitFor({ timeout: 90_000 })
  await page.waitForTimeout(3000)
  await s.scrollIntoViewIfNeeded()
  await page.waitForTimeout(800)
  return s
}

const SHOTS: Record<string, (page: Page, theme: string) => Promise<void>> = {
  async cost(page, theme) {
    const s = await goHood(page, 'cost')
    const text = await s.innerText()
    console.log(`  cost [${theme}]:`, text.split('\n').slice(0, 3).join(' | '))
    console.log('  shows 9.8 min:', text.includes('9.8 min'), '· resumed badge:', /resumed|not representative/i.test(text))
    await s.screenshot({ path: `${OUT}/hood_cost_ward29_${theme}.png` })
  },
  /** Explore: "of about N along these streets (Overture)" under Buildings checked, and the footer attribution */
  async explore(page, theme) {
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    const ribbon = page.locator('[aria-label="Key figures (click to filter)"]')
    await ribbon.getByText('along these streets', { exact: false }).waitFor({ timeout: 90_000 })
    await page.waitForTimeout(2000)
    console.log(`  explore [${theme}]:`, (await ribbon.innerText()).replace(/\s+/g, ' ').slice(0, 140))
    console.log('  footer has Overture:', await page.getByText('© Overture Maps Foundation', { exact: false }).first().isVisible())
    await page.screenshot({ path: `${OUT}/explore_ward29_${theme}.png` })
  },
  /** What stands out: the coverage sentence first */
  async standsout(page, theme) {
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /what stands out/i }).first().click({ timeout: 90_000 })
    const s = page.getByText('We checked', { exact: false }).first()
    await s.waitFor({ timeout: 60_000 })
    await page.waitForTimeout(1200)
    console.log(`  stands out [${theme}]:`, (await s.locator('..').innerText()).replace(/\s+/g, ' ').slice(0, 220))
    await page.screenshot({ path: `${OUT}/standsout_ward29_${theme}.png` })
  },
  /** Under the Hood › Coverage: the Overture coverage line with the reasons and distances */
  async hoodcoverage(page, theme) {
    await page.goto(`${APP}#/hood/overview`, { waitUntil: 'domcontentloaded' })
    const s = page.locator('[aria-label="Buildings checked, Overture estimate"]')
    await s.waitFor({ timeout: 90_000 })
    await page.waitForTimeout(1500)
    await s.scrollIntoViewIfNeeded()
    console.log(`  hood coverage [${theme}]:`, (await s.innerText()).replace(/\s+/g, ' ').slice(0, 300))
    await s.locator('xpath=ancestor::div[@role="note"]').screenshot({ path: `${OUT}/hood_coverage_ward29_${theme}.png` })
  },
  /** Under the Hood › Businesses vs Overture Places */
  async hoodplaces(page, theme) {
    const s = await goHood(page, 'overture')
    console.log(`  hood places [${theme}]:`, (await s.innerText()).replace(/\s+/g, ' ').slice(0, 260))
    await s.screenshot({ path: `${OUT}/hood_overture_places_ward29_${theme}.png` })
  },
  /** Trust › Overture Places cross-check */
  async trust(page, theme) {
    const s = await goHood(page, 'overture', 'trust')
    console.log(`  trust [${theme}]:`, (await s.innerText()).replace(/\s+/g, ' ').slice(0, 160))
    await s.screenshot({ path: `${OUT}/trust_overture_ward29_${theme}.png` })
  },
  /** the question "Businesses not in Overture", then a building drawer from "Businesses also in Overture" */
  async question(page, theme) {
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    const ask = page.getByLabel('Ask a question about this area')
    await ask.waitFor({ timeout: 90_000 })
    await ask.fill('Businesses not in Overture')
    await ask.press('Enter')
    await page.getByText('not in Overture Places', { exact: false }).first().waitFor({ timeout: 60_000 })
    await page.waitForTimeout(1500)
    console.log(`  question [${theme}]:`, (await page.locator('body').innerText()).match(/\d+ businesses?[^\n]{0,60}/)?.[0])
    await page.screenshot({ path: `${OUT}/question_not_in_overture_${theme}.png` })
    await ask.fill('Businesses also in Overture')
    await ask.press('Enter')
    const row = page.getByRole('button', { name: /OpticCity/ }).first()
    await row.waitFor({ timeout: 60_000 })
    await row.click()
    const line = page.getByText('Also in Overture Places:', { exact: false }).first()
    await line.waitFor({ timeout: 60_000 })
    await line.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1500)
    console.log(`  drawer [${theme}]:`, await line.innerText())
    await page.screenshot({ path: `${OUT}/drawer_overture_line_${theme}.png` })
  },
}

async function main() {
  const want = process.argv.slice(2)
  for (const theme of ['night', 'day'] as const) {
    for (const [name, fn] of Object.entries(SHOTS)) {
      if (want.length && !want.includes(name)) continue
      const page = await open(theme)
      await fn(page, theme)
      await page.context().browser()?.close()
    }
  }
  console.log('Google requests blocked:', blocked)
}
main()
