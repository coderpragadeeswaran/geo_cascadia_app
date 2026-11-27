/** D69 "Assign to": Head office (any item of its corporation) or Zonal office (items of its zone) gives a review item to
 *  one of the Field users of the item's zone. The list comes from GET /org/assignees; the API checks the zone again. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, UserCheck } from 'lucide-react'
import { useState } from 'react'
import { useCan } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import type { ReviewRow } from '@/api/types'
import { personLabel } from '@/lib/utils'

export function AssignTo({ row }: { row: ReviewRow }) {
  const can = useCan()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const who = useQuery({
    queryKey: ['assignees', row.area], enabled: !!can.assign && !!row.area,
    queryFn: () => api<{ zone_name: string | null; users: { id: number; name: string; title: string | null }[] }>(`/org/assignees?area=${row.area}`),
    staleTime: 60_000,
  })
  if (!can.assign || row.id == null) return null
  const set = async (v: string) => {
    setBusy(true); setErr(null)
    try {
      const r = await api<{ assigned_to: ReviewRow['assigned_to'] }>(`/review/${row.id}/assign`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: v ? Number(v) : null }) })
      qc.setQueriesData<ReviewRow[]>({ queryKey: ['review'] }, (old) => old?.map((x) => (x.id === row.id ? { ...x, assigned_to: r.assigned_to } : x)))
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(false) }
  }
  const users = who.data?.users ?? []
  return (
    <div className="rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }} aria-label="Assign to">
      <label className="t-micro flex items-center gap-1.5" htmlFor={`assign-${row.id}`}><UserCheck className="size-3.5" /> Assign to</label>
      <div className="mt-1.5 flex items-center gap-2">
        <select id={`assign-${row.id}`} value={row.assigned_to?.id ?? ''} disabled={busy || who.isPending} onChange={(e) => set(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-[var(--ns-r-control)] bg-transparent px-2.5 outline-none" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
          <option value="">Not assigned</option>
          {row.assigned_to && !users.some((u) => u.id === row.assigned_to!.id) && <option value={row.assigned_to.id}>{row.assigned_to.name}</option>}
          {users.map((u) => <option key={u.id} value={u.id}>{personLabel(u)}</option>)}
        </select>
        {busy && <Loader2 className="size-4 animate-spin ink3" />}
      </div>
      <p className="t-small ink3 mt-1">{who.data ? (users.length ? `Field staff of ${who.data.zone_name ?? 'this'} zone. They see only the items assigned to them.` : `No field staff in ${who.data.zone_name ?? 'this'} zone yet.`) : who.isError ? (who.error as Error).message : ' '}</p>
      {err && <p role="alert" className="t-small mt-1" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
    </div>
  )
}
