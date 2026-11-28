import { useQueryClient } from '@tanstack/react-query'
import { APIProvider } from '@vis.gl/react-google-maps'
import { motion } from 'framer-motion'
import { MapPinned, ShieldAlert } from 'lucide-react'
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { useCan, useFrame, useMe } from '@/api/auth'
import { useAreas, useConfig, useFollowJobs } from '@/api/queries'
import { AccountMenu } from '@/components/AccountMenu'
import { NotificationBell } from '@/components/Notifications'
import { CommandPalette } from '@/components/CommandPalette'
import { Explore } from '@/components/Explore'
import { Rail } from '@/components/Rail'
import { Welcome } from '@/components/Welcome'
import { HelpButton, HelpPanel } from '@/components/HelpPanel'
import { TodayButton } from '@/components/Briefing'
import { AiDot, AiNotice } from '@/components/AiStatus'   // D95: the copilot's AI status (Head office)
import { AskFabFixed, CopilotHost } from '@/components/copilot/Copilot'
import { TooltipProvider } from '@/components/ui/tooltip'
import { MapView } from '@/map/MapView'
import { useUi } from '@/store/ui'
import { watchDrawerOpens } from '@/lib/audit'
import { cn } from '@/lib/utils'
import { isStandalone, startScreen } from '@/lib/pwa'
import { useLang } from '@/lib/i18n'
import { usePhone } from '@/lib/usePhone'

// verifier pages and Review: loaded on first visit (keeps the first paint lean, D3)
const ReviewPage = lazy(() => import('@/pages/Review'))
const HoodPage = lazy(() => import('@/pages/Hood'))
const TrustPage = lazy(() => import('@/pages/Trust'))
const JobsPage = lazy(() => import('@/pages/Jobs'))
const SettingsPage = lazy(() => import('@/pages/Settings'))
const AuditPage = lazy(() => import('@/pages/Audit'))
const WorkOrdersPage = lazy(() => import('@/pages/WorkOrders'))
const PlatformApp = lazy(() => import('@/pages/Platform'))
const ChangePassword = lazy(() => import('@/pages/ChangePassword'))
const FieldApp = lazy(() => import('@/pages/Field'))
const RequestsPage = lazy(() => import('@/pages/Requests'))
const ScorecardPage = lazy(() => import('@/pages/Scorecard'))       // D82
const TimelinePage = lazy(() => import('@/pages/Timeline'))         // D82
const VisitChecksPage = lazy(() => import('@/pages/VisitChecks'))   // D84
const Landing = lazy(() => import('@/pages/Landing'))
const PhoneApp = lazy(() => import('@/components/phone/PhoneApp'))  // D87: the phone layout (Head office, zonal office)
const SetupPage = lazy(() => import('@/pages/Setup'))               // D87: Set up a city
const PhoneViewsPage = lazy(() => import('@/components/phone/PhoneViews'))

/** Maps JS channel. 'quarterly' (stable): deck.gl 9.4 interleaved rendering draws nothing on weekly 3.66 (checked 2026-09-25). */
const MAPS_VERSION = 'quarterly'

const OwnerCheck = lazy(() => import('@/pages/OwnerCheck'))         // D85: the owner's self-check page (public)

/** D85: #/owner/<token> is the owner's public page — no sign-in, no session, nothing else of the app; anything else is the app.
 *  D98 (B3): new links are a plain path, /o/<token> (letters and digits), so WhatsApp links the whole address */
export default function App() {
  const token = /^#\/owner\/([\w-]{20,80})$/.exec(location.hash)?.[1] ?? /^\/o\/([A-Za-z0-9]{20,80})\/?$/.exec(location.pathname)?.[1] ?? null
  if (token) return <Suspense fallback={<Splash />}><OwnerCheck token={token} /></Suspense>
  return <MainApp />
}

