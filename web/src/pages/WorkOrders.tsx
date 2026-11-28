/** D71 Work orders: counts by status, department and zone (+ overdue), a filtered list, and one order's detail with its
 *  timeline and the next steps this user may take; the Revenue notice list in its own tab. Head office sees its whole
 *  corporation, Zonal office its zone (the API decides; Field users have their own page). Routes: #/workorders,
 *  #/workorders/<id>, #/workorders/notices. */
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Camera, Check, ClipboardList, Download, ExternalLink, FileText, ImageOff, Loader2, MapPin, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCan, useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useVisitChecks,
  assignWo, commonWards, confirmWardBulk, confirmWardWo, dayText, deptColor, downloadNotices, draftNotices, dueWo, refreshWo, routeWo, statusWo, STATUS_ORDER, useNotices, useWo, useWoList,
  useWoMeta, whenText, woPhoto, type WoAction, type WoDetail, type WoFilters,
} from '@/api/workorders'
import { Card } from '@/components/Detail'
import { DeptChip, PrioText, RouteLabel, StatusBadge, Timeline, TimelineLink, useAssignees, whoHasIt, WoPlanMini } from '@/components/WorkOrder'
import { DueChip } from '@/components/DueChip'
import { OwnerChip, OwnerSection } from '@/components/AskOwner'
import { useOrgWards } from '@/api/geo'
import { logOpen } from '@/lib/audit'
import { cn, fmt, personLabel, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'

const field = 'h-9 min-w-0 rounded-[var(--ns-r-control)] bg-transparent px-2 outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const ring = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }
const PAGE = 50

export default function WorkOrders() {
  const section = useUi((s) => s.section)
  const go = useUi((s) => s.go)
  const can = useCan()
  const me = useMe().data?.user
  const tab = section === 'notices' ? 'notices' : 'list'
  const openId = section && /^\d+$/.test(section) ? Number(section) : null
  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-[1240px]">
        <div className="t-micro">Work orders · {me?.role === 'head' ? 'Head office' : 'Zonal office'}</div>
        <div className="mt-2 mb-1 flex flex-wrap items-end gap-4">
          <h1 className="t-display">Work orders</h1>
          <VisitChecksChip />
          <span className="flex-1" />
          <div className="flex gap-1" role="tablist" aria-label="View">
            <button role="tab" aria-selected={tab === 'list'} aria-pressed={tab === 'list'} className="btn h-9" onClick={() => go('workorders')}><ClipboardList /> Work orders</button>
            {can.notices && <button role="tab" aria-selected={tab === 'notices'} aria-pressed={tab === 'notices'} data-tab-notices className="btn h-9" onClick={() => go('workorders', 'notices')}><FileText /> Notice list</button>}
          </div>
        </div>
        <p className="t-small ink2 mb-5 max-w-[880px]">
          A likely issue becomes a work order for a department; a field person checks it on site with a photo; Revenue drafts a notice (the owner may object within 15 days) or Electrical fixes it.
          Department names are placeholders to confirm with the corporation.
        </p>
        {tab === 'notices' ? <Notices /> : <List openId={openId} focusConfirm={section === 'confirm'} />}
      </div>
    </div>
  )
}

/** D84: "N visit photos to check" (only when some wait) -> #/visits */
function VisitChecksChip() {
  const q = useVisitChecks()
  const n = q.data?.total ?? 0
  if (!n) return null
  return (
    <button className="btn h-9 gc-rise gc-press" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)', color: 'var(--ns-sodium)' }}
      onClick={() => useUi.getState().go('visits')} data-visit-checks-chip>
      <ImageOff className="size-4" /> {n} visit photo{n === 1 ? '' : 's'} to check</button>
  )
}

