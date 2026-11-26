/** D74: the signed-out start screen (Night Survey: dark, map-led, sodium accent). What the project is, Ward 29's REAL key
 *  numbers (GET /public/showcase — never typed into the page), how it works, the data credits, "Try the demo" (three
 *  read-only views) and Sign in, which opens as a panel over the map at the top right. English by default; the
 *  EN / தமிழ் switch is in place (Tamil comes in a later batch). Desktop 1366 × 768 and phone 390 × 844. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight, Building2, Camera, ClipboardCheck, Crosshair, FileCheck2, Loader2, LogIn, MapPin, Moon, ScanSearch, Smartphone,
  Sun, UserCheck, X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { type DemoRole, forgetUserData, startDemo } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { SignInForm } from '@/components/Login'
import { fmt } from '@/lib/utils'
import { useUi } from '@/store/ui'

interface Showcase {
  area: string; streets: number
  numbers: { key: string; label: string; value: number }[]
  drawing: { outline: number[][][]; streets: number[][][]; buildings: { s: 'n' | 'd' | 'm'; p: number[][] }[]; dark: number[][][] }
}
const TONE: Record<string, string> = {
  unmatched_properties: 'var(--ns-no-record)', buildings_with_discrepancy: 'var(--ns-discrepancy)',
  streetlight_gaps: 'var(--ns-prio-high, var(--ns-ink))', use_not_classified: 'var(--ns-ink2)',
}
const STEPS = [
  { Icon: Camera, title: 'Street View', text: 'Google Street View photos taken along every street.' },
  { Icon: ScanSearch, title: 'Detect', text: 'Buildings, poles, streetlights and shop signs found in each photo.' },
  { Icon: Crosshair, title: 'Position', text: 'Each one placed on the map from the cameras that saw it.' },
  { Icon: FileCheck2, title: 'Match to register', text: 'Compared with the property and streetlight registers.' },
  { Icon: UserCheck, title: 'Review', text: 'An officer confirms what the machine is unsure of.' },
  { Icon: ClipboardCheck, title: 'Work order', text: 'Field staff visit, photograph and close it.' },
]
const DEMOS: { role: DemoRole; Icon: typeof Building2; title: string; text: string }[] = [
  { role: 'head', Icon: Building2, title: 'Head office', text: 'The whole corporation: findings, review, work orders and analyses.' },
  { role: 'zonal', Icon: MapPin, title: 'Zonal office · North', text: 'North zone: review, assign field staff, request an analysis.' },
  { role: 'field', Icon: Smartphone, title: 'Field · North', text: 'A bill collector’s site visits, as on the phone.' },
]

export default function Landing({ signIn = false }: { signIn?: boolean }) {
  const sc = useQuery({ queryKey: ['showcase'], queryFn: () => api<Showcase>('/public/showcase'), staleTime: 5 * 60_000, retry: 1 })
  const [panel, setPanel] = useState<'signin' | 'demo' | null>(signIn ? 'signin' : null)   // D76: the installed app
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  return (
    <div className="h-full overflow-y-auto overflow-x-hidden" style={{ background: 'var(--ns-bg0)' }} data-landing>
      <TopBar panel={panel} setPanel={setPanel} />
      <section className="relative" aria-label="GEO·CASCADIA">
        {/* the map: Ward 29 drawn from the API (no Google tiles on this page) */}
        <div className="relative h-[300px] md:absolute md:inset-y-0 md:left-[40%] md:right-0 md:h-auto" aria-hidden={!sc.data}>
          <WardArt data={sc.data} />
        </div>
        <div className="relative z-10 px-4 pb-8 pt-2 md:min-h-[calc(100vh-64px-188px)] md:max-w-[640px] md:px-10 md:pb-10 md:pt-12">
          <p className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{sc.data ? `${sc.data.area} · real results` : 'Street survey for city corporations'}</p>
          <h1 className="mt-3 text-[30px] leading-[1.08] md:text-[40px]" style={{ fontWeight: 660, fontStretch: '80%', letterSpacing: '-0.01em' }}>
            GEO·CASCADIA
          </h1>
          <p className="t-body ink2 mt-3 max-w-[540px] md:text-[19px]">
            Street View <span className="sodium">→</span> verified building, streetlight and sign records for city corporations.
          </p>
          <Numbers sc={sc} />
          <div className="relative mt-7 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <button className="btn btn-solid h-12 justify-center px-5 text-[16.5px]" aria-expanded={panel === 'demo'}
              onClick={() => setPanel(panel === 'demo' ? null : 'demo')}>Try the demo <ArrowRight /></button>
            <button className="btn btn-line h-12 justify-center px-5 text-[16.5px]" onClick={() => setPanel('signin')}><LogIn /> Sign in</button>
            {panel === 'demo' && <div className="md:hidden"><DemoChooser onClose={() => setPanel(null)} /></div>}
          </div>
        </div>
        {/* desktop: the demo choices open over the map, like Sign in */}
        {panel === 'demo' && (
          <div className="absolute right-8 top-2 z-40 hidden w-[440px] md:block"><DemoChooser onClose={() => setPanel(null)} /></div>
        )}
        {panel === 'signin' && (
          <div className="sheet gc-rise absolute right-4 top-2 z-40 w-[min(380px,calc(100vw-32px))] p-6 md:right-8" role="dialog" aria-label="Sign in">
            <button className="btn btn-icon absolute right-3 top-3" aria-label="Close" onClick={() => setPanel(null)}><X /></button>
            <SignInForm />
          </div>
        )}
      </section>
      <HowItWorks />
      <Credits />
    </div>
  )
}