function MainApp() {
  const cfg = useConfig()
  const me = useMe()
  const qc = useQueryClient()
  // D69: any 401 (the session expired or was ended) sends the app back to the sign-in page
  useEffect(() => {
    // geo-admin: the session ended under us: the next person to sign in starts from a clean view (fix 2)
    const f = () => { useUi.getState().forgetView(); qc.invalidateQueries({ queryKey: ['me'] }) }
    window.addEventListener('gc:signed-out', f)
    return () => window.removeEventListener('gc:signed-out', f)
  }, [qc])

  // D80: Tamil exists only on the landing page. The app itself (every role, after sign-in, and the offline read-only
  // view) is English and has no language switch, so the page language is English there — a visitor who chose தமிழ் on
  // the landing page never gets a half-Tamil app (screen readers included). The stored choice is kept for the landing page.
  const inApp = !!me.data && !['landing', 'signin'].includes(startScreen(me.data, isStandalone()))
  // D87: the field app sets its own language (English / Tamil, lib/fieldT.ts)
  const fieldUser = me.data?.user?.role === 'field'
  useEffect(() => { if (!fieldUser) document.documentElement.lang = inApp ? 'en' : useLang.getState().lang }, [inApp, fieldUser])

  if (cfg.isPending || me.isPending) return <Splash />
  if (cfg.isError || !cfg.data || me.isError || !me.data) {
    return (
      <Splash>
        <div className="t-small ink2 mt-6 max-w-md text-center">
          {typeof navigator !== 'undefined' && !navigator.onLine
            ? 'No connection — your answers will send when you’re back online.'
            : 'The app’s server isn’t answering, so nothing can be shown yet. Try again in a minute; if it keeps happening, the server needs to be started.'}
        </div>
      </Splash>
    )
  }
  // D74: signed out -> the landing page (sign-in is a panel on it; "Try the demo"); offline (database down) -> nobody can
  // sign in: the read-only areas, as before
  // D76: the start screen per role (lib/pwa.ts startScreen): the installed app opens signed out straight on sign-in
  const start = startScreen(me.data, isStandalone())
  if (start === 'landing' || start === 'signin') return <Suspense fallback={<Splash />}><Landing signIn={start === 'signin'} /></Suspense>
  // geo-admin: signed in with a temporary password: a new one first (the API refuses everything else until then)
  if (me.data.user?.change_required) return <Suspense fallback={<Splash />}><ChangePassword /></Suspense>
  // geo-admin: the Platform admin: its own page only (corporations, Add a city); no map, findings, reviews or orders
  if (me.data.user?.role === 'platform') return <Suspense fallback={<Splash />}><PlatformApp /></Suspense>
  // Field staff: only their assigned work, a phone-first app at its own address #/field (no map page, no other page)
  if (me.data.user?.role === 'field') return <Suspense fallback={<Splash />}><FieldRoute /></Suspense>
  return <AreaGate><Office mapsKey={cfg.data.maps_js_key} mapIdCfg={cfg.data.map_id} /></AreaGate>
}

/** D87: Head office / zonal office — the laptop layout, or on a phone the phone layout (same permissions) */
function Office({ mapsKey, mapIdCfg }: { mapsKey: string; mapIdCfg: string }) {
  const phone = usePhone()
  if (phone) return <TooltipProvider><Suspense fallback={<Splash />}><SessionEffects /><PhoneApp /><CopilotHost /><Welcome /></Suspense></TooltipProvider>
  return <Shell mapsKey={mapsKey} mapIdCfg={mapIdCfg} />
}

/** D72: Field's own address. Whatever address it is opened with or sent to (e.g. #/hood, typed or from an earlier
 *  user), it is #/field. */
function FieldRoute() {
  useLayoutEffect(() => {
    const fix = () => {
      if (location.hash !== '#/field') history.replaceState(null, '', '#/field')
      if (useUi.getState().page !== 'field') useUi.setState({ page: 'field', section: null })
    }
    fix()
    window.addEventListener('hashchange', fix)
    window.addEventListener('popstate', fix)
    return () => { window.removeEventListener('hashchange', fix); window.removeEventListener('popstate', fix) }
  }, [])
  return <TooltipProvider><FieldApp /></TooltipProvider>       // D83: the "?" button's tooltip
}