// ------------------------------------------------------------------------------------------------ list + detail
function List({ openId, focusConfirm = false }: { openId: number | null; focusConfirm?: boolean }) {
  const me = useMe().data?.user
  const go = useUi((s) => s.go)
  const [f, setF] = useState<WoFilters>({})
  const [page, setPage] = useState(1)
  // D83: a line of the "Today" card opens this list already filtered; the chip says so and clears it
  const preset = useUi((s) => (s.listPreset?.page === 'workorders' ? s.listPreset : null))
  const [from, setFrom] = useState<string | null>(null)
  useEffect(() => {
    if (!preset) return
    setF(preset.filters as WoFilters); setPage(1); setFrom(preset.label)
    useUi.setState({ listPreset: null })
  }, [preset])
  const list = useWoList({ ...f, page, page_size: PAGE })
  const wards = useOrgWards().data
  const all = useWoList({ page_size: 200 })                        // the people the filter offers
  const set = (k: keyof WoFilters, v: string | boolean | undefined) => { setF((x) => ({ ...x, [k]: v || undefined })); setPage(1) }
  const c = list.data?.counts
  const people = useMemo(() => {
    const m = new Map<number, string>()
    for (const w of all.data?.rows ?? []) if (w.assigned_to) m.set(w.assigned_to.id, w.assigned_to.name)
    return [...m.entries()]
  }, [all.data])
  const active = Object.values(f).some(Boolean)
  const total = list.data?.total ?? 0
  return (
    <div className={cn('grid gap-5', openId != null ? 'grid-cols-[minmax(0,1fr)_440px]' : 'grid-cols-1')}>
      <div className="min-w-0">
        {c && (
          <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(104px,1fr))] gap-2" aria-label="Counts by status">
            <CountTile label="All" n={c.total} on={!f.status && !f.overdue} onClick={() => { setF((x) => ({ ...x, status: undefined, overdue: undefined })); setPage(1) }} />
            {STATUS_ORDER.map((s) => { const x = c.by_status.find((y) => y.id === s); return (
              <CountTile key={s} label={TILE[s] ?? x?.label ?? s} title={x?.label} n={x?.n ?? 0} on={f.status === s} onClick={() => set('status', f.status === s ? undefined : s)} />) })}
            <CountTile label="Overdue" n={c.overdue} on={!!f.overdue} alert={c.overdue > 0} onClick={() => set('overdue', !f.overdue)} />
            <CountTile label="No person" title="Needs a person: with the zone office and nobody assigned: no field person covers the finding’s ward for its department (or more than one does)"
              n={c.needs_person ?? 0} on={!!f.needs_person} alert={(c.needs_person ?? 0) > 0} onClick={() => set('needs_person', !f.needs_person)} />
          </div>
        )}
        {from && (f.visited_since || f.flagged || f.escalated || f.overdue || (from.startsWith('Ask: ') && Object.values(f).some(Boolean))) && (
          <div className="gc-rise mb-3 flex flex-wrap items-center gap-2 rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-sodium-soft)' }} role="status" data-from-today>
            {/* D90: a list opened by the assistant says so ("From Ask") */}
            <span className="t-small">{from.startsWith('Ask: ') ? 'From Ask' : 'From Today'}: <b className="font-[600]">{from.replace(/^Ask: /, '')}</b></span>
            <span className="flex-1" />
            <button className="btn h-8" onClick={() => { setF({}); setFrom(null); setPage(1) }}><X className="size-4" /> Show all</button>
          </div>
        )}
        {(c?.confirm_ward ?? 0) > 0 && <ConfirmWardList n={c!.confirm_ward!} focus={focusConfirm} />}
        {focusConfirm && c && !c.confirm_ward && <p className="t-body mb-4 rounded-[var(--ns-r-control)] px-4 py-3" style={ring} data-confirm-none>No order is waiting for its ward.</p>}
        {c && (
          <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2 rounded-[var(--ns-r-control)] px-4 py-3" style={ring} aria-label="Counts by department and zone">
            <div><div className="t-micro mb-1">By department</div>
              <div className="flex flex-wrap gap-x-5 gap-y-1">{c.by_department.map((d) => (
                <button key={d.id} className={cn('cursor-pointer', f.department === d.id && 'underline decoration-[var(--ns-sodium)] underline-offset-4')} onClick={() => set('department', f.department === d.id ? undefined : d.id)}>
                  <DeptChip id={d.id} name={`${d.name} · ${fmt.format(d.n)}`} /></button>))}</div></div>
            {me?.role === 'head' && <div><div className="t-micro mb-1">By zone</div>
              <div className="flex flex-wrap gap-x-5 gap-y-1">{c.by_zone.length ? c.by_zone.map((z) => (
                <button key={z.id} className={cn('t-small cursor-pointer', f.zone === z.id && 'underline decoration-[var(--ns-sodium)] underline-offset-4')} onClick={() => set('zone', f.zone === z.id ? undefined : z.id)}>
                  {z.name} <span className="t-data">{fmt.format(z.n)}</span></button>)) : <span className="t-small ink3">none yet</span>}</div></div>}
          </div>
        )}
        <form className="mb-3 grid grid-cols-[repeat(5,minmax(0,1fr))_auto] items-end gap-2" aria-label="Filter work orders" onSubmit={(e) => e.preventDefault()}>
          <Sel label="Status" value={f.status ?? ''} onChange={(v) => set('status', v)} options={STATUS_ORDER.map((s) => [s, c?.by_status.find((y) => y.id === s)?.label ?? s])} />
          <Sel label="Department" value={f.department ?? ''} onChange={(v) => set('department', v)} options={(c?.by_department ?? []).map((d) => [d.id, d.name ?? d.id])} />
          {me?.role === 'head'
            ? <Sel label="Zone" value={f.zone ?? ''} onChange={(v) => set('zone', v)} options={(c?.by_zone ?? []).map((z) => [z.id, z.name ?? z.id])} />
            : <div className="flex flex-col gap-1"><span className="t-micro">Zone</span><span className="t-small flex h-9 items-center">{me?.zone_name}</span></div>}
          <Sel label="Ward" value={f.ward ?? ''} onChange={(v) => set('ward', v)}
            options={(wards?.wards ?? []).filter((w) => w.has_shape).map((w) => [w.id, `${w.name}${me?.role === 'head' ? ` · ${w.zone_name}` : ''}${c?.by_ward?.find((x) => x.id === w.id) ? ` (${c.by_ward.find((x) => x.id === w.id)!.n})` : ''}`])} />
          <Sel label="Assigned to" value={f.assignee ?? ''} onChange={(v) => set('assignee', v)} options={people.map(([id, n]) => [String(id), n])} />
          <div className="flex items-center gap-3">
            <label className="t-small flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap"><input type="checkbox" checked={!!f.overdue} onChange={(e) => set('overdue', e.target.checked)} className="size-4 accent-[var(--ns-sodium)]" /> Overdue only</label>
            <button type="button" className="btn h-9" disabled={!active} onClick={() => { setF({}); setFrom(null); setPage(1) }}><X className="size-4" /> Clear</button>
          </div>
        </form>
        {list.isPending ? <p className="t-small ink3 rule-t pt-3">Loading…</p> : list.isError ? <p className="t-small ink2 rule-t pt-3">{(list.error as Error).message}</p> : (
          <>
            <table className={cn('w-full table-fixed text-left', list.isFetching && 'opacity-70')} aria-label="Work orders" data-wo-list>
              <colgroup><col className="w-[118px]" /><col /><col className={openId != null ? 'w-[0px]' : 'w-[150px]'} /><col className="w-[72px]" /><col className="w-[150px]" /><col className={openId != null ? 'w-[0px]' : 'w-[170px]'} /><col className="w-[96px]" /></colgroup>
              <thead><tr className="t-micro"><th className="py-2 font-normal">Number</th><th className="py-2 font-normal">What</th>
                <th className="py-2 font-normal">{openId == null && 'Department'}</th><th className="py-2 font-normal">Priority</th><th className="py-2 font-normal">Status</th>
                <th className="py-2 font-normal">{openId == null && 'Assigned to'}</th><th className="py-2 font-normal">Due</th></tr></thead>
              <tbody>
                {list.data.rows.map((w) => (
                  <tr key={w.id} className={cn('rule-t cursor-pointer align-top hover:bg-line', openId === w.id && 'bg-accent-soft')} onClick={() => go('workorders', String(w.id))}
                    style={openId === w.id ? { boxShadow: 'inset 3px 0 0 var(--ns-sodium)' } : undefined}>
                    <td className="t-data whitespace-nowrap py-2.5 pl-2 pr-2 text-[13.5px]"><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: deptColor(w.department) }} aria-hidden />{w.number}</td>
                    <td className="py-2.5 pr-3"><span className="line-clamp-2">{w.title}</span><span className="t-small ink3 block truncate" title={`${w.street ?? '—'}${w.ward_name ? ` · ${w.ward_name}` : ''}`}>{w.street ?? '—'}{w.ward_name ? ` · ${w.ward_name}` : ''}</span></td>
                    <td className="py-2.5 pr-2">{openId == null && <span className="t-small">{w.department_name}</span>}</td>
                    <td className="py-2.5 pr-2"><PrioText p={w.priority} /></td>
                    <td className="py-2.5 pr-2"><StatusBadge s={w.status} label={w.status_label} noDue />
                      {w.onsite_label && <span className="t-small ink3 mt-0.5 block" data-onsite={w.onsite ? 'on' : 'off'}>{w.onsite ? 'on site' : 'off site'}</span>}</td>
                    <td className="py-2.5 pr-2">{openId == null && <><span className={cn('t-small block', !w.assigned_to && 'ink3')}>{whoHasIt(w)}</span><RouteLabel w={w} compact /></>}</td>
                    <td className={cn('t-small py-2.5', w.overdue && 'font-[560]')} style={w.overdue ? { color: 'var(--ns-no-record)' } : undefined}>{dayText(w.due_date)}
                      {w.due && w.due.state !== 'closed' && <DueChip due={w.due} className="mt-1" />}</td>
                  </tr>
                ))}
                {!list.data.rows.length && <tr className="rule-t"><td colSpan={7} className="t-small ink3 py-4">{active ? 'No work orders match these filters.' : 'No work orders yet. Create one from a building, pole or dark stretch on the map, or from a question’s answer.'}</td></tr>}
              </tbody>
            </table>
            <div className="rule-t mt-1 flex items-center gap-2 pt-3">
              <span className="t-small ink2">{total ? <>{(page - 1) * PAGE + 1}–{Math.min(total, page * PAGE)} of <b className="font-[560] text-ink">{fmt.format(total)}</b></> : '0'} work orders · overdue is shown, never stored: past the due date and not closed</span>
              <span className="flex-1" />
              <button className="btn h-8" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <button className="btn h-8" disabled={page * PAGE >= total} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </>
        )}
      </div>
      {openId != null && <Detail id={openId} onClose={() => go('workorders')} />}
    </div>
  )
}

