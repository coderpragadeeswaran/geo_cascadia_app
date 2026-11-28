/** D96: the laptop top bar and the search box's "?" at 1366 × 768, 100 % zoom (`npm run preview:https` :5173 + API :8000):
 *    npx tsx scripts/topbar_d96.ts [outDir]
 *  For coimbatore.commissioner, north.zonal and platform.admin: every control of the top bar inside the window, none
 *  overlapping another, the account name shown in full; no "All wards" / "Ctrl K"; Ctrl K still opens the palette; the
 *  short help fits without scrolling (English only since D97), an example runs its question, "See all rules" opens the rules;
 *  the ward chip appears only while a ward is chosen in the side panel. Passwords from data/org/demo_users.local.json,
 *  never printed; the welcome is answered "done" in the browser only. */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2] ?? '../docs/screenshots/d96'
const APP = process.env.APP_URL ?? 'https://localhost:5173/'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const say = (s: string) => console.log(s)

async function open(browser: Browser, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => say(`  page error: ${e.message}`))
  await page.route('**/me/prefs', async (r) => {
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, welcome_phone_done: true, welcome_done: true, briefing_on: false } })
  })
  await page.goto(`${APP}?app=1`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-signin-form]').waitFor({ timeout: 30_000 })
  await page.fill('#u', user); await page.fill('#p', PW[user].password)
  await page.locator('[data-signin-form] button[type=submit]').click()
  await page.waitForTimeout(10_000)
  return page
}

/** every visible control of the bar: inside the window, no two overlapping; the account name not cut */
async function barCheck(page: Page, bar: string, who: string) {
  const r = await page.evaluate((sel) => {
    const root = document.querySelector(sel)
    if (!root) return { err: `no ${sel}` }
    const els = [...root.querySelectorAll('button, a, input, [data-ward-chip], [data-ai-dot]')].filter((e) => {
      const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !e.closest('[role=dialog]')
    })
    // only the outermost controls (a button inside the chip is part of it)
    const top = els.filter((e) => !els.some((o) => o !== e && o.contains(e)))
    const boxes = top.map((e) => { const b = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.tagName).trim().slice(0, 40), l: b.left, r: b.right, t: b.top, b: b.bottom } })
    const edge = Math.min(innerWidth, root.getBoundingClientRect().right)      // with a side panel open: the panel's left edge
    const out = boxes.filter((b) => b.l < 0 || b.r > edge + 0.5 || b.t < 0)
    const over: string[] = []
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], c = boxes[j]
      if (Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1) over.push(`${a.name} × ${c.name}`)
    }
    const nameEl = [...root.querySelectorAll('[aria-label^="Account:"] span')].find((s) => (s as HTMLElement).innerText.trim().length > 3) as HTMLElement | undefined
    const clip = nameEl?.querySelector('*') as HTMLElement | null
    const nameBox = nameEl ?? null
    return { n: boxes.length, out: out.map((b) => b.name), over, right: Math.max(...boxes.map((b) => b.r)), edge,
      name: nameBox?.innerText.trim() ?? null, nameCut: nameBox ? (nameBox.scrollWidth > nameBox.clientWidth + 1 || (clip ? clip.scrollWidth > clip.clientWidth + 1 : false)) : null,
      text: (root as HTMLElement).innerText.replace(/\s+/g, ' ') }
  }, bar)
  say(`${who}: ${JSON.stringify({ controls: r.n, outside: r.out, overlapping: r.over, rightmost: Math.round(r.right ?? 0), barEdge: Math.round(r.edge ?? 0), name: r.name, nameCut: r.nameCut })}`)
  say(`  "All wards" shown: ${/All wards/.test(r.text ?? '')}; "Ctrl K" shown: ${/Ctrl\s*K/.test(r.text ?? '')}`)
}