/** D72: nothing loads for an area this user may not see. The area remembered in this browser (perhaps from another
 *  user) is replaced by one of the user's own before the map, the key numbers or any list asks for it; with no area
 *  at all (a zone with nothing analysed yet) the area is empty and the map shows its empty state. */
function AreaGate({ children }: { children: React.ReactNode }) {
  const { data: areas, isError } = useAreas()
  const area = useUi((s) => s.area)
  const ok = isError || (!!areas && (areas.length ? areas.some((a) => a.slug === area) : area === null))
  useLayoutEffect(() => {
    if (!areas || ok) return
    if (!areas.length) useUi.setState({ area: null })
    else useUi.getState().setArea((areas.find((a) => a.slug === 'ward29') ?? areas[0]).slug)
  }, [areas, ok])
  return ok ? <>{children}</> : <Splash />
}

function Shell({ mapsKey, mapIdCfg }: { mapsKey: string; mapIdCfg: string }) {
  // P7 R3 (C5): with no Maps browser key or Map ID the app still opens without the map and the Street View photos;
  // Review, Under the Hood, Trust and Jobs work from the API, and Explore says what is missing
  const mapId = mapsKey ? mapIdCfg : ''

  const shell = (
    <TooltipProvider>
      {/* D83 (fix 6): the one row is the window's height, never taller: a tall rail used to stretch it, so every page's
          bottom slid below the window where no scroll bar could reach it */}
      <main className="grid h-full grid-cols-[64px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
        <SessionEffects />
        <Rail />
        {/* the map is home: one map instance stays mounted under every page (D3) */}
        <div className="relative min-w-0 overflow-hidden" data-map-stage>
          {mapId ? <><MapView mapId={mapId} /><Explore /></> : <NoMap />}
          <EmptyZone />
          <Pages />
          <AskFabFixed />
        </div>
        <CommandPalette />
        <CopilotHost />
        <Welcome />
        <HelpPanel />
        <ApiLost />
        <AiNotice />
        <PerfMeter />
      </main>
    </TooltipProvider>
  )
  return mapId ? <APIProvider apiKey={mapsKey} version={MAPS_VERSION}>{shell}</APIProvider> : shell
}

/** D72: a zonal office with no analysed area yet sees its zone's empty state on the map, not a blank map */
function EmptyZone() {
  const page = useUi((s) => s.page)
  const fr = useFrame().data
  if (page !== 'explore' || !fr?.empty) return null
  const where = fr.kind === 'zone' ? `${fr.zone_name} zone` : fr.corporation_name ?? 'your corporation'
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-6">
      <div className="sheet pointer-events-auto max-w-[460px] px-6 py-5" role="status">
        <MapPinned className="size-6" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
        <h1 className="t-title mt-3" style={{ fontSize: 21 }}>No analysed areas in {where} yet</h1>
        <p className="t-small ink2 mt-2">{fr.kind === 'zone'
          ? `When Head office analyses a street in ${where}, or places an analysed area in it, it appears here with its findings.`
          : 'Analyse a street inside the corporation to see its findings here.'}</p>
        <p className="t-small ink3 mt-3">The map shows {fr.city_name ? `${fr.city_name} Corporation` : 'your corporation'}; everything outside it is dimmed.</p>
      </div>
    </div>
  )
}

/** Explore without a map (no browser key / Map ID): say so plainly and point to what still works. */
function NoMap() {
  const page = useUi((s) => s.page)
  const go = useUi((s) => s.go)
  if (page !== 'explore') return null
  return (
    <div className="flex h-full items-center justify-center p-10">
      <div className="sheet max-w-lg p-6" role="status">
        <h1 className="t-title">The map can’t be shown</h1>
        <p className="t-small ink2 mt-2">The map key isn’t set up on this server, so the map and the Street View photos are off.</p>
        <p className="t-small ink2 mt-2">Everything else still works from the saved results:</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-line" onClick={() => go('review')}>Review</button>
          <button className="btn btn-line" onClick={() => go('hood')}>System</button>
          <button className="btn btn-line" onClick={() => go('trust')}>Trust</button>
          <button className="btn btn-line" onClick={() => go('jobs')}>Jobs</button>
        </div>
      </div>
    </div>
  )
}

