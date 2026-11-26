/** geo-admin: signed in with a temporary password (a new city's first Head office user): choose a new one before anything
 *  else. The API refuses every other request until then. The rule is the same as everywhere (lib/password.ts). */
import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2, LogOut } from 'lucide-react'
import { useState } from 'react'
import { signOut, useMe } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { PASSWORD_RULE, passwordProblem } from '@/lib/password'
import { PasswordInput } from '@/components/ui/password-input'

const INPUT = 'mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const RING = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }

export default function ChangePassword() {
  const u = useMe().data?.user
  const qc = useQueryClient()
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const bad = passwordProblem(pw, u?.username ?? '') ?? (pw !== pw2 ? 'The two new passwords are not the same.' : null)
    if (bad) return setErr(bad)
    setBusy(true); setErr(null)
    try {
      await api('/auth/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: cur, new: pw }) })
      await qc.invalidateQueries({ queryKey: ['me'] })
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'The server didn’t answer. Try again in a minute.') } finally { setBusy(false) }
  }
  return (
    <main className="flex min-h-full items-center justify-center p-4" style={{ background: 'var(--ns-bg0)' }}>
      <form onSubmit={submit} className="sheet w-full max-w-[440px] p-6" aria-label="Choose a new password">
        <KeyRound className="size-6" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
        <h1 className="t-title mt-3" style={{ fontSize: 22 }}>Choose your own password</h1>
        <p className="t-small ink2 mt-1">{u?.name} ({u?.username}): you signed in with a temporary password. Choose a new one to continue.</p>
        <label className="t-micro mt-5 block" htmlFor="cp-cur">Temporary password</label>
        <PasswordInput id="cp-cur" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className={INPUT} style={RING} />
        <label className="t-micro mt-4 block" htmlFor="cp-new">New password</label>
        <PasswordInput id="cp-new" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={INPUT} style={RING} aria-describedby="cp-rule" />
        <label className="t-micro mt-4 block" htmlFor="cp-new2">New password again</label>
        <PasswordInput id="cp-new2" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={INPUT} style={RING} />
        <p id="cp-rule" className="t-small ink3 mt-3">{PASSWORD_RULE}</p>
        {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
        <button type="submit" disabled={busy} className="btn btn-solid mt-5 h-11 w-full justify-center text-[16px]">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Save the new password
        </button>
        <button type="button" className="btn mt-2 h-10 w-full justify-center" onClick={() => signOut(qc)}><LogOut className="size-4" /> Sign out</button>
      </form>
    </main>
  )
}
