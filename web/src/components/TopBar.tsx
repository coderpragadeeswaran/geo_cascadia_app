/** Explore top bar on the map scrim (docs/DESIGN.md): wordmark · area · the ask bar · Analyse · status · worker · 3D · layers. */
import { AiDot } from '@/components/AiStatus'   // D95
import { useQueryClient } from '@tanstack/react-query'
import { useMap } from '@vis.gl/react-google-maps'
import { Check, ChevronDown, CloudOff, Crosshair } from 'lucide-react'
import { useCan } from '@/api/auth'
import { useActiveJobs, useAreas } from '@/api/queries'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tip } from '@/components/ui/tooltip'
import { deviceWord, shortArea, stageLine, stageShort } from '@/lib/labels'
import { cn, plural } from '@/lib/utils'
import { useAnalyse } from '@/map/analyse'
import { flyToArea } from '@/map/MapView'
import { usePanel, useUi } from '@/store/ui'
import { AccountMenu } from './AccountMenu'
import { NotificationBell } from './Notifications'
import { HelpButton } from './HelpPanel'
import { TodayButton } from './Briefing'
import { AskBar } from './AskBar'
import { LayerPanel } from './LayerPanel'
import { WardChip } from './WardCounts'

export function TopBar() {
  const analyse = useUi((s) => s.analyse)
  const drive = useUi((s) => !!s.drive)
  // D96: with a side panel open the bar has 420 px less: tighter gaps, a shorter area name and search box, the
  // analysis light without its words (its tooltip says it), so nothing slides under the panel at 1366 px
  const tight = !!usePanel()
  return (
    <header className={cn('pointer-events-auto flex h-[58px] items-center min-[1500px]:gap-5', tight ? 'gap-2 px-4' : 'gap-3 px-5')} data-top-bar>
      <div className="flex min-w-0 shrink-0 items-baseline gap-3">
        <span className="hidden min-[1500px]:inline" style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</span>
        <AreaSwitcher tight={tight} />
        <WardChip />{/* D96: only while a ward filter is on (no "All wards" dropdown) */}
      </div>
      {!analyse && !drive ? <AskBar tight={tight} /> : <div className="flex-1" />}
      <nav className="flex shrink-0 items-center gap-1" aria-label="Map actions">
        <AnalyseButton />
        <OfflineBadge />
        <WorkerIndicator tight={tight} />
        <ThreeD />
        <LayerPanel />
      </nav>
      <Account />
    </header>
  )
}

/** D72: the account menu at the far right; with a side panel open it keeps its badge and drops the name (fits 1366 px) */
function Account() {
  const panel = usePanel()
  return <><AiDot /><TodayButton /><HelpButton /><NotificationBell /><AccountMenu compact={!!panel} /></>
}

