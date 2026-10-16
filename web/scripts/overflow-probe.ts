/** D72: find text that overflows its box at 1366×768 on a page (default Under the Hood, every area of the user).
 *  Reports elements whose content is wider than their box (clipped or spilling), and SVG text that leaves its <svg>.
 *  Google is blocked (no map load, no Street View). Passwords from data/org/demo_users.local.json, never printed.
 *  npx tsx scripts/overflow-probe.ts [hash=#/hood] [user=coimbatore.commissioner] [areas=all|<slug>,…] */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
const hash = process.argv[2] ?? '#/hood'
const user = process.argv[3] ?? 'coimbatore.commissioner'
const which = process.argv[4] ?? 'all'
const theme = process.env.THEME === 'day' ? 'daylight' : 'night'

const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.addInitScript((m) => { localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.mode', JSON.stringify(m)) }, theme)
await ctx.addInitScript('window.__name = (f) => f')   // tsx keeps function names with a helper the page doesn't have
await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
const page = await ctx.newPage()
await page.goto(APP, { waitUntil: 'domcontentloaded' })
await page.locator('header').getByRole('button', { name: 'Sign in' }).click()   // D74: the landing page's Sign in panel
await page.getByLabel('User name').fill(user)
await page.getByLabel('Password').fill(PW[user].password)
await page.getByRole('form', { name: 'Sign in' }).getByRole('button', { name: 'Sign in' }).click()
await page.getByRole('form', { name: 'Sign in' }).waitFor({ state: 'detached', timeout: 60_000 })
const areas = (await page.evaluate(async () => (await (await fetch('http://localhost:8000/areas', { credentials: 'include' })).json()).areas.map((a: { slug: string }) => a.slug))) as string[]
const list = which === 'all' ? areas : which.split(',')
let total = 0
for (const slug of list) {
  await page.evaluate((s) => { localStorage.setItem('gc.area', JSON.stringify(s)) }, slug)
  await page.goto(APP + hash, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(6000)
  // open every collapsible so its text is laid out too
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { (d as HTMLDetailsElement).open = true }))
  await page.waitForTimeout(800)
  const found = await page.evaluate(() => {
    const out: { where: string; text: string; over: number; kind: string }[] = []
    const label = (el: Element) => {
      const sec = el.closest('section[id], [data-section]')
      return sec ? `#${sec.id || sec.getAttribute('data-section')}` : el.tagName.toLowerCase()
    }
    for (const el of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
      if (!(el instanceof HTMLElement) || el.closest('svg')) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.offsetParent === null) continue
      const ox = cs.overflowX
      if (ox === 'auto' || ox === 'scroll') continue
      const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim().length > 1)
      if (!hasText) continue
      const over = el.scrollWidth - el.clientWidth
      if (over > 1 && el.clientWidth > 0 && cs.textOverflow !== 'ellipsis') { out.push({ where: label(el), text: el.textContent!.trim().slice(0, 70), over, kind: ox === 'hidden' ? 'clipped' : 'spills' }); continue }
      // the text's own lines against the nearest visible box around it (a card, a tile, a chip, a clipping parent)
      const rg = document.createRange(); rg.selectNodeContents(el)
      const tr = rg.getBoundingClientRect()
      let box: HTMLElement | null = el
      while (box && box !== document.body) {
        const s = getComputedStyle(box)
        const visible = (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') || s.boxShadow !== 'none' || parseFloat(s.borderLeftWidth) > 0 || s.overflowX !== 'visible'
        if (visible && box !== el) break
        box = box.parentElement
      }
      if (!box || box === document.body) continue
      const br = box.getBoundingClientRect()
      const o = Math.max(br.left - tr.left, tr.right - br.right)
      if (o > 1 && tr.width > 0) out.push({ where: label(el), text: el.textContent!.trim().slice(0, 70), over: Math.round(o), kind: 'leaves its box' })
    }
    // the page itself scrolling sideways
    for (const sc of Array.from(document.querySelectorAll('.overflow-y-auto, main, [data-map-stage]')) as HTMLElement[]) {
      if (sc.scrollWidth - sc.clientWidth > 1 && getComputedStyle(sc).overflowX !== 'hidden') out.push({ where: label(sc), text: '(the page scrolls sideways)', over: sc.scrollWidth - sc.clientWidth, kind: 'page' })
    }
    for (const t of Array.from(document.querySelectorAll('svg text')) as SVGTextElement[]) {
      const svg = t.ownerSVGElement
      if (!svg) continue
      const r = t.getBoundingClientRect(), s = svg.getBoundingClientRect()
      if (r.width === 0) continue
      const over = Math.max(s.left - r.left, r.right - s.right)
      if (over > 1) out.push({ where: label(svg), text: (t.textContent ?? '').trim().slice(0, 70), over: Math.round(over), kind: 'svg text outside its chart' })
    }
    return out
  })
  const secs = await page.evaluate(() => document.querySelectorAll('section[id]').length)
  console.log('  url', page.url())
  await page.screenshot({ path: `${process.env.SHOT_DIR ?? '.'}/hood_${slug}.png`, fullPage: false })
  console.log(`  (${secs} sections on the page)`)
  total += found.length
  console.log(`${slug}: ${found.length} overflow${found.length === 1 ? '' : 's'}`)
  for (const f of found) console.log(`  ${f.where} · ${f.kind} by ${f.over}px · "${f.text}"`)
}
console.log(`total ${total}`)
await b.close()
