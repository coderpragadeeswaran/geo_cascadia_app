/** D83 "Explain this screen": the "?" in every top bar (map, every page, the Field app) opens a panel that slides in
 *  from the right, in plain words, written per page and per role (lib/helpContent.ts, no AI): what this page shows,
 *  what its colours mean, what YOU can do here, a tip or two. "Replay welcome" restarts the first-login welcome.
 *  It replaces the rail's old "Tour" button and the Field app's "How this works". Esc closes. */
import { AnimatePresence, motion } from 'framer-motion'
import { CircleHelp, Lightbulb, PlayCircle, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { useMe } from '@/api/auth'
import { REDUCED } from '@/components/DueChip'
import { Tip } from '@/components/ui/tooltip'
import { useWelcome } from '@/components/Welcome'
import { helpFor, type Swatch } from '@/lib/helpContent'
import { cn } from '@/lib/utils'
import { ft } from '@/lib/fieldT'
import { useUi } from '@/store/ui'
import { useBack } from '@/lib/back'

export const useHelp = create<{ open: boolean; set: (o: boolean) => void }>((set) => ({ open: false, set: (open) => set({ open }) }))

export function HelpButton({ big = false, className }: { big?: boolean; className?: string }) {
  const open = useHelp((s) => s.open)
  return (
    <Tip label="Explain this screen">
      <button className={cn('btn gc-press shrink-0', big ? 'tap-icon' : 'btn-icon', open && 'btn-solid', className)} aria-label="Explain this screen"
        aria-expanded={open} data-help-button onClick={() => useHelp.getState().set(!open)}>
        <CircleHelp className={big ? 'size-5' : 'size-[18px]'} />
      </button>
    </Tip>
  )
}

function Dot({ s }: { s: Swatch }) {
  return <span className="mt-[3px] inline-block size-3.5 shrink-0 rounded-[4px]" aria-hidden
    style={s.dashed ? { boxShadow: `inset 0 0 0 1.5px ${s.color}`, outline: `1.5px dashed ${s.color}`, outlineOffset: -1.5 }
      : s.hollow ? { boxShadow: `inset 0 0 0 1.5px ${s.color}` } : { background: s.color }} />
}

export function HelpPanel() {
  const open = useHelp((s) => s.open)
  const page = useUi((s) => s.page)
  const role = useMe().data?.user?.role
  const h = helpFor(page, role === 'head' || role === 'zonal' || role === 'field' ? role : null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  useBack(open, () => useHelp.getState().set(false), { level: 30 })          // D94: the phone's Back closes it
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => closeBtn.current?.focus(), 60)
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); useHelp.getState().set(false) } }
    window.addEventListener('keydown', k, true)
    return () => { clearTimeout(t); window.removeEventListener('keydown', k, true) }
  }, [open])
  useEffect(() => { useHelp.getState().set(false) }, [role])
  return (
    <AnimatePresence>
      {open && (
        <motion.div key="help" className="fixed inset-0 z-[65]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: REDUCED ? 0 : 0.18 }}>
          <div className="absolute inset-0" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 45%, transparent)' }} onClick={() => useHelp.getState().set(false)} aria-hidden />
          <motion.aside role="dialog" aria-modal="true" aria-labelledby="help-title" data-help-panel
            initial={REDUCED ? false : { x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { x: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="absolute bottom-0 right-0 top-0 flex w-full max-w-[420px] flex-col" style={{ background: 'var(--ns-bg1)', borderLeft: '1px solid var(--ns-line-strong)', boxShadow: '-18px 0 48px rgba(0,0,0,.3)' }}>
            <header className="flex items-start gap-3 px-5 pb-3 pt-5">
              <div className="min-w-0 flex-1">
                <div className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{ft('This screen')}</div>
                <h2 id="help-title" className="t-title mt-0.5" style={{ fontSize: 22 }}>{ft(h?.title ?? 'Help')}</h2>
              </div>
              <button ref={closeBtn} className="btn btn-icon" onClick={() => useHelp.getState().set(false)} aria-label="Close help"><X /></button>
            </header>
            <div className="gc-stagger min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-8">
              {h ? (
                <>
                  <section><p className="t-body">{ft(h.shows)}</p></section>
                  {h.colours.length > 0 && (
                    <section aria-label="Colours and badges">
                      <h3 className="t-micro mb-2">{ft('What the colours mean')}</h3>
                      <ul className="space-y-1.5">{h.colours.map((s) => <li key={s.label} className="t-small flex items-start gap-2.5"><Dot s={s} /><span>{ft(s.label)}</span></li>)}</ul>
                    </section>
                  )}
                  <section aria-label={ft('What you can do here')}>
                    <h3 className="t-micro mb-2">{ft('What you can do here')}</h3>
                    <ul className="space-y-1.5">{h.can.map((c) => <li key={c} className="t-small flex items-start gap-2.5"><span className="mt-[7px] size-1.5 shrink-0 rounded-full" style={{ background: 'var(--ns-sodium)' }} aria-hidden /><span>{ft(c)}</span></li>)}</ul>
                  </section>
                  {h.tips.length > 0 && (
                    <section className="rounded-[var(--ns-r-control)] px-3.5 py-3" style={{ background: 'var(--ns-sodium-soft)' }} aria-label="Tips">
                      {h.tips.map((t) => <p key={t} className="t-small flex items-start gap-2 [&+&]:mt-1.5"><Lightbulb className="mt-0.5 size-4 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />{ft(t)}</p>)}
                    </section>
                  )}
                </>
              ) : <p className="t-body ink2">{ft('There is no help for this screen yet.')}</p>}
              <section className="rule-t pt-4">
                <button className="btn btn-line h-10 w-full justify-center" data-replay-welcome
                  onClick={() => { useHelp.getState().set(false); setTimeout(() => useWelcome.getState().start(), REDUCED ? 0 : 220) }}>
                  <PlayCircle className="size-4" /> Replay welcome</button>
              </section>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
