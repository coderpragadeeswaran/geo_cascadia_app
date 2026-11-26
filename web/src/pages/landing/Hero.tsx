/** D77: the hero. Left: the product promise for any corporation. Behind: our own street and building lines drawing in
 *  (GET /public/showcase drawing — no Google tiles). Right: ONE device with three role tabs (Commissioner · Zonal Officer
 *  · Field Officer): each the role's REAL screen (captured by tools/capture_landing_shots.mjs from the demo accounts),
 *  its job in one line, three things it can do and "Try as <role>" (a read-only demo, refused writes on the API).
 *  The tabs advance every 6 s until the visitor hovers, focuses, taps or swipes; then they stay where the visitor put
 *  them. No auto-advance with reduced motion. Arrow keys / Home / End move between tabs. */
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { DemoRole } from '@/api/auth'
import { useUi } from '@/store/ui'
import { projector, type Showcase, useReducedMotion, useTryDemo } from './data'
import { type Key, useT } from './strings'

const ROLES: DemoRole[] = ['head', 'zonal', 'field']
const STEP_MS = 6000
/** the captured screens (tools/capture_landing_shots.mjs writes them; sizes are the files' own) */
const SHOT = { head: { w: 1366, h: 768 }, zonal: { w: 1366, h: 768 }, field: { w: 585, h: 1266 } } as const
const shotUrl = (role: DemoRole, mode: string) => `/landing/${role}-${mode === 'daylight' ? 'day' : 'night'}.webp`

export function Hero({ sc }: { sc?: Showcase }) {
  const t = useT()
  return (
    <section className="relative isolate" aria-labelledby="lp-title">
      <CityLines sc={sc} />
      <div className="lp-wrap relative grid items-center gap-10 pb-14 pt-8 lg:min-h-[calc(100svh-64px)] lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:gap-12 lg:pb-10 lg:pt-6">
        <div className="max-w-[600px]">
          <p className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{t('hero.eyebrow')}</p>
          <h1 id="lp-title" className="lp-h1 mt-4">
            {t('hero.title1')}<span className="block" style={{ color: 'var(--ns-sodium)' }}>{t('hero.title2')}</span>
          </h1>
          <p className="t-body ink2 mt-5 max-w-[520px] md:text-[19px] md:leading-[1.5]">{t('hero.sub')}</p>
          <p className="t-small ink3 mt-7 hidden items-center gap-2 lg:flex">
            <ArrowRight className="size-4 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />{t('hero.pick')}
          </p>
        </div>
        <RoleShowcase />
      </div>
    </section>
  )
}

/** the streets and building outlines of the pilot, drawing in as thin glowing lines (decorative) */
function CityLines({ sc }: { sc?: Showcase }) {
  const g = useMemo(() => {
    const d = sc?.drawing
    if (!d?.streets.length) return null
    const pts = [...d.streets.flat(), ...d.buildings.flatMap((b) => b.p)]
    const P = projector(pts)
    const groups: string[] = Array.from({ length: 8 }, () => '')
    const sorted = [...d.buildings].sort((a, b) => a.p[0][0] - b.p[0][0])      // west -> east: the outlines sweep in
    sorted.forEach((b, i) => { groups[Math.floor((i / sorted.length) * groups.length)] += P.path(b.p, true) })
    return { P, streets: d.streets.map((l) => P.path(l)), groups }
  }, [sc])
  if (!g) return <div className="lp-city" aria-hidden />
  const pad = 40
  return (
    <div className="lp-city" aria-hidden>
      <svg viewBox={`${-pad} ${-pad} ${g.P.W + 2 * pad} ${g.P.H + 2 * pad}`} preserveAspectRatio="xMidYMid slice">
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {g.streets.map((d, i) => (
            <path key={`g${i}`} d={d} pathLength={1} className="lp-draw" stroke="var(--ns-sodium)" strokeOpacity={0.09} strokeWidth={7}
              style={{ '--delay': `${(i % 24) * 0.07}s`, '--d': '2.4s' } as React.CSSProperties} />
          ))}
          {g.streets.map((d, i) => (
            <path key={`s${i}`} d={d} pathLength={1} className="lp-draw" stroke="var(--ns-sodium)" strokeOpacity={0.55} strokeWidth={1.4}
              style={{ '--delay': `${(i % 24) * 0.07}s`, '--d': '2.4s' } as React.CSSProperties} />
          ))}
          <g className="lp-breathe">
            {g.groups.map((d, i) => (
              <path key={`b${i}`} d={d} pathLength={1} className="lp-draw" stroke="var(--ns-ink3)" strokeOpacity={0.42} strokeWidth={0.9}
                style={{ '--delay': `${0.9 + i * 0.22}s`, '--d': '3.2s' } as React.CSSProperties} />
            ))}
          </g>
        </g>
      </svg>
    </div>
  )
}

