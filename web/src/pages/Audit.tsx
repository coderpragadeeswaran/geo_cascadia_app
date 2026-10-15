/** D70 Audit: who did what, when — the tamper-evident log (backend/app/audit.py). Head office sees its whole corporation,
 *  Zonal office its zone; Field has no access (the API answers 403). Filters, newest first, paginated; each row in plain
 *  words with a link to the object; CSV export of the filtered list (the export itself is logged); "Check log integrity"
 *  recomputes the hash chain on the server. */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CheckCircle2, ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { useState } from 'react'
import { useMe } from '@/api/auth'
import { api, API_URL, ApiError, plainError } from '@/api/client'
import { Card } from '@/components/Detail'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'

interface Row {
  id: number; at: string; user_id: number | null; user_name: string | null; role: string | null; corporation_id: string | null
  zone_id: string | null; action: string; action_label: string; object_type: string | null; object_id: string | null
  area: string | null; result: 'ok' | 'denied' | 'failed'; details: Record<string, unknown>; review_event_id: number | null
  client_hash: string | null; what: string; row_hash: string; is_test: boolean
}
interface ListAnswer { total: number; page: number; page_size: number; rows: Row[]; scope: 'corporation' | 'zone'; scope_name: string | null
  /** Head office: how many test entries these filters hide (null when shown, or for Zonal office) */
  test_hidden: number | null; test_shown: boolean }
interface Options {
  people: { user_name: string; role: string }[]; roles: { id: string; label: string }[]; actions: { id: string; label: string }[]
  areas: { slug: string; name: string }[]; results: string[]; zones: Record<string, string>; corporations: Record<string, string>
}
interface Verify { intact: boolean; checked: number; first_broken: { id: number; at: string; why: string } | null; last_hash: string }
interface Filters { user: string; role: string; action: string; area: string; result: string; from: string; to: string }
const NONE: Filters = { user: '', role: '', action: '', area: '', result: '', from: '', to: '' }
const ROLE: Record<string, string> = { head: 'Head office', zonal: 'Zonal office', field: 'Field' }
const PAGE_SIZE = 50

const field = 'h-9 rounded-[var(--ns-r-control)] bg-transparent px-2 outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const ring = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }
const qs = (f: Filters, extra: Record<string, string | number> = {}) =>
  new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])).toString()
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