function AreaSwitcher({ tight }: { tight?: boolean }) {
  const { data: areas } = useAreas()
  const area = useUi((s) => s.area)
  const setArea = useUi((s) => s.setArea)
  const flat = useUi((s) => s.flat)
  const map = useMap('main')
  const cur = areas?.find((a) => a.slug === area)
  const qc = useQueryClient()
  return (
    <DropdownMenu onOpenChange={(o) => { if (o) qc.invalidateQueries({ queryKey: ['areas'] }) }}>
      <DropdownMenuTrigger asChild>
        <button className={cn('btn -ml-1 px-1.5', tight ? 'max-w-[160px]' : 'max-w-[300px]')} aria-label="Switch area">
          <span className="t-title truncate text-ink" style={{ fontSize: 18 }} title={cur ? shortArea(cur.name) : undefined}>{cur ? shortArea(cur.name) : areas && !areas.length ? 'No areas yet' : 'Loading…'}</span>
          <ChevronDown className="ink3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-[340px] overflow-y-auto">
        <DropdownMenuLabel>Analysed areas</DropdownMenuLabel>
        {/* the originals first (largest first), then the streets analysed from this app */}
        {[...(areas ?? [])].sort((a, b) => Number(!!a.live) - Number(!!b.live) || b.counts.buildings - a.counts.buildings).map((a) => (
          <DropdownMenuItem key={a.slug} className="items-center"
            onSelect={() => { if (a.slug === area && map) flyToArea(map, a.bbox, flat); else setArea(a.slug) }}>
            <Check className={cn('size-4 shrink-0 sodium', a.slug !== area && 'invisible')} />
            <span className="min-w-0 flex-1 truncate font-[560]">{shortArea(a.name)}</span>
            {a.live && <span className="t-micro shrink-0 rounded-[var(--ns-r-hairline)] px-1.5 py-0.5" style={{ color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' }}>new</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Fix 1: the ONE entry to a new analysis, for Head office ("Analyse": ends in Start) and a zonal office ("Request
 *  analysis": the same steps, ends in Send request). City setup, Requests and the command palette open this same flow. */
function AnalyseButton() {
  const on = useUi((s) => s.analyse)
  const offline = useUi((s) => s.offline)
  const can = useCan()
  if (!can.analyse && !can.request_analysis) return null
  const head = !!can.analyse
  return (
    <Tip label={offline ? 'Offline — read-only: new analyses need the database' : on ? 'Leave (Esc)'
      : head ? 'Analyse new streets: pick them on the map, check coverage and cost, then start'
        : 'Ask Head office to analyse streets in your zone: pick them, check coverage and cost, then send'}>
      <button data-tour="analyse" className={cn('btn', on ? 'btn-solid' : 'btn-sodium')} onClick={() => { useUi.getState().setAnalyse(!on); if (on) useAnalyse.getState().reset() }} aria-pressed={on}>
        <Crosshair /> {head ? 'Analyse' : 'Request analysis'}
      </button>
    </Tip>
  )
}

function OfflineBadge() {
  const offline = useUi((s) => s.offline)
  if (!offline) return null
  return (
    <Tip label="The database can't be reached, so this shows the saved results read-only. Reviews and new analyses are paused.">
      <span className="btn cursor-default" role="status" style={{ color: 'var(--ns-sodium)' }}><CloudOff /> Offline</span>
    </Tip>
  )
}

/** P6: the analysis worker light. Connected (with GPU / CPU and the street it is on) or disconnected; switching Colab
 *  accounts simply shows disconnected, then connected again. Queued jobs with no worker say so, never a spinner. */
function WorkerIndicator({ tight }: { tight?: boolean }) {
  const { data } = useActiveJobs()
  const go = useUi((s) => s.go)
  if (!data) return null
  const w = data.worker
  const jobs = data.jobs ?? []
  const on = !!w?.connected
  const running = jobs.find((j) => j.status === 'running')
  const waiting = jobs.filter((j) => j.status === 'queued').length
  const approval = jobs.filter((j) => j.status === 'needs_approval').length
  const dev = deviceWord(w?.device)
  const doing = on && w?.job ? `${w.job.street ?? 'a street'}: ${stageLine(w.job.stage, w.job.done, w.job.total)}`
    : running ? `${running.street ?? 'a street'} (analysis computer not responding)` : null
  const short = approval ? 'Needs approval' : on ? (w?.job ? stageShort(w.job.stage) ?? 'Starting' : dev ?? 'Ready')
    : waiting ? `${waiting} waiting` : null
  const tip = [on ? `Analysis computer connected${dev ? ` (${dev})` : ''}` : 'Analysis computer not connected',
    doing, waiting && !on ? `${plural(waiting, 'street')} queued, waiting for the analysis computer` : null,
    approval ? `${plural(approval, 'analysis', 'analyses')} waiting for your approval (cost above the cap)` : null].filter(Boolean).join(' · ')
  return (
    <Tip label={tip}>
      <button className="btn" onClick={() => go('jobs')} aria-label={tip}>
        <span className={cn('size-2 rounded-full', on && w?.job && 'animate-pulse')} aria-hidden
          style={{ background: on ? 'var(--ns-discrepancy)' : 'transparent', boxShadow: on ? undefined : 'inset 0 0 0 1.5px var(--ns-ink3)' }} />
        <span className={cn('t-small hidden', !tight && 'min-[1280px]:inline')}>{on ? 'Analysis on' : 'Analysis off'}</span>
        {short && <span className="t-data" style={approval ? { color: 'var(--ns-sodium)' } : undefined}>{short}</span>}
      </button>
    </Tip>
  )
}

/** Labelled 3D switch (D3): on = tilt at street level, extruded buildings, camera motion; off = 2D, reduced motion. */
function ThreeD() {
  const flat = useUi((s) => s.flat)
  const setFlat = useUi((s) => s.setFlat)
  return (
    <Tip label={flat ? '2D: flat map, no camera animation. Click for 3D.' : '3D: tilt at street level, buildings raised by floors, camera motion. Click for 2D (reduced motion).'}>
      <button className="btn t-data" style={{ fontSize: 13.5 }} role="switch" aria-checked={!flat} aria-label="3D view" aria-pressed={!flat} onClick={() => setFlat(!flat)}>
        3D
      </button>
    </Tip>
  )
}