function Pages() {
  const page = useUi((s) => s.page)
  // P5 fix: Live 360° on Review shows through the page (the evidence column turns transparent); the map stays one instance
  const see = useUi((s) => s.page === 'review' && !!s.dive)
  const can = useCan()
  if (page === 'explore') return null
  // D69: a page the role may not open says so; D72: in one plain sentence (the API refuses it either way)
  const allowed = { review: can.review, hood: can.hood, trust: can.trust, jobs: can.jobs, settings: can.settings, audit: can.audit, workorders: can.workorders, requests: can.requests, field: false,
    scorecard: can.scorecard, timeline: can.timeline, visits: can.workorders, setup: can.setup, owners: can.workorders && !!can.assign,
    inbox: can.notifications }[page]
  const P = page === 'review' ? ReviewPage : page === 'hood' ? HoodPage : page === 'trust' ? TrustPage : page === 'settings' ? SettingsPage
    : page === 'audit' ? AuditPage : page === 'workorders' ? WorkOrdersPage : page === 'requests' ? RequestsPage
      : page === 'scorecard' ? ScorecardPage : page === 'timeline' ? TimelinePage : page === 'visits' ? VisitChecksPage
        : page === 'setup' ? SetupPage : page === 'owners' || page === 'inbox' ? DeskList : JobsPage
  // geo-admin fix 1: a fixed top bar (page name, account menu) above the page; the page scrolls in the space below it,
  // so nothing on the page ever slides under the account badge
  return (
    <div className={cn('absolute inset-0 z-40 flex flex-col', see ? 'pointer-events-none' : 'surface')}>
      <PageBar page={page} />
      <div className="relative min-h-0 flex-1" data-page-body>
        {allowed ? <Suspense fallback={<p className="t-small ink3 p-10">Loading…</p>}><P /></Suspense> : <NotAllowed page={page} />}
      </div>
    </div>
  )
}

/** geo-admin fix 1: the pages' top bar: always in place (never scrolls), the page name at the left and the account menu
 *  (D72) at the right */
function PageBar({ page }: { page: string }) {
  const u = useMe().data?.user
  const where = u ? (u.role === 'zonal' ? `${u.zone_name ?? ''} zone · ${u.corporation_name ?? ''}` : u.corporation_name) : null
  return (
    <header className="surface pointer-events-auto relative z-50 flex h-[52px] shrink-0 items-center gap-3 pl-8 pr-4"
      style={{ borderBottom: '1px solid var(--ns-line)' }} data-page-bar>
      <span className="t-micro ink2">{PAGE_NAME[page] ?? 'Page'}</span>
      {where && <span className="t-small ink3 truncate">{where}</span>}
      <span className="flex-1" />
      <AiDot />
      <TodayButton />
      <HelpButton />
      <NotificationBell />
      <AccountMenu className="pr-2.5" />
    </header>
  )
}

/** D69: the jobs follower (Head office only), the reviewer = the user (D72: the area is kept inside what this user may
 *  see by AreaGate, before anything loads) */
function SessionEffects() {
  useFollowJobs()
  const user = useMe().data?.user
  useEffect(() => { if (user) useUi.getState().setReviewer(user.name) }, [user])
  useEffect(() => { watchDrawerOpens() }, [])                       // D70: every drawer that opens is logged (once)
  return null
}

const PAGE_NAME: Record<string, string> = { jobs: 'Jobs', settings: 'Settings', review: 'Review', hood: 'System', trust: 'Trust',
  audit: 'Audit', workorders: 'Work orders', requests: 'Analysis requests', field: 'My work', scorecard: 'Zones', timeline: 'Property timeline', visits: 'Visit photos to check',
  setup: 'City setup', owners: 'Owner answers', inbox: 'Notifications' }