export default function Audit() {
  const me = useMe().data?.user
  const [f, setF] = useState<Filters>(NONE)
  const [page, setPage] = useState(1)
  const [verify, setVerify] = useState<Verify | 'busy' | { error: string } | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)
  // D70: rows by automated tests and test users are hidden; Head office can show them (the API refuses anyone else)
  const [showTest, setShowTest] = useState(false)
  const test: Record<string, string> = me?.role === 'head' && showTest ? { test: 'true' } : {}
  const opts = useQuery({ queryKey: ['audit-options', showTest], queryFn: () => api<Options>(`/audit/options?${qs(NONE, test)}`), staleTime: 30_000 })
  const list = useQuery({ queryKey: ['audit', f, page, showTest], queryFn: () => api<ListAnswer>(`/audit?${qs(f, { page, page_size: PAGE_SIZE, ...test })}`),
    placeholderData: keepPreviousData })
  const set = (k: keyof Filters, v: string) => { setF((x) => ({ ...x, [k]: v })); setPage(1) }
  const active = Object.values(f).some(Boolean)
  const zones = opts.data?.zones ?? {}

  const check = async () => {
    setVerify('busy')
    try { setVerify(await api<Verify>('/audit/verify', { method: 'POST' })) } catch (e) { setVerify({ error: e instanceof ApiError ? e.message : 'The server didn’t answer.' }) }
    list.refetch()
  }
  const exportCsv = async () => {
    setExporting('busy')
    try {
      const r = await fetch(`${API_URL}/audit/export.csv?${qs(f, test)}`, { credentials: 'include' })
      if (!r.ok) throw new Error(plainError((await r.json().catch(() => ({})))?.detail, r.status))
      const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'audit.csv'
      const url = URL.createObjectURL(await r.blob())
      const a = document.createElement('a')
      a.href = url; a.download = name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setExporting(null)
      list.refetch()
    } catch (e) { setExporting(e instanceof TypeError ? 'Couldn’t export: the server isn’t answering.' : `Couldn’t export. ${(e as Error).message}`) }
  }

  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const first = total ? (page - 1) * PAGE_SIZE + 1 : 0
  return (
    <div className="h-full overflow-y-auto px-10 py-8">
      <div className="mx-auto max-w-[1180px]">
        <div className="t-micro">Audit · {me?.role === 'head' ? 'Head office' : 'Zonal office'}</div>
        <h1 className="t-display mt-2 mb-1">Who did what, when</h1>
        <p className="t-small ink2 mb-6 max-w-[860px]">
          Every sign-in, opened object, review decision, report, analysis and settings change in{' '}
          <b className="font-[560] text-ink">{list.data?.scope === 'zone' ? `${list.data.scope_name ?? 'your'} zone` : list.data?.scope_name ?? 'your corporation'}</b>,
          and every refused attempt, each traced to a signed-in person. Rows can’t be changed or deleted, and each one is chained to the one before it.
        </p>

        <Card id="log" title={<span className="flex flex-wrap items-center gap-3">The log
          <span className="flex-1" />
          <button className="btn btn-line h-9" onClick={exportCsv} disabled={exporting === 'busy'} aria-busy={exporting === 'busy'}>
            {exporting === 'busy' ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Export CSV{active ? ' (filtered)' : ''}
          </button>
          <button className="btn btn-sodium h-9" onClick={check} disabled={verify === 'busy'} aria-busy={verify === 'busy'}>
            {verify === 'busy' ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Check log integrity
          </button></span>}
          lead={<>Newest first. A row is shown when the person or the area belongs to {list.data?.scope === 'zone' ? 'your zone' : 'your corporation'}. Times are this computer’s local time.</>}>
          {verify && verify !== 'busy' && <Integrity v={verify} onClose={() => setVerify(null)} />}
          {exporting && exporting !== 'busy' && <p role="alert" className="t-small mb-3" style={{ color: 'var(--ns-sodium)' }}>{exporting}</p>}

          <form className="mb-4 grid grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-2 min-[1500px]:grid-cols-[repeat(7,minmax(0,1fr))_auto]" aria-label="Filter the log"
            onSubmit={(e) => e.preventDefault()}>
            <Select label="Person" value={f.user} onChange={(v) => set('user', v)}
              options={(opts.data?.people ?? []).map((p) => [p.user_name, `${p.user_name} · ${ROLE[p.role] ?? p.role}`])} />
            <Select label="Role" value={f.role} onChange={(v) => set('role', v)} options={(opts.data?.roles ?? []).map((r) => [r.id, r.label])} />
            <Select label="Action" value={f.action} onChange={(v) => set('action', v)} options={(opts.data?.actions ?? []).map((a) => [a.id, a.label])} />
            <Select label="Area" value={f.area} onChange={(v) => set('area', v)} options={(opts.data?.areas ?? []).map((a) => [a.slug, a.name])} />
            <Select label="Result" value={f.result} onChange={(v) => set('result', v)} options={[['ok', 'OK'], ['denied', 'Refused'], ['failed', 'Failed']]} />
            <label className="flex flex-col gap-1"><span className="t-micro">From</span>
              <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} className={field} style={ring} aria-label="From date" /></label>
            <label className="flex flex-col gap-1"><span className="t-micro">To</span>
              <input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} className={field} style={ring} aria-label="To date" /></label>
            <div className="flex items-end gap-3">
              <button type="button" className="btn h-9" disabled={!active} onClick={() => { setF(NONE); setPage(1) }}><X className="size-4" /> Clear</button>
              {me?.role === 'head' && (
                <label className="t-small flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap" title="Rows written by automated tests and test users (pytest.*). Hidden by default; the integrity check covers them either way.">
                  <input type="checkbox" checked={showTest} onChange={(e) => { setShowTest(e.target.checked); setPage(1) }} className="size-4 accent-[var(--ns-sodium)]" />
                  Show test activity
                </label>)}
            </div>
          </form>

          {list.isPending ? <p className="t-small ink3 rule-t pt-3">Loading…</p>
            : list.isError ? <p className="t-small ink2 rule-t pt-3">{(list.error as Error).message}</p> : (
              <>
                <table className={cn('w-full table-fixed text-left', list.isFetching && 'opacity-70')} aria-label="Audit log">
                  <colgroup><col className="w-[150px]" /><col className="w-[240px]" /><col /><col className="w-[92px]" /><col className="w-[70px]" /></colgroup>
                  <thead><tr className="t-micro"><th className="py-2 font-normal">Time</th><th className="py-2 font-normal">Who</th>
                    <th className="py-2 font-normal">What</th><th className="py-2 font-normal">Result</th><th className="py-2 font-normal" /></tr></thead>
                  <tbody>
                    {list.data.rows.map((r) => (
                      <tr key={r.id} className="rule-t align-top">
                        <td className="t-data py-2.5 pr-3 text-[12.5px] ink2">{when(r.at)}</td>
                        <td className="py-2.5 pr-3">
                          <span className="block truncate font-[560]" title={r.user_name ?? 'unknown user name'}>{r.user_name ?? <span className="ink3">unknown user name</span>}</span>
                          <span className="t-small ink3 block truncate">{[ROLE[r.role ?? ''], r.zone_id ? zones[r.zone_id] ?? r.zone_id : r.role === 'head' ? 'whole corporation' : null].filter(Boolean).join(' · ')}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="block">{r.what}</span>
                          <span className="t-small ink3">{r.action_label}{r.review_event_id ? ` · history #${r.review_event_id}` : ''} · #{r.id}{r.is_test ? ' · test activity' : ''}</span>
                        </td>
                        <td className="py-2.5 pr-2"><Result r={r.result} /></td>
                        <td className="py-2.5 text-right"><ObjectLink r={r} /></td>
                      </tr>
                    ))}
                    {!list.data.rows.length && <tr className="rule-t"><td colSpan={5} className="t-small ink3 py-4">No entries{active ? ' match these filters' : ' yet'}.</td></tr>}
                  </tbody>
                </table>
                <div className="rule-t mt-1 flex items-center gap-2 pt-3">
                  <span className="t-small ink2">{total ? <>{first}–{Math.min(total, page * PAGE_SIZE)} of <b className="font-[560] text-ink">{total.toLocaleString('en-IN')}</b> entries</> : '0 entries'}
                    {list.data.test_hidden ? <span className="ink3"> · {list.data.test_hidden.toLocaleString('en-IN')} test entries hidden</span> : null}
                    {list.data.test_shown ? <span className="ink3"> · test activity shown</span> : null}</span>
                  <span className="flex-1" />
                  <button className="btn h-8" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Newer entries"><ChevronLeft className="size-4" /> Newer</button>
                  <span className="t-data t-small ink3">{page} / {pages}</span>
                  <button className="btn h-8" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Older entries">Older <ChevronRight className="size-4" /></button>
                </div>
              </>
            )}
        </Card>
      </div>
    </div>
  )
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="flex min-w-0 flex-col gap-1"><span className="t-micro">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(field, 'min-w-0')} style={ring} aria-label={label}>
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

