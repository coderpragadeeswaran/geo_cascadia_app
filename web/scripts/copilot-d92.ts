/** D92 click-through of the assistant (API :8000 + the app on :5173): "Open list" / expand / "Show all" on every card
 *  type, voice input (continuous, never sends), read-aloud of the whole answer (and "Tamil voice not available"), the
 *  icon tooltips, Tamil mode (nothing in English), how-to answers, Tanglish, chips only on the start screen, deleting
 *  chats. Laptop 1366 × 768 and phone 390 × 844. The browser's speech recognition / synthesis are replaced by small fakes
 *  (headless Chrome has neither); Google is blocked. Passwords from data/org/demo_users.local.json (never printed).
 *  npx tsx scripts/copilot-d92.ts [laptop|phone|tamil|voice|history ...] */
import { chromium, type Browser, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'https://localhost:5173/'
const OUT = '../docs/screenshots/copilot_d92'
mkdirSync(OUT, { recursive: true })
const PW = JSON.parse(readFileSync('../data/org/demo_users.local.json', 'utf-8')) as Record<string, { password: string }>
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|googleusercontent\.com|ggpht\.com|google\.co\.in)$/
let browser: Browser
const problems: string[] = []
const ok = (cond: boolean, what: string) => { console.log(`  ${cond ? 'OK  ' : 'FAIL'} ${what}`); if (!cond) problems.push(what) }

const FAKES = (tv: boolean) => `(() => {
  const w = window;
  w.__phrases = ['shops not in', 'register on Sakthi Main Road']; w.__sess = 0; w.__spoken = [];
  function FakeRec() { this.lang = ''; this.continuous = false; this.interimResults = false; this.maxAlternatives = 1; this.onresult = null; this.onend = null; this.onerror = null; }
  FakeRec.prototype.start = function () {
    const self = this; const i = w.__sess; w.__sess = i + 1; const p = w.__phrases[i];
    setTimeout(function () {
      if (p) { const r = [{ transcript: p }]; r.isFinal = true; self.onresult && self.onresult({ resultIndex: 0, results: [r] }); }
      setTimeout(function () { self.onend && self.onend(); }, 700);          // a pause: the browser ends the session
    }, 250);
  };
  FakeRec.prototype.stop = function () { const self = this; setTimeout(function () { self.onend && self.onend(); }, 20); };
  FakeRec.prototype.abort = FakeRec.prototype.stop;
  w.SpeechRecognition = FakeRec;
  const voices = [{ lang: 'en-IN', name: 'English India' }].concat(${tv} ? [{ lang: 'ta-IN', name: 'Tamil' }] : []);
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: function () { return voices; }, cancel: function () {}, addEventListener: function () {},
    speak: function (u) { w.__spoken.push(u.text); setTimeout(function () { u.onend && u.onend(); }, 400); } } });
  w.SpeechSynthesisUtterance = function (t) { this.text = t; this.lang = ''; this.voice = null; this.rate = 1; };
})()`

async function open(phone = false, tamilVoice = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 }, ignoreHTTPSErrors: true,
    deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone })
  await ctx.addInitScript(() => { localStorage.setItem('gc.tourSeen', '1'); localStorage.setItem('gc.area', JSON.stringify('ward29')); localStorage.removeItem('gc.copilot.lang') })
  await ctx.addInitScript(FAKES(tamilVoice))
  await ctx.route('**/*', (r) => (GOOGLE.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push(`page error: ${e.message.slice(0, 160)}`))
  page.on('response', (r) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.url()}`) })
  return page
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
  await page.waitForTimeout(2500)
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200) }
}
async function openAsk(page: Page) {
  if (await page.locator('[data-ask-panel]').count()) return
  const tile = page.locator('[data-phone-tile="ask"]')
  if (await tile.count()) await tile.first().click()
  else await page.locator('[data-ask-button]').first().click()
  await page.locator('[data-ask-panel]').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(400)
}
async function ask(page: Page, q: string) {
  await openAsk(page)
  const n = await page.locator('[data-ask-answer]').count()
  await page.locator('[data-ask-input]').fill(q)
  await page.keyboard.press('Enter')
  await page.locator('[data-ask-answer]').nth(n).waitFor({ timeout: 90_000 })
  await page.waitForTimeout(1200)
  const a = page.locator('[data-ask-answer]').nth(n)
  // the test database sometimes drops its first connection after a quiet spell (a known blip): "Try again" once
  if (/server error|database didn/i.test(await a.innerText()) && await a.getByRole('button', { name: /Try again|மீண்டும் முயல்/ }).count()) {
    console.log('  (database blip: Try again)')
    await a.getByRole('button', { name: /Try again|மீண்டும் முயல்/ }).click()
    await page.locator('[data-ask-answer]').nth(n).locator('[data-ask-text], [data-ask-card]').first().waitFor({ timeout: 90_000 })
    await page.waitForTimeout(1200)
    return page.locator('[data-ask-answer]').nth(n)
  }
  return a
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png` })
const said = async (a: ReturnType<Page['locator']>) => (await a.locator('[data-ask-text]').innerText().catch(() => '')).replace(/\s+/g, ' ')