/** who each page is for, in one plain sentence (the same rules as the API's, D72) */
const PAGE_FOR: Record<string, string> = {
  jobs: 'This page is for Head office.', settings: 'This page is for Head office and zonal offices.', hood: 'This page is for Head office.',
  trust: 'This page is for Head office.', audit: 'This page is for Head office and zonal offices.',
  review: 'This page is for Head office and zonal offices.', workorders: 'This page is for Head office and zonal offices.',
  requests: 'This page is for Head office and zonal offices.',
  scorecard: 'This page is for Head office and zonal offices.', timeline: 'This page is for Head office and zonal offices.',
  field: 'This page is for field staff, on their phones.',
  visits: 'This page is for Head office and zonal offices.',
  setup: 'City setup is for Head office.', owners: 'This page is for Head office and zonal offices.',
  inbox: 'Notifications are for signed-in staff.',
}

/** D69 / D72: a page this role may not open: one plain sentence, never a status code */
function NotAllowed({ page }: { page: string }) {
  const go = useUi((s) => s.go)
  const offline = useMe().data?.offline
  return (
    <div className="flex h-full items-center justify-center p-10">
      <div className="sheet max-w-lg p-6" role="alert">
        <div className="flex items-center gap-2.5"><ShieldAlert className="size-5" style={{ color: 'var(--ns-sodium)' }} />
          <h1 className="t-title" style={{ fontSize: 20 }}>{PAGE_NAME[page] ?? 'This page'}</h1></div>
        <p className="t-body mt-3">{offline ? 'The database isn’t reachable, so nobody is signed in: only the map, System and Trust can be opened, read only.' : PAGE_FOR[page] ?? 'This page is for another role.'}</p>
        <button className="btn btn-line mt-4" onClick={() => go('explore')}>Back to the map</button>
      </div>
    </div>
  )
}

/** P7 R3 (C5): the API stopped answering after the app had loaded (it was restarted, or the laptop slept). Everything
 *  already loaded stays on screen; the next successful call clears this. */
function ApiLost() {
  const lost = useUi((s) => !s.apiReachable)
  if (!lost) return null
  return (
    <div role="alert" className="sheet t-small fixed left-1/2 top-3 z-[55] -translate-x-1/2 px-3 py-1.5" style={{ color: 'var(--ns-sodium)', background: 'var(--ns-bg2)' }}>
      The app’s server isn’t answering. What is on screen stays; new data loads once it is back.
    </div>
  )
}

function Splash({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center">
        <svg width="40" height="40" viewBox="0 0 32 32" className={children ? '' : 'animate-pulse'} aria-hidden>
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.2" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <div className="mt-4" style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</div>
        {!children && <div className="t-small ink3 mt-1">Loading the map…</div>}
        {children}
      </motion.div>
    </div>
  )
}

/** JS heap readout for the D3 target (≤ 60 MB idle). Chrome/Edge only; open with ?perf=1. */
function PerfMeter() {
  const [mb, setMb] = useState<number | null>(null)
  const on = new URLSearchParams(location.search).has('perf')
  useEffect(() => {
    if (!on) return
    const read = () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; setMb(m ? m.usedJSHeapSize / 1048576 : null) }
    read()
    const t = setInterval(read, 2000)
    return () => clearInterval(t)
  }, [on])
  if (!on) return null
  return (
    <div className="sheet t-data pointer-events-none fixed bottom-9 left-1/2 z-50 -translate-x-1/2 px-2.5 py-1">
      JS heap {mb == null ? 'n/a (Chrome only)' : `${mb.toFixed(1)} MB`} · DPR {Math.min(devicePixelRatio, 1.5)} (cap 1.5)
    </div>
  )
}

/** D87: owner answers and notifications on the laptop: the phone's lists, centred */
function DeskList() {
  const page = useUi((s) => s.page)
  const section = useUi((s) => s.section)
  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-[680px]">
        <h1 className="t-display mb-5">{PAGE_NAME[page]}</h1>
        <Suspense fallback={<p className="t-small ink3">Loading…</p>}>{page === 'inbox' ? <InboxLazy /> : <PhoneViewsPage page={page} section={section} />}</Suspense>
      </div>
    </div>
  )
}
const InboxLazy = lazy(() => import('@/components/phone/PhoneApp').then((m) => ({ default: m.InboxView })))
