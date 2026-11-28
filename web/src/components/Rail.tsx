/** The slim left rail (docs/DESIGN.md "App structure"). D83: five main items, role-filtered — Map · Review · Orders ·
 *  Zones · Requests — and one "Admin" item that opens a sub-menu (a flyout beside the rail on a computer, a sheet from
 *  the bottom on a phone): Settings · Audit · Trust · System (was "Under the hood") · Jobs, only what the role can open.
 *  The Property timeline is no longer in the menu: it opens from "View timeline" on a building, pole or work order.
 *  Help moved to the "?" in every top bar (the old "Tour" button is gone). Active item = sodium bar; tooltips on hover;
 *  everything reachable with Tab / Enter / Esc. Night / Daylight toggle at the bottom. */
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, ChartNoAxesColumn, ChevronRight, ClipboardList, Inbox, ListChecks, Map as MapIcon, MapPinned, MapPinPlus, MessageSquareText, Moon, ScrollText, Settings2, ShieldCheck, SlidersHorizontal, Sun, X } from 'lucide-react'
import { useMap } from '@vis.gl/react-google-maps'
import { useEffect, useRef, useState } from 'react'
import { useCan, useMe } from '@/api/auth'
import { useActiveJobs, useReviewRows } from '@/api/queries'
import { useRequests } from '@/api/requests'
import { REDUCED } from '@/components/DueChip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { switchMode } from '@/map/bands'
import { useUi, type Page } from '@/store/ui'

type Item = { k: Page; label: string; short: string; Icon: typeof MapIcon; hint: string }
const MAIN: Item[] = [
  { k: 'explore', label: 'Map', short: 'Map', Icon: MapIcon, hint: 'The city map: findings, questions, analyse a street' },
  { k: 'review', label: 'Review', short: 'Review', Icon: Inbox, hint: 'Items waiting for a person to check (A / R / E)' },
  { k: 'workorders', label: 'Work orders', short: 'Orders', Icon: ClipboardList, hint: 'Site visits by department, and the Revenue notice list' },
  { k: 'scorecard', label: 'Zones', short: 'Zones', Icon: ChartNoAxesColumn, hint: 'How each zone keeps up with its work orders' },
  { k: 'requests', label: 'Analysis requests', short: 'Requests', Icon: MapPinPlus, hint: 'Zonal offices ask Head office to analyse a street' },
  // D98 (B2): the zonal office's owner answers (confirmed and disputed), as on its phone; each opens its work order
  { k: 'owners', label: 'Owner answers', short: 'Owners', Icon: MessageSquareText, hint: 'What owners answered on “Ask the owner” links' },
]
export const ADMIN: Item[] = [
  { k: 'settings', label: 'Settings', short: 'Settings', Icon: Settings2, hint: 'Zones, users, due dates, GIS — or your field staff’s wards' },
  { k: 'audit', label: 'Audit', short: 'Audit', Icon: ScrollText, hint: 'Who did what, when' },
  { k: 'trust', label: 'Trust', short: 'Trust', Icon: ShieldCheck, hint: 'Measured accuracy, limits and what we dropped' },
  { k: 'hood', label: 'System', short: 'System', Icon: Activity, hint: 'How the photos of a street became findings' },
  { k: 'jobs', label: 'Jobs', short: 'Jobs', Icon: ListChecks, hint: 'Every analysis: status, time and cost' },
  { k: 'setup', label: 'City setup', short: 'Setup', Icon: MapPinned, hint: 'Your city’s status, add staff, analyse new streets' },
]
const LBL = 'text-[13px] leading-none'
const LBL_STYLE = { fontStretch: '85%', fontWeight: 560 } as const