/** D75: "Confirm ward (N)": every order waiting for a person to confirm its ward, in ONE list (not N separate jobs):
 *  one click per row on a ward, or the same ward for the selected rows. Each choice is its own audit row. */
function ConfirmWardList({ n, focus = false }: { n: number; focus?: boolean }) {
  const qc = useQueryClient()
  const q = useWoList({ confirm: true, page_size: 200 })
  const [open, setOpen] = useState(true)
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (focus) box.current?.scrollIntoView({ block: 'start' }) }, [focus])   // D76: the "Confirm ward" app shortcut
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const rows = (q.data?.rows ?? []).filter((w) => w.confirm_ward)
  useEffect(() => { setSel((s) => new Set([...s].filter((id) => rows.some((w) => w.id === id)))) }, [q.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = rows.filter((w) => sel.has(w.id))
  const common = commonWards(chosen)
  const run = async (key: string, ids: number[], ward: { id: string; name: string }) => {
    setBusy(key); setMsg(null)
    try {
      if (ids.length === 1) await confirmWardWo(ids[0], ward.id)
      else await confirmWardBulk(ids, ward.id)
      setMsg({ ok: true, text: `${ward.name} confirmed for ${plural(ids.length, 'work order')}.` })
      setSel(new Set())
      await refreshWo(qc)
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'The server didn’t answer.' }) } finally { setBusy(null) }
  }
  return (
    <section ref={box} className="mb-4 rounded-[var(--ns-r-control)]" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' }} aria-label="Confirm ward" data-confirm-list>
      <button className="flex w-full cursor-pointer items-center gap-2 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <AlertTriangle className="size-4 shrink-0" style={{ color: 'var(--ns-sodium)' }} />
        <b className="shrink-0 text-[15.5px] font-[600]">Confirm ward ({n})</b>
        <span className="t-small ink2 min-w-0 flex-1">On a ward border, or an approximate position: sent to nobody until a ward is chosen.</span>
        <span className="t-small ink3 shrink-0">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="px-4 pb-3">
          {chosen.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-sodium-soft)' }} data-bulk-bar>
              <span className="t-small font-[560]">Same ward for {plural(chosen.length, 'selected order')}:</span>
              {common.length ? common.map((x) => (
                <button key={x.id} className="btn btn-sodium h-8" disabled={!!busy} onClick={() => run('bulk', chosen.map((w) => w.id), x)}>
                  {busy === 'bulk' ? <Loader2 className="animate-spin" /> : <Check className="size-4" />} {x.name}</button>
              )) : <span className="t-small ink2">the selected orders have no ward in common: choose on each row</span>}
              <button className="btn h-8" onClick={() => setSel(new Set())}>Clear</button>
            </div>
          )}
          {q.isPending ? <p className="t-small ink3">Loading…</p> : (
            <table className="w-full table-fixed text-left" aria-label="Orders waiting for their ward">
              <colgroup><col className="w-[36px]" /><col className="w-[110px]" /><col /><col className="w-[260px]" /></colgroup>
              <thead><tr className="t-micro">
                <th className="py-1.5 font-normal"><input type="checkbox" aria-label="Select all" className="size-4 accent-[var(--ns-sodium)]"
                  checked={rows.length > 0 && chosen.length === rows.length} onChange={(e) => setSel(new Set(e.target.checked ? rows.map((w) => w.id) : []))} /></th>
                <th className="py-1.5 font-normal">Number</th><th className="py-1.5 font-normal">What · why</th><th className="py-1.5 font-normal">Ward (one click)</th></tr></thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={w.id} className="rule-t align-top" data-confirm-row={w.number}>
                    <td className="py-2"><input type="checkbox" aria-label={`Select ${w.number}`} className="size-4 accent-[var(--ns-sodium)]" checked={sel.has(w.id)}
                      onChange={(e) => setSel((s) => { const t = new Set(s); if (e.target.checked) t.add(w.id); else t.delete(w.id); return t })} /></td>
                    <td className="t-data py-2 pr-2 text-[13.5px]"><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: deptColor(w.department) }} aria-hidden />{w.number}</td>
                    <td className="py-2 pr-3"><span className="line-clamp-1">{w.title}</span>
                      <span className="t-small ink3 block truncate" title={`${w.street ?? '—'} · ${w.confirm_ward!.text}`}>{w.street ?? '—'} · {w.confirm_ward!.text}</span></td>
                    <td className="py-2"><div className="flex flex-wrap gap-1.5">
                      {w.confirm_ward!.wards.map((x) => (
                        <button key={x.id} className="btn btn-line h-8" disabled={!!busy} onClick={() => run(`row-${w.id}`, [w.id], x)}>
                          {busy === `row-${w.id}` ? <Loader2 className="animate-spin" /> : null}{x.name}</button>
                      ))}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {msg && <p role={msg.ok ? 'status' : 'alert'} className="t-small mt-2" style={{ color: msg.ok ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>{msg.text}</p>}
        </div>
      )}
    </section>
  )
}

