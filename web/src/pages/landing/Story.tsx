/** D77 → D78: "How it works" as a pinned scroll story that follows ONE real building of the pilot
 *  (GET /public/showcase/story). The section is tall; inside it one screen stays pinned while the visitor scrolls (mouse
 *  wheel, touchpad, touch, keyboard — it is ordinary page scrolling):
 *   - left, a progress RAIL with all six step titles at once, joined by a line that fills smoothly with the scroll; the
 *     current step bright, larger and open (its text and its real fact), done steps ticked, the next ones dimmed but
 *     readable; a click / Enter on a step scrolls to it (↑ ↓ move between steps). On a phone (< 1024 px) the rail is a
 *     compact horizontal step bar above the visual and the current step's text sits under it.
 *   - right, the visual with "Step X of 6" and a thin progress bar on top. Every step adds something new and the earlier
 *     elements step back: (1) the REAL Street View photo of the building, loaded live from Google for this view only
 *     (POST /public/showcase/story/photo — counted under the demo caps, never stored or cached; © Google on it), or our
 *     drawn frame when there is no photo (cap, Google refused, offline: no error text); (2) the real detection boxes
 *     drawn on it; (3) the photo shrinks to a corner and our own map of the street takes over, a pin drops on the
 *     building; (4) the register check flips to "Not in register" and the building turns peony; (5) the real work order
 *     flies to its zone and ward; (6) the field officer's phone says Verified.
 *  With reduced motion every change is instant (and the story is still complete at every step). */
import { Check, ClipboardList, MapPin } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang } from '@/lib/i18n'
import { projector, type Showcase, type Story as StoryData, useReducedMotion, useStoryPhoto } from './data'
import { type Key, useNames, useT } from './strings'

const N = 6
const TOP = 64                                       // the landing page's sticky top bar