async function help(page: Page, who: string) {
  await page.locator('[data-query-help-button]').first().click()
  await page.locator('[data-query-help]').waitFor()
  await page.waitForTimeout(400)
  for (const lang of ['en'] as const) {           // D97: English only
    const m = await page.locator('[data-query-help]').evaluate((e) => { const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), scroll: e.scrollHeight > e.clientHeight + 1 } })
    say(`  help (${lang}): ${JSON.stringify(m)} fits 768 = ${m.bottom <= 768 && !m.scroll}; examples ${await page.locator('[data-query-example]').count()}; rules shown ${await page.locator('[data-query-help-rules]').count()}; Tamil in it: ${/[஀-௿]/.test(await page.locator('[data-query-help]').innerText())}`)
    await page.screenshot({ path: join(OUT, `${who}-help-${lang}.png`) })
  }
  await page.locator('[data-query-help-all]').click(); await page.waitForTimeout(300)
  const m = await page.locator('[data-query-help]').evaluate((e) => Math.round(e.getBoundingClientRect().bottom))
  const inner = await page.locator('[data-query-help-rules]').evaluate((e) => ({ scrolls: e.scrollHeight > e.clientHeight + 1 }))
  say(`  "See all rules": rules open, panel bottom ${m} (window 768), the rules part scrolls itself: ${inner.scrolls}`)
  await page.screenshot({ path: join(OUT, `${who}-help-all.png`) })
  await page.locator('[data-query-help-all]').click(); await page.waitForTimeout(200)
  await page.locator('[data-query-example]').nth(1).click()
  await page.waitForTimeout(3500)
  say(`  example "Dark stretches" ran: the box says "${await page.locator('input[aria-label="Ask a question about this area"]').inputValue()}"; panel: ${(await page.locator('[data-panel], aside').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 90)}`)
  await page.screenshot({ path: join(OUT, `${who}-example-ran.png`) })
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
}

async function main() {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
  for (const user of ['coimbatore.commissioner', 'north.zonal']) {
    const page = await open(browser, user)
    const who = user.split('.')[0]
    await page.screenshot({ path: join(OUT, `${who}-topbar.png`) })
    await barCheck(page, 'header', user)
    await page.keyboard.press('Control+k'); await page.waitForTimeout(500)
    say(`  Ctrl K opens the palette: ${(await page.locator('[cmdk-root], [role=dialog] input').count()) > 0}`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    await help(page, who)
    if (user === 'north.zonal') {
      await page.getByRole('button', { name: /What stands out/ }).click().catch(() => undefined)
      await page.waitForTimeout(1500)
      await page.screenshot({ path: join(OUT, 'zonal-panel-open.png') })
      await barCheck(page, 'header', `${user} with the side panel open`)
    }
    if (user === 'coimbatore.commissioner') {
      // the ward chip: choose Ward 29 in the side panel's "By zone and ward"
      await page.getByRole('button', { name: /What stands out/ }).click().catch(() => undefined)
      await page.waitForTimeout(1500)
      const row = page.locator('section[aria-label="By zone and ward"] tbody tr[title^="Show only"]').first()
      if (await row.count()) {
        await row.click(); await page.waitForTimeout(1200)
        say(`  ward chip after choosing a ward: ${await page.locator('[data-ward-chip]').innerText().catch(() => '(none)')}`)
        await page.screenshot({ path: join(OUT, 'commissioner-ward-chip.png') })
        await barCheck(page, 'header', `${user} with the ward chip and the side panel open`)
        await page.locator('[data-ward-chip] button').click(); await page.waitForTimeout(600)
        say(`  after ×: chip ${await page.locator('[data-ward-chip]').count()}`)
      } else say('  (no "By zone and ward" row found in the side panel)')
    }
    await page.context().close()
  }
  {
    const page = await open(browser, 'platform.admin')
    await page.screenshot({ path: join(OUT, 'platform-topbar.png') })
    await barCheck(page, 'header', 'platform.admin')
    await page.context().close()
  }
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
