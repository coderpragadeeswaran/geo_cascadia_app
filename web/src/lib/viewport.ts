/** D94 (P6): the part of the screen the person can actually see while the phone's keyboard is open.
 *
 *  Android Chrome (and the installed app) keeps the page's size when the keyboard opens and scrolls the page to show the
 *  focused box: a bottom sheet of the full height then slides its top (the Ask header) off the screen. index.html asks
 *  for `interactive-widget=resizes-content` (the page shrinks instead, Chrome 108+); browsers that ignore it (iOS Safari)
 *  still report the visual viewport, and a sheet that follows it keeps its header in view: only its middle (the chat)
 *  shrinks and scrolls, and its input sits just above the keyboard. */
import { useEffect, useState } from 'react'

export interface Visible { top: number; height: number; keyboard: boolean }

export function useVisibleViewport(on = true): Visible | null {
  const [v, setV] = useState<Visible | null>(null)
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    if (!on || !vv) { setV(null); return }
    let raf = 0
    const read = () => {
      raf = 0
      // a keyboard (or anything like it) takes at least 120 px of the window's height
      const keyboard = window.innerHeight - vv.height > 120 || (document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement) && vv.height < window.screen.height * 0.6
      setV((o) => (o && Math.abs(o.top - vv.offsetTop) < 1 && Math.abs(o.height - vv.height) < 1 && o.keyboard === keyboard ? o
        : { top: vv.offsetTop, height: vv.height, keyboard }))
    }
    const on2 = () => { if (!raf) raf = requestAnimationFrame(read) }
    read()
    vv.addEventListener('resize', on2)
    vv.addEventListener('scroll', on2)
    window.addEventListener('focusin', on2)
    window.addEventListener('focusout', on2)
    return () => {
      cancelAnimationFrame(raf)
      vv.removeEventListener('resize', on2); vv.removeEventListener('scroll', on2)
      window.removeEventListener('focusin', on2); window.removeEventListener('focusout', on2)
    }
  }, [on])
  return v
}
