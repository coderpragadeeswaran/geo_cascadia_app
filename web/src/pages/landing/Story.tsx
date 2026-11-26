/** D77 → D78 → D79: "How it works" as a pinned scroll story that follows ONE real building of the pilot
 *  (GET /public/showcase/story: since D79 a random APPROVED candidate of the story pool, data/landing/story_pool.json,
 *  never the same one twice in a row in this browser). The section is tall; inside it one screen stays pinned while the
 *  visitor scrolls (mouse wheel, touchpad, touch, keyboard — it is ordinary page scrolling):
 *   - left, a progress RAIL with all six step titles at once, joined by a line that fills smoothly with the scroll; the
 *     current step bright, larger and open (its text and its real fact), done steps ticked, the next ones dimmed but
 *     readable; a click / Enter on a step scrolls to it (↑ ↓ move between steps). On a phone (< 1024 px) the rail is a
 *     compact horizontal step bar above the visual and the current step's text sits under it.
 *   - right, the visual with "Step X of 6", a thin progress bar and "Skip story ↓" (D79) on top. Every step adds
 *     something new and the earlier elements step back: (1) the REAL Street View photo of the candidate's exact view,
 *     loaded live from Google (POST /public/showcase/story/photo — counted under the demo caps, never stored or cached;
 *     © Google on it), or our drawn frame when there is no photo (cap, Google refused, offline: no error text); (2) its
 *     2-3 real detection boxes — the building, a shop sign with its OCR text, a pole / streetlight — drawn in the SAME
 *     640×640 pixel frame the detector ran on (the photo and the boxes share one transform, so they line up exactly);
 *     (3) the photo shrinks to a corner and our own map of the street takes over, a pin drops on the building; (4) the
 *     building's real register result (not in it / differs / matches); (5) its real work order, else an "Example flow"
 *     labelled as such; (6) its real field visit, else "Example flow".
 *  D79: never a trap — "Skip story ↓" jumps to the next section, the pinned stretch is short, and a returning visitor
 *  (browser storage) sees the story folded into one row of the six steps with "Replay story".
 *  With reduced motion every change is instant (and the story is still complete at every step). */
import { ArrowDown, Check, ClipboardList, MapPin, RotateCcw } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLang } from '@/lib/i18n'
import { projector, type Showcase, type Story as StoryData, type StoryBox, type StoryItem, storyMemory, useLivePhoto,
  useReducedMotion, useStoryPhoto } from './data'
import { type Key, useNames, useT } from './strings'

const N = 6
const TOP = 64                                       // the landing page's sticky top bar

type T = ReturnType<typeof useT>

/** a box's label in the photo */
export function boxLabel(t: T, b: StoryBox) {
  if (b.role === 'building') return t('v.thisOne')
  if (b.role === 'sign') return b.text ? t('v.signText', { text: b.text }) : t('v.sign')
  return b.role === 'streetlight' ? t('v.light') : t('v.pole')
}

/** the step's words: steps 4-6 follow the candidate's own register result and whether its order / visit is real */
function desc(t: T, i: number, s: StoryItem | null) {
  if (s && i === 3 && s.register.status !== 'no_record') return t(`s4.d.${s.register.status === 'discrepancy' ? 'discrepancy' : 'matched'}` as Key)
  if (s && i === 4 && !s.order) return t('s5.d.ex')
  if (s && i === 5 && !s.order?.visited) return t('s6.d.ex')
  return t(`s${i + 1}.d` as Key)
}

function where(t: T, names: ReturnType<typeof useNames>, r: { zone: string | null; ward: number | null } | null | undefined) {
  return [r?.zone && t('v.zone', { zone: names.zone(r.zone) }), r?.ward != null && t('v.ward', { n: r.ward })].filter(Boolean).join(' · ')
}

