/** D77: how a corporation is organised and how work moves in it — City → Zone → Ward → Field: a work order travels down
 *  (sodium), the photo and the result come back up (glacier). The organisation flow, not the data flow of the story
 *  above. The pilot corporation's real zones and wards from GET /public/showcase/story. Horizontal on a laptop, vertical
 *  on a phone; with reduced motion the packets stand still in the middle of each lane. */
import { Grid3x3, Landmark, Map as MapIcon, Smartphone } from 'lucide-react'
import { Fragment } from 'react'
import type { Story } from './data'
import { type Key, useT } from './strings'

const TIERS = [
  { k: 'city', Icon: Landmark },
  { k: 'zone', Icon: MapIcon },
  { k: 'ward', Icon: Grid3x3 },
  { k: 'field', Icon: Smartphone },
] as const
const T = 4.8   // seconds per lane; the lanes are staggered so one packet seems to travel the whole chain

export function Hierarchy({ st }: { st?: Story }) {
  const t = useT()
  const org = st?.org
  return (
    <section className="py-16 md:py-24" style={{ borderTop: '1px solid var(--ns-line)' }} aria-labelledby="lp-org">
      <div className="lp-wrap">
        <p className="t-micro" style={{ color: 'var(--ns-sodium)' }}>{t('h.eyebrow')}</p>
        <h2 id="lp-org" className="lp-h2 mt-3 max-w-[760px]">{t('h.title')}</h2>
        <p className="t-body ink2 mt-3 max-w-[680px]">
          {org && org.wards ? t('h.sub', { city: org.city, zones: org.zones.length, wards: org.wards }) : t('h.subNoData')}
        </p>

        <ol className="mt-10 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(40px,0.42fr)_minmax(0,1fr)_minmax(40px,0.42fr)_minmax(0,1fr)_minmax(40px,0.42fr)_minmax(0,1fr)]">
          {TIERS.map(({ k, Icon }, i) => (
            <Fragment key={k}>
              <li className="lp-node-ring flex gap-3 rounded-[14px] p-4 md:flex-col md:gap-2"
                style={{ background: 'var(--ns-bg1)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)', '--delay': `${i * 1.2}s` } as React.CSSProperties}>
                <span className="grid size-11 shrink-0 place-items-center rounded-[10px]" style={{ background: 'var(--ns-sodium-soft)' }}>
                  <Icon className="size-5" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="t-micro block">{t(`h.${k}` as Key)}{k === 'zone' && org ? ` · ${org.zones.length}` : k === 'ward' && org?.wards ? ` · ${org.wards}` : ''}</span>
                  <span className="mt-1 block text-[18px] font-[620] leading-tight" style={{ fontStretch: '88%' }}>{t(`h.${k}.who` as Key)}</span>
                  <span className="t-small ink2 mt-1 block">{t(`h.${k}.does` as Key)}</span>
                </span>
              </li>
              {i < TIERS.length - 1 && <Lane i={i} />}
            </Fragment>
          ))}
        </ol>

        <div className="t-small ink2 mt-6 flex flex-wrap gap-x-6 gap-y-2" aria-hidden>
          <span className="flex items-center gap-2"><span className="dot" style={{ background: 'var(--ns-sodium)', width: 10, height: 10 }} />{t('h.down')} ↓</span>
          <span className="flex items-center gap-2"><span className="dot" style={{ background: 'var(--ns-discrepancy)', width: 10, height: 10 }} />{t('h.up')} ↑</span>
        </div>
      </div>
    </section>
  )
}

/** one link of the chain: work goes down along one track, proof comes up along the other */
function Lane({ i }: { i: number }) {
  const down = { '--t': `${T}s`, '--delay': `${i * (T / 3)}s` } as React.CSSProperties
  const up = { '--t': `${T}s`, '--delay': `${(2 - i) * (T / 3) + T / 2}s` } as React.CSSProperties
  return (
    <li aria-hidden className="lp-lane h-14 md:h-auto">
      {/* tracks: horizontal at 40 % / 60 % height on a laptop, vertical at 40 % / 60 % width on a phone */}
      <span className="track left-[40%] top-0 h-full w-px md:left-0 md:top-[42%] md:h-px md:w-full" />
      <span className="track left-[60%] top-0 h-full w-px md:left-0 md:top-[58%] md:h-px md:w-full" style={{ background: 'color-mix(in srgb, var(--ns-discrepancy) 35%, transparent)' }} />
      <span className="lp-travel still" style={down}>
        <i className="absolute left-[40%] top-0 -ml-[5px] -mt-[5px] size-[10px] rounded-full md:left-0 md:top-[42%]"
          style={{ background: 'var(--ns-sodium)', boxShadow: '0 0 10px var(--ns-sodium)' }} />
      </span>
      <span className="lp-travel back still" style={up}>
        <i className="absolute left-[60%] top-0 -ml-[5px] -mt-[5px] size-[10px] rounded-full md:left-0 md:top-[58%]"
          style={{ background: 'var(--ns-discrepancy)', boxShadow: '0 0 10px var(--ns-discrepancy)' }} />
      </span>
    </li>
  )
}
