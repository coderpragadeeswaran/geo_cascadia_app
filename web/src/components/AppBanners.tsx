/** D76: two strips at the very top of every screen (below the phone's status bar): no connection, and a new version
 *  waiting ("New version — tap to update"; never a silent stale app). */
import { RefreshCw, WifiOff } from 'lucide-react'
import { applyUpdate, useOnline, useUpdateReady } from '@/lib/pwa'

export function AppBanners() {
  const online = useOnline()
  const update = useUpdateReady()
  if (online && !update) return null
  return (
    <div className="fixed inset-x-0 top-0 z-[80] flex flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      {!online && (
        <div role="status" className="flex min-h-[44px] items-center gap-2.5 px-4 text-[15px] font-[560]" data-offline-banner
          style={{ background: 'color-mix(in srgb, var(--ns-no-record) 22%, var(--ns-bg1))', borderBottom: '1px solid var(--ns-no-record)', color: 'var(--ns-ink)' }}>
          <WifiOff className="size-5 shrink-0" aria-hidden /> No connection — your answers will send when you’re back online.
        </div>
      )}
      {update && (
        <button onClick={applyUpdate} className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2.5 px-4 text-[15.5px] font-[640]"
          style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }} data-update-banner>
          <RefreshCw className="size-5" aria-hidden /> New version — tap to update
        </button>
      )}
    </div>
  )
}