function usePhone() {
  const q = '(max-width: 639px)'
  const [p, setP] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => { const m = window.matchMedia?.(q); if (!m) return; const f = () => setP(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return p
}

export function Rail() {
  const page = useUi((s) => s.page)
  const go = useUi((s) => s.go)
  const area = useUi((s) => s.area)
  const mode = useUi((s) => s.mode)
  const map = useMap('main')
  const can = useCan()
  const { data: review } = useReviewRows(area)
  const { data: jobs } = useActiveJobs()
  const pending = review?.filter((r) => r.status === 'pending').length ?? 0
  const reqs = useRequests().data
  const waiting = can.decide_requests ? reqs?.waiting ?? 0 : 0                    // D74: Head office: requests to decide
  const running = jobs?.jobs.length ?? 0
  const admin = ADMIN.filter(({ k }) => can[k as keyof typeof can])
  const zonal = useMe().data?.user?.role === 'zonal'
  return (
    <nav className="gc-rail surface relative z-50 flex min-h-0 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden py-3" style={{ borderRight: '1px solid var(--ns-line)' }} aria-label="Sections">
      <button onClick={() => go('explore')} className="mb-4 cursor-pointer" aria-label="GEO-CASCADIA home (Map)">
        <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden>
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.4" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
      </button>
      {MAIN.filter(({ k }) => k === 'explore' || (k === 'owners' ? zonal : can[k as keyof typeof can])).map((it) => {
        const badge = it.k === 'review' && pending ? (pending > 999 ? '999+' : String(pending)) : it.k === 'requests' && waiting ? String(waiting) : null
        return <RailButton key={it.k} it={it} on={page === it.k} badge={badge} onClick={() => go(it.k)} />
      })}
      {admin.length > 0 && <AdminMenu items={admin} page={page} running={running} />}
      <div className="flex-1" />
      <Offline />
      <Tip side="right" label={mode === 'night' ? 'Daylight: paper and ink, for projectors' : 'Night: the default'}>
        <button onClick={() => switchMode(map)} aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'}
          className="flex w-full cursor-pointer flex-col items-center gap-1 py-2.5 text-ink3 transition-colors hover:text-ink">
          {mode === 'night' ? <Sun className="size-[17px]" strokeWidth={1.6} /> : <Moon className="size-[17px]" strokeWidth={1.6} />}
          <span className={LBL} style={LBL_STYLE}>{mode === 'night' ? 'Daylight' : 'Night'}</span>
        </button>
      </Tip>
    </nav>
  )
}

function RailButton({ it, on, badge, onClick }: { it: Item; on: boolean; badge?: string | null; onClick: () => void }) {
  const { Icon } = it
  return (
    <Tip side="right" label={<><b className="font-semibold">{it.label}</b><br /><span className="ink2">{it.hint}</span></>}>
      <button onClick={onClick} aria-current={on ? 'page' : undefined} aria-label={it.label} data-rail={it.k}
        className="group relative flex w-full cursor-pointer flex-col items-center gap-1 py-2.5 transition-colors hover:text-ink focus-visible:text-ink"
        style={{ color: on ? 'var(--ns-ink)' : 'var(--ns-ink3)' }}>
        <RailBar on={on} />
        <span className="relative transition-transform group-hover:-translate-y-px group-active:scale-95">
          <Icon className="size-[18px]" strokeWidth={1.6} />
          {badge && <span className="t-data absolute -right-3.5 -top-2 rounded-[3px] px-[3px] text-[13px] leading-[13px]" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}>{badge}</span>}
        </span>
        <span className={LBL} style={LBL_STYLE}>{it.short}</span>
      </button>
    </Tip>
  )
}

function RailBar({ on }: { on: boolean }) {
  return (
    <AnimatePresence>
      {on && <motion.span layoutId={REDUCED ? undefined : 'rail-bar'} className="absolute bottom-2 left-0 top-2 w-[2px]" style={{ background: 'var(--ns-sodium)' }}
        initial={REDUCED ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
    </AnimatePresence>
  )
}

/** D83: Admin: a flyout beside the rail (computer) or a sheet from the bottom (phone) */
function AdminMenu({ items, page, running }: { items: Item[]; page: Page; running: number }) {
  const [open, setOpen] = useState(false)
  const phone = usePhone()
  const go = useUi((s) => s.go)
  const on = items.some((x) => x.k === page)
  const cur = items.find((x) => x.k === page)
  const picked = useRef(false)                 // an item was chosen: focus stays on the new page, not on the Admin button
  useEffect(() => { setOpen(false) }, [page])
  useEffect(() => {                            // the phone sheet: Esc closes it wherever the focus is
    if (!open || !phone) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, phone])
  const pick = (k: Page) => { picked.current = true; setOpen(false); if (k !== page) go(k) }
  const trigger = (
    <button aria-label={`Admin${cur ? `: ${cur.label}` : ''}`} aria-haspopup="menu" aria-expanded={open} aria-current={on ? 'page' : undefined} data-rail="admin"
      className="group relative flex w-full cursor-pointer flex-col items-center gap-1 py-2.5 transition-colors hover:text-ink focus-visible:text-ink"
      style={{ color: on || open ? 'var(--ns-ink)' : 'var(--ns-ink3)' }} onClick={phone ? () => setOpen(true) : undefined}>
      <RailBar on={on} />
      <span className="relative transition-transform group-hover:-translate-y-px group-active:scale-95">
        <SlidersHorizontal className="size-[18px]" strokeWidth={1.6} />
        {running > 0 && <span className="absolute -right-1 -top-1 size-2 animate-pulse rounded-full" style={{ background: 'var(--ns-sodium)' }} />}
      </span>
      <span className={LBL} style={LBL_STYLE}>{cur ? cur.short : 'Admin'}</span>
    </button>
  )
  const list = (big: boolean) => (
    <ul role="menu" aria-label="Admin" className={cn('gc-stagger', big ? 'space-y-1' : 'space-y-0.5')}>
      {items.map((it) => {
        const active = it.k === page
        return (
          <li key={it.k} role="none">
            <button role="menuitem" onClick={() => pick(it.k)} aria-current={active ? 'page' : undefined} data-admin-item={it.k}
              className={cn('group flex w-full cursor-pointer items-center gap-3 rounded-[var(--ns-r-control)] px-2.5 text-left transition-colors hover:bg-line focus-visible:bg-line',
                big ? 'min-h-[56px]' : 'min-h-[48px]')}
              style={active ? { background: 'var(--ns-sodium-soft)' } : undefined}>
              <it.Icon className="size-[18px] shrink-0" style={{ color: active ? 'var(--ns-sodium)' : 'var(--ns-ink2)' }} strokeWidth={1.7} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-[580] leading-tight">{it.label}{it.k === 'jobs' && running > 0 && <span className="t-small ml-1.5" style={{ color: 'var(--ns-sodium)' }}>· {running} running</span>}</span>
                <span className="t-small ink3 block leading-snug">{it.hint}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 ink3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
            </button>
          </li>
        )
      })}
    </ul>
  )
  if (phone) return (
    <>
      {trigger}
      <AnimatePresence>
        {open && (
          // D86 (fix 1): while it fades out the sheet no longer catches taps (it used to cover the page for the exit)
          <motion.div className="fixed inset-0 z-[70]" initial={{ opacity: 0 }} animate={{ opacity: 1, pointerEvents: 'auto' }} exit={{ opacity: 0, pointerEvents: 'none' }}>
            <div className="absolute inset-0" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 55%, transparent)' }} onClick={() => setOpen(false)} aria-hidden />
            <motion.section role="dialog" aria-label="Admin" className="absolute inset-x-0 bottom-0 rounded-t-[18px] px-4 pb-6 pt-3"
              style={{ background: 'var(--ns-bg1)', boxShadow: '0 -12px 40px rgba(0,0,0,.35)' }}
              initial={REDUCED ? false : { y: 60 }} animate={{ y: 0 }} exit={REDUCED ? { opacity: 0 } : { y: 80 }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full" style={{ background: 'var(--ns-line-strong)' }} aria-hidden />
              <div className="mb-2 flex items-center"><h2 className="t-micro flex-1">Admin</h2><button className="btn tap-icon" aria-label="Close" onClick={() => setOpen(false)}><X className="size-5" /></button></div>
              {list(true)}
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
  return (
    // D86 (fix 1): no hover card on the Admin button any more. It opened to the right, exactly where the flyout opens,
    // came back on the focus the flyout hands back after a click and on re-hover, and then sat over the flyout's items
    // (taking their clicks) or over the page. The flyout itself lists the items with their hints. Radix closes it on an
    // item click (pick), an outside click and Esc; a page change closes it too (the effect above).
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent side="right" align="start" sideOffset={10} className="w-[300px] p-1.5" aria-label="Admin" data-admin-menu
        onCloseAutoFocus={(e) => { if (picked.current) { picked.current = false; e.preventDefault() } }}>
        <div className="t-micro px-2.5 pb-1 pt-1.5">Admin</div>
        {list(false)}
      </PopoverContent>
    </Popover>
  )
}

/** Offline: nobody is signed in (D69). D72: who is signed in, and Sign out, moved to the account menu (top right). */
function Offline() {
  const me = useMe().data
  if (me?.user || !me?.offline) return null
  return (
    <Tip side="right" label={<><b className="font-semibold">Offline, read only</b><br /><span className="ink2">The database isn’t reachable, so nobody can sign in</span></>}>
      <span className="t-micro mb-1 px-1 text-center" style={{ color: 'var(--ns-sodium)' }}>offline</span>
    </Tip>
  )
}
