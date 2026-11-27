/** D90: while the map shows an answer of the assistant ("Show on map"), one small chip at the top says what is lit and
 *  clears it (× or Esc). Nothing else changes on the map's layout. */
import { AnimatePresence, motion } from 'framer-motion'
import { Sparkles, X } from 'lucide-react'
import { REDUCED } from '@/components/DueChip'
import { useUi } from '@/store/ui'

export function AskFocusChip({ right }: { right: number }) {
  const f = useUi((s) => (s.copilotFocus && s.copilotFocus.area === s.area ? s.copilotFocus : null))
  const n = f ? f.buildings.length + f.assets.length + f.gaps.length : 0
  return (
    <div className="pointer-events-none absolute top-[128px] z-20 flex justify-center" style={{ left: 0, right }}>
      <AnimatePresence>
        {f && (
          <motion.div key={f.key} initial={REDUCED ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="sheet pointer-events-auto flex max-w-[min(520px,calc(100%-32px))] items-center gap-2 py-1 pl-3 pr-1" role="status" data-ask-focus
            style={{ background: 'color-mix(in srgb, var(--ns-bg1) 92%, transparent)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' }}>
            <Sparkles className="size-4 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
            <span className="t-small min-w-0 truncate"><b className="t-data font-[600]">{n}</b> · {f.label}</span>
            <button className="btn btn-icon h-8 w-8 shrink-0" onClick={() => useUi.getState().setCopilotFocus(null)} aria-label="Clear the highlight"><X /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