/** D72: short tile labels so the counts fit one row at 1366 (the full status name is the tile's tooltip) */
const TILE: Record<string, string> = { open: 'No zone yet', zone: 'With zone', notice_drafted: 'Notice', no_issue: 'No issue' }

function CountTile({ label, n, on, alert, onClick, title }: { label: string; n: number; on: boolean; alert?: boolean; onClick: () => void; title?: string }) {
  return (
    <button onClick={onClick} aria-pressed={on} title={title} className={cn('cursor-pointer rounded-[var(--ns-r-control)] px-3 py-2 text-left transition-colors hover:bg-line', on && 'bg-accent-soft')}
      style={{ boxShadow: `inset 0 0 0 1px ${on ? 'var(--ns-sodium)' : alert ? 'var(--ns-no-record)' : 'var(--ns-line-strong)'}` }}>
      <div className="t-data text-[22px] leading-none" style={alert ? { color: 'var(--ns-no-record)' } : undefined}>{fmt.format(n)}</div>
      <div className="t-small ink2 mt-1 truncate" title={typeof label === 'string' ? label : undefined}>{label}</div>
    </button>
  )
}

function Sel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="flex min-w-0 flex-col gap-1"><span className="t-micro">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={field} style={ring} aria-label={label}>
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

const ACTION_LABEL: Partial<Record<WoAction, string>> = { notice_drafted: 'Draft notice', fixed: 'Mark fixed', closed: 'Close', no_issue: 'No issue found' }

