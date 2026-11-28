/** D83 First-login welcome (replaces the old 7-step tour, P7.5 / D72). Per role, three steps at most, each one
 *  spotlighting the REAL element on screen:
 *    Head office:  your city map -> work orders & zones -> help is always in "?"
 *    Zonal office: your zone     -> assign work         -> "?"
 *    Field:        today's jobs  -> open a job and visit -> "?"
 *  Shows once per user: "done" is saved on the server (user_prefs.welcome_done_at), so it does not repeat on another
 *  device (a demo session keeps it in this browser). Skip at every step; Esc skips, ← → and Enter step through.
 *  "Replay welcome" in the help panel starts it again.
 *  D94 (P1): on a phone the Head office and zonal office get the PHONE's three steps (the home tiles, their own tile,
 *  the round Ask button), with text that fits a phone; field staff keep theirs. "Done" on the phone is saved apart from
 *  the laptop's (user_prefs.welcome_phone_done_at): finishing one never hides the other. On a phone the card sits at
 *  the top when the spotlight is in the lower half, so it never covers what it points at. */
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useMe } from '@/api/auth'
import { usePrefs, useSavePrefs } from '@/api/briefing'
import { REDUCED } from '@/components/DueChip'
import { useUi } from '@/store/ui'
import { ft } from '@/lib/fieldT'
import { CT } from '@/lib/copilotStrings'
import { fill, tr, type Lang } from '@/lib/i18n'
import { usePhone } from '@/lib/usePhone'

/** target: CSS selectors; the first one on screen is used, or with `union` the box around all of them */
interface Step { title: string; body: string; target: string[]; union?: boolean; enter?: () => void }
/** D90: the assistant's "How do I …?" walkthroughs run in this same spotlight (steps already in the asked language) */
interface Guide { steps: Step[]; lang: Lang }

export const useWelcome = create<{ step: number | null; guide: Guide | null; start: () => void; startGuide: (g: Guide) => void; close: () => void; to: (i: number) => void }>((set) => ({
  step: null,
  guide: null,
  start: () => set({ step: 0, guide: null }),
  startGuide: (guide) => set({ step: guide.steps.length ? 0 : null, guide }),
  close: () => set({ step: null, guide: null }),
  to: (step) => set({ step }),
}))

const toMap = () => { const ui = useUi.getState(); if (ui.page !== 'explore') ui.go('explore') }
const toHome = () => { const ui = useUi.getState(); if (ui.page !== 'explore' || ui.section) ui.go('explore') }     // D94: the phone's home
const ASK_STEP = (where: string): Step => ({ title: 'Ask, any time', body: `Tap Ask to ask about ${where} in English or Tamil. The menu at the top lists every screen, and what is best on a laptop.`, target: ['[data-ask-button]'] })
/** D94: the phone's own welcome (Head office, zonal office); field staff use STEPS.field on any screen */
const PHONE_STEPS: Record<'head' | 'zonal', (zone: string | null, city: string | null) => Step[]> = {
  head: (_z, city) => [
    { title: 'Your city today', body: `Each tile is one part of your day in ${city ?? 'your city'}: what changed, approvals, zones, a property’s story. Tap one to open it.`, target: ['[data-phone-home]'], enter: toHome },
    { title: 'Approvals and zones', body: 'Approvals: analysis requests and late work that reached you. Zones: how each zone keeps up, one card each.', target: ['[data-phone-tile="approvals"]', '[data-phone-tile="zones"]'], union: true, enter: toHome },
    { ...ASK_STEP('your city'), enter: toHome },
  ],
  zonal: (zone) => [
    { title: 'Your zone today', body: `Each tile is one part of your day in ${zone ? `${zone} zone` : 'your zone'}: work to assign, visits to check, owner answers. Tap one to open it.`, target: ['[data-phone-home]'], enter: toHome },
    { title: 'Assign work', body: 'New work from Head office waits here. Tap one, then pick a field officer of the same department.', target: ['[data-phone-tile="assign"]'], enter: toHome },
    { ...ASK_STEP('your zone'), enter: toHome },
  ],
}
const STEPS: Record<'head' | 'zonal' | 'field', (zone: string | null, city: string | null) => Step[]> = {
  head: (_z, city) => [
    { title: 'Your city map', body: `This is ${city ?? 'your city'}: every building, pole and streetlight the system checked. Tap any of them to see the photo and why it was flagged.`, target: ['[data-map-stage]'], enter: toMap },
    { title: 'Work orders and zones', body: 'A finding becomes a work order that you send to a zone. Orders shows them all; Zones shows how each zone keeps up.', target: ['[data-rail="workorders"]', '[data-rail="scorecard"]'], union: true, enter: toMap },
    { title: 'Help is always in “?”', body: 'Not sure what a screen shows or what you can do there? Tap “?” at the top. It explains every page in plain words.', target: ['[data-help-button]'] },
  ],
  zonal: (zone) => [
    { title: 'Your zone', body: `This is ${zone ? `${zone} zone` : 'your zone'}. Everything outside it is dimmed. Tap a building to see its photo and the reason it was flagged.`, target: ['[data-map-stage]'], enter: toMap },
    { title: 'Assign work', body: 'Work orders for your zone wait in Orders. Give each one to a field person of the same department; they visit and answer from their phone.', target: ['[data-rail="workorders"]'], enter: toMap },
    { title: 'Help is always in “?”', body: 'Tap “?” at the top of any page: it says what the page shows and what you can do there.', target: ['[data-help-button]'] },
  ],
  field: () => [
    { title: 'Today’s jobs', body: 'Each card is a place to check. The chip says if it is due soon or late.', target: ['[data-field-jobs]'] },
    { title: 'Open a job and visit', body: 'Tap a job, look at the photo, answer Yes, No or Not sure, add a photo if you like, then Send. No signal? It waits on the phone.', target: ['[data-field-job]', '[data-field-jobs]'] },
    { title: 'Help is always in “?”', body: 'Tap “?” at the top whenever you are not sure.', target: ['[data-help-button]'] },
  ],
}