function TopBar({ panel, setPanel }: { panel: string | null; setPanel: (p: 'signin' | 'demo' | null) => void }) {
  const mode = useUi((s) => s.mode)
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 px-4 md:px-8"
      style={{ background: 'var(--ns-bg0)', borderBottom: '1px solid var(--ns-line)' }}>
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden className="shrink-0">
        <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.4" />
        <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
      </svg>
      <span className="ml-1.5 hidden sm:inline" style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</span>
      <span className="flex-1" />
      <LangSwitch />
      <button className="btn btn-icon" aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'}
        onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun /> : <Moon />}</button>
      <button className="btn btn-solid ml-1 h-10 px-4 text-[15.5px]" aria-expanded={panel === 'signin'}
        onClick={() => setPanel(panel === 'signin' ? null : 'signin')}><LogIn /> Sign in</button>
    </header>
  )
}

/** English now; the Tamil slot is in place for the next batch */
function LangSwitch() {
  const [note, setNote] = useState(false)
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(false), 2600); return () => clearTimeout(t) }, [note])
  return (
    <div className="relative mr-1 flex items-center rounded-[var(--ns-r-control)] p-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}
      role="group" aria-label="Language">
      <button className="btn h-8 px-2.5 text-[14px]" aria-pressed="true">EN</button>
      <button className="btn h-8 px-2.5 text-[14px]" aria-pressed="false" onClick={() => setNote(true)} title="Tamil coming soon">தமிழ்</button>
      {note && <span role="status" className="sheet t-small absolute right-0 top-full mt-2 whitespace-nowrap px-3 py-1.5">Tamil coming soon</span>}
    </div>
  )
}

function Numbers({ sc }: { sc: ReturnType<typeof useQuery<Showcase>> }) {
  if (sc.isError) return <p className="t-small ink3 mt-7">The key numbers can’t be loaded right now.</p>
  const nums = sc.data?.numbers ?? Array.from({ length: 6 }, (_, i) => ({ key: String(i), label: '', value: NaN }))
  return (
    <dl className="mt-7 grid grid-cols-3 gap-x-4 gap-y-5 md:gap-x-6" aria-label="Ward 29 key numbers" aria-busy={sc.isPending}>
      {nums.map((n) => (
        <div key={n.key} className="min-w-0" style={{ borderTop: '1px solid var(--ns-line-strong)', paddingTop: 10 }}>
          <dd className="t-figure m-0 text-[28px] md:text-[32px]" style={{ color: TONE[n.key] ?? 'var(--ns-ink)' }}>
            {Number.isNaN(n.value) ? <span className="inline-block h-6 w-12 animate-pulse rounded-sm bg-line" /> : fmt.format(n.value)}
          </dd>
          <dt className="t-micro mt-1.5 leading-[1.2]">{n.label || ' '}</dt>
        </div>
      ))}
    </dl>
  )
}