function Detail({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useWo(id)
  useEffect(() => { logOpen({ kind: 'work_order', id: String(id) }) }, [id])     // D70: opening an order is logged
  return (
    <aside className="sticky top-0 max-h-[calc(100vh-228px)] min-w-0 self-start overflow-y-auto rounded-[var(--ns-r-sheet)] px-5 pb-5 pt-4" aria-label="Work order"
      style={{ background: 'var(--ns-bg1)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
      <div className="mb-2 flex items-center gap-2">
        <button className="btn -ml-2 h-8" onClick={onClose}><ArrowLeft className="size-4" /> All</button>
        <span className="flex-1" />
        <button className="btn btn-icon" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      {q.isPending ? <p className="t-small ink3">Loading…</p> : q.isError ? <p className="t-small ink2">{(q.error as Error).message}</p> : <DetailBody w={q.data} />}
    </aside>
  )
}

function DetailBody({ w }: { w: WoDetail }) {
  const qc = useQueryClient()
  const me = useMe().data?.user                      // D85: Ask the owner (offices, not a read-only session)
  // D72: the zone office offers only its own field staff of the order's department; Head office sends to a zone
  const who = useAssignees(null, w.next.includes('assign'), { zone: w.zone_id, department: w.department })
  const zones = useWoMeta().data?.zones ?? []
  const [toZone, setToZone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [errAt, setErrAt] = useState<string | null>(null)      // D2: which action the message belongs to
  const [due, setDue] = useState(w.due_date)
  const [photo, setPhoto] = useState<string | null>(null)
  useEffect(() => { setDue(w.due_date); setPhoto(null); setErr(null); setToZone('') }, [w.id, w.due_date])
  const run = async (key: string, f: () => Promise<unknown>) => {
    setBusy(key); setErr(null)
    try { await f(); await refreshWo(qc) } catch (e) { setErrAt(key); setErr(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(null) }
  }
  const openOnMap = () => {
    const ui = useUi.getState()
    if (w.object_type === 'dark_stretch') { if (ui.area !== w.area) ui.setArea(w.area); ui.go('explore'); return }
    ui.openObject({ area: w.area, kind: w.object_type, id: w.object_id })
  }
  const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-[104px_1fr] items-baseline gap-3 rule-t py-1.5"><span className="t-small ink3">{k}</span><span className="min-w-0">{children}</span></div>)
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2"><span className="t-data text-[15px] font-[600]">{w.number}</span><StatusBadge s={w.status} label={w.status_label} overdue={w.overdue} due={w.due} />
        {w.proof && (w.proof.status === 'verified' || w.proof.review === 'approved') && <span className="tag" style={{ color: 'var(--ns-discrepancy)' }}>Verified ✓</span>}
        {w.proof?.flagged && <button className="tag" style={{ color: 'var(--ns-sodium)' }} onClick={() => useUi.getState().go('visits', String(w.id))}>Photo to check</button>}
        {w.owner && (w.owner.status === 'confirmed' || w.owner.status === 'disputed') && <OwnerChip o={w.owner} />}</div>
      <h2 className="t-title mt-1.5" style={{ fontSize: 19 }}>{w.title}</h2>
      <p className="t-small ink2 mt-0.5">{w.street ?? '—'} · {w.zone_name} zone</p>
      <div className="mt-3">
        <Row k="Department"><DeptChip id={w.department} name={w.department_name} /></Row>
        <Row k="Finding">{w.kind_label}{w.findings.length > 1 ? <span className="ink3"> (+{w.findings.length - 1} more)</span> : ''}</Row>
        <Row k="Priority"><PrioText p={w.priority} /> <span className="t-small ink3">from {w.priority_source}</span></Row>
        <Row k="Zone">{w.status === 'open' ? <span className="ink3">waiting to be sent to a zone</span>
          : <>{w.zone_name}{w.zone_assigned_by && <span className="t-small ink3"> · sent by {w.zone_assigned_by}{w.zone_assigned_at ? `, ${whenText(w.zone_assigned_at)}` : ''}</span>}</>}</Row>
        <Row k="Assigned to">{w.assigned_to ? <>{w.assigned_to.name}{w.assigned_to.title ? ` · ${w.assigned_to.title}` : ''}{w.assigned_by && <span className="t-small ink3 block">by {w.assigned_by}{w.assigned_at ? `, ${whenText(w.assigned_at)}` : ''}</span>}</>
          : <span className="ink3">{w.status === 'zone' ? `not yet: with ${w.zone_name} zone office` : 'not assigned'}</span>}</Row>
        <Row k="Ward">{w.ward_name ? <>{w.ward_name}<span className="t-small ink3">{w.ward_confirmed_by
          ? ` · confirmed by ${w.ward_confirmed_by}${w.ward_confirmed_at ? `, ${whenText(w.ward_confirmed_at)}` : ''}`
          : w.confirm_ward ? ' · placed there; a person confirms it (below)' : ' · the ward holding the finding'}</span></>
          : <span className="ink3">no ward (outside every ward, or no ward boundaries)</span>}</Row>
        <Row k="Routing"><RouteLabel w={w} /></Row>
        <Row k="Due"><span style={w.overdue ? { color: 'var(--ns-no-record)', fontWeight: 560 } : undefined}>{dayText(w.due_date)}</span>
          {w.due && <span className="t-small ink2 block">{w.due.state === 'overdue' ? `${w.due.label}${w.due.step_label ? ` · ${w.due.step_label.toLowerCase()}` : ''}` : w.due.state === 'on_track' ? `on track · ${w.due.hint}` : w.due.label}</span>}</Row>
        <Row k="Created">{whenText(w.created_at)} · {w.created_by ?? '—'}</Row>
        {w.sample_note && <Row k="Source"><span className="t-small ink3">{w.sample_note}</span></Row>}
      </div>
      <div className="mt-3 rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-bg2)' }}>
        <div className="t-micro mb-0.5">What to check on site</div><p className="t-body">{w.check}</p>
      </div>
      <div className="mt-3"><WoPlanMini w={w} height={200} /></div>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <button className="btn btn-line h-8" onClick={openOnMap}><MapPin className="size-4" /> Open on the map</button>
        <TimelineLink area={w.area} kind={w.object_type} id={w.object_id} />
      </div>
      <OwnerSection w={w} canAsk={(me?.role === 'head' || me?.role === 'zonal') && !me?.demo} />

      {w.field_result && (
        <section className="mt-4"><h3 className="t-micro mb-1">Field visit</h3>
          <Row k="Result"><b className="font-[560]">{w.field_result_label}</b></Row>
          {w.onsite_label && <Row k="On site"><span data-onsite={w.onsite ? 'on' : 'off'} style={{ color: w.onsite ? 'var(--ns-discrepancy)' : undefined, fontWeight: 560 }}>{w.onsite ? 'Answered on site ✓' : 'Answered off site'}</span>
            <span className="t-small ink3 block">{w.onsite_m != null ? `${w.onsite_m} m from it when answering (on site = within ${w.onsite_rule_m} m)` : 'no location from the phone'}</span></Row>}
          {w.field_details_text && <Row k={w.proof ? 'Seen' : 'What differs'}>{w.field_details_text}</Row>}
          {w.proof && <Row k="Proof">{/* D84: GPS gate + the local photo check */}
            <b className="font-[560]" style={{ color: w.proof.status === 'verified' || w.proof.review === 'approved' ? 'var(--ns-discrepancy)' : w.proof.flagged ? 'var(--ns-sodium)' : undefined }}>{w.proof.label}</b>
            <span className="t-small ink3 block">{[w.proof.reason, w.proof.front_m != null ? `${w.proof.front_m} m from the front` : null, w.proof.weak_gps ? 'weak GPS' : null].filter(Boolean).join(' · ')}</span></Row>}
          <Row k="By">{w.visited_by} · {whenText(w.visited_at)}</Row>
          {w.field_note && <Row k="Note">{w.field_note}</Row>}
          <Row k="Location">{w.gps ? <span className="t-data text-[13px]">{w.gps.lat.toFixed(5)}, {w.gps.lon.toFixed(5)}{w.gps.accuracy_m != null ? ` ±${Math.round(w.gps.accuracy_m)} m` : ''}</span> : <span className="ink3">not recorded (optional)</span>}</Row>
          {w.photo_taken_at && <Row k="Photo taken">{whenText(w.photo_taken_at)}</Row>}
          {w.has_photo && (photo ? <img src={photo} alt={`Field photo of ${w.number}`} className="mt-2 w-full rounded-[var(--ns-r-control)]" />
            : <button className="btn btn-line mt-2 h-8" disabled={busy === 'photo'} onClick={() => run('photo', async () => setPhoto((await woPhoto(w.id)).url))}>
              {busy === 'photo' ? <Loader2 className="animate-spin" /> : <Camera className="size-4" />} Show the field photo</button>)}
        </section>
      )}
      {w.notice_no && (
        <section className="mt-4"><h3 className="t-micro mb-1">Notice</h3>
          <Row k="Notice no."><span className="t-data">{w.notice_no}</span></Row>
          <Row k="Notice date">{dayText(w.notice_date)}</Row>
          <Row k="Objection by">{dayText(w.objection_due)} <span className="t-small ink3">(15 days)</span></Row>
        </section>
      )}

      {w.next.length > 0 && (
        <section className="mt-4" aria-label="Next steps"><h3 className="t-micro mb-1.5">Next step</h3>
          {w.next.includes('confirm_ward') && w.confirm_ward && (
            <div className="mb-3 rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' }} data-confirm-ward>
              <p className="t-small"><b className="font-[600]">{w.confirm_ward.text}</b></p>
              <p className="t-small ink2 mt-0.5">{w.confirm_ward.kind === 'border'
                ? 'It lies close to the ward border, so it is not sent to anyone automatically. Pick the ward it belongs to:'
                : 'Its position is approximate, so it is not sent to anyone automatically. Pick the ward it belongs to:'}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {w.confirm_ward.wards.map((x) => (
                  <button key={x.id} className="btn btn-sodium h-9" disabled={!!busy} onClick={() => run('ward', () => confirmWardWo(w.id, x.id))}>
                    {busy === 'ward' ? <Loader2 className="animate-spin" /> : <Check className="size-4" />} {x.name}</button>
                ))}
              </div>
            </div>
          )}
          {w.next.includes('route') && (
            <div className="mb-2 flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1"><span className="t-small ink3">{w.status === 'open' ? 'Send to a zone' : 'Send to another zone'}</span>
                <select className={cn(field, 'w-full')} style={ring} value={toZone} disabled={busy === 'route'} aria-label="Send to zone" onChange={(e) => setToZone(e.target.value)}>
                  <option value="">Choose a zone</option>
                  {zones.filter((z) => w.status === 'open' || z.id !== w.zone_id).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                </select></label>
              <button className="btn btn-solid h-9" disabled={!toZone || busy === 'route'} onClick={() => run('route', () => routeWo(w.id, toZone))}>
                {busy === 'route' ? <Loader2 className="animate-spin" /> : <Check className="size-4" />} Send</button>
            </div>
          )}
          {w.next.includes('assign') && (
            <label className="mb-2 flex flex-col gap-1"><span className="t-small ink3">Assign to {w.department_name} field staff of {w.zone_name} zone</span>
              {/* R2: an owner-confirmed order (no visit) is assigned again only to send it for a visit: nobody is pre-chosen.
                  D4: a placeholder when nobody has it; the person who has it is the current value ("Not assigned" clears it).
                  D2: the reason of any refusal shows under the control (e.g. "Already assigned to …") */}
              <select className={cn(field, 'w-full')} style={ring} value={w.status === 'visited' || !w.assigned_to ? '' : w.assigned_to.id} disabled={busy === 'assign'} aria-label="Assign to"
                onChange={(e) => { const v = e.target.value; if (v) run('assign', () => assignWo(w.id, v === 'none' ? null : Number(v))) }}>
                <option value="" disabled>Choose a field officer…</option>
                {w.assigned_to && w.status === 'assigned' && <option value="none">Not assigned</option>}
                {w.assigned_to && !(who.data?.users ?? []).some((u) => u.id === w.assigned_to!.id) && <option value={w.assigned_to.id}>{w.assigned_to.name}</option>}
                {(who.data?.users ?? []).map((u) => <option key={u.id} value={u.id}>{personLabel(u)}</option>)}
              </select>
              {err && errAt === 'assign' && <span role="alert" className="t-small" style={{ color: 'var(--ns-no-record)' }} data-assign-error>{err}</span>}</label>
          )}
          {w.next.includes('due') && (
            <div className="mb-2 flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1"><span className="t-small ink3">Due date</span>
                <input type="date" className={cn(field, 'w-full')} style={ring} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" /></label>
              <button className="btn btn-line h-9" disabled={due === w.due_date || busy === 'due'} onClick={() => run('due', () => dueWo(w.id, due))}>Save</button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(['notice_drafted', 'fixed', 'closed', 'no_issue'] as WoAction[]).filter((a) => w.next.includes(a)).map((a) => (
              <button key={a} className={cn('btn h-9', a === 'no_issue' ? 'btn-line' : 'btn-solid')} disabled={!!busy} onClick={() => run(a, () => statusWo(w.id, a))}>
                {busy === a ? <Loader2 className="animate-spin" /> : a === 'no_issue' ? <X className="size-4" /> : <Check className="size-4" />} {ACTION_LABEL[a]}</button>
            ))}
          </div>
          {w.status === 'assigned' && <p className="t-small ink3 mt-2">Waiting for {w.assigned_to?.name ?? 'the field person'} to visit and answer.</p>}
          {w.status === 'zone' && !w.next.includes('assign') && <p className="t-small ink3 mt-2">Waiting for {w.zone_name} zone office to assign it to its field staff.</p>}
          {w.status === 'visited' && w.department === 'revenue' && w.field_result === 'confirmed' && <p className="t-small ink3 mt-2">Or draft it with the others on the Notice list.</p>}
        </section>
      )}
      {err && errAt !== 'assign' && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      <section className="mt-5"><h3 className="t-micro mb-2">Timeline</h3><Timeline events={w.timeline} />
        <p className="t-small ink3">Every step is also in the audit log.</p></section>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ notice list
function Notices() {
  const me = useMe().data?.user
  const qc = useQueryClient()
  const go = useUi((s) => s.go)
  const counts = useWoList({ page_size: 1 }, me?.role === 'head').data?.counts
  const [zone, setZone] = useState<string | null>(null)
  const z = me?.role === 'zonal' ? me.zone_id : zone ?? counts?.by_zone[0]?.id ?? null
  const [stage, setStage] = useState<'ready' | 'drafted'>('ready')
  const doc = useNotices(z, stage, me?.role === 'zonal' || !!z)
  const ready = useNotices(z, 'ready', me?.role === 'zonal' || !!z)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const meta = useWoMeta().data
  const draft = async () => {
    setBusy('draft'); setMsg(null)
    try { const r = await draftNotices(me?.role === 'zonal' ? null : z); await refreshWo(qc); setConfirm(false); setStage('drafted')
      setMsg(`Drafted ${plural(r.drafted.length, 'notice')} dated ${dayText(r.notice_date)}; objection by ${dayText(r.objection_due)}.`) }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(null) }
  }
  const exp = async (ext: 'pdf' | 'xlsx') => {
    setBusy(ext); setMsg(null)
    try { await downloadNotices(me?.role === 'zonal' ? null : z, stage, ext) } catch (e) { setMsg(`Couldn’t download (${(e as Error).message}).`) } finally { setBusy(null) }
  }
  const nReady = ready.data?.rows.length ?? 0
  return (
    <Card id="notices" eyebrow={`${meta?.departments.find((d) => d.id === 'revenue')?.name ?? 'Revenue'} section`}
      title={<span className="flex flex-wrap items-center gap-3">Notice list{doc.data ? ` · ${doc.data.zone_name} zone` : ''}
        <span className="flex-1" />
        <button className="btn btn-line h-9" disabled={!!busy || !doc.data} onClick={() => exp('pdf')}>{busy === 'pdf' ? <Loader2 className="animate-spin" /> : <Download className="size-4" />} PDF</button>
        <button className="btn btn-line h-9" disabled={!!busy || !doc.data} onClick={() => exp('xlsx')}>{busy === 'xlsx' ? <Loader2 className="animate-spin" /> : <Download className="size-4" />} Excel</button></span>}
      lead={<>Work orders whose field visit <b className="font-[560] text-ink">confirmed</b> the finding and that are <b className="font-[560] text-ink">Visited</b>. Objection due = notice date + {doc.data?.objection_days ?? 15} days. Assessment numbers come from the register (sample data); owner names are not shown.</>}>
      <div role="note" className="mb-4 flex items-start gap-2.5 rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' }}>
        <AlertTriangle className="mt-0.5 size-4 shrink-0 sodium" /><p className="t-small"><b className="font-[600]">{doc.data?.header ?? 'Draft — for officer review. Register: sample data (no real register provided).'}</b></p>
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        {me?.role === 'head' && (
          <label className="flex flex-col gap-1"><span className="t-micro">Zone</span>
            <select className={field} style={ring} value={z ?? ''} onChange={(e) => setZone(e.target.value)} aria-label="Zone">
              {(counts?.by_zone ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select></label>
        )}
        <div className="flex gap-1" role="group" aria-label="Stage">
          <button className="btn h-9" aria-pressed={stage === 'ready'} onClick={() => setStage('ready')}>Ready to draft{ready.data ? ` · ${nReady}` : ''}</button>
          <button className="btn h-9" aria-pressed={stage === 'drafted'} onClick={() => setStage('drafted')}>Drafted</button>
        </div>
        <span className="flex-1" />
        {stage === 'ready' && nReady > 0 && (confirm ? (
          <span className="flex items-center gap-2"><span className="t-small">Draft {plural(nReady, 'notice')} dated today?</span>
            <button className="btn btn-solid h-9" disabled={busy === 'draft'} onClick={draft}>{busy === 'draft' ? <Loader2 className="animate-spin" /> : <Check className="size-4" />} Yes, draft</button>
            <button className="btn h-9" onClick={() => setConfirm(false)}>Cancel</button></span>
        ) : <button className="btn btn-sodium h-9" onClick={() => setConfirm(true)}><FileText className="size-4" /> Draft notices</button>)}
      </div>
      {msg && <p role="status" className="t-small mb-3" style={{ color: 'var(--ns-sodium)' }}>{msg}</p>}
      {doc.isPending ? <p className="t-small ink3">Loading…</p> : doc.isError ? <p className="t-small ink2">{(doc.error as Error).message}</p> : (
        <table className="w-full table-fixed text-left" aria-label="Notice list">
          <colgroup><col className="w-[176px]" /><col className="w-[136px]" /><col className="w-[180px]" /><col /><col className="w-[170px]" /><col className="w-[84px]" /><col className="w-[118px]" /></colgroup>
          <thead><tr className="t-micro"><th className="py-2 font-normal">Notice no.</th><th className="py-2 font-normal">Assessment no.<br /><span className="normal-case tracking-normal">synthetic</span></th>
            <th className="py-2 font-normal">Street</th><th className="py-2 font-normal">Finding</th><th className="py-2 font-normal">Field-verified</th>
            <th className="py-2 font-normal">Evidence</th><th className="py-2 font-normal">Objection due</th></tr></thead>
          <tbody>
            {doc.data.rows.map((r) => (
              <tr key={r.id} className="rule-t align-top">
                <td className="py-2.5 pr-2"><span className="t-data text-[13.5px]">{r.notice_no}</span>
                  <span className="t-small ink3 block">{r.proposed ? 'proposed' : dayText(r.notice_date)} · <span className="whitespace-nowrap">{r.work_order}</span></span></td>
                <td className="py-2.5 pr-2">{r.assessment_no ? <span className="t-data text-[13.5px]">{r.assessment_no}</span> : <span className="t-small ink3">new (not in the register)</span>}</td>
                <td className="t-small py-2.5 pr-2">{r.street ?? '—'}</td>
                <td className="py-2.5 pr-3"><span className="line-clamp-3">{r.finding}</span></td>
                <td className="t-small py-2.5 pr-2">{r.verified_by}<span className="ink3 block">{dayText(r.verified_on)}</span></td>
                <td className="py-2.5 pr-2"><button className="link t-small inline-flex items-center gap-1" onClick={() => go('workorders', String(r.id))}>Open <ExternalLink className="size-3.5" /></button>
                  {r.has_photo && <span className="t-small ink3 block">photo</span>}</td>
                <td className="py-2.5"><span className="t-small font-[560]">{dayText(r.objection_due)}</span><span className="t-small ink3 block">notice + 15 days</span></td>
              </tr>
            ))}
            {!doc.data.rows.length && <tr className="rule-t"><td colSpan={7} className="t-small ink3 py-4">{stage === 'ready' ? 'Nothing ready: a work order joins this list when its field visit confirmed the finding.' : 'No notices drafted yet in this zone.'}</td></tr>}
          </tbody>
        </table>
      )}
    </Card>
  )
}