/** the target's box (the first selector that is on screen; several = their union), followed while layouts animate */
function useRect(sels: string[] | undefined, union = false) {
  const [r, setR] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  useEffect(() => {
    if (!sels) { setR(null); return }
    const read = () => {
      const els = sels.map((s) => document.querySelector(s)).filter((e): e is Element => !!e && e.getBoundingClientRect().width > 0)
      const use = union ? els : els.slice(0, 1)
      if (!use.length) { setR(null); return }
      const bs = use.map((e) => e.getBoundingClientRect())
      const x = Math.min(...bs.map((b) => b.left)), y = Math.min(...bs.map((b) => b.top))
      const w = Math.max(...bs.map((b) => b.right)) - x, h = Math.max(...bs.map((b) => b.bottom)) - y
      setR((o) => (o && Math.abs(o.x - x) < 1 && Math.abs(o.y - y) < 1 && Math.abs(o.w - w) < 1 && Math.abs(o.h - h) < 1 ? o : { x, y, w, h }))
    }
    read()
    const t = setInterval(read, 200)
    window.addEventListener('resize', read)
    return () => { clearInterval(t); window.removeEventListener('resize', read) }
  }, [sels?.join('|'), union])    // eslint-disable-line react-hooks/exhaustive-deps
  return r
}

