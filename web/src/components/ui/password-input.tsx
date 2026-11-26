/** D80: a password field with a show / hide eye at its end — used by EVERY password field of the app (sign in, the
 *  first-sign-in "Choose your own password", Settings → Reset password and Add a user).
 *  - The eye is a real <button type="button"> after the field: Tab reaches it, Enter / Space toggles it, it never submits
 *    the form. Its name says what it will do ("Show password" / "Hide password"), aria-pressed says the state, and it
 *    points at the field (aria-controls).
 *  - Autofill keeps working: the field keeps its id, name and autoComplete, starts as type="password" and is only a
 *    type="text" while shown; it goes back to hidden when the form is sent.
 *  - Margin classes of `className` (mt-1.5 …) go on the wrapper so the eye sits centred on the field itself. */
import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, useEffect, useId, useState } from 'react'
import { cn } from '@/lib/utils'

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>

export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ className = '', id, ...rest }, ref) {
  const [shown, setShown] = useState(false)
  const auto = useId()
  const fid = id ?? `pw-${auto.replace(/:/g, '')}`
  const tokens = className.split(/\s+/).filter(Boolean)
  const margin = tokens.filter((c) => /^-?m[trblxy]?-/.test(c)).join(' ')
  const own = tokens.filter((c) => !/^-?m[trblxy]?-/.test(c)).join(' ')
  // hide again when the form is sent (the next person at this screen doesn't see it)
  useEffect(() => {
    const el = document.getElementById(fid)
    const form = el?.closest('form')
    if (!form) return
    const f = () => setShown(false)
    form.addEventListener('submit', f)
    return () => form.removeEventListener('submit', f)
  }, [fid])
  return (
    <div className={cn('relative', margin)}>
      <input ref={ref} id={fid} type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off"
        className={cn(own, 'pr-12')} {...rest} />
      <button type="button" onClick={() => setShown((v) => !v)} aria-controls={fid} aria-pressed={shown}
        aria-label={shown ? 'Hide password' : 'Show password'} title={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-[var(--ns-r-control)] ink2 outline-none hover:text-[var(--ns-ink)] focus-visible:shadow-[inset_0_0_0_2px_var(--ns-sodium)]">
        {shown ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
  )
})
