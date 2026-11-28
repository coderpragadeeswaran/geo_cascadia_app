/** D94: the phone's Back button and swipe-back stay INSIDE the app.
 *
 *  Two kinds of "screen" exist on the phone:
 *   1. pages (#/workorders, #/explore/today …): real addresses, one browser-history entry each (store/ui.ts `go`), with
 *      `gcDepth` in history.state = how many steps above the role's home screen they are. "Home" (the header's home,
 *      a tile's way back) goes BACK to the home entry (history.go(-depth)) instead of adding one, so on the home screen
 *      Back has nothing of the app's left behind it and may leave the app — the only screen where it does.
 *   2. things that open over a page or inside it without an address: a bottom sheet, the Ask panel, the menu, a field
 *      job, a visit step, a chip "tab". Each one that is open registers a handler here (`useBack`); while any is
 *      registered ONE extra history entry (the guard) sits on top. Back pops the guard: the top handler runs (closes the
 *      sheet, goes one step back …) and, if anything is still open, the guard comes back.
 *  Closing something by its own button removes the guard again (history.back(), ignored here). A page change while the
 *  guard is on top REPLACES the guard (store/ui.ts calls `takeGuard`), so the history never keeps a dead step. */
import { useEffect, useRef } from 'react'
import { isPhone } from '@/lib/usePhone'

interface Handler { id: number; level: number; fn: () => void }
const stack: Handler[] = []
let guarded = false
let seq = 0
let timer: ReturnType<typeof setTimeout> | null = null

const hasWindow = typeof window !== 'undefined'
/** how many steps above the home screen the current history entry is (0 = home, or an entry made before D94) */
export const depthNow = (): number => {
  const d = hasWindow ? (history.state as { gcDepth?: unknown } | null)?.gcDepth : 0
  return typeof d === 'number' && d > 0 ? d : 0
}
const onGuard = () => hasWindow && !!(history.state as { gcGuard?: unknown } | null)?.gcGuard

function top(): Handler | undefined {
  let t: Handler | undefined
  for (const h of stack) if (!t || h.level > t.level || (h.level === t.level && h.id > t.id)) t = h
  return t
}

/** after any change: a guard while something is open, none when nothing is (next tick, after a same-tick page change) */
function settle() {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    if (stack.length && !guarded) {
      history.pushState({ ...((history.state as object | null) ?? {}), gcGuard: true, gcDepth: depthNow() + 1 }, '', location.href)
      guarded = true
    } else if (!stack.length && guarded) {
      guarded = false
      if (onGuard()) history.back()                // the popstate it causes is ignored (guarded is already false)
    }
  }, 0)
}

/** store/ui.ts `go`: a new page while the guard is on top takes the guard's place (replaceState); true = it was a guard */
export function takeGuard(): boolean {
  if (!guarded || !onGuard()) return false
  guarded = false
  settle()                                         // still something open over the new page: a new guard above it
  return true
}

if (hasWindow) {
  window.addEventListener('popstate', () => {
    if (!guarded || onGuard()) return
    guarded = false
    const h = top()
    if (h) {
      stack.splice(stack.indexOf(h), 1)            // used: its component registers again if it is still open (key)
      h.fn()
    }
    settle()
  })
}

/** while `active`, the phone's Back runs `onBack` instead of leaving the screen. `key`: register again when it changes
 *  (a stepper passes its step, so each Back goes one step). `level`: what closes first when several are open (a sheet
 *  over a job over a page): higher first. `always`: also on a wide window (the field app is a phone app everywhere). */
export function useBack(active: boolean, onBack: () => void, opts: { key?: unknown; level?: number; always?: boolean } = {}) {
  const fn = useRef(onBack)
  fn.current = onBack
  const { key, level = 10, always = false } = opts
  useEffect(() => {
    if (!active || !(always || isPhone())) return
    const h: Handler = { id: ++seq, level, fn: () => fn.current() }
    stack.push(h)
    settle()
    return () => {
      const i = stack.indexOf(h)
      if (i >= 0) stack.splice(i, 1)
      settle()
    }
  }, [active, key, level, always])
}

/** for tests and the phone check: what is registered */
export const backState = () => ({ open: stack.length, guarded, depth: depthNow() })
