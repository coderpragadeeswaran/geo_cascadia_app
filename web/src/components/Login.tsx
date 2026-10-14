/** D69: the sign-in page (Night Survey style: flat sheet, one sodium accent). The session is an httpOnly cookie set by the
 *  API; this page never stores a password or a token. Five failed tries lock the user name for 15 minutes (API). */
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, LogIn } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '@/api/client'
import { forgetUserData, signIn } from '@/api/auth'

export function Login() {
  const qc = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) return setErr('Enter your user name and password.')
    setBusy(true); setErr(null)
    try {
      const me = await signIn(username.trim(), password)
      forgetUserData(qc)
      qc.setQueryData(['me'], me)
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'The server didn’t answer. Try again in a minute.')
      setPassword('')
    } finally { setBusy(false) }
  }
  return (
    <main className="flex min-h-full items-center justify-center p-4" style={{ background: 'var(--ns-bg0)' }}>
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center gap-3">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
            <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.4" />
            <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
          </svg>
          <div>
            <div style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</div>
            <div className="t-small ink3">Street survey for city corporations</div>
          </div>
        </div>
        <form onSubmit={submit} className="sheet p-6" aria-label="Sign in">
          <h1 className="t-title" style={{ fontSize: 22 }}>Sign in</h1>
          <p className="t-small ink2 mt-1">Use the account your corporation’s head office gave you.</p>
          <label className="t-micro mt-5 block" htmlFor="u">User name</label>
          <input id="u" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
          <label className="t-micro mt-4 block" htmlFor="p">Password</label>
          <input id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
          {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
          <button type="submit" disabled={busy} className="btn btn-solid mt-5 h-11 w-full justify-center text-[16px]">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />} Sign in
          </button>
        </form>
        <p className="t-small ink3 mt-4 leading-relaxed">
          Head office sees the whole corporation, a zonal office its zone, and field staff the items assigned to them.
          Sessions end after 8 hours. Registers are synthetic demo data.
        </p>
      </div>
    </main>
  )
}
