/** D77: what comes with it, as a bento grid: the installable phone app (D76), the GIS link (D76), the audit log (D70),
 *  photo evidence on every record (D60/D75) and English + தமிழ் (D77). Each tile plays a small animation on hover,
 *  keyboard focus or tap (tap toggles it, aria-pressed). */
import { Camera, Download, Languages, Layers, ScrollText, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { type Key, useT } from './strings'

export function Bento() {
  const t = useT()
  return (
    <section id="features" className="py-16 md:py-24" style={{ borderTop: '1px solid var(--ns-line)', background: 'var(--ns-bg1)' }} aria-labelledby="lp-caps">
      <div className="lp-wrap">
        <p className="lp-eyebrow">{t('c.eyebrow')}</p>
        <h2 id="lp-caps" className="lp-h2 mt-3">{t('c.title')}</h2>
        <p className="lp-lead mt-4 max-w-[640px]">{t('c.sub')}</p>
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Tile k="app" Icon={Smartphone} className="md:col-span-2" art={<AppArt />} />
          <Tile k="gis" Icon={Layers} art={<GisArt />} />
          <Tile k="audit" Icon={ScrollText} art={<AuditArt />} />
          <Tile k="photo" Icon={Camera} art={<PhotoArt />} />
          <Tile k="lang" Icon={Languages} art={<LangArt />} />
        </div>
      </div>
    </section>
  )
}

function Tile({ k, Icon, art, className = '' }: { k: string; Icon: typeof Camera; art: React.ReactNode; className?: string }) {
  const t = useT()
  const [on, setOn] = useState(false)
  return (
    <button type="button" className={`lp-tile ${className}`} aria-pressed={on} onClick={() => setOn((v) => !v)}
      style={{ background: 'var(--ns-bg0)' }}>
      <div className="lp-art" aria-hidden>{art}</div>
      <span className="mt-auto flex items-start gap-2.5">
        <Icon className="mt-[3px] size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
        <span className="min-w-0">
          <span className="block text-[19px] font-[620] leading-snug" style={{ fontStretch: '88%', color: 'var(--ns-ink)' }}>{t(`c.${k}.t` as Key)}</span>
          <span className="lp-body ink2 mt-1.5 block">{t(`c.${k}.d` as Key)}</span>
        </span>
      </span>
    </button>
  )
}

function AppArt() {
  const t = useT()
  return (
    <div className="relative">
      <div className="lp-home">
        {Array.from({ length: 10 }, (_, i) => i === 2
          ? <i key={i} style={{ background: 'transparent', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
          : <i key={i} />)}
      </div>
      <span className="lp-appicon">
        <svg width="18" height="18" viewBox="0 0 32 32"><path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="3" /><circle cx="16" cy="16" r="4.5" fill="var(--ns-sodium)" /></svg>
      </span>
      <span className="lp-install"><Download className="size-4" />{t('c.app.cta')}</span>
      <span className="lp-applabel t-data absolute left-[62px] top-[86px] flex items-center gap-1 whitespace-nowrap" style={{ color: 'var(--ns-sodium)' }}>
        <Download className="size-3.5" />{t('c.app.icon')}
      </span>
    </div>
  )
}

function GisArt() {
  const t = useT()
  const L = [
    { c: 'var(--ns-sodium)', a: 18, b: 0, name: 'c.gis.l3' },
    { c: 'var(--ns-discrepancy)', a: 24, b: 26, name: 'c.gis.l2' },
    { c: 'var(--ns-matched)', a: 30, b: 52, name: 'c.gis.l1' },
  ]
  return (
    <div className="relative h-full" style={{ perspective: 500 }}>
      {L.map((l, i) => (
        <span key={i}>
          <span className="lp-layer" style={{ '--c': l.c, '--a': `${l.a}px`, '--b': `${l.b}px`, zIndex: 3 - i } as React.CSSProperties} />
          <span className="lp-layername ink2" style={{ '--a': `${l.a + 12}px`, '--b': `${l.b + 12}px` } as React.CSSProperties}>{t(l.name as Key)}</span>
        </span>
      ))}
    </div>
  )
}

function AuditArt() {
  const t = useT()
  const rows = ['c.audit.r1', 'c.audit.r2', 'c.audit.r3'] as const
  return (
    <div>
      {rows.map((r, i) => (
        <div key={r} style={{ '--delay': `${i * 0.12}s` } as React.CSSProperties}>
          {i > 0 && <div className="lp-link" />}
          <div className="lp-row">
            <span className="size-3 shrink-0 rounded-[3px]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' }} />
            <span className="ink2 min-w-0">{t(r)}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

function PhotoArt() {
  return (
    <div className="relative h-full">
      <div className="lp-polaroid">
        <svg viewBox="0 0 100 62" className="h-full w-full" style={{ background: 'var(--ns-bg1)' }}>
          <path d="M50 30 L0 62 M50 30 L100 62" stroke="var(--ns-line-strong)" strokeWidth="1" />
          <rect x="54" y="8" width="38" height="34" fill="var(--ns-ink)" fillOpacity=".08" />
          <rect x="54" y="8" width="38" height="34" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.4" pathLength={1} className="lp-box" />
        </svg>
      </div>
      <div className="lp-polaroid two grid place-items-center">
        <Camera className="size-7" style={{ color: 'var(--ns-discrepancy)' }} />
      </div>
    </div>
  )
}

function LangArt() {
  return (
    <div className="lp-word">
      <span className="en" lang="en">Verified</span>
      <span className="ta" lang="ta" style={{ color: 'var(--ns-sodium)', fontSize: 22 }}>சரிபார்க்கப்பட்டது</span>
    </div>
  )
}
