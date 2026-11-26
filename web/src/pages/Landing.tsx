/** D77 (replaces D74's page): the signed-out landing page — GEO·CASCADIA as a product for ANY Tamil Nadu city
 *  corporation, with Coimbatore Ward 29 as the pilot. Sections, each saying something the others don't:
 *    1. Hero: the promise + ONE device with three role tabs (the real screens; "Try as <role>" = the read-only demo)
 *    2. How it works: a scroll story following one real building (photo → boxes → pin → register → work order → verified)
 *    3. How a corporation works: City → Zone → Ward → Field, work down and proof up
 *    4. What comes with it: bento grid (phone app, GIS link, audit log, photo evidence, English + தமிழ்)
 *    5. Proof: the pilot's real numbers counting up + "Explore the pilot"
 *    6. Footer: data credits
 *  Every number from the public API (never typed); every word in English and Tamil (pages/landing/strings.ts).
 *  Night and Daylight, 1366 × 768 / 1920 × 1080 / 390 × 844, reduced motion respected. Sign in is a panel. */
import { LogIn, Moon, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SignInForm } from '@/components/Login'
import { useLang } from '@/lib/i18n'
import { useUi } from '@/store/ui'
import { Bento } from './landing/Bento'
import { useShowcase, useStory } from './landing/data'
import { Hero } from './landing/Hero'
import { Hierarchy } from './landing/Hierarchy'
import { Footer, Proof } from './landing/Proof'
import { Story } from './landing/Story'
import { useT } from './landing/strings'
import './landing/landing.css'

export default function Landing({ signIn = false }: { signIn?: boolean }) {
  const sc = useShowcase()
  const st = useStory()
  const lang = useLang((s) => s.lang)
  const [panel, setPanel] = useState(signIn)                   // D76: the installed app opens on Sign in
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  return (
    <div className="lp h-full overflow-y-auto overflow-x-hidden" style={{ background: 'var(--ns-bg0)' }} data-landing lang={lang === 'ta' ? 'ta' : 'en'}>
      <TopBar open={panel} setOpen={setPanel} />
      <main>
        <Hero sc={sc.data} />
        <Story sc={sc.data} st={st.data} />
        <Hierarchy st={st.data} />
        <Bento />
        <Proof sc={sc.data} st={st.data} failed={sc.isError} />
      </main>
      <Footer />
    </div>
  )
}

function TopBar({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const t = useT()
  const mode = useUi((s) => s.mode)
  const btn = useRef<HTMLButtonElement>(null)
  return (
    <header className="lp-wrap sticky top-0 z-50 flex h-16 items-center gap-2"
      style={{ background: 'color-mix(in srgb, var(--ns-bg0) 88%, transparent)', backdropFilter: 'blur(10px)', borderBottom: '1px solid var(--ns-line)' }}>
      <a href="#" aria-label={t('nav.home')} className="lp-tap -ml-2 flex items-center gap-2.5 rounded-[var(--ns-r-control)] px-2"
        onClick={(e) => { e.preventDefault(); document.querySelector('[data-landing]')?.scrollTo({ top: 0, behavior: 'smooth' }) }}>
        <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.4" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <span className="hidden sm:inline" style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</span>
      </a>
      <span className="min-w-0 flex-1" />
      <LangSwitch />
      <button className="btn btn-icon lp-tap shrink-0" aria-label={mode === 'night' ? t('nav.toDay') : t('nav.toNight')}
        onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun /> : <Moon />}</button>
      <button ref={btn} className="btn lp-signin ml-1 max-sm:px-3.5 max-sm:[&>svg]:hidden" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <LogIn /> {t('nav.signin')}
      </button>
      {open && (
        <div className="sheet gc-rise absolute right-3 top-[calc(100%+8px)] z-50 w-[min(380px,calc(100vw-24px))] p-6 md:right-[var(--lp-pad)]"
          role="dialog" aria-label={t('nav.signin')}>
          <button className="btn btn-icon lp-tap absolute right-2 top-2" aria-label={t('nav.close')} onClick={() => { setOpen(false); btn.current?.focus() }}><X /></button>
          <SignInForm />
        </div>
      )}
    </header>
  )
}

/** EN / தமிழ்: the whole landing page switches; the choice is kept in this browser (lib/i18n.ts) */
function LangSwitch() {
  const t = useT()
  const { lang, setLang } = useLang()
  return (
    <div className="relative mr-1 flex items-center rounded-[var(--ns-r-control)] p-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}
      role="group" aria-label={t('nav.lang')}>
      <button className="btn lp-tap justify-center px-2.5 text-[14px]" aria-pressed={lang === 'en'} lang="en" onClick={() => setLang('en')}>EN</button>
      <button className="btn lp-tap justify-center px-2 text-[14px]" aria-pressed={lang === 'ta'} lang="ta" onClick={() => setLang('ta')}>தமிழ்</button>
    </div>
  )
}