export function Story({ sc, st }: { sc?: Showcase; st?: StoryData }) {
  const t = useT()
  // D79: a returning visitor (the story seen on an earlier visit) gets it folded; "Replay story" opens it
  const [folded, setFolded] = useState(() => storyMemory.seen())
  const [replayed, setReplayed] = useState(false)
  const s = st?.story ?? null
  return (
    <section id="how" className="relative" style={{ borderTop: '1px solid var(--ns-line)', background: 'var(--ns-bg1)' }} aria-labelledby="lp-story"
      data-candidate={s?.id} data-folded={folded}>
      <div className={`lp-wrap ${folded ? 'pb-14 pt-16 md:pb-20 md:pt-24' : 'pb-4 pt-16 md:pt-24'}`}>
        <p className="lp-eyebrow">{t('story.eyebrow')}</p>
        <h2 id="lp-story" className="lp-h2 mt-3 max-w-[760px]">{t('story.title')}</h2>
        {folded ? (
          <Recap onReplay={() => { setFolded(false); setReplayed(true) }} />
        ) : (
          <p className="lp-lead mt-4 max-w-[640px]">{s ? t('story.intro', { id: s.building, street: s.street }) : t('story.introNoData')}</p>
        )}
      </div>
      {!folded && <Pinned sc={sc} st={st} replayed={replayed} />}
    </section>
  )
}

/** D79: the folded story — one row of the six steps and "Replay story" */
function Recap({ onReplay }: { onReplay: () => void }) {
  const t = useT()
  return (
    <div className="lp-recap mt-6">
      <p className="lp-body ink2 mb-3">{t('story.seenNote')}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <ol className="lp-recap-steps" aria-label={t('story.steps')}>
          {Array.from({ length: N }, (_, i) => (
            <li key={i}>
              <span className="lp-rail-dot" aria-hidden>{i + 1}</span>
              <span className="max-sm:hidden">{t(`s${i + 1}.t` as Key)}</span>
              <span className="sm:hidden">{t(`s${i + 1}.s` as Key)}</span>
            </li>
          ))}
        </ol>
        <button type="button" className="lp-skip" onClick={onReplay}>
          <RotateCcw className="size-4" aria-hidden />{t('story.replay')}
        </button>
      </div>
    </div>
  )
}

function Pinned({ sc, st, replayed }: { sc?: Showcase; st?: StoryData; replayed: boolean }) {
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
      if (p >= 0.98) storyMemory.setSeen()                // D79: seen to the end (or scrolled past): folded next visit
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(measure) }
    measure()
    const target: HTMLElement | Window = root ?? window
    target.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { target.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [])

  const scroller = () => {
    const el = track.current
    const root = el?.closest('[data-landing]') as HTMLElement | null
    return { el, root, vh: root?.clientHeight ?? innerHeight, behavior: (reduced ? 'auto' : 'smooth') as ScrollBehavior }
  }
  /** scroll so that step i sits in the middle of its stretch of the track */
  const goTo = (i: number) => {
    const { el, root, vh, behavior } = scroller()
    if (!el) return
    const total = Math.max(1, el.offsetHeight - (vh - TOP))
    const y = (root?.scrollTop ?? scrollY) + el.getBoundingClientRect().top - TOP + ((i + 0.5) / N) * total
    if (root) root.scrollTo({ top: y, behavior })
    else window.scrollTo({ top: y, behavior })
  }
  /** D79: "Skip story ↓" — straight to the next section (focus moves there too) */
  const skip = () => {
    const { el, root, behavior } = scroller()
    const next = el?.closest('section')?.nextElementSibling as HTMLElement | null
    storyMemory.setSeen()
    if (!next) return
    const y = (root?.scrollTop ?? scrollY) + next.getBoundingClientRect().top - TOP
    if (root) root.scrollTo({ top: y, behavior })
    else window.scrollTo({ top: y, behavior })
    if (!next.hasAttribute('tabindex')) next.setAttribute('tabindex', '-1')
    next.focus({ preventScroll: true })
  }
  // D79: "Replay story" opens the story at its first step
  useLayoutEffect(() => {
    if (!replayed) return
    const { el, root } = scroller()
    if (!el) return
    const y = (root?.scrollTop ?? scrollY) + el.getBoundingClientRect().top - TOP
    if (root) root.scrollTo({ top: y, behavior: 'auto' })
    else window.scrollTo({ top: y, behavior: 'auto' })
  }, [replayed]) // eslint-disable-line react-hooks/exhaustive-deps

  const s = st?.story ?? null
  const date = (d: string | null | undefined) => d
    ? new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d))
    : ''
  const facts: (string | null)[] = s ? [
    s.street,
    t('v.found', { list: s.boxes.map((b) => `${boxLabel(t, b)} ${Math.round(b.conf * 100)}%`).join(' · ') }),
    `${s.lat.toFixed(5)}° N, ${s.lon.toFixed(5)}° E`,
    [regLabel(t, s), ...s.register.differs.map((d) => t(`v.diff.${d}` as Key)), t('v.synthetic')].filter(Boolean).join(' · '),
    s.order
      ? [s.order.number, where(t, names, s.order), names.dept(s.order.department)].filter(Boolean).join(' · ')
      : [t('v.example'), where(t, names, s.route) && t('v.wouldGo', { where: where(t, names, s.route) })].filter(Boolean).join(' · '),
    s.order?.visited
      ? [resultLabel(t, s.order.result), date(s.order.visited)].filter(Boolean).join(' · ')
      : t('v.exampleNote'),
  ] : Array(N).fill(null)

  return (
    <>
      <div ref={track} className="lp-track" style={{ '--n': N } as React.CSSProperties}>
        <div className="lp-pinned">
          <div className="lp-wrap lp-pin-grid">
            <Rail step={step} facts={facts} goTo={goTo} s={s} />
            <div className="min-w-0">
              <StepBar step={step} goTo={goTo} />
              <div className="lp-vhead">
                <span className="lp-badge">{t('v.step', { n: step + 1 })}</span>
                <span className="lp-vbar" aria-hidden><i /></span>
                <button type="button" className="lp-skip" onClick={skip} aria-label={t('story.skipLabel')}>
                  {t('story.skip')}<ArrowDown className="size-4" aria-hidden />
                </button>
              </div>
              <Visual step={step} sc={sc} st={st} date={date} near={near} />
              {/* phone: the current step's words under the visual */}
              <div key={step} className="lp-steptext gc-rise mt-3 lg:hidden">
                <h3 className="text-[21px] font-[640] leading-tight" style={{ fontStretch: '86%' }}>{t(`s${step + 1}.t` as Key)}</h3>
                <p className="lp-body ink2 mt-1.5">{desc(t, step, s)}</p>
                {facts[step] && <p className="lp-fact mt-2">{facts[step]}</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">{t('v.step', { n: step + 1 })}: {t(`s${step + 1}.t` as Key)}. {desc(t, step, s)}</p>
    </>
  )
}

