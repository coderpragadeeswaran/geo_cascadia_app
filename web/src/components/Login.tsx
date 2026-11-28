/** D69: the sign-in form (Night Survey style: flat sheet, one sodium accent). The session is an httpOnly cookie set by the
 *  API; this form never stores a password or a token. Five failed tries lock the user name for 15 minutes (API).
 *  D74: it opens as a panel over the landing page's map (top right), no longer as a page of its own.
 *  D94 (P4): in English or Tamil, with its own EN / தமிழ் switch. The choice is the device's language (lib/i18n.ts,
 *  localStorage gc.lang, shared with the landing page and the field app's switch), so the sign-in page opens in the
 *  language last chosen on this phone. The server's few sign-in sentences are shown in Tamil too. */
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, LogIn } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '@/api/client'
import { forgetUserData, signIn } from '@/api/auth'
import { PasswordInput } from '@/components/ui/password-input'
import { makeT, useLang, type Entry } from '@/lib/i18n'

const D = {
  title: { en: 'Sign in', ta: 'உள்நுழைக' },
  sub: { en: 'Use the account your corporation’s head office gave you.', ta: 'உங்கள் மாநகராட்சியின் தலைமை அலுவலகம் தந்த கணக்கைப் பயன்படுத்துங்கள்.' },
  user: { en: 'User name', ta: 'பயனர் பெயர்' },
  pass: { en: 'Password', ta: 'கடவுச்சொல்' },
  button: { en: 'Sign in', ta: 'உள்நுழைக' },
  empty: { en: 'Enter your user name and password.', ta: 'பயனர் பெயரையும் கடவுச்சொல்லையும் உள்ளிடுங்கள்.' },
  noServer: { en: 'The server didn’t answer. Try again in a minute.', ta: 'சர்வர் பதில் தரவில்லை. ஒரு நிமிடம் கழித்து மீண்டும் முயலுங்கள்.' },
  who: { en: 'Head office sees the whole corporation, a zonal office its zone, and field staff the work assigned to them. Sessions end after 8 hours.',
    ta: 'தலைமை அலுவலகம் முழு மாநகராட்சியையும், மண்டல அலுவலகம் தன் மண்டலத்தையும், களப் பணியாளர்கள் தங்களுக்கு ஒதுக்கிய பணியையும் பார்ப்பார்கள். 8 மணி நேரத்தில் அமர்வு முடியும்.' },
  lang: { en: 'Language', ta: 'மொழி' },
  bad: { en: 'That user name and password don’t match.', ta: 'பயனர் பெயரும் கடவுச்சொல்லும் பொருந்தவில்லை.' },
  locked: { en: 'Too many failed sign-ins. Try again in {n} minutes.', ta: 'பல முறை தவறாக முயன்றீர்கள். {n} நிமிடம் கழித்து மீண்டும் முயலுங்கள்.' },
  noDb: { en: 'The database is not reachable, so nobody can sign in right now.', ta: 'தரவுத்தளம் இப்போது கிடைக்கவில்லை, அதனால் யாரும் உள்நுழைய முடியாது.' },
} satisfies Record<string, Entry>
const useT = makeT(D)

/** the server's sign-in sentences (orgapi.login) in the chosen language; anything else as the server wrote it */
function serverText(msg: string, t: ReturnType<typeof useT>, ta: boolean) {
  if (!ta) return msg
  if (/user name and password don.t match/i.test(msg)) return t('bad')
  const m = /Too many failed sign-ins\. Try again in (\d+) minute/i.exec(msg)
  if (m) return t('locked', { n: m[1] })
  if (/database is not reachable/i.test(msg)) return t('noDb')
  return msg
}

/** EN / தமிழ் inside the form (the installed app opens straight on it, without the landing page's top bar) */
export function SignInLang() {
  const t = useT()
  const { lang, setLang } = useLang()
  return (
    <div className="flex shrink-0 items-center rounded-[var(--ns-r-control)] p-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}
      role="group" aria-label={t('lang')} data-signin-lang={lang}>
      <button type="button" className="btn h-9 justify-center px-2.5 text-[14px]" aria-pressed={lang === 'en'} lang="en" onClick={() => setLang('en')}>EN</button>
      <button type="button" className="btn h-9 justify-center px-2 text-[14px]" aria-pressed={lang === 'ta'} lang="ta" onClick={() => setLang('ta')}>தமிழ்</button>
    </div>
  )
}

export function SignInForm({ autoFocus = true }: { autoFocus?: boolean }) {
  const qc = useQueryClient()
  const t = useT()
  const ta = useLang((s) => s.lang) === 'ta'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const user = username.replace(/\s+/g, '').toLowerCase()       // the API lowercases too
    if (!user || !password) return setErr(t('empty'))
    setBusy(true); setErr(null)
    try {
      const me = await signIn(user, password)
      forgetUserData(qc)
      qc.setQueryData(['me'], me)
    } catch (x) {
      setErr(x instanceof ApiError ? serverText(x.message, t, ta) : t('noServer'))
      setPassword('')
    } finally { setBusy(false) }
  }
  const box = 'mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
  return (
    <form onSubmit={submit} aria-label={t('title')} lang={ta ? 'ta' : 'en'} data-signin-form>
      <div className="flex items-start gap-3 pr-9">
        <h2 className="t-title min-w-0 flex-1" style={{ fontSize: 21 }}>{t('title')}</h2>
        <SignInLang />
      </div>
      <p className="t-small ink2 mt-1">{t('sub')}</p>
      <label className="t-micro mt-5 block" htmlFor="u">{t('user')}</label>
      {/* D86 (fix 4): phones no longer capitalise or "correct" the user name ("North.field1"); spaces never get in */}
      <input id="u" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" enterKeyHint="next"
        autoFocus={autoFocus} value={username} onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
        className={box} style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
      <label className="t-micro mt-4 block" htmlFor="p">{t('pass')}</label>
      <PasswordInput id="p" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
        className={box} style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
      {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      <button type="submit" disabled={busy} className="btn btn-solid mt-5 h-11 w-full justify-center text-[16px]">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />} {t('button')}
      </button>
      <p className="t-small ink3 mt-4 leading-relaxed">{t('who')}</p>
    </form>
  )
}