function RoleShowcase() {
  const t = useT()
  const mode = useUi((s) => s.mode)
  const reduced = useReducedMotion()
  const [idx, setIdx] = useState(0)
  const [auto, setAuto] = useState(true)
  const [visible, setVisible] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const touch = useRef<{ x: number; y: number } | null>(null)
  const { go, busy, err } = useTryDemo()
  const running = auto && !reduced && visible

  // advance every STEP_MS while running; the progress bar on the tab shows the time left
  useEffect(() => {
    if (!running) return
    const tm = setTimeout(() => setIdx((i) => (i + 1) % ROLES.length), STEP_MS)
    return () => clearTimeout(tm)
  }, [running, idx])
  // only while on screen and the tab is visible
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting && document.visibilityState === 'visible'), { threshold: 0.35 })
    io.observe(el)
    const vis = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', vis)
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', vis) }
  }, [])

  const stop = () => setAuto(false)
  const pick = (i: number, focus = false) => {
    stop()
    const n = (i + ROLES.length) % ROLES.length
    setIdx(n)
    if (focus) tabs.current[n]?.focus()
  }
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key
    if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); pick(idx + 1, true) }
    else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); pick(idx - 1, true) }
    else if (k === 'Home') { e.preventDefault(); pick(0, true) }
    else if (k === 'End') { e.preventDefault(); pick(ROLES.length - 1, true) }
  }
  const onTouchStart = (e: React.TouchEvent) => { stop(); touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current
    touch.current = null
    if (!s) return
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.3) pick(idx + (dx < 0 ? 1 : -1))
  }

  const role = ROLES[idx]
  return (
    <div ref={box} className="relative min-w-0" onPointerEnter={(e) => { if (e.pointerType === 'mouse') stop() }} onFocus={stop}>
      <div role="tablist" aria-label={t('hero.roles')} className="lp-tabs" onKeyDown={onKey}>
        {ROLES.map((r, i) => (
          <button key={r} ref={(el) => { tabs.current[i] = el }} role="tab" id={`lp-tab-${r}`} aria-controls="lp-role-panel"
            aria-selected={i === idx} tabIndex={i === idx ? 0 : -1} className="lp-tab" onClick={() => pick(i)}>
            {t(`role.${r}` as Key)}
            {i === idx && (
              <span className={`lp-tab-bar ${running ? '' : 'done'}`} aria-hidden><i key={`${idx}-${running}`} style={{ '--dur': `${STEP_MS}ms` } as React.CSSProperties} /></span>
            )}
          </button>
        ))}
      </div>

      <div className="lp-stage mt-4 max-md:aspect-[10/9]" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {ROLES.map((r, i) => (
          <div key={r} className="lp-frame" data-on={i === idx} aria-hidden={i !== idx}>
            {r === 'field' ? (
              <>
                <div className="lp-field-bg" />
                <div className="lp-phone">
                  <div className="lp-phone-screen"><Shot role={r} mode={mode} eager={false} alt={t('shot.alt.field')} /></div>
                </div>
              </>
            ) : (
              <div className="lp-laptop">
                <div className="lp-lid"><div className="lp-screen"><Shot role={r} mode={mode} eager={r === 'head'} alt={t(`shot.alt.${r}` as Key)} /></div></div>
                <div className="lp-base" />
              </div>
            )}
          </div>
        ))}
      </div>

      <div id="lp-role-panel" role="tabpanel" aria-labelledby={`lp-tab-${role}`} className="mt-5 min-h-[190px] md:min-h-[150px]">
        <div key={role} className="gc-rise grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div className="min-w-0">
            <p className="t-micro">{t(`role.${role}` as Key)} · <span className="ink3">{t('shot.note')}</span></p>
            <h2 className="mt-1.5 text-[22px] font-[620] leading-tight md:text-[24px]" style={{ fontStretch: '85%' }}>{t(`job.${role}` as Key)}</h2>
            <ul className="mt-3 grid gap-1.5">
              {[1, 2, 3].map((n) => (
                <li key={n} className="t-small ink2 flex gap-2">
                  <Check className="mt-[3px] size-4 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
                  <span className="min-w-0">{t(`b.${role}.${n}` as Key)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col items-stretch gap-1.5 md:items-end">
            <button className="btn btn-solid lp-tap h-12 justify-center whitespace-nowrap px-5 text-[16.5px]" disabled={!!busy} onClick={() => go(role)}>
              {busy === role ? <Loader2 className="animate-spin" /> : null}
              {busy === role ? t('try.busy') : t('try', { role: t(`role.${role}` as Key) })}
              {busy !== role && <ArrowRight />}
            </button>
          </div>
        </div>
        <p className="t-small ink3 mt-3">{t('hero.readonly')} <span className="md:hidden">· {t('hero.swipe')}</span></p>
        {err !== null && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{err || t('try.err')}</p>}
      </div>
    </div>
  )
}

/** one captured screen: a skeleton until the WebP has loaded (the box has its size before: no layout shift) */
function Shot({ role, mode, eager, alt }: { role: DemoRole; mode: string; eager: boolean; alt: string }) {
  const src = shotUrl(role, mode)
  const [loaded, setLoaded] = useState<string | null>(null)
  const ready = loaded === src
  return (
    <>
      {!ready && <div className="lp-skel" />}
      <img key={src} src={src} alt={alt} width={SHOT[role].w} height={SHOT[role].h} decoding="async"
        loading={eager ? 'eager' : 'lazy'} className={`lp-shot ${ready ? 'ready' : ''}`} onLoad={() => setLoaded(src)} />
    </>
  )
}