function regLabel(t: T, s: StoryItem) {
  return s.register.status === 'no_record' ? t('v.notIn') : s.register.status === 'discrepancy' ? t('v.differs') : t('v.matches')
}
function resultLabel(t: T, r: string | null) {
  return r === 'confirmed' ? t('v.verified') : r === 'not_found' ? t('v.result.not_found') : r === 'unsure' ? t('v.result.unsure') : t('v.notVisited')
}

/** the progress rail (≥ 1024 px): all six titles, the line filling with the scroll, the current step open */
function Rail({ step, facts, goTo, s }: { step: number; facts: (string | null)[]; goTo: (i: number) => void; s: StoryItem | null }) {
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
                  <p className="lp-body ink2">{desc(t, i, s)}</p>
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

/** D79: the window of the 640×640 photo the frame shows — x0 / y0 / width / height in the photo's own pixels — and the
 *  shift that puts it in the frame. Wide frame (4:3): the 640×480 band at crop.wide; phone (square): the SVG's 640×480
 *  viewBox is cut to its middle 480×480 (x 80…560), so the photo's 480×480 square at crop.square is shifted there. */
export function photoWindow(s: StoryItem | null, narrow: boolean) {
  if (narrow) {
    const [x0, y0] = s?.crop.square ?? [80, 80]
    return { x0, y0, w: 480, h: 480, dx: 80 - x0, dy: -y0, clip: { x: 80, w: 480 } }
  }
  const [x0, y0] = s?.crop.wide ?? [0, 80]
  return { x0, y0, w: 640, h: 480, dx: -x0, dy: -y0, clip: { x: 0, w: 640 } }
}

/** a box's label, measured after it renders, kept inside the photo window: above the box, else inside its top (the
 *  building); below the box, else above (sign, pole) */
export function BoxLabel({ b, text, fill, win, on, delay }: {
  b: StoryBox; text: string; fill: string; win: { x0: number; y0: number; w: number; h: number }; on: boolean; delay: string
}) {
  const ref = useRef<SVGTextElement>(null)
  const [w, setW] = useState(text.length * 9.6 + 18)
  useLayoutEffect(() => {
    const n = ref.current?.getComputedTextLength?.()
    if (n) setW(n + 18)
  }, [text])
  const LH = 28
  const [x1, y1, , y2] = b.box
  const above = y1 - LH - 2, below = y2 + 2
  const top = win.y0 + 2, bottom = win.y0 + win.h - LH - 2
  const y = b.role === 'building'
    ? (above >= top ? above : Math.min(Math.max(y1 + 2, top), bottom))
    : (below <= bottom ? below : above >= top ? above : Math.min(Math.max(y1 + 2, top), bottom))
  const x = Math.min(Math.max(x1, win.x0 + 2), win.x0 + win.w - w - 2)
  return (
    <g className="lp-boxlabel" data-on={on} style={{ '--delay': delay } as React.CSSProperties}>
      <rect x={x} y={y} width={w} height={LH} rx="3" fill={fill} />
      <text ref={ref} x={x + 9} y={y + 20} fontSize="17" fontWeight="650" fill="#070a14">{text}</text>
    </g>
  )
}

function Visual({ step, sc, st, date, near }: { step: number; sc?: Showcase; st?: StoryData; date: (d: string | null | undefined) => string; near: boolean }) {
  const t = useT()
  const names = useNames()
  const reduced = useReducedMotion()
  const s = st?.story ?? null
  const narrow = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 639px)').matches
  // D78 → D79: the candidate's real photo, live from Google (or nothing: the drawn frame stays, no error)
  const ph = useStoryPhoto(near && s ? s.id : null)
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
  const win = photoWindow(s, narrow)
  const reg = s?.register.status ?? 'no_record'
  const regColor = reg === 'no_record' ? 'var(--ns-no-record)' : reg === 'discrepancy' ? 'var(--ns-discrepancy)' : 'var(--ns-matched)'
  const realOrder = !!s?.order
  const realVisit = !!s?.order?.visited
  const route = where(t, names, s?.order ?? s?.route)
  return (
    <div className="lp-visual relative aspect-square overflow-hidden rounded-[14px] sm:aspect-[4/3]" style={{ background: 'var(--ns-bg0)', boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}
      role="img" aria-label={`${t(`s${step + 1}.t` as Key)}. ${desc(t, step, s)}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <linearGradient id="lp-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--ns-bg2)" /><stop offset="0.55" stopColor="var(--ns-bg1)" /><stop offset="1" stopColor="var(--ns-bg0)" />
          </linearGradient>
          <clipPath id="lp-frame-clip"><rect x={win.clip.x} width={win.clip.w} height={H} rx="18" /></clipPath>
        </defs>

        {/* steps 3–6: our own map of the neighbourhood (OSM streets and outlines), the building, the pin */}
        <g className="lp-scene" data-on={!full && !!map}>
          <rect width={W} height={H} fill="var(--ns-bg0)" />
          {map && (
            <>
              <path d={map.streets} fill="none" stroke="var(--ns-line-strong)" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
              <path d={map.buildings} fill="var(--ns-bg2)" stroke="var(--ns-line-strong)" strokeWidth="1" />
              <path d={map.me} fill={step >= 3 ? regColor : 'var(--ns-sodium)'} fillOpacity={0.88} stroke="var(--ns-ink)" strokeWidth="1.5"
                style={{ transition: 'fill 500ms var(--ns-ease) .6s' }} />
              <circle cx={map.pin[0]} cy={map.pin[1]} r="14" fill="none" stroke="var(--ns-sodium)" strokeWidth="2" className="lp-ripple" data-on={step === 2} />
              <g className="lp-pin" data-on={step >= 2} data-back={back(3)}>
                <path d={`M${map.pin[0]} ${map.pin[1]} c-11 -14 -16 -21 -16 -29 a16 16 0 1 1 32 0 c0 8 -5 15 -16 29z`} fill="var(--ns-sodium)" stroke="var(--ns-bg0)" strokeWidth="2" />
                <circle cx={map.pin[0]} cy={map.pin[1] - 30} r="6" fill="var(--ns-bg0)" />
              </g>
            </>
          )}
        </g>

        {/* steps 1–2: the street photo (live from Google) with its real detection boxes, both in the photo's own
            640×640 pixels under ONE transform (so they line up exactly); then it shrinks to a corner */}
        <g className="lp-photo" data-thumb={!full} data-back={back(2)} data-narrow={narrow}>
          <g clipPath="url(#lp-frame-clip)">
            <rect x={win.clip.x} width={win.clip.w} height={H} fill="url(#lp-sky)" />
            <g transform={`translate(${win.dx},${win.dy})`} data-photo-frame={`${win.x0},${win.y0},${win.w},${win.h}`}>
              {photoBad && (
                <>
                  <path d="M320 330 L-80 640 M320 330 L720 640 M320 330 L180 640 M320 330 L460 640" stroke="var(--ns-line-strong)" strokeWidth="1.2" fill="none" />
                  <line x1="0" x2={640} y1="330" y2="330" stroke="var(--ns-line)" />
                  {boxes.filter((b) => b.role === 'building').map((b, i) => (
                    <rect key={`f${i}`} x={b.box[0]} y={b.box[1]} width={b.box[2] - b.box[0]} height={b.box[3] - b.box[1]}
                      fill="var(--ns-ink)" fillOpacity={0.07} />
                  ))}
                </>
              )}
              {blob && (
                <image href={blob} x="0" y="0" width="640" height="640" preserveAspectRatio="none"
                  className="lp-photo-img" data-ok={photoOk} onLoad={() => setShown(blob)} />
              )}
              {photoOk && <rect x={win.x0} y={win.y0} width={win.w} height={win.h} fill="rgb(7 10 20 / .18)" className="lp-dim" data-on={step >= 1} />}
              {boxes.map((b, i) => {
                const on = step >= 1
                const c = b.target ? 'var(--ns-sodium)' : photoOk ? '#ffffff' : 'var(--ns-ink2)'
                const d = `${0.15 + i * 0.22}s`
                return (
                  <g key={i} data-box={b.role}>
                    <rect x={b.box[0] + 1.5} y={b.box[1] + 1.5} width={b.box[2] - b.box[0] - 3} height={b.box[3] - b.box[1] - 3} pathLength={1}
                      className="lp-box" data-on={on} fill="none" stroke={c} strokeWidth={b.target ? 4 : 3} style={{ '--delay': d } as React.CSSProperties} />
                  </g>
                )
              })}
              {boxes.map((b, i) => (
                <BoxLabel key={`l${i}`} b={b} text={boxLabel(t, b)} fill={b.target ? 'var(--ns-sodium)' : photoOk ? '#ffffff' : 'var(--ns-ink2)'}
                  win={win} on={step >= 1 && full} delay={`${0.15 + i * 0.22}s`} />
              ))}
              <rect x={win.x0} y={win.y0} width="8" height={win.h} fill="var(--ns-sodium)" className="lp-scan" data-on={step === 0 && !reduced} />
            </g>
            <rect x={win.clip.x} width={win.clip.w} height={H} rx="18" fill="none" stroke="var(--ns-line-strong)" strokeWidth={full ? 0 : 6} />
          </g>
        </g>
      </svg>

      {/* the photo's caption + Google attribution (HTML: crisp, ≥ 13 px), clear of the boxes */}
      <div className="lp-pop absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2" data-on={full}>
        <span className="lp-chip">{photoOk ? t('v.photoLive') : t('v.photo')}</span>
        {photoOk ? <span className="lp-attrib">{t('v.attrib')}</span> : <span className="lp-chip ink3 max-sm:hidden">{t('v.photoNote')}</span>}
      </div>
      {photoOk && <span className="lp-pop lp-attrib lp-attrib-thumb" data-on={!full}>© Google</span>}

      {/* step 4: the register check flips to the building's real result */}
      <div className="lp-pop lp-card3d absolute left-3 top-3 w-[min(270px,56%)]" data-on={step >= 3} data-back={back(3)}>
        <div className="lp-flip" data-on={step >= 3}>
          <div className="sheet px-3.5 py-3" style={{ borderRadius: 12 }}>
            <p className="lp-cardlabel">{t('v.register')}</p>
            <p className="mt-1 text-[17px] font-[600] ink2">{t('v.searching')}</p>
            <p className="invisible mt-0.5 text-[13px]" aria-hidden>{t('v.synthetic')}</p>
          </div>
          <div className="back sheet px-3.5 py-3" style={{ borderRadius: 12, boxShadow: `inset 0 0 0 2px ${regColor}` }}>
            <p className="lp-cardlabel">{t('v.register')}</p>
            <p className="mt-1 flex items-center gap-2 text-[17px] font-[660]" style={{ color: regColor }}>
              <span className="dot" style={{ background: regColor }} />{s ? regLabel(t, s) : t('v.notIn')}
            </p>
            {s?.register.differs.length ? <p className="ink2 mt-0.5 text-[14px] leading-snug">{s.register.differs.map((d) => t(`v.diff.${d}` as Key)).join(' · ')}</p> : null}
            <p className="ink3 mt-0.5 text-[13px]">{t('v.synthetic')}</p>
          </div>
        </div>
      </div>

      {/* steps 5–6 without a real order / visit: labelled "Example flow" on the picture itself (≥ 640 px, between the
          register card and the zone; on a phone the work-order card, the phone and the step text say it) */}
      <div className="lp-pop absolute left-1/2 top-4 -translate-x-1/2 max-sm:hidden" data-on={(step === 4 && !realOrder) || (step === 5 && !realVisit)}>
        <span className="lp-example">{t('v.example')}</span>
      </div>

      {/* step 5: the zone it goes to, and the work order flying to it */}
      <div className="lp-pop absolute bottom-3 left-3 max-w-[60%] sm:bottom-auto sm:left-auto sm:right-3 sm:top-3 sm:max-w-none" data-on={step >= 4} data-back={back(4)}>
        <span className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-[620]"
          style={{ background: 'var(--ns-sodium-soft)', color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ns-sodium) 50%, transparent)', backdropFilter: 'blur(6px)' }}>
          <MapPin className="size-4" aria-hidden />
          {route || t('v.wo')}
        </span>
      </div>
      <div className="lp-fly absolute bottom-[58px] left-3 w-[58%] sm:bottom-auto sm:left-auto sm:right-3 sm:top-[56px] sm:w-[min(270px,46%)]"
        data-on={step >= 4} data-back={back(4)}
        style={{ transform: flown ? undefined : narrow ? 'translate(30%, -110px) scale(1.06)' : 'translate(-70%, 150px) scale(1.06)', pointerEvents: 'none' }}>
        <div className="sheet px-3.5 py-3" style={{ borderRadius: 12, ...(realOrder ? {} : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)', borderStyle: 'dashed' }) }}>
          <p className="lp-cardlabel flex items-center gap-1.5"><ClipboardList className="size-4" aria-hidden />{realOrder ? t('v.wo') : t('v.woExample')}</p>
          {realOrder ? (
            <>
              <p className="t-data mt-1 text-[15px]" style={{ color: 'var(--ns-ink)' }}>{s!.order!.number}</p>
              <p className="text-[14px] leading-snug ink2">{t(`kind.${s!.order!.kind}` as Key)}</p>
            </>
          ) : (
            <>
              <p className="mt-1 text-[15px] ink2">{t('v.woNone')}</p>
              {route && <p className="text-[14px] leading-snug ink3">{t('v.wouldGo', { where: route })}</p>}
            </>
          )}
        </div>
      </div>

      {/* step 6: the field officer's phone — the real result, or the example */}
      <div className="lp-pop absolute bottom-3 right-3 w-[35%] max-w-[190px] sm:right-4" data-on={step >= 5}>
        <div className="rounded-[24px] p-[6px]" style={{ background: 'linear-gradient(160deg,#1d2440,#0d1224)', boxShadow: '0 0 0 1px rgba(160,175,220,.24), 0 20px 40px -20px rgb(0 0 0 / .8)' }}>
          <div className="flex aspect-[9/13] flex-col items-center justify-center gap-2 rounded-[19px] px-2 text-center" style={{ background: 'var(--ns-bg1)' }}>
            {!realVisit && <span className="lp-example lp-example-sm">{t('v.example')}</span>}
            <svg viewBox="0 0 48 48" className="size-[42%]" aria-hidden data-on={step >= 5}>
              <circle cx="24" cy="24" r="21" fill="color-mix(in srgb, var(--ns-sodium) 18%, transparent)" stroke="var(--ns-sodium)" strokeWidth="2.5"
                strokeDasharray={realVisit ? undefined : '5 4'} />
              <path d="M14 25 l7 7 l13 -15" fill="none" stroke="var(--ns-sodium)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="lp-check" data-on={step >= 5} />
            </svg>
            <p className="text-[16px] font-[700] leading-tight [overflow-wrap:anywhere] max-sm:text-[15px] [:lang(ta)_&]:text-[14px] max-sm:[:lang(ta)_&]:text-[13px]" style={{ color: 'var(--ns-ink)' }}>
              {realVisit ? resultLabel(t, s!.order!.result) : t('v.verified')}
            </p>
            <p className="text-[13px] leading-snug ink2">{realVisit ? <>{t('v.visit')}<br />{date(s!.order!.visited)}</> : t('v.visitEx')}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
