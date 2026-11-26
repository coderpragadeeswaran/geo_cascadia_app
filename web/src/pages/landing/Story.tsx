/** D77: "How it works" as a scroll story that follows ONE real building of the pilot (GET /public/showcase/story): its
 *  detection boxes on the street photo (the real boxes; the photo itself is never stored or shown here — Google terms),
 *  a pin on our own building map, the register check flipping to "Not in register", its real work order flying to its
 *  zone and the field visit's "Verified". Sticky drawing on one side, short steps on the other; the step in the middle
 *  of the screen drives the drawing. With reduced motion every change is instant. */
import { Check, ClipboardList, MapPin } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang } from '@/lib/i18n'
import { projector, type Showcase, type Story as StoryData, useReducedMotion } from './data'
import { type Key, useT } from './strings'

const N = 6

export function Story({ sc, st }: { sc?: Showcase; st?: StoryData }) {
  const t = useT()
  const [step, setStep] = useState(0)
  const refs = useRef<(HTMLLIElement | null)[]>([])
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.i))
    }, { rootMargin: '-58% 0px -41% 0px' })
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])
  const s = st?.story ?? null
  const lang = useLang((x) => x.lang)
  const date = (d: string | null | undefined) => d
    ? new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d))
    : ''
  const nBoxes = s?.boxes.filter((b) => b.cls === 'building').length ?? 0
  const facts: (string | null)[] = s ? [
    s.street,
    nBoxes ? `${nBoxes} × ${t('v.building')}` : null,
    `${s.lat.toFixed(5)}° N, ${s.lon.toFixed(5)}° E`,
    null,
    [s.order.number, s.order.zone && t('v.zone', { zone: s.order.zone }), s.order.ward != null && t('v.ward', { n: s.order.ward }), s.order.department].filter(Boolean).join(' · '),
    [t('v.verified'), date(s.order.visited)].filter(Boolean).join(' · '),
  ] : Array(N).fill(null)

  return (
    <section className="relative py-16 md:py-24" style={{ borderTop: '1px solid var(--ns-line)', background: 'var(--ns-bg1)' }} aria-labelledby="lp-story">
      <div className="lp-wrap">
        <p className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{t('story.eyebrow')}</p>
        <h2 id="lp-story" className="lp-h2 mt-3 max-w-[760px]">{t('story.title')}</h2>
        <p className="t-body ink2 mt-3 max-w-[640px]">{s ? t('story.intro', { id: s.building }) : t('story.introNoData')}</p>
        <div className="mt-6 grid gap-x-14 lg:mt-0 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
          {/* the drawing: sticky (on a phone at the top, the steps scroll under it) */}
          <div className="sticky top-16 z-10 -mx-[var(--lp-pad)] px-[var(--lp-pad)] pb-3 pt-3 lg:order-2 lg:top-[84px] lg:mx-0 lg:self-start lg:px-0 lg:pt-10"
            style={{ background: 'var(--ns-bg1)' }}>
            <Visual step={step} sc={sc} st={st} date={date} />
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="lp-dots" aria-hidden>{Array.from({ length: N }, (_, i) => <i key={i} data-on={i === step} />)}</span>
              <span className="t-data ink3" aria-live="polite">{t('v.step', { n: step + 1 })}</span>
            </div>
          </div>
          <ol className="lg:order-1">
            {Array.from({ length: N }, (_, i) => (
              <li key={i} ref={(el) => { refs.current[i] = el }} data-i={i} data-on={i === step} className="lp-story-step">
                <div className="max-w-[440px] py-6">
                  <span className="t-data" style={{ color: 'var(--ns-sodium)' }}>{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="mt-2 text-[24px] font-[620] leading-tight" style={{ fontStretch: '85%' }}>{t(`s${i + 1}.t` as Key)}</h3>
                  <p className="t-body ink2 mt-2">{t(`s${i + 1}.d` as Key)}</p>
                  {facts[i] && <p className="t-data ink3 mt-3">{facts[i]}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

const W = 640, H = 480

function Visual({ step, sc, st, date }: { step: number; sc?: Showcase; st?: StoryData; date: (d: string | null | undefined) => string }) {
  const t = useT()
  const reduced = useReducedMotion()
  const s = st?.story ?? null
  const narrow = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 639px)').matches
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

  const photo = step <= 1
  const boxes = s?.boxes ?? []
  return (
    <div className="relative aspect-square overflow-hidden rounded-[14px] sm:aspect-[4/3]" style={{ background: 'var(--ns-bg0)', boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}
      role="img" aria-label={`${t(`s${step + 1}.t` as Key)}. ${t(`s${step + 1}.d` as Key)}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
        {/* scene 1–2: the street photo's frame with its real detection boxes (640 × 640 photo, the middle 480 rows shown) */}
        <g className="lp-scene" data-on={photo}>
          <defs>
            <linearGradient id="lp-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--ns-bg2)" /><stop offset="0.55" stopColor="var(--ns-bg1)" /><stop offset="1" stopColor="var(--ns-bg0)" />
            </linearGradient>
          </defs>
          <rect width={W} height={H} fill="url(#lp-sky)" />
          <g transform="translate(0,-80)">
            {/* the road in perspective (a drawing, not the photo) */}
            <path d={`M320 ${330} L-80 640 M320 330 L720 640 M320 330 L180 640 M320 330 L460 640`} stroke="var(--ns-line-strong)" strokeWidth="1.2" fill="none" />
            <line x1="0" x2={W} y1="330" y2="330" stroke="var(--ns-line)" />
            {boxes.filter((b) => b.cls === 'building').map((b, i) => (
              <rect key={`f${i}`} x={b.box[0]} y={b.box[1]} width={b.box[2] - b.box[0]} height={b.box[3] - b.box[1]}
                fill="var(--ns-ink)" fillOpacity={b.target ? 0.07 : 0.045} />
            ))}
            {boxes.map((b, i) => {
              const on = step >= 1
              const c = b.target ? 'var(--ns-sodium)' : 'var(--ns-ink2)'
              const d = `${0.15 + i * 0.25}s`
              return (
                <g key={i}>
                  <rect x={b.box[0] + 1.5} y={b.box[1] + 1.5} width={b.box[2] - b.box[0] - 3} height={b.box[3] - b.box[1] - 3} pathLength={1}
                    className="lp-box" data-on={on} fill="none" stroke={c} strokeWidth={b.target ? 3.2 : 1.6} style={{ '--delay': d } as React.CSSProperties} />
                  <g className="lp-boxlabel" data-on={on} style={{ '--delay': d } as React.CSSProperties}>
                    <rect x={b.box[0] + 1.5} y={Math.max(82, b.box[1] + 1.5)} width={b.target ? 132 : 84} height={24} fill={c} />
                    <text x={b.box[0] + 9} y={Math.max(82, b.box[1] + 1.5) + 17} fontSize="14" fontWeight="600" fill="var(--ns-bg0)">
                      {b.target ? t('v.thisOne') : t('v.building')}
                    </text>
                  </g>
                </g>
              )
            })}
          </g>
        </g>

        {/* scene 3–6: our own map of the neighbourhood (OSM streets and outlines), the building, the pin */}
        <g className="lp-scene" data-on={!photo && !!map}>
          <rect width={W} height={H} fill="var(--ns-bg0)" />
          {map && (
            <>
              <path d={map.streets} fill="none" stroke="var(--ns-line-strong)" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
              <path d={map.buildings} fill="var(--ns-bg2)" stroke="var(--ns-line-strong)" strokeWidth="1" />
              <path d={map.me} fill={step >= 3 ? 'var(--ns-no-record)' : 'var(--ns-sodium)'} fillOpacity={0.85} stroke="var(--ns-ink)" strokeWidth="1.5"
                style={{ transition: 'fill 500ms var(--ns-ease) .9s' }} />
              <circle cx={map.pin[0]} cy={map.pin[1]} r="14" fill="none" stroke="var(--ns-sodium)" strokeWidth="2" className="lp-ripple" data-on={step === 2} />
              <g className="lp-pin" data-on={step >= 2}>
                <path d={`M${map.pin[0]} ${map.pin[1]} c-11 -14 -16 -21 -16 -29 a16 16 0 1 1 32 0 c0 8 -5 15 -16 29z`} fill="var(--ns-sodium)" stroke="var(--ns-bg0)" strokeWidth="2" />
                <circle cx={map.pin[0]} cy={map.pin[1] - 30} r="6" fill="var(--ns-bg0)" />
              </g>
            </>
          )}
        </g>
      </svg>

      {/* the photo's label and note (HTML: crisp at every size), at the foot of the frame, clear of the boxes */}
      <div className="lp-pop absolute bottom-2.5 left-3 right-3 flex flex-col items-start gap-1.5" data-on={photo}>
        <span className="t-micro rounded-[6px] px-2 py-1" style={{ background: 'var(--ns-bg2)', color: 'var(--ns-ink2)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>{t('v.photo')}</span>
        <p className="t-small ink3">{t('v.photoNote')}</p>
      </div>

      {/* step 4: the register check flips */}
      <div className="lp-pop lp-card3d absolute left-3 top-3 w-[min(250px,58%)]" data-on={step >= 3}>
        <div className="lp-flip" data-on={step >= 3}>
          <div className="sheet px-3 py-2.5" style={{ borderRadius: 10 }}>
            <p className="t-micro">{t('v.register')}</p>
            <p className="mt-1 text-[16px] font-[600] ink2">{t('v.searching')}</p>
            <p className="invisible mt-0.5 text-[12.5px]" aria-hidden>{t('v.synthetic')}</p>
          </div>
          <div className="back sheet px-3 py-2.5" style={{ borderRadius: 10, boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' }}>
            <p className="t-micro">{t('v.register')}</p>
            <p className="mt-1 flex items-center gap-2 text-[16px] font-[640]" style={{ color: 'var(--ns-no-record)' }}>
              <span className="dot" style={{ background: 'var(--ns-no-record)' }} />{t('v.notIn')}
            </p>
            <p className="ink3 mt-0.5 text-[12.5px]">{t('v.synthetic')}</p>
          </div>
        </div>
      </div>

      {/* step 5: the zone it goes to, and the work order flying to it */}
      <div className="lp-pop absolute bottom-3 left-3 sm:bottom-auto sm:left-auto sm:right-3 sm:top-3" data-on={step >= 4}>
        <span className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-[600]"
          style={{ background: 'var(--ns-sodium-soft)', color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ns-sodium) 50%, transparent)' }}>
          <MapPin className="size-4" aria-hidden />
          {[s?.order.zone && t('v.zone', { zone: s.order.zone }), s?.order.ward != null && t('v.ward', { n: s.order.ward })].filter(Boolean).join(' · ') || t('v.wo')}
        </span>
      </div>
      <div className="lp-fly absolute bottom-[54px] left-3 w-[54%] sm:bottom-auto sm:left-auto sm:right-3 sm:top-[52px] sm:w-[min(250px,62%)]"
        style={{ opacity: step >= 4 ? 1 : 0, transform: flown ? 'none' : narrow ? 'translate(40%, -90px) scale(1.06)' : 'translate(-60%, 160px) scale(1.06)', pointerEvents: 'none' }}>
        <div className="sheet px-3 py-2.5" style={{ borderRadius: 10 }}>
          <p className="t-micro flex items-center gap-1.5"><ClipboardList className="size-3.5" aria-hidden />{t('v.wo')}</p>
          <p className="t-data mt-1" style={{ color: 'var(--ns-ink)' }}>{s?.order.number ?? '—'}</p>
          <p className="t-small ink2">{t('v.woKind')}</p>
        </div>
      </div>

      {/* step 6: the field officer's phone says Verified */}
      <div className="lp-pop absolute bottom-3 right-3 w-[32%] max-w-[170px] sm:right-4" data-on={step >= 5}>
        <div className="rounded-[22px] p-[6px]" style={{ background: 'linear-gradient(160deg,#1d2440,#0d1224)', boxShadow: '0 0 0 1px rgba(160,175,220,.24), 0 20px 40px -20px rgb(0 0 0 / .8)' }}>
          <div className="flex aspect-[9/14] flex-col items-center justify-center gap-2 rounded-[17px] px-2 text-center" style={{ background: 'var(--ns-bg1)' }}>
            <svg viewBox="0 0 48 48" className="size-[42%]" aria-hidden data-on={step >= 5}>
              <circle cx="24" cy="24" r="21" fill="color-mix(in srgb, var(--ns-matched) 25%, transparent)" stroke="var(--ns-sodium)" strokeWidth="2.5" />
              <path d="M14 25 l7 7 l13 -15" fill="none" stroke="var(--ns-sodium)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="lp-check" data-on={step >= 5} />
            </svg>
            <p className="flex flex-wrap items-center justify-center gap-1 text-[15px] font-[680] leading-tight [overflow-wrap:anywhere] [:lang(ta)_&]:text-[12px]" style={{ color: 'var(--ns-ink)' }}>{t('v.verified')} <Check className="size-4" style={{ color: 'var(--ns-sodium)' }} aria-hidden /></p>
            <p className="text-[11.5px] leading-snug ink3 [:lang(ta)_&]:text-[10.5px]">{t('v.visit')}{s?.order.visited ? <><br />{date(s.order.visited)}</> : null}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
