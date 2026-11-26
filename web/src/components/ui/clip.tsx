/** D80: text that may not fit its box. It keeps its width (one line + "…", or `lines` lines) and, only while it is
 *  actually cut, shows the full text in an accessible tooltip:
 *   - desktop: on hover, and on keyboard focus (the clipped text becomes focusable, tabIndex 0);
 *   - phone: on tap (tap again, tap elsewhere or Esc closes it).
 *  The full text is always in the DOM, so screen readers read all of it; the tooltip is for eyes.
 *  Inside a button or link (`inControl`), a second focus stop or tap target would fight the control, so the text gets a
 *  `title` (desktop hover) and the control's own action must show the full text (e.g. the account menu opens with the
 *  whole name). Prefer giving the text room first; use this where cutting can't be avoided. */
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

export function Clip({ text, className, lines = 1, inControl = false, side = 'bottom' }: {
  text: string; className?: string; lines?: number; inControl?: boolean; side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setCut(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.parentElement) ro.observe(el.parentElement)      // the box around it changed
    let live = true
    document.fonts?.ready.then(() => { if (live) check() })  // the web font arrived (same box, wider text)
    return () => { live = false; ro.disconnect() }
  }, [text, lines])
  const cls = cn(lines > 1 ? 'block overflow-hidden' : 'block truncate', className)
  const style = lines > 1 ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical' as const } : undefined
  if (inControl) {
    return <span ref={ref} className={cls} style={style} title={cut ? text : undefined} data-full={cut ? text : undefined}>{text}</span>
  }
  // the SAME span stays mounted whether cut or not (switching trees would remount it and the measuring would watch a
  // detached element); the tooltip only opens, and the text is only focusable, while it is cut
  return (
    <TooltipPrimitive.Provider delayDuration={300}>
      <TooltipPrimitive.Root open={cut && open} onOpenChange={(o) => setOpen(cut && o)}>
        <TooltipPrimitive.Trigger asChild>
          <span ref={ref} className={cn(cls, cut && 'cursor-help rounded-[3px] outline-none focus-visible:shadow-[0_0_0_2px_var(--ns-sodium)]')}
            style={style} tabIndex={cut ? 0 : undefined} data-full={cut ? text : undefined}
            // a tap toggles it (Radix closes a tooltip on pointer down and click: preventDefault keeps ours in charge)
            onPointerDown={cut ? (e) => { wasOpen.current = open; e.preventDefault() } : undefined}
            onClick={cut ? (e) => { e.stopPropagation(); e.preventDefault(); setOpen(!wasOpen.current) } : undefined}>
            {text}
          </span>
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content side={side} sideOffset={6} collisionPadding={8}
            onPointerDownOutside={() => setOpen(false)}
            className="z-[80] max-w-[min(360px,calc(100vw-16px))] break-words rounded-[var(--ns-r-control)] border border-line bg-bg2 px-2.5 py-1.5 text-[14.5px] leading-snug text-ink shadow-lg">
            {text}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}
