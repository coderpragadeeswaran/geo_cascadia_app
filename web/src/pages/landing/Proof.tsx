/** D77: the proof strip — the pilot's real numbers (GET /public/showcase: buildings checked, poles and streetlights found,
 *  not in the register, possible dark stretches), counting up once when scrolled into view, and "Explore the pilot"
 *  (the read-only Commissioner demo). Then the footer with the data credits. */
import { ArrowRight, ArrowUp, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fmt } from '@/lib/utils'
import { num, type Showcase, type Story, useReducedMotion, useSeen, useTryDemo } from './data'
import { DemoFailNote } from './DemoFailNote'
import { type Key, useT } from './strings'

export function Proof({ sc, st, failed }: { sc?: Showcase; st?: Story; failed: boolean }) {
  const t = useT()
  const [ref, seen] = useSeen<HTMLDivElement>()
  const { go, busy, fail, clear } = useTryDemo()
  const items: { k: Key; v: number | undefined; c?: string }[] = [
    { k: 'p.buildings', v: num(sc, 'buildings_analysed') },
    { k: 'p.assets', v: sc?.assets ?? st?.assets },
    { k: 'p.notIn', v: num(sc, 'unmatched_properties'), c: 'var(--ns-no-record)' },
    { k: 'p.dark', v: num(sc, 'streetlight_gaps'), c: 'var(--ns-prio-high)' },
  ]
  return (
    <section id="proof" className="relative overflow-hidden py-16 md:py-20" style={{ borderTop: '1px solid var(--ns-line)' }} aria-labelledby="lp-proof">
      <div className="lp-wrap">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="lp-eyebrow">{t('p.eyebrow')}</p>
            <h2 id="lp-proof" className="lp-h2 mt-3">{t('p.title', { area: sc?.area ?? 'Coimbatore Ward 29' })}</h2>
            <p className="lp-lead mt-3 max-w-[620px]">{t('p.sub')}</p>
          </div>
          <button className="btn btn-sodium lp-tap h-12 self-start px-5 text-[16.5px] md:self-auto" disabled={!!busy} onClick={() => go('head')}>
            {busy ? <Loader2 className="animate-spin" /> : null}{busy ? t('try.busy') : t('p.explore')}{!busy && <ArrowRight />}
          </button>
        </div>
        {fail && <DemoFailNote className="mt-4 md:ml-auto md:max-w-[560px]" fail={fail} onRetry={() => { clear(); go('head') }} />}
        <div ref={ref} className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
          {items.map((it) => (
            <div key={it.k} className="min-w-0 pt-4" style={{ borderTop: '1px solid var(--ns-line-strong)' }}>
              <div className="lp-num text-[40px] md:text-[56px]" style={{ color: it.c ?? 'var(--ns-ink)' }}>
                {it.v == null ? (failed ? '—' : <span className="inline-block h-10 w-24 animate-pulse rounded-sm bg-line align-middle" />) : <CountUp to={it.v} run={seen} />}
              </div>
              <p className="lp-body ink2 mt-2">{t(it.k)}</p>
            </div>
          ))}
        </div>
        <p className="t-small ink2 mt-8">{failed ? t('p.error') : t('p.note')}</p>
      </div>
    </section>
  )
}

/** counts from 0 to the real value once (1.2 s, ease-out); the final value straight away with reduced motion. The
 *  number keeps its width (tabular figures, the final value reserves the space): no layout shift. */
function CountUp({ to, run }: { to: number; run: boolean }) {
  const reduced = useReducedMotion()
  const [v, setV] = useState(reduced ? to : 0)
  useEffect(() => {
    if (reduced) { setV(to); return }
    if (!run) return
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 1200)
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, run, reduced])
  return (
    <span className="relative inline-block">
      <span className="invisible">{fmt.format(to)}</span>
      <span className="absolute inset-0" aria-hidden>{fmt.format(v)}</span>
      <span className="sr-only">{fmt.format(to)}</span>
    </span>
  )
}

export function Footer() {
  const t = useT()
  return (
    <footer className="lp-wrap pb-10 pt-12" style={{ borderTop: '1px solid var(--ns-line)', background: 'var(--ns-bg1)' }}>
      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div>
          <div className="flex items-center gap-2.5">
            <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden><path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.4" /><circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" /></svg>
            <span style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</span>
          </div>
          <p className="t-small ink2 mt-3">{t('f.tag')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn lp-tap px-3" onClick={() => document.querySelector('[data-landing]')?.scrollTo({ top: 0, behavior: 'smooth' })}>
              <ArrowUp />{t('f.top')}
            </button>
          </div>
        </div>
        <div>
          <h2 className="t-micro">{t('f.data')}</h2>
          <ul className="t-small ink2 mt-3 grid gap-1.5 sm:grid-cols-2 sm:gap-x-6">
            <li>{t('f.sv')}</li><li>{t('f.osm')}</li><li>{t('f.overture')}</li><li>{t('f.wards')}</li>
          </ul>
          <p className="t-small ink3 mt-4">{t('f.synthetic')}</p>
        </div>
      </div>
    </footer>
  )
}