const RUNS: Record<string, () => Promise<void>> = {
  async laptop() {
    console.log('laptop · coimbatore.commissioner')
    const page = await open()
    await signIn(page, 'coimbatore.commissioner')
    await openAsk(page)
    ok(await page.locator('[data-ask-chip]').count() > 0, 'start screen has suggestion chips')
    for (const [d, want] of [['new', 'New chat'], ['history', 'Chat history'], ['settings', 'Settings'], ['close', 'Close']]) {
      ok((await page.locator(`[data-ask-head="${d}"]`).getAttribute('aria-label')) === want, `header icon "${d}" = ${want}`)
    }
    await page.locator('[data-ask-head="settings"]').hover(); await page.waitForTimeout(700)
    ok(await page.getByRole('tooltip').filter({ hasText: 'Settings' }).count() > 0, 'hover tooltip "Settings"')
    ok((await page.locator('[data-ask-mic]').getAttribute('aria-label')) === 'Speak', 'mic = Speak')
    ok((await page.locator('[data-ask-lang]').getAttribute('aria-label')) === 'Language: English', 'EN = Language')
    await shot(page, '01_start_laptop')
    // places: expand (10 + Show all), Open list = exactly the answer
    let a = await ask(page, 'Shops not in register')
    ok(await page.locator('[data-ask-chip]').count() === 0 && await page.locator('[data-ask-next]').count() === 0, 'no chips after the first question')
    ok((await a.locator('[data-ask-speak]').getAttribute('aria-label')) === 'Read aloud', 'speaker = Read aloud')
    await a.locator('[data-ask-collapse]').click(); await page.waitForTimeout(500)
    ok(await a.locator('[data-ask-collapsed-body] [data-ask-item]').count() === 6, 'expand shows the 6 shops inline')
    await shot(page, '02_places_open')
    await a.locator('[data-ask-act="list"]').click(); await page.waitForTimeout(1500)
    const t1 = await page.locator('[data-panel]').first().innerText().catch(() => '')
    ok(/FROM ASK/i.test(t1) && /Shops not in the register/.test(t1) && /6 buildings/.test(t1), 'Open list → map list "From Ask: Shops not in the register", 6 rows')
    await shot(page, '03_open_list_shops')
    // a big list: 10 inline + "Show all 373" = the key number's own list
    a = await ask(page, 'How many buildings did we check in Ward 29')
    await a.locator('[data-ask-collapse]').click(); await page.waitForTimeout(500)
    ok(await a.locator('[data-ask-collapsed-body] [data-ask-item]').count() === 10, 'expand shows the first 10')
    ok(/Show all 373/.test(await a.locator('[data-ask-showall]').innerText()), '"Show all 373" under them')
    await a.locator('[data-ask-showall]').click(); await page.waitForTimeout(1500)
    ok(/373 buildings checked/.test(await page.locator('[data-panel]').first().innerText().catch(() => '')), 'Show all → the 373 list')
    // orders
    a = await ask(page, 'How many work orders are overdue?')
    await a.locator('[data-ask-collapse]').click(); await page.waitForTimeout(400)
    ok(await a.locator('[data-ask-showall]').count() === 1, 'orders: "Show all 14"')
    await a.locator('[data-ask-act="list"]').click(); await page.waitForTimeout(1500)
    ok(page.url().includes('#/workorders') && await page.locator('[data-from-today]').count() === 1, 'orders Open list → Orders "From Ask: …", overdue only')
    await shot(page, '04_open_list_orders')
    // stat (zones), requests, today: their buttons go somewhere
    a = await ask(page, 'Which zone has the most overdue work?')
    await a.locator('[data-ask-collapse]').click(); await page.waitForTimeout(300)
    await a.getByRole('button', { name: /^Open$/ }).last().click(); await page.waitForTimeout(1200)
    ok(page.url().includes('#/scorecard'), 'zones card Open → Zones')
    a = await ask(page, 'Requests waiting for me')
    const req = a.getByRole('button', { name: /^Open$/ })
    if (await req.count()) { await req.first().click(); await page.waitForTimeout(1200); ok(page.url().includes('#/requests'), 'requests card Open → Requests') }
    else ok(true, 'requests: nothing waiting (no button to check)')
    a = await ask(page, 'Today’s summary')
    await a.locator('[data-ask-collapse]').click(); await page.waitForTimeout(300)
    const links = a.locator('[data-ask-collapsed-body] li button')
    if (await links.count()) { const before = page.url(); await links.first().click(); await page.waitForTimeout(1500); ok(page.url() !== before || await page.locator('[data-panel]').count() > 0, 'today row link opens its list') }
    // how-to: a specific answer, not page help
    a = await ask(page, 'How to see the building names')
    const s1 = await said(a)
    ok(/Tap a building/.test(s1) && !/what this page shows/i.test(s1), `how-to answer is specific: "${s1.slice(0, 80)}…"`)
    ok(await a.locator('[data-ask-howto] li').count() >= 2, 'how-to steps shown')
    await shot(page, '05_howto')
    a = await ask(page, 'How do I fly to the moon')
    ok(/not sure about that\. Try: “/.test(await said(a)), `unknown how-to: "${(await said(a)).slice(0, 90)}"`)
    // read aloud: the whole answer
    a = await ask(page, 'Shops not in register')
    await page.evaluate(() => { (window as unknown as { __spoken: string[] }).__spoken = [] })
    await a.locator('[data-ask-speak]').click(); await page.waitForTimeout(150)
    ok((await a.locator('[data-ask-speak]').getAttribute('aria-label')) === 'Stop reading', 'while reading the icon says Stop reading')
    await page.waitForTimeout(400)
    const spoken = (await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)).join(' ')
    ok(/\d+ shops not in the register/.test(spoken) && /Sakthi Main Road|Gandhi Nagar|Avarampalayam/.test(spoken), `read aloud = sentence + list: "${spoken.slice(0, 160)}…"`)
    // help answer has a speaker too
    a = await ask(page, 'What does this page show?')
    ok(await a.locator('[data-ask-speak]').count() === 1, 'page help answer has a speaker')
  },

  async voice() {
    console.log('voice · north.zonal')
    const page = await open()
    await signIn(page, 'north.zonal')
    await openAsk(page)
    const before = await page.locator('[data-ask-answer]').count()
    await page.locator('[data-ask-mic]').click()
    await page.waitForTimeout(400)
    ok(await page.locator('[data-ask-listening]').count() === 1, '"Listening…" shown')
    await shot(page, '06_listening')
    await page.waitForTimeout(2600)                                  // two sessions with a pause between
    const v = await page.locator('[data-ask-input]').inputValue()
    ok(v === 'shops not in register on Sakthi Main Road', `pause did not stop it; input = "${v}"`)
    ok(await page.locator('[data-ask-listening]').count() === 1, 'still listening after the pause')
    ok(await page.locator('[data-ask-answer]').count() === before, 'nothing was sent')
    await page.locator('[data-ask-mic]').click(); await page.waitForTimeout(400)
    ok(await page.locator('[data-ask-listening]').count() === 0, 'tap mic again = stop')
    ok(await page.locator('[data-ask-answer]').count() === before, 'still nothing sent (Enter / Send sends)')
    await page.locator('[data-ask-input]').fill('Shops not in register'); await page.keyboard.press('Enter')
    await page.locator('[data-ask-answer]').nth(before).waitFor({ timeout: 90_000 })
    ok(true, 'Enter sends the edited text')
  },

  async tamil() {
    console.log('tamil · coimbatore.commissioner (no Tamil voice on the device)')
    const page = await open(false, false)
    await signIn(page, 'coimbatore.commissioner')
    await openAsk(page)
    await page.locator('[data-ask-lang]').click(); await page.waitForTimeout(400)
    const latin = async () => {
      // the person's own question bubbles are what they typed (Tanglish is theirs): only the panel's words count
      const txt = await page.locator('[data-ask-panel]').evaluate((el) => { const c = el.cloneNode(true) as HTMLElement; c.querySelectorAll('[data-ask-q], textarea').forEach((x) => x.remove()); return c.innerText })
      return txt.split('\n').filter((l) => /[A-Za-z]{3,}/.test(l) && !/GEO-CASCADIA|Ward|Coimbatore|Road|Street|Nagar|Sakthi|Gandhi|Ganapathy|Sathy|WO-|AR-|Nova|PDF|Excel|GeoJSON|Shapefile|Google|Overture/.test(l))
    }
    ok((await page.locator('[data-ask-lang]').innerText()).trim() === 'தமிழ்', 'language switched to தமிழ்')
    ok((await page.locator('[data-ask-head="settings"]').getAttribute('aria-label')) === 'அமைப்புகள்', 'tooltips in Tamil')
    let eng = await latin()
    ok(!eng.length, `start screen has no English (chips in Tamil)${eng.length ? `: ${eng.join(' | ')}` : ''}`)
    await shot(page, '07_tamil_start')
    let a = await ask(page, 'Ward 29 la evlo kadai register la illa?')
    const s = await said(a)
    ok(/[஀-௿]/.test(s) && /\b6\b/.test(s), `Tanglish → Tamil answer: "${s}"`)
    a = await ask(page, 'adutha velai enna')
    a = await ask(page, 'overdue evlo irukku')
    ok(/[஀-௿]/.test(await said(a)) && /\d/.test(await said(a)), `"overdue evlo irukku" → "${await said(a)}"`)
    a = await ask(page, 'கட்டடப் பெயர்களை எப்படிப் பார்ப்பது?')
    ok(/கட்டடத்தைத் தட்டுங்கள்/.test(await said(a)), 'Tamil how-to answer')
    eng = await latin()
    ok(!eng.length, `Tamil answers: nothing in English${eng.length ? `: ${eng.slice(0, 6).join(' | ')}` : ''}`)
    await a.locator('[data-ask-speak]').click(); await page.waitForTimeout(500)
    ok(/தமிழ்க் குரல் இல்லை/.test(await a.locator('[data-ask-novoice]').innerText().catch(() => '')), '"Tamil voice not available on this device" (in Tamil)')
    await shot(page, '08_tamil_answers')
    await page.locator('[data-ask-head="settings"]').click(); await page.waitForTimeout(500)
    ok(/தமிழ்க் குரல் இல்லை/.test(await page.locator('[data-ask-voice-status]').innerText()), 'Settings says no Tamil voice')
    await shot(page, '09_settings_tamil')
  },

  async history() {
    console.log('history · north.zonal')
    const page = await open()
    await signIn(page, 'north.zonal')
    await ask(page, 'Overdue in my zone')
    await page.locator('[data-ask-head="new"]').click()
    await ask(page, 'Shops not in register')
    await page.locator('[data-ask-head="history"]').click(); await page.waitForTimeout(800)
    const n0 = await page.locator('[data-ask-chat]').count()
    ok(n0 >= 2, `chat history lists ${n0} chats`)
    await page.locator('[data-ask-chat-del]').first().click(); await page.waitForTimeout(300)
    await shot(page, '10_delete_one_confirm')
    await page.locator('[data-ask-chat-del-yes]').click(); await page.waitForTimeout(1000)
    ok(await page.locator('[data-ask-chat]').count() === n0 - 1, 'one chat deleted')
    await page.locator('[data-ask-del-all]').click(); await page.waitForTimeout(300)
    await shot(page, '11_delete_all_confirm')
    await page.locator('[data-ask-del-all-yes]').click(); await page.waitForTimeout(1000)
    ok(await page.locator('[data-ask-chat]').count() === 0, 'all chats deleted')
  },

  async phone() {
    console.log('phone · coimbatore.commissioner, 390 × 844')
    const page = await open(true)
    await signIn(page, 'coimbatore.commissioner')
    await openAsk(page)
    await shot(page, '12_phone_start')
    const a = await ask(page, 'Shops not in register')
    await a.locator('[data-ask-collapse]').click(); await page.waitForTimeout(400)
    await shot(page, '13_phone_answer')
    await a.locator('[data-ask-act="list"]').click(); await page.waitForTimeout(1800)
    ok(await page.locator('[data-phone-ask-list]').count() === 1 && await page.locator('[data-phone-finding]').count() === 6, 'phone Open list → Map list with the 6 shops')
    await shot(page, '14_phone_open_list')
    await page.getByRole('button', { name: 'Back', exact: true }).click(); await page.waitForTimeout(1200)   // back to the phone home
    const b = await ask(page, 'Overdue work orders')
    await b.locator('[data-ask-act="list"]').click(); await page.waitForTimeout(1800)
    ok(page.url().includes('#/workorders') && /From Ask/.test(await page.locator('body').innerText()), 'phone orders Open list → Work list "From Ask"')
  },
}

async function main() {
  browser = await chromium.launch()
  const which = process.argv.slice(2)
  for (const k of which.length ? which : Object.keys(RUNS)) await RUNS[k]()
  await browser.close()
  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join('\n- ')}` : '\nall checks passed')
}
main().catch((e) => { console.error(e); process.exit(1) })