function DemoChooser({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const go = async (role: DemoRole) => {
    setBusy(role); setErr(null)
    try {
      const me = await startDemo(role)
      forgetUserData(qc)
      useUi.getState().forgetView()
      qc.setQueryData(['me'], me)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'The server didn’t answer. Try again in a minute.')
      setBusy(null)
    }
  }
  return (
    <div className="sheet gc-rise w-full p-4" role="dialog" aria-label="Try the demo">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="t-title" style={{ fontSize: 19 }}>Try the demo</h2>
          <p className="t-small ink2 mt-1">The real app on Ward 29, read only: nothing you do is saved. Street View photos load live, up to 40 per visit.</p>
        </div>
        <button className="btn btn-icon -mr-1 -mt-1" aria-label="Close" onClick={onClose}><X /></button>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {DEMOS.map(({ role, Icon, title, text }) => (
          <button key={role} disabled={!!busy} onClick={() => go(role)}
            className="group flex w-full cursor-pointer items-center gap-3 rounded-[var(--ns-r-control)] px-3 py-3 text-left transition-colors hover:bg-accent-soft"
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
            <Icon className="size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} />
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-[600]">{title}</span>
              <span className="t-small ink2 block">{text}</span>
            </span>
            {busy === role ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <ArrowRight className="ink3 size-4 shrink-0 group-hover:text-sodium" />}
          </button>
        ))}
      </div>
      {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
    </div>
  )
}

function HowItWorks() {
  return (
    <section className="relative z-10 px-4 py-8 md:px-10" style={{ borderTop: '1px solid var(--ns-line)', background: 'var(--ns-bg1)' }} aria-labelledby="how">
      <h2 id="how" className="t-micro">How it works</h2>
      <ol className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-6">
        {STEPS.map(({ Icon, title, text }, i) => (
          <li key={title} className="flex items-start gap-3 lg:flex-col lg:gap-2">
            <span className="flex items-center gap-2">
              <span className="t-data ink3 w-5">{String(i + 1).padStart(2, '0')}</span>
              <Icon className="size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} strokeWidth={1.7} />
            </span>
            <span className="min-w-0">
              <span className="block text-[16px] font-[600]">{title}</span>
              <span className="t-small ink2 block">{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Credits() {
  return (
    <footer className="px-4 pb-8 pt-5 md:px-10" style={{ borderTop: '1px solid var(--ns-line)' }}>
      <h2 className="t-micro">Data</h2>
      <ul className="t-small ink2 mt-2 flex flex-col gap-1 md:flex-row md:flex-wrap md:gap-x-6">
        <li>Street View imagery © Google</li>
        <li>Streets and buildings © OpenStreetMap contributors (ODbL)</li>
        <li>Building outlines © Overture Maps Foundation</li>
        <li>Ward boundaries: OpenCity, Coimbatore Wards Map 2024</li>
      </ul>
      <p className="t-small ink3 mt-3">The property and streetlight registers are synthetic demo data.</p>
    </footer>
  )
}

/** Ward 29 drawn from the API: the ward outline, the analysed streets, every building coloured by its finding and the
 *  possible dark stretches. North up; equirectangular with the latitude's cosine (exact enough at ward scale). */
function WardArt({ data }: { data?: Showcase }) {
  const g = useMemo(() => {
    if (!data?.drawing.outline.length) return null
    const pts = data.drawing.outline.flat()
    const lo0 = Math.min(...pts.map((p) => p[0])), lo1 = Math.max(...pts.map((p) => p[0]))
    const la0 = Math.min(...pts.map((p) => p[1])), la1 = Math.max(...pts.map((p) => p[1]))
    const k = Math.cos((((la0 + la1) / 2) * Math.PI) / 180)
    const W = 1000, s = W / ((lo1 - lo0) * k), H = (la1 - la0) * s
    const xy = (p: number[]) => `${((p[0] - lo0) * k * s).toFixed(1)},${((la1 - p[1]) * s).toFixed(1)}`
    const path = (ring: number[][], close = false) => `M${ring.map(xy).join('L')}${close ? 'Z' : ''}`
    return {
      W, H,
      outline: data.drawing.outline.map((r) => path(r, true)).join(''),
      streets: data.drawing.streets.map((l) => path(l)).join(''),
      dark: data.drawing.dark.map((l) => path(l)).join(''),
      b: { n: '', d: '', m: '' } as Record<'n' | 'd' | 'm', string>,
      buildings: data.drawing.buildings,
      path,
    }
  }, [data])
  if (!g) return <div className="h-full w-full animate-pulse" style={{ background: 'radial-gradient(closest-side, var(--ns-bg1), transparent)' }} />
  const fill = { n: 'var(--ns-no-record)', d: 'var(--ns-discrepancy)', m: 'var(--ns-matched)' }
  const by = { n: '', d: '', m: '' }
  for (const b of g.buildings) by[b.s] += g.path(b.p, true)
  const pad = 70
  return (
    <div className="relative h-full w-full">
      <svg viewBox={`${-pad} ${-pad} ${g.W + 2 * pad} ${g.H + 2 * pad}`} preserveAspectRatio="xMidYMid meet" className="gc-rise h-full w-full"
        role="img" aria-label={`${data!.area}: the ward outline, its analysed streets and every building checked, coloured by finding`}>
        <defs>
          <radialGradient id="ward-glow" cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="var(--ns-sodium)" stopOpacity="0.10" />
            <stop offset="100%" stopColor="var(--ns-sodium)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x={-pad} y={-pad} width={g.W + 2 * pad} height={g.H + 2 * pad} fill="url(#ward-glow)" />
        <path d={g.outline} fill="color-mix(in srgb, var(--ns-sodium) 5%, transparent)" stroke="var(--ns-sodium)" strokeWidth="2.2" strokeDasharray="10 7" strokeLinejoin="round" />
        <path d={g.streets} fill="none" stroke="var(--ns-ink3)" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={g.dark} fill="none" stroke="var(--ns-prio-high, #a9b1ff)" strokeWidth="9" strokeLinecap="round" strokeOpacity="0.85" />
        <path d={g.dark} fill="none" stroke="var(--ns-dark, #02040a)" strokeWidth="3.5" strokeLinecap="round" />
        {(['m', 'd', 'n'] as const).map((k) => (
          <path key={k} d={by[k]} fill={fill[k]} fillOpacity={k === 'm' ? 0.55 : 0.95} stroke="var(--ns-bg0)" strokeWidth="0.8" />
        ))}
      </svg>
      <ul className="t-small ink2 absolute bottom-3 right-4 hidden flex-col items-end gap-1 md:flex" aria-label="Key">
        <li className="flex items-center gap-2">Not in the register <span className="dot" style={{ background: 'var(--ns-no-record)' }} /></li>
        <li className="flex items-center gap-2">Differs from the register <span className="dot" style={{ background: 'var(--ns-discrepancy)' }} /></li>
        <li className="flex items-center gap-2">Matches <span className="dot" style={{ background: 'var(--ns-matched)' }} /></li>
        <li className="flex items-center gap-2">Possible dark stretch <span className="inline-block h-[3px] w-4 rounded" style={{ background: 'var(--ns-prio-high, #a9b1ff)' }} /></li>
      </ul>
    </div>
  )
}