export function Story({ sc, st }: { sc?: Showcase; st?: StoryData }) {
  const t = useT()
  const names = useNames()
  const reduced = useReducedMotion()
  const track = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [near, setNear] = useState(false)
  const lang = useLang((x) => x.lang)

  // the scroll position inside the tall track -> --p (0..1, smooth: the rail line and the bar) and the step (whole)
  useEffect(() => {
    const el = track.current
    if (!el) return
    const root = el.closest('[data-landing]') as HTMLElement | null
    let raf = 0
    const measure = () => {
      raf = 0
      const r = el.getBoundingClientRect()
      const vh = root?.clientHeight ?? innerHeight
      const total = Math.max(1, el.offsetHeight - (vh - TOP))
      const p = Math.min(1, Math.max(0, (TOP - r.top) / total))
      el.style.setProperty('--p', p.toFixed(4))
      setStep(Math.min(N - 1, Math.floor(p * N)))
      if (r.top < vh * 2.5 && r.bottom > -vh) setNear(true)
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(measure) }
    measure()
    const target: HTMLElement | Window = root ?? window
    target.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { target.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [])

  /** scroll so that step i sits in the middle of its stretch of the track */
  const goTo = (i: number) => {
    const el = track.current
    if (!el) return
    const root = el.closest('[data-landing]') as HTMLElement | null
    const vh = root?.clientHeight ?? innerHeight
    const total = Math.max(1, el.offsetHeight - (vh - TOP))
    const y = (root?.scrollTop ?? scrollY) + el.getBoundingClientRect().top - TOP + ((i + 0.5) / N) * total
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth'
    if (root) root.scrollTo({ top: y, behavior })
    else window.scrollTo({ top: y, behavior })
  }

  const s = st?.story ?? null
  const date = (d: string | null | undefined) => d
    ? new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d))
    : ''
  const nBoxes = s?.boxes.filter((b) => b.cls === 'building').length ?? 0
  const facts: (string | null)[] = s ? [
    s.street,
    nBoxes ? t('v.boxes', { n: nBoxes }) : null,
    `${s.lat.toFixed(5)}° N, ${s.lon.toFixed(5)}° E`,
    t('v.synthetic'),
    [s.order.number, s.order.zone && t('v.zone', { zone: names.zone(s.order.zone) }), s.order.ward != null && t('v.ward', { n: s.order.ward }), names.dept(s.order.department)].filter(Boolean).join(' · '),
    [t('v.verified'), date(s.order.visited)].filter(Boolean).join(' · '),
  ] : Array(N).fill(null)

  return (
    <section id="how" className="relative" style={{ borderTop: '1px solid var(--ns-line)', background: 'var(--ns-bg1)' }} aria-labelledby="lp-story">
      <div className="lp-wrap pb-4 pt-16 md:pt-24">
        <p className="lp-eyebrow">{t('story.eyebrow')}</p>
        <h2 id="lp-story" className="lp-h2 mt-3 max-w-[760px]">{t('story.title')}</h2>
        <p className="lp-lead mt-4 max-w-[640px]">{s ? t('story.intro', { id: s.building }) : t('story.introNoData')}</p>
      </div>
      <div ref={track} className="lp-track" style={{ '--n': N } as React.CSSProperties}>
        <div className="lp-pinned">
          <div className="lp-wrap lp-pin-grid">
            <Rail step={step} facts={facts} goTo={goTo} />
            <div className="min-w-0">
              <StepBar step={step} goTo={goTo} />
              <div className="lp-vhead">
                <span className="lp-badge">{t('v.step', { n: step + 1 })}</span>
                <span className="lp-vbar" aria-hidden><i /></span>
              </div>
              <Visual step={step} sc={sc} st={st} date={date} near={near} />
              {/* phone: the current step's words under the visual */}
              <div key={step} className="lp-steptext gc-rise mt-3 lg:hidden">
                <h3 className="text-[21px] font-[640] leading-tight" style={{ fontStretch: '86%' }}>{t(`s${step + 1}.t` as Key)}</h3>
                <p className="lp-body ink2 mt-1.5">{t(`s${step + 1}.d` as Key)}</p>
                {facts[step] && <p className="lp-fact mt-2">{facts[step]}</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">{t('v.step', { n: step + 1 })}: {t(`s${step + 1}.t` as Key)}. {t(`s${step + 1}.d` as Key)}</p>
    </section>
  )
}

/** the progress rail (≥ 1024 px): all six titles, the line filling with the scroll, the current step open */
function Rail({ step, facts, goTo }: { step: number; facts: (string | null)[]; goTo: (i: number) => void }) {
  const t = useT()
  const btns = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const j = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? N - 1 : -9
    if (j < 0 || j >= N) return
    e.preventDefault()
    btns.current[j]?.focus()
    goTo(j)
  }
  return (
    <nav className="lp-rail max-lg:hidden" aria-label={t('story.steps')}>
      <p className="lp-eyebrow mb-5">{t('story.eyebrow')}</p>
      <ol>
        {Array.from({ length: N }, (_, i) => {
          const state = i < step ? 'done' : i === step ? 'now' : 'next'
          return (
            <li key={i} data-state={state} style={{ '--i': i } as React.CSSProperties}>
              {i < N - 1 && <span className="lp-rail-seg" aria-hidden><i /></span>}
              <button ref={(el) => { btns.current[i] = el }} className="lp-rail-btn" aria-current={i === step ? 'step' : undefined}
                onClick={() => goTo(i)} onKeyDown={(e) => onKey(e, i)}>
                <span className="lp-rail-dot" aria-hidden>{i < step ? <Check className="size-4" strokeWidth={3} /> : i + 1}</span>
                <span className="lp-rail-title">{t(`s${i + 1}.t` as Key)}</span>
                {i < step && <span className="sr-only">({t('story.done')})</span>}
              </button>
              <div className="lp-rail-body" aria-hidden={i !== step}>
                <div>
                  <p className="lp-body ink2">{t(`s${i + 1}.d` as Key)}</p>
                  {facts[i] && <p className="lp-fact mt-2.5">{facts[i]}</p>}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** the phone's compact step bar (< 1024 px): six numbered dots on a line that fills, the current title beside */
function StepBar({ step, goTo }: { step: number; goTo: (i: number) => void }) {
  const t = useT()
  return (
    <nav className="lp-stepbar lg:hidden" aria-label={t('story.steps')}>
      <ol>
        <span className="lp-stepbar-line" aria-hidden><i /></span>
        {Array.from({ length: N }, (_, i) => (
          <li key={i} data-state={i < step ? 'done' : i === step ? 'now' : 'next'}>
            <button className="lp-stepbar-btn" aria-current={i === step ? 'step' : undefined} onClick={() => goTo(i)}
              aria-label={`${t('v.step', { n: i + 1 })}: ${t(`s${i + 1}.t` as Key)}`}>
              <span className="lp-rail-dot">{i < step ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

const W = 640, H = 480

/** D78: the photo is read with fetch(…, { cache: 'no-store' }) — the browser's HTTP cache does not keep it (Google
 *  answers "max-age=86400", which an <img> would honour), the service worker never sees another site, nothing goes to
 *  disk — and shown from an in-memory blob URL that is revoked when the story leaves the page. null until it has
 *  arrived, and for good when Google refuses (404 for a retired panorama, a refused key, no network): the drawing stays. */
function useLivePhoto(url: string | null) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!url) return
    const ac = new AbortController()
    let made: string | null = null
    fetch(url, { cache: 'no-store', mode: 'cors', credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin', signal: ac.signal })
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? r.blob() : null))
      .then((b) => { if (b && !ac.signal.aborted) { made = URL.createObjectURL(b); setSrc(made) } })
      .catch(() => undefined)
    return () => { ac.abort(); if (made) URL.revokeObjectURL(made); setSrc(null) }
  }, [url])
  return src
}

function Visual({ step, sc, st, date, near }: { step: number; sc?: Showcase; st?: StoryData; date: (d: string | null | undefined) => string; near: boolean }) {
  const t = useT()
  const names = useNames()
  const reduced = useReducedMotion()
  const s = st?.story ?? null
  const narrow = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 639px)').matches
  // D78: the real photo, live from Google (or nothing: the drawn frame stays, no error)
  const ph = useStoryPhoto(near && !!s)
  const blob = useLivePhoto(ph.data?.url ?? null)
  const [shown, setShown] = useState<string | null>(null)
  const photoOk = !!blob && shown === blob
  const photoBad = !blob
  // the work order lands on its zone a moment after step 5 starts
  const [flown, setFlown] = useState(false)
  useEffect(() => {
    if (step < 4) { setFlown(false); return }
    if (reduced) { setFlown(true); return }
    const tm = setTimeout(() => setFlown(true), 380)
    return () => clearTimeout(tm)
  }, [step, reduced])

  const map = useMemo(() => {
    if (!s || !sc?.drawing) return null
    const dLa = 0.00095, dLo = dLa * 1.333 / Math.cos((s.lat * Math.PI) / 180)       // the frame's 4:3 at this latitude
    const box = [[s.lon - dLo, s.lat - dLa], [s.lon + dLo, s.lat + dLa]]
    const P = projector(box, W)
    const inside = (p: number[]) => Math.abs(p[0] - s.lon) < dLo * 1.3 && Math.abs(p[1] - s.lat) < dLa * 1.3
    return {
      streets: sc.drawing.streets.filter((l) => l.some(inside)).map((l) => P.path(l)).join(''),
      buildings: sc.drawing.buildings.filter((b) => b.p.some(inside)).map((b) => P.path(b.p, true)).join(''),
      me: s.footprint.length > 2 ? P.path(s.footprint, true) : '',
      pin: P.xy([s.lon, s.lat]),
    }
  }, [s, sc])

  const full = step <= 1                              // the photo fills the frame (steps 1–2), then shrinks to a corner
  const boxes = s?.boxes ?? []
  const back = (from: number) => step > from           // an element from an earlier step steps back
  return (
    <div className="lp-visual relative aspect-square overflow-hidden rounded-[14px] sm:aspect-[4/3]" style={{ background: 'var(--ns-bg0)', boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}
      role="img" aria-label={`${t(`s${step + 1}.t` as Key)}. ${t(`s${step + 1}.d` as Key)}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <linearGradient id="lp-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--ns-bg2)" /><stop offset="0.55" stopColor="var(--ns-bg1)" /><stop offset="1" stopColor="var(--ns-bg0)" />
          </linearGradient>
          <clipPath id="lp-frame-clip"><rect width={W} height={H} rx="18" /></clipPath>
        </defs>

        {/* steps 3–6: our own map of the neighbourhood (OSM streets and outlines), the building, the pin */}
        <g className="lp-scene" data-on={!full && !!map}>
          <rect width={W} height={H} fill="var(--ns-bg0)" />
          {map && (
            <>
              <path d={map.streets} fill="none" stroke="var(--ns-line-strong)" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
              <path d={map.buildings} fill="var(--ns-bg2)" stroke="var(--ns-line-strong)" strokeWidth="1" />
              <path d={map.me} fill={step >= 3 ? 'var(--ns-no-record)' : 'var(--ns-sodium)'} fillOpacity={0.88} stroke="var(--ns-ink)" strokeWidth="1.5"
                style={{ transition: 'fill 500ms var(--ns-ease) .6s' }} />
              <circle cx={map.pin[0]} cy={map.pin[1]} r="14" fill="none" stroke="var(--ns-sodium)" strokeWidth="2" className="lp-ripple" data-on={step === 2} />
              <g className="lp-pin" data-on={step >= 2} data-back={back(3)}>
                <path d={`M${map.pin[0]} ${map.pin[1]} c-11 -14 -16 -21 -16 -29 a16 16 0 1 1 32 0 c0 8 -5 15 -16 29z`} fill="var(--ns-sodium)" stroke="var(--ns-bg0)" strokeWidth="2" />
                <circle cx={map.pin[0]} cy={map.pin[1] - 30} r="6" fill="var(--ns-bg0)" />
              </g>
            </>
          )}
        </g>

        {/* steps 1–2: the street photo (live from Google) with its real detection boxes; then it shrinks to a corner */}
        <g className="lp-photo" data-thumb={!full} data-back={back(2)} data-narrow={narrow}>
          <g clipPath="url(#lp-frame-clip)">
            <rect width={W} height={H} fill="url(#lp-sky)" />
            <g transform="translate(0,-80)">
              {photoBad && (
                <>
                  <path d="M320 330 L-80 640 M320 330 L720 640 M320 330 L180 640 M320 330 L460 640" stroke="var(--ns-line-strong)" strokeWidth="1.2" fill="none" />
                  <line x1="0" x2={W} y1="330" y2="330" stroke="var(--ns-line)" />
                  {boxes.filter((b) => b.cls === 'building').map((b, i) => (
                    <rect key={`f${i}`} x={b.box[0]} y={b.box[1]} width={b.box[2] - b.box[0]} height={b.box[3] - b.box[1]}
                      fill="var(--ns-ink)" fillOpacity={b.target ? 0.07 : 0.045} />
                  ))}
                </>
              )}
              {blob && (
                <image href={blob} x="0" y="0" width="640" height="640" preserveAspectRatio="xMidYMid slice"
                  className="lp-photo-img" data-ok={photoOk} onLoad={() => setShown(blob)} />
              )}
              {photoOk && <rect y="80" width={W} height={H} fill="rgb(7 10 20 / .18)" className="lp-dim" data-on={step >= 1} />}
              {boxes.map((b, i) => {
                const on = step >= 1
                const c = b.target ? 'var(--ns-sodium)' : photoOk ? '#ffffff' : 'var(--ns-ink2)'
                const d = `${0.15 + i * 0.22}s`
                return (
                  <g key={i}>
                    <rect x={b.box[0] + 1.5} y={b.box[1] + 1.5} width={b.box[2] - b.box[0] - 3} height={b.box[3] - b.box[1] - 3} pathLength={1}
                      className="lp-box" data-on={on} fill="none" stroke={c} strokeWidth={b.target ? 4 : 2} style={{ '--delay': d } as React.CSSProperties} />
                    <g className="lp-boxlabel" data-on={on && full} style={{ '--delay': d } as React.CSSProperties}>
                      <rect x={b.box[0] + 1.5} y={Math.max(84, b.box[1] + 1.5)} width={b.target ? 150 : 96} height={28} rx="3" fill={c} />
                      <text x={b.box[0] + 10} y={Math.max(84, b.box[1] + 1.5) + 20} fontSize="17" fontWeight="650" fill="#070a14">
                        {b.target ? t('v.thisOne') : t('v.building')}
                      </text>
                    </g>
                  </g>
                )
              })}
              <rect y="80" width="8" height={H} fill="var(--ns-sodium)" className="lp-scan" data-on={step === 0 && !reduced} />
            </g>
            <rect width={W} height={H} rx="18" fill="none" stroke="var(--ns-line-strong)" strokeWidth={full ? 0 : 6} />
          </g>
        </g>
      </svg>

      {/* the photo's caption + Google attribution (HTML: crisp, ≥ 13 px), clear of the boxes */}
      <div className="lp-pop absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2" data-on={full}>
        <span className="lp-chip">{photoOk ? t('v.photoLive') : t('v.photo')}</span>
        {photoOk ? <span className="lp-attrib">{t('v.attrib')}</span> : <span className="lp-chip ink3 max-sm:hidden">{t('v.photoNote')}</span>}
      </div>
      {photoOk && <span className="lp-pop lp-attrib lp-attrib-thumb" data-on={!full}>© Google</span>}

      {/* step 4: the register check flips */}
      <div className="lp-pop lp-card3d absolute left-3 top-3 w-[min(270px,56%)]" data-on={step >= 3} data-back={back(3)}>
        <div className="lp-flip" data-on={step >= 3}>
          <div className="sheet px-3.5 py-3" style={{ borderRadius: 12 }}>
            <p className="lp-cardlabel">{t('v.register')}</p>
            <p className="mt-1 text-[17px] font-[600] ink2">{t('v.searching')}</p>
            <p className="invisible mt-0.5 text-[13px]" aria-hidden>{t('v.synthetic')}</p>
          </div>
          <div className="back sheet px-3.5 py-3" style={{ borderRadius: 12, boxShadow: 'inset 0 0 0 2px var(--ns-no-record)' }}>
            <p className="lp-cardlabel">{t('v.register')}</p>
            <p className="mt-1 flex items-center gap-2 text-[17px] font-[660]" style={{ color: 'var(--ns-no-record)' }}>
              <span className="dot" style={{ background: 'var(--ns-no-record)' }} />{t('v.notIn')}
            </p>
            <p className="ink3 mt-0.5 text-[13px]">{t('v.synthetic')}</p>
          </div>
        </div>
      </div>

      {/* step 5: the zone it goes to, and the work order flying to it */}
      <div className="lp-pop absolute bottom-3 left-3 max-w-[60%] sm:bottom-auto sm:left-auto sm:right-3 sm:top-3 sm:max-w-none" data-on={step >= 4} data-back={back(4)}>
        <span className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-[620]"
          style={{ background: 'var(--ns-sodium-soft)', color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ns-sodium) 50%, transparent)', backdropFilter: 'blur(6px)' }}>
          <MapPin className="size-4" aria-hidden />
          {[s?.order.zone && t('v.zone', { zone: names.zone(s.order.zone) }), s?.order.ward != null && t('v.ward', { n: s.order.ward })].filter(Boolean).join(' · ') || t('v.wo')}
        </span>
      </div>
      <div className="lp-fly absolute bottom-[58px] left-3 w-[58%] sm:bottom-auto sm:left-auto sm:right-3 sm:top-[56px] sm:w-[min(270px,46%)]"
        data-on={step >= 4} data-back={back(4)}
        style={{ transform: flown ? undefined : narrow ? 'translate(30%, -110px) scale(1.06)' : 'translate(-70%, 150px) scale(1.06)', pointerEvents: 'none' }}>
        <div className="sheet px-3.5 py-3" style={{ borderRadius: 12 }}>
          <p className="lp-cardlabel flex items-center gap-1.5"><ClipboardList className="size-4" aria-hidden />{t('v.wo')}</p>
          <p className="t-data mt-1 text-[15px]" style={{ color: 'var(--ns-ink)' }}>{s?.order.number ?? '—'}</p>
          <p className="text-[14px] leading-snug ink2">{t('v.woKind')}</p>
        </div>
      </div>

      {/* step 6: the field officer's phone says Verified */}
      <div className="lp-pop absolute bottom-3 right-3 w-[35%] max-w-[190px] sm:right-4" data-on={step >= 5}>
        <div className="rounded-[24px] p-[6px]" style={{ background: 'linear-gradient(160deg,#1d2440,#0d1224)', boxShadow: '0 0 0 1px rgba(160,175,220,.24), 0 20px 40px -20px rgb(0 0 0 / .8)' }}>
          <div className="flex aspect-[9/13] flex-col items-center justify-center gap-2 rounded-[19px] px-2 text-center" style={{ background: 'var(--ns-bg1)' }}>
            <svg viewBox="0 0 48 48" className="size-[42%]" aria-hidden data-on={step >= 5}>
              <circle cx="24" cy="24" r="21" fill="color-mix(in srgb, var(--ns-sodium) 18%, transparent)" stroke="var(--ns-sodium)" strokeWidth="2.5" />
              <path d="M14 25 l7 7 l13 -15" fill="none" stroke="var(--ns-sodium)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="lp-check" data-on={step >= 5} />
            </svg>
            <p className="text-[16px] font-[700] leading-tight [overflow-wrap:anywhere] max-sm:text-[15px] [:lang(ta)_&]:text-[14px]" style={{ color: 'var(--ns-ink)' }}>{t('v.verified')}</p>
            <p className="text-[13px] leading-snug ink2">{t('v.visit')}{s?.order.visited ? <><br />{date(s.order.visited)}</> : null}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