function Result({ r }: { r: Row['result'] }) {
  const s = r === 'ok' ? { label: 'OK', color: 'var(--ns-ink3)', ring: 'var(--ns-line-strong)' }
    : r === 'denied' ? { label: 'Refused', color: 'var(--ns-sodium)', ring: 'var(--ns-sodium)' }
      : { label: 'Failed', color: 'var(--ns-no-record)', ring: 'var(--ns-no-record)' }
  return <span className="t-micro inline-block rounded-[var(--ns-r-hairline)] px-1.5 py-0.5" style={{ color: s.color, boxShadow: `inset 0 0 0 1px ${s.ring}` }}>{s.label}</span>
}

/** the object the row is about: opens it on the map, in Review, Jobs or Settings */
function ObjectLink({ r }: { r: Row }) {
  const ui = useUi.getState()
  const t = r.object_type
  const of = (r.details.of as string | undefined) ?? null
  let go: (() => void) | null = null
  if (r.area && r.object_id && (t === 'building' || t === 'asset' || t === 'unmapped' || (t === 'evidence_photo' && of))) {
    const kind = (t === 'evidence_photo' ? of : t) as 'building' | 'asset' | 'unmapped'
    go = () => ui.openObject({ area: r.area!, kind, id: r.object_id! })
  } else if (t === 'review_item' && r.object_id && r.area) {
    go = () => { if (ui.area !== r.area) ui.setArea(r.area!); ui.sendToReview({ area: r.area!, ids: [Number(r.object_id)], label: `Review item ${r.object_id} (from the audit log)` }) }
  } else if (t === 'job') {
    go = () => ui.go('jobs')
  } else if ((t === 'area' || t === 'report' || r.action === 'access') && r.area && r.action !== 'area.delete') {
    go = () => { if (ui.area !== r.area) ui.setArea(r.area!); ui.go('explore') }
  } else if (t === 'user') {
    go = () => ui.go('settings', 'users')
  }
  if (!go) return null
  return <button className="link t-small inline-flex items-center gap-1" onClick={go} title="Open what this entry is about">Open <ExternalLink className="size-3.5" /></button>
}

function Integrity({ v, onClose }: { v: Verify | { error: string }; onClose: () => void }) {
  if ('error' in v) return <p role="alert" className="t-small mb-4" style={{ color: 'var(--ns-sodium)' }}>Couldn’t check the log: {v.error}</p>
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-[var(--ns-r-control)] px-4 py-3"
      style={{ background: v.intact ? 'var(--ns-bg2)' : 'var(--ns-sodium-soft)', boxShadow: `inset 0 0 0 1px ${v.intact ? 'var(--ns-line-strong)' : 'var(--ns-sodium)'}` }}>
      {v.intact ? <CheckCircle2 className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} /> : <ShieldAlert className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} />}
      <div className="min-w-0 flex-1">
        {v.intact ? <p className="t-body"><b className="font-[600]">Intact: {v.checked.toLocaleString('en-IN')} entries checked.</b> Every entry still matches its hash and links to the one before it.</p>
          : <p className="t-body"><b className="font-[600]">Broken at entry #{v.first_broken!.id}</b> ({when(v.first_broken!.at)}): {v.first_broken!.why}. {(v.checked - 1).toLocaleString('en-IN')} entries before it are intact.</p>}
        <p className="t-small ink3 mt-1">The whole log is checked (one chain for every corporation). Latest chain hash <span className="t-data break-all">{v.last_hash.slice(0, 16)}…</span> — note it down to compare later.</p>
      </div>
      <button className="btn btn-icon" onClick={onClose} aria-label="Close the integrity result"><X /></button>
    </div>
  )
}
