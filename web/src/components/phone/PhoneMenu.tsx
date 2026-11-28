/** D94 (P3): the phone's menu (≡ in the phone header): every screen this role has on the phone, then every feature
 *  that needs a laptop as a short card "Best on a laptop" with one line on what it does, so nothing is hidden and
 *  nothing opens squeezed or broken. The same cards are what a laptop-only page shows when it is opened on a phone
 *  (from a notification, a link or the assistant). */
import {
  Bell, CalendarClock, ClipboardCheck, Cog, FileText, Gauge, Home, Inbox, Laptop, Layers, Map as MapIcon, Menu,
  MessageSquareText, MoonStar, Route, ScanEye, Search, ShieldCheck, ScrollText, Sun, Target, UserRoundCheck, Waypoints, Workflow,
} from 'lucide-react'
import { useState } from 'react'
import { useCan, useMe, type Can } from '@/api/auth'
import { useUi, type Page } from '@/store/ui'
import { BottomSheet } from './PhoneApp'

type Icon = typeof Bell
export interface LaptopFeature { k: string; name: string; line: string; Icon: Icon; page?: Page; show: (can: Can) => boolean }

/** what needs a laptop, in the order a person meets it; `page` = the app page it is (opened on a phone it shows its card) */
export const LAPTOP_FEATURES: LaptopFeature[] = [
  { k: 'review', name: 'Review queue', line: 'Check each finding with its Street View photo, the map and the register side by side.', Icon: ClipboardCheck, page: 'review', show: (c) => !!c.review },
  { k: 'analyse', name: 'Analyse a street', line: 'Pick a street on the big map, see the cost first, then start the analysis.', Icon: Route, show: (c) => !!c.analyse },
  { k: 'request', name: 'Request analysis', line: 'Ask Head office to analyse a street in your zone: pick it on the big map, see the cost.', Icon: Route, show: (c) => !!c.request_analysis && !c.analyse },
  { k: 'setup', name: 'City setup', line: 'Ward boundaries, staff and street coverage for your corporation.', Icon: Waypoints, page: 'setup', show: (c) => !!c.setup },
  { k: 'settings', name: 'Settings', line: 'Zones, users, due days, when late work moves up, how close a visit must be.', Icon: Cog, page: 'settings', show: (c) => !!c.settings },
  { k: 'reports', name: 'Reports', line: 'An area’s PDF report and the Revenue notice lists (PDF / Excel).', Icon: FileText, show: (c) => !!(c.reports || c.notices) },
  { k: 'gis', name: 'GIS link', line: 'Connect QGIS or ArcGIS to the findings with an access key.', Icon: Layers, show: (c) => !!c.gis },
  { k: 'audit', name: 'Audit log', line: 'Every action, who did it and when, with filters and the integrity check.', Icon: ScrollText, page: 'audit', show: (c) => !!c.audit },
  { k: 'trust', name: 'Trust', line: 'How accurate the system is, measured, with charts and tables.', Icon: ShieldCheck, page: 'trust', show: (c) => !!c.trust },
  { k: 'hood', name: 'System', line: 'How each analysis ran, step by step, with its diagrams.', Icon: Workflow, page: 'hood', show: (c) => !!c.hood },
  { k: 'jobs', name: 'Jobs', line: 'Every analysis with its time and cost.', Icon: Target, page: 'jobs', show: (c) => !!c.jobs },
]

export const featureOfPage = (page: Page) => LAPTOP_FEATURES.find((f) => f.page === page) ?? null

/** one "Best on a laptop" card: the name, the label, one line (not a button: it opens nothing on the phone) */
export function LaptopCard({ f, big = false }: { f: LaptopFeature; big?: boolean }) {
  return (
    <div className="sheet flex items-start gap-3 px-4 py-3" data-laptop-card={f.k} aria-label={`${f.name}: best on a laptop. ${f.line}`}>
      <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-bg2)' }}><f.Icon className="size-5 ink2" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={big ? 'text-[19px] font-[640]' : 'text-[16px] font-[600]'}>{f.name}</span>
          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px] font-[600]" style={{ background: 'var(--ns-sodium-soft)', color: 'var(--ns-ink)' }}>
            <Laptop className="size-3.5" aria-hidden /> Best on a laptop</span>
        </span>
        <span className="t-small ink2 mt-0.5 block leading-snug">{f.line}</span>
      </span>
    </div>
  )
}

