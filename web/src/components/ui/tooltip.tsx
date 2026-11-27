import * as React from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { cn } from '@/lib/utils'

export const TooltipProvider = TooltipPrimitive.Provider

/** A hover hint. D86 (fix 1): a hint never stays on screen or covers what is under it —
 *  - it is not interactive (pointer-events off, not hoverable), so it can never take a click meant for a menu or a page;
 *  - it opens on hover, or on keyboard focus only: a focus that a menu hands back after a click (a closing Admin flyout
 *    returns focus to its button) no longer opens it and leaves it sitting over the page;
 *  - it never opens over its own open menu (trigger aria-expanded) and closes when the page changes (hash / back). */
export function Tip({ label, children, side = 'bottom' }: { label: React.ReactNode; children: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    if (!open) return
    const off = () => setOpen(false)
    window.addEventListener('hashchange', off)
    window.addEventListener('popstate', off)
    return () => { window.removeEventListener('hashchange', off); window.removeEventListener('popstate', off) }
  }, [open])
  const change = (o: boolean) => {
    const el = ref.current
    if (o && el) {
      if (el.getAttribute('aria-expanded') === 'true') return                 // its menu is open
      if (!el.matches(':hover') && !el.matches(':focus-visible')) return      // a focus handed back after a click
    }
    setOpen(o)
  }
  return (
    <TooltipPrimitive.Root delayDuration={350} disableHoverableContent open={open} onOpenChange={change}>
      <TooltipPrimitive.Trigger asChild ref={ref as React.Ref<HTMLButtonElement>}>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          data-tip=""
          className={cn(
            'pointer-events-none z-50 max-w-[320px] select-none rounded-[var(--ns-r-control)] border border-line bg-bg2 px-2.5 py-1.5 text-[14.5px] leading-snug text-ink shadow-lg',
            'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}