export function Welcome() {
  const me = useMe().data?.user
  const prefs = usePrefs()
  const save = useSavePrefs()
  const step = useWelcome((s) => s.step)
  const guide = useWelcome((s) => s.guide)
  const next = useRef<HTMLButtonElement>(null)
  const role = me?.role === 'head' || me?.role === 'zonal' || me?.role === 'field' ? me.role : null
  const phoneNow = usePhone()
  const steps = guide ? guide.steps : !role ? []
    : phoneNow && role !== 'field' ? PHONE_STEPS[role](me?.zone_name ?? null, me?.city_name ?? null)
      : STEPS[role](me?.zone_name ?? null, me?.city_name ?? null)
  // a walkthrough's text is already in its language; the welcome's goes through the field app's translation
  const tx = (s: string, v?: Record<string, string | number>) => (guide ? fill(s, v) : ft(s, v))
  const gl = guide?.lang ?? 'en'
  const s = step == null ? null : steps[step] ?? null
  const rect = useRect(s?.target, s?.union)

  // the first sign-in: open once, after the map has settled (D94: the phone's welcome has its own "done")
  const auto = !!role && prefs.data && !(phoneNow ? prefs.data.welcome_phone_done : prefs.data.welcome_done)
  useEffect(() => {
    if (!auto) return
    const t = setTimeout(() => { if (useWelcome.getState().step == null) useWelcome.getState().start() }, role === 'field' ? 900 : 2200)
    return () => clearTimeout(t)
  }, [auto, role])

  useEffect(() => {
    if (step == null || !s) return
    s.enter?.()
    const t = setTimeout(() => next.current?.focus(), 80)
    return () => clearTimeout(t)
  }, [step])                      // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => {
    const wasGuide = !!useWelcome.getState().guide
    useWelcome.getState().close()
    if (!wasGuide && prefs.data) {
      if (phoneNow && !prefs.data.welcome_phone_done) save({ welcome_phone_done: true })
      else if (!phoneNow && !prefs.data.welcome_done) save({ welcome_done: true })
    }
  }
  const go = (d: number) => {
    const n = (useWelcome.getState().step ?? 0) + d
    if (n < 0) return
    if (n >= steps.length) finish(); else useWelcome.getState().to(n)
  }
  const goRef = useRef(go); goRef.current = go
  const finRef = useRef(finish); finRef.current = finish
  useEffect(() => {
    if (step == null) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finRef.current() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); goRef.current(1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); goRef.current(-1) }
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [step])

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1366
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768
  const phone = vw < 640
  const pad = 8
  const hole = rect ? { x: Math.max(4, rect.x - pad), y: Math.max(4, rect.y - pad), w: Math.min(vw - 8, rect.w + 2 * pad), h: Math.min(vh - 8, rect.h + 2 * pad) } : null
  const big = !!hole && hole.w * hole.h > vw * vh * 0.35
  // the card: beside the target when there is room, under it, or at the bottom (phone / a big target)
  const cardW = Math.min(380, vw - 32)
  let pos: React.CSSProperties = { left: (vw - cardW) / 2, bottom: 24 }
  if (hole && !phone && !big) {
    if (hole.x + hole.w + 16 + cardW < vw) pos = { left: hole.x + hole.w + 16, top: Math.min(Math.max(16, hole.y), vh - 260) }
    else if (hole.y + hole.h + 220 < vh) pos = { left: Math.min(Math.max(16, hole.x + hole.w - cardW), vw - cardW - 16), top: hole.y + hole.h + 14 }
    else pos = { left: Math.max(16, hole.x - cardW - 16), top: Math.min(Math.max(16, hole.y), vh - 260) }
  } else if (hole && big && !phone) pos = { left: hole.x + 24, bottom: 32 }
  // D94: on a phone the card goes to the top when what it points at is in the lower half (e.g. the Ask button)
  else if (hole && phone && !big && hole.y + hole.h / 2 > vh / 2) pos = { left: (vw - cardW) / 2, top: 'calc(16px + env(safe-area-inset-top))' }
  const spring = REDUCED ? { duration: 0 } : { type: 'spring' as const, stiffness: 300, damping: 32 }
  return (
    <AnimatePresence>
      {s && (
        <motion.div key="welcome" className="fixed inset-0 z-[80]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: REDUCED ? 0 : 0.2 }}>
          {/* the dimmed screen with a hole over the real element; a click outside the card does nothing */}
          {hole ? (
            <motion.div aria-hidden className="pointer-events-none absolute rounded-[12px]"
              animate={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} transition={spring}
              style={{ boxShadow: '0 0 0 9999px color-mix(in srgb, var(--ns-bg0) 68%, transparent), 0 0 0 2px var(--ns-sodium)' }} />
          ) : <div aria-hidden className="absolute inset-0" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 68%, transparent)' }} />}
          <motion.section role="dialog" aria-modal="true" aria-labelledby="welcome-title" data-welcome
            key={step} initial={REDUCED ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring}
            className="sheet absolute p-5" style={{ ...pos, width: cardW, background: 'var(--ns-bg2)', boxShadow: '0 0 0 1px var(--ns-sodium), 0 18px 48px rgba(0,0,0,.45)' }}>
            <div className="flex items-center gap-2">
              <span className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{guide ? tr(CT, 'g.of', gl, { n: step! + 1, m: steps.length }) : ft('Welcome · {n} of {m}', { n: step! + 1, m: steps.length })}</span>
              <span className="flex-1" />
              <span className="flex gap-1" aria-hidden>{steps.map((_, i) => <span key={i} className="h-1.5 rounded-full transition-all" style={{ width: i === step ? 18 : 6, background: i <= step! ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />)}</span>
            </div>
            <h2 id="welcome-title" className="t-title mt-2" style={{ fontSize: 21 }}>{tx(s.title)}</h2>
            <p className="t-body ink2 mt-1.5">{tx(s.body)}</p>
            <div className="mt-5 flex items-center gap-2">
              <button className="btn tap-md" onClick={finish}>{guide ? tr(CT, 'g.skip', gl) : ft('Skip')}</button>
              <span className="flex-1" />
              {step! > 0 && <button className="btn btn-line tap-md" onClick={() => go(-1)}>{guide ? tr(CT, 'g.back', gl) : ft('Back')}</button>}
              <button ref={next} className="btn btn-solid tap-md px-5" onClick={() => go(1)}>{guide ? tr(CT, step! < steps.length - 1 ? 'g.next' : 'g.done', gl) : ft(step! < steps.length - 1 ? 'Next' : 'Got it')}</button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
