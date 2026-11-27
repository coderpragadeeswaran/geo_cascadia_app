/** D69: the sign-in form (Night Survey style: flat sheet, one sodium accent). The session is an httpOnly cookie set by the
 *  API; this form never stores a password or a token. Five failed tries lock the user name for 15 minutes (API).
 *  D74: it opens as a panel over the landing page's map (top right), no longer as a page of its own. */
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, LogIn } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '@/api/client'
import { forgetUserData, signIn } from '@/api/auth'
import { PasswordInput } from '@/components/ui/password-input'

export function SignInForm({ autoFocus = true }: { autoFocus?: boolean }) {
  const qc = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const user = username.replace(/\s+/g, '').toLowerCase()       // the API lowercases too
    if (!user || !password) return setErr('Enter your user name and password.')
    setBusy(true); setErr(null)
    try {
      const me = await signIn(user, password)
      forgetUserData(qc)
      qc.setQueryData(['me'], me)
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'The server didn’t answer. Try again in a minute.')
      setPassword('')
    } finally { setBusy(false) }
  }
  const box = 'mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
  return (
    <form onSubmit={submit} aria-label="Sign in">
      <h2 className="t-title" style={{ fontSize: 21 }}>Sign in</h2>
      <p className="t-small ink2 mt-1">Use the account your corporation’s head office gave you.</p>
      <label className="t-micro mt-5 block" htmlFor="u">User name</label>
      {/* D86 (fix 4): phones no longer capitalise or "correct" the user name ("North.field1"); spaces never get in */}
      <input id="u" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" enterKeyHint="next"
        autoFocus={autoFocus} value={username} onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
        className={box} style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
      <label className="t-micro mt-4 block" htmlFor="p">Password</label>
      <PasswordInput id="p" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
        className={box} style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
      {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      <button type="submit" disabled={busy} className="btn btn-solid mt-5 h-11 w-full justify-center text-[16px]">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />} Sign in
      </button>
      <p className="t-small ink3 mt-4 leading-relaxed">
        Head office sees the whole corporation, a zonal office its zone, and field staff the work assigned to them.
        Sessions end after 8 hours.
      </p>
    </form>
  )
}