interface PhoneItem { k: string; label: string; Icon: Icon; go: () => void }
function usePhoneItems(): PhoneItem[] {
  const me = useMe().data?.user
  const go = useUi.getState().go
  const zonal = me?.role === 'zonal'
  return [
    { k: 'home', label: 'Home', Icon: Home, go: () => go('explore') },
    { k: 'today', label: 'Today', Icon: CalendarClock, go: () => go('explore', 'today') },
    ...(zonal ? [
      { k: 'assign', label: 'Assign work', Icon: UserRoundCheck, go: () => go('workorders') },
      { k: 'visits', label: 'Flagged visits', Icon: ScanEye, go: () => go('visits') },
      { k: 'owners', label: 'Owner answers', Icon: MessageSquareText, go: () => go('owners') },
      { k: 'search', label: 'Search a property', Icon: Search, go: () => go('timeline') },
      { k: 'practice', label: 'Practice visit', Icon: Target, go: () => go('explore', 'practice') },
    ] : [
      { k: 'approvals', label: 'Approvals', Icon: Inbox, go: () => go('requests') },
      { k: 'zones', label: 'Zones', Icon: Gauge, go: () => go('scorecard') },
      { k: 'search', label: 'Search a property', Icon: Search, go: () => go('timeline') },
    ]),
    { k: 'inbox', label: 'Notifications', Icon: Bell, go: () => go('inbox') },
    { k: 'map', label: 'Map', Icon: MapIcon, go: () => go('explore', 'list') },
  ]
}

export function MenuButton() {
  const [open, setOpen] = useState(false)
  const can = useCan()
  const items = usePhoneItems()
  const laptop = LAPTOP_FEATURES.filter((f) => f.show(can))
  return (
    <>
      <button className="btn tap-icon" aria-label="Menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} data-phone-menu-button><Menu className="size-5" /></button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Menu">
        <nav aria-label="On this phone" data-phone-menu>
          <h3 className="t-micro">On this phone</h3>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {items.map((it) => (
              <li key={it.k}>
                <button className="sheet gc-press flex min-h-[52px] w-full items-center gap-2.5 px-3 text-left text-[15.5px] font-[560]" onClick={() => { setOpen(false); it.go() }} data-phone-menu-item={it.k}>
                  <it.Icon className="size-5 shrink-0 ink2" aria-hidden /><span className="min-w-0 flex-1 leading-tight">{it.label}</span></button>
              </li>
            ))}
          </ul>
        </nav>
        <ModeRow />
        {laptop.length > 0 && (
          <section className="mt-5" aria-label="Best on a laptop" data-phone-menu-laptop>
            <h3 className="t-micro">Best on a laptop</h3>
            <p className="t-small ink3 mt-1">Open these on a laptop with the same account.</p>
            <ul className="mt-2 space-y-2">{laptop.map((f) => <li key={f.k}><LaptopCard f={f} /></li>)}</ul>
          </section>
        )}
      </BottomSheet>
    </>
  )
}

/** Daylight / Night (it was a header button: the phone header now keeps its room for the page title) */
function ModeRow() {
  const mode = useUi((s) => s.mode)
  const night = mode === 'night'
  return (
    <button role="switch" aria-checked={!night} className="sheet gc-press mt-3 flex min-h-[52px] w-full items-center gap-2.5 px-3 text-left text-[15.5px] font-[560]"
      onClick={() => useUi.getState().setMode(night ? 'daylight' : 'night')} data-phone-menu-mode>
      {night ? <Sun className="size-5 shrink-0 ink2" aria-hidden /> : <MoonStar className="size-5 shrink-0 ink2" aria-hidden />}
      <span className="min-w-0 flex-1">{night ? 'Switch to Daylight' : 'Switch to Night'}</span>
    </button>
  )
}
