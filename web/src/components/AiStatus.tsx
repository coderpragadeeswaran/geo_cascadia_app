/** D95: is the copilot's AI (Amazon Nova) working? For Head office and the Platform admin only (never a zonal office,
 *  field staff or the owner page): a small "AI" dot in the top bar — green = Nova working, amber = the keys expire within
 *  30 minutes, red = the keys expired (the copilot answers with its built-in rules), grey = not checked yet / AWS not
 *  reachable. Hover (or tap) shows the plain reason, when it was checked, and "Recheck now". When it turns red, one small
 *  notice, once per expiry: "Copilot AI is offline: AWS keys expired at HH:MM. Copilot is using built-in answers."
 *  The server checks the keys (backend/app/awskeys.py): at start, every 10 minutes, within a minute of aws_builder.env
 *  changing, and at once after a failed Nova call. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { api } from '@/api/client'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface AiStatus { state: 'ok' | 'expiring' | 'expired' | 'unknown'; reason: string; expires_at: string | null
  checked_at: string | null; since: string | null; expired_at: string | null; last_known: string | null; fallback: boolean; check_every_min: number }

const useAiRole = () => { const r = useMe().data?.user?.role; return r === 'head' || r === 'platform' }
export const useAiStatus = () => {
  const on = useAiRole() && !useMe().data?.user?.demo
  return useQuery({ queryKey: ['ai-status'], queryFn: () => api<AiStatus>('/ai/status'), enabled: on, refetchInterval: 60_000, staleTime: 30_000 })
}

const COLOR: Record<AiStatus['state'], string> = { ok: '#3ecf8e', expiring: '#f5b53d', expired: 'var(--ns-no-record)', unknown: 'var(--ns-ink3)' }
const WORD: Record<AiStatus['state'], string> = { ok: 'Nova working', expiring: 'Keys expire soon', expired: 'AI offline: built-in answers', unknown: 'Not checked' }
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—')

export function AiDot({ className }: { className?: string }) {
  const q = useAiStatus()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const closer = useRef<ReturnType<typeof setTimeout> | null>(null)
  if (!q.data) return null
  const s = q.data
  const hover = (o: boolean) => { if (closer.current) clearTimeout(closer.current); if (o) setOpen(true); else closer.current = setTimeout(() => setOpen(false), 250) }
  const recheck = async () => {
    setBusy(true)
    try { qc.setQueryData(['ai-status'], await api<AiStatus>('/ai/status/recheck', { method: 'POST' })) } catch { /* the next poll tells */ } finally { setBusy(false) }
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className={cn('btn h-8 shrink-0 gap-1.5 rounded-full px-2 text-[12px] font-[700] tracking-[0.06em]', className)}
          onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)} aria-label={`Copilot AI: ${WORD[s.state]}. ${s.reason}`} data-ai-dot={s.state}>
          <span className={cn('size-2.5 rounded-full', s.state === 'expired' && 'animate-pulse')} style={{ background: COLOR[s.state] }} aria-hidden />
          <span className="ink2">AI</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[290px]" onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)} data-ai-tip>
        <p className="flex items-center gap-2 text-[14.5px] font-[620]"><span className="size-2.5 rounded-full" style={{ background: COLOR[s.state] }} />Copilot AI · {WORD[s.state]}</p>
        <p className="t-small ink2 mt-1">{s.reason}</p>
        {s.state === 'expired' && <p className="t-small ink2 mt-1">Put fresh Builder keys in aws_builder.env; it turns green within a minute (no restart).</p>}
        <p className="t-small ink3 mt-1.5">Checked {hm(s.checked_at)} · every {s.check_every_min} min{s.expired_at ? ` · offline since ${hm(s.expired_at)}` : ''}</p>
        <button className="btn btn-line mt-2.5 h-9 w-full justify-center text-[13.5px]" disabled={busy} onClick={recheck} data-ai-recheck>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Recheck now</button>
      </PopoverContent>
    </Popover>
  )
}

/** the one notice when it turns red (once per expiry, closed with ×) */
export function AiNotice() {
  const q = useAiStatus()
  const s = q.data
  const key = s?.state === 'expired' ? `gc.aiNotice.${s.expired_at ?? s.since ?? ''}` : null
  const [hidden, setHidden] = useState(true)
  useEffect(() => { if (key) { try { setHidden(localStorage.getItem(key) === '1') } catch { setHidden(false) } } else setHidden(true) }, [key])
  if (!key || hidden || !s) return null
  const close = () => { try { localStorage.setItem(key, '1') } catch { /* private mode */ } setHidden(true) }
  return (
    <div role="alert" className="sheet gc-rise fixed inset-x-3 top-[64px] z-[56] mx-auto flex max-w-[560px] items-start gap-2.5 px-3.5 py-2.5"
      style={{ background: 'var(--ns-bg2)', boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record), 0 12px 32px rgba(0,0,0,.35)' }} data-ai-notice>
      <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: 'var(--ns-no-record)' }} aria-hidden />
      <p className="t-small min-w-0 flex-1 text-ink">Copilot AI is offline: AWS keys expired at {hm(s.expired_at)}. Copilot is using built-in answers.</p>
      <button className="btn btn-icon -my-1 !size-7 shrink-0" aria-label="Close" onClick={close}><X className="!size-4" /></button>
    </div>
  )
}
