/** D71 work orders, the pieces used in several places: the status badge (with "Overdue", which is computed, never
 *  stored), the department chip, the drawer's "Work order" section ("Create work order" or the open order), the bulk
 *  "Create work orders for these N" button with its preview, the small plan and the timeline. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { ClipboardList, ClipboardPlus, History, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useCan, useMe } from '@/api/auth'
import { useAreaWards } from '@/api/geo'
import { api, ApiError } from '@/api/client'
import {
  bulkWo, createWo, dayText, deptColor, refreshWo, useWoForObject, useWoMap, useWoMeta, whenText,
  type BulkPreview, type TimelineEvent, type WoDetail, type WoObject, type WorkOrder,
} from '@/api/workorders'
import { cn, fmt, personLabel, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { GeoMini, type MiniLine, type MiniPoint, type MiniPolygon } from './GeoMini'
import { tlSection, type DueState } from '@/api/deadlines'
import { DueChip } from './DueChip'

const TONE: Record<string, string> = {
  open: 'var(--ns-ink2)', zone: 'var(--ns-ink)', assigned: 'var(--ns-sodium)', visited: 'var(--ns-discrepancy)', notice_drafted: 'var(--ns-no-record)',
  fixed: 'var(--ns-discrepancy)', closed: 'var(--ns-ink3)', no_issue: 'var(--ns-ink3)',
}

/** the status, and (D82) the due chip: On track / Due soon / N days late; `noDue` when the row shows it elsewhere */
export function StatusBadge({ s, label, overdue, due, noDue = false }: { s: string; label: string; overdue?: boolean; due?: DueState | null; noDue?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="t-micro inline-block whitespace-nowrap rounded-[var(--ns-r-hairline)] px-1.5 py-0.5" style={{ color: TONE[s] ?? 'var(--ns-ink2)', boxShadow: `inset 0 0 0 1px ${TONE[s] ?? 'var(--ns-line-strong)'}` }}>{label}</span>
      {!noDue && (due ? <DueChip due={due} />
        : overdue && <span className="t-micro inline-block whitespace-nowrap rounded-[var(--ns-r-hairline)] px-1.5 py-0.5" style={{ background: 'var(--ns-no-record)', color: 'var(--ns-bg0)' }}>Overdue</span>)}
    </span>
  )
}

/** D82: the small "View timeline" link (the drawer, a work order): opens the Property timeline page on this object */
export function TimelineLink({ area, kind, id, className }: { area: string | null; kind: 'building' | 'asset' | 'dark_stretch'; id: string; className?: string }) {
  const can = useCan()
  if (!can.timeline || !area) return null
  return (
    <button className={cn('link t-small inline-flex items-center gap-1.5', className)} data-timeline-link
      onClick={() => useUi.getState().go('timeline', tlSection(kind, area, id))}>
      <History className="size-4" /> View timeline
    </button>
  )
}

export function DeptChip({ id, name }: { id: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap t-small">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: deptColor(id) }} aria-hidden />{name}
    </span>
  )
}

export const PRIO_TONE: Record<string, string> = { High: 'var(--ns-no-record)', Medium: 'var(--ns-sodium)', Low: 'var(--ns-ink3)' }
export const PrioText = ({ p }: { p: string }) => <span className="t-small font-[560]" style={{ color: PRIO_TONE[p] }}>{p}</span>

const field = 'h-9 w-full min-w-0 rounded-[var(--ns-r-control)] bg-transparent px-2.5 outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const ring = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }

/** Field users of the area's zone, or (D72) of a work order's zone and department (Head / Zonal only) */
export function useAssignees(area: string | null, enabled = true, by: { zone?: string | null; department?: string | null } = {}) {
  const q = new URLSearchParams(by.zone ? { zone: by.zone } : area ? { area } : {})
  if (by.department) q.set('department', by.department)
  return useQuery({
    queryKey: ['assignees', area, by.zone ?? null, by.department ?? null], enabled: enabled && !!(area || by.zone), staleTime: 60_000,
    queryFn: () => api<{ zone_name: string | null; department_name: string | null; users: { id: number; name: string; title: string | null }[] }>(`/org/assignees?${q}`),
  })
}

/** "North Bill Collector 1 (demo)" / "with North zone office" / "waiting for a zone" */
export const whoHasIt = (w: WorkOrder) => w.assigned_to ? w.assigned_to.name
  : w.status === 'zone' ? `with ${w.zone_name} zone office` : w.status === 'open' ? 'waiting for a zone' : 'not assigned'

/** geo-admin: how an order was routed: "auto: Ward 29 · Revenue" (the ward + department rule), "chosen by …", or why
 *  it needs a person (the zonal office's list) */
export function RouteLabel({ w, compact = false }: { w: WorkOrder; compact?: boolean }) {
  if (w.needs_person) return compact
    ? <span className="t-micro block" style={{ color: 'var(--ns-no-record)' }} title={w.needs_person}>{w.confirm_ward ? 'confirm ward' : 'needs a person'}</span>
    : <span className="t-small block"><b className="font-[560]" style={{ color: 'var(--ns-no-record)' }}>Needs a person.</b> <span className="ink2">{w.needs_person}</span></span>
  if (!w.route_rule) return compact ? null : <span className="t-small ink3">{w.status === 'open' ? 'not sent to a zone yet' : 'by hand (made before automatic routing)'}</span>
  return (
    <span className={cn('t-micro inline-block rounded-[var(--ns-r-hairline)] px-1.5 py-0.5', compact && 'mt-0.5')} data-route-rule
      title={w.auto ? 'Chosen automatically: the one field person of this department who covers the finding’s ward' : undefined}
      style={w.auto ? { color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' } : { color: 'var(--ns-ink2)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
      {w.route_rule}</span>
  )
}

const addDays = (iso: string, d: number) => { const t = new Date(`${iso}T00:00:00`); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA') }

/** the drawer's "Work order" section: the object's open order (a link), or "Create work order" when the user may */
export function WorkOrderSection({ area, type, id, kinds }: { area: string | null; type: WoObject; id: string; kinds: string[] }) {
  const can = useCan()
  const offline = useUi((s) => s.offline)
  const list = useWoForObject(area, type, id, !!can.workorders && !offline)
  const [open, setOpen] = useState(false)
  if (!can.workorders || offline || !kinds.length) return null
  const current = list.data?.rows.find((w) => w.status !== 'closed' && w.status !== 'no_issue') ?? null
  const last = list.data?.rows[0] ?? null
  return (
    <section className="mt-5" aria-label="Work order">
      <div className="mb-1 flex items-center justify-between gap-2"><h3 className="t-micro">Work order</h3></div>
      {list.isPending ? <p className="t-small ink3">Checking for an open work order…</p>
        : current ? <WoLink w={current} />
          : open ? <CreateForm area={area!} type={type} id={id} kinds={kinds} onDone={() => setOpen(false)} />
            : (
              <div className="flex flex-wrap items-center gap-3">
                {can.create_workorders
                  ? <button className="btn btn-sodium" onClick={() => setOpen(true)} data-create-wo><ClipboardPlus /> Create work order</button>
                  : <p className="t-small ink3">No open work order.</p>}
                {last && <span className="t-small ink3">Last: <button className="link" onClick={() => useUi.getState().go('workorders', String(last.id))}>{last.number}</button> ({last.status_label})</span>}
              </div>
            )}
    </section>
  )
}

function WoLink({ w }: { w: WorkOrder }) {
  return (
    <button onClick={() => useUi.getState().go('workorders', String(w.id))}
      className="flex w-full cursor-pointer items-start gap-3 rounded-[var(--ns-r-control)] px-3 py-2.5 text-left hover:bg-line" style={ring}>
      <ClipboardList className="mt-0.5 size-4 shrink-0" style={{ color: deptColor(w.department) }} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className="t-data font-[560]">{w.number}</span><StatusBadge s={w.status} label={w.status_label} overdue={w.overdue} due={w.due} /></span>
        <span className="t-small ink2 block">{w.department_name} · due {dayText(w.due_date)} · {whoHasIt(w)}</span>
      </span>
      <span className="t-small sodium">Open</span>
    </button>
  )
}

/** D72: Head office sends the new order to a zone; the zonal office may name one of its Field staff of the department */
function CreateForm({ area, type, id, kinds, onDone }: { area: string; type: WoObject; id: string; kinds: string[]; onDone: () => void }) {
  const qc = useQueryClient()
  const meta = useWoMeta().data
  const head = useMe().data?.user?.role === 'head'
  const areaZone = useAssignees(area, head).data
  const depts = (meta?.departments ?? []).filter((d) => d.kinds.some((k) => kinds.includes(k)))
  const auto = depts.find((d) => !d.optional) ?? depts[0]
  const [dept, setDept] = useState<string>('')
  const d = depts.find((x) => x.id === dept) ?? auto
  const who = useAssignees(area, !head && !!d, { department: d?.id })
  const [assignee, setAssignee] = useState('')
  const [zone, setZone] = useState('')
  const zones = meta?.zones ?? []
  // geo-admin: the finding's ward (the server's exact placement): the order goes to that ward's zone and, automatically,
  // to the one field person of the department who covers the ward
  const aw = useAreaWards(area).data
  const pk = type === 'dark_stretch' ? 'dark_stretch' : type
  const place = aw?.objects[`${pk}:${id}`]
  const wardZone = place?.ward ? aw?.by_ward.find((x) => x.id === place.ward)?.zone ?? null : null
  const defZone = place?.ward ? '' : zones.find((z) => z.name === areaZone?.zone_name)?.id ?? ''
  const z = zone || defZone
  useEffect(() => setAssignee(''), [d?.id])
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (meta && d) setDue(addDays(meta.today, d.due_days)) }, [meta, d?.id])   // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true); setErr(null)
    try {
      const w = await createWo({ area, object_type: type, object_id: id, department: d?.id, due_date: due || undefined,
        ...(head ? { zone_id: z || undefined } : { assigned_to: assignee ? Number(assignee) : null }) })
      await refreshWo(qc)
      onDone()
      useUi.getState().go('workorders', String(w.id))
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(false) }
  }
  if (!meta) return <p className="t-small ink3">Loading…</p>
  return (
    <div className="rounded-[var(--ns-r-control)] p-3" style={ring} aria-label="Create work order">
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2 flex flex-col gap-1"><span className="t-micro">Department</span>
          <select className={field} style={ring} value={d?.id ?? ''} onChange={(e) => setDept(e.target.value)} aria-label="Department">
            {depts.map((x) => <option key={x.id} value={x.id}>{x.name}{x.optional ? ' (optional: building-plan check)' : ''}</option>)}
          </select></label>
        {head ? (
          <label className="flex flex-col gap-1"><span className="t-micro">Send to zone</span>
            <select className={field} style={ring} value={z} onChange={(e) => setZone(e.target.value)} aria-label="Send to zone">
              {place?.ward ? <option value="">{wardZone} (Ward {place.number}: automatic)</option> : !z && <option value="">Choose a zone</option>}
              {zones.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select></label>
        ) : (
          <label className="flex flex-col gap-1"><span className="t-micro">Assign to</span>
            <select className={field} style={ring} value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assign to">
              <option value="">{place?.ward ? `Automatic (who covers Ward ${place.number})` : 'Not yet'}</option>
              {(who.data?.users ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select></label>
        )}
        <label className="flex flex-col gap-1"><span className="t-micro">Due</span>
          <input type="date" className={field} style={ring} value={due} min={meta.today} onChange={(e) => setDue(e.target.value)} aria-label="Due date" /></label>
      </div>
      <p className="t-small ink3 mt-2">Default due date: {d?.due_days} days ({d?.name}). {place?.ward
        ? `This finding lies in Ward ${place.number}: the order goes to the ${d?.name ?? ''} field person who covers it; if nobody (or more than one) does, it waits in the zone office’s “Needs a person” list.`
        : place ? 'This finding is in no ward: the zone office assigns it by hand.'
          : head ? 'The zone office assigns it to its own field staff.'
            : who.data && !who.data.users.length ? `No ${d?.name ?? ''} field staff in ${who.data.zone_name ?? 'this'} zone yet.` : `Only ${d?.name ?? ''} field staff are offered.`}</p>
      {err && <p role="alert" className="t-small mt-1" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      <div className="mt-2 flex gap-2">
        <button className="btn btn-solid" onClick={go} disabled={busy || !d || (head && !z && !place?.ward)}>{busy ? <Loader2 className="animate-spin" /> : <ClipboardPlus />} {head ? 'Create and send' : 'Create'}</button>
        <button className="btn" onClick={onDone}>Cancel</button>
      </div>
    </div>
  )
}

/** "Create work orders for these N" (a question's result, a key number's list): a preview first */
export function BulkButton({ area, items, label }: { area: string | null; items: { object_type: WoObject; object_id: string }[]; label: string }) {
  const can = useCan()
  const offline = useUi((s) => s.offline)
  const [open, setOpen] = useState(false)
  if (!can.create_workorders || offline || !area || !items.length) return null
  return (
    <>
      <button className="btn btn-line" onClick={() => setOpen(true)} title="See a preview first: by department, and what is skipped" data-bulk-create>
        <ClipboardPlus /> Create work orders for {items.length === 1 ? 'this 1' : `these ${fmt.format(items.length)}`}
      </button>
      <AnimatePresence>{open && <BulkDialog area={area} items={items} label={label} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  )
}

export function BulkDialog({ area, items, label, onClose }: { area: string; items: { object_type: WoObject; object_id: string }[]; label: string; onClose: () => void }) {
  const qc = useQueryClient()
  const head = useMe().data?.user?.role === 'head'
  const zones = useWoMeta().data?.zones ?? []
  const [zone, setZone] = useState('')
  const [assignee, setAssignee] = useState('')
  const [pv, setPv] = useState<BulkPreview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<BulkPreview | null>(null)
  useEffect(() => {
    let live = true
    bulkWo({ area, items, preview: true }).then((r) => live && setPv(r)).catch((e) => live && setErr(e instanceof ApiError ? e.message : 'The server didn’t answer.'))
    return () => { live = false }
  }, [area, items])
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  // D72: "assign all to" only when every new order is for one department (its staff only); Head office picks a zone
  const oneDept = pv && pv.by_department.length === 1 ? pv.by_department[0] : null
  const who = useAssignees(area, !head && !!oneDept, { department: oneDept?.id })
  const byWard = !!pv?.by_zone?.length && (pv.auto_assigned ?? 0) + (pv.needs_person ?? 0) > 0
  const z = zone || (byWard ? '' : zones.find((x) => x.id === pv?.zone_id)?.id || '')
  const create = async () => {
    setBusy(true); setErr(null)
    try { setDone(await bulkWo({ area, items, preview: false, ...(head ? { zone_id: z || undefined } : { assigned_to: assignee ? Number(assignee) : null }) })); await refreshWo(qc) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(false) }
  }
  return (
    <motion.div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 62%, transparent)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-label="Create work orders" className="sheet w-full max-w-[560px] p-5" onClick={(e) => e.stopPropagation()}
        initial={{ y: 12 }} animate={{ y: 0 }}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="t-micro">Create work orders · preview</div>
            <h2 className="t-title mt-1" style={{ fontSize: 20 }}>{label}</h2>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        {!pv && !err && <p className="t-small ink3 mt-4 flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Checking {plural(items.length, 'object')}…</p>}
        {pv && !done && (
          <>
            <p className="t-body mt-4"><span className="t-data text-[18px]">{fmt.format(pv.will_create)}</span> new work order{pv.will_create === 1 ? '' : 's'} of {fmt.format(items.length)}:</p>
            <ul className="mt-2 space-y-1.5" aria-label="By department">
              {pv.by_department.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 rounded-[var(--ns-r-control)] px-3 py-2" style={ring}>
                  <DeptChip id={d.id} name={d.name} /><span className="t-small ink2"><span className="t-data text-ink">{fmt.format(d.n)}</span> · due {dayText(d.due_date)}</span>
                </li>
              ))}
              {!pv.by_department.length && <li className="t-small ink3">Nothing new to create.</li>}
            </ul>
            {(pv.skipped_duplicates > 0 || pv.skipped_nothing > 0) && (
              <div className="mt-3">
                <p className="t-small ink2">Skipped: {pv.skipped_duplicates > 0 && <><b className="font-[560]">{pv.skipped_duplicates}</b> already {pv.skipped_duplicates === 1 ? 'has' : 'have'} an open work order</>}
                  {pv.skipped_duplicates > 0 && pv.skipped_nothing > 0 && ' · '}{pv.skipped_nothing > 0 && <><b className="font-[560]">{pv.skipped_nothing}</b> with nothing to act on</>}.</p>
                <ul className="t-small ink3 mt-1 max-h-[96px] list-disc overflow-y-auto pl-5">
                  {Object.entries(pv.skipped.reduce<Record<string, number>>((m, s) => { m[s.reason] = (m[s.reason] ?? 0) + 1; return m }, {}))
                    .map(([reason, n]) => <li key={reason}>{n > 1 ? `${n} × ` : ''}{reason}</li>)}
                </ul>
              </div>
            )}
            {pv.will_create > 0 && byWard && (
              <p className="t-small ink2 mt-3" aria-label="Routing">By ward: {pv.by_zone!.map((x) => `${x.name} zone ${x.n}`).join(' · ')}. <b className="font-[560]">{fmt.format(pv.auto_assigned ?? 0)}</b> go automatically to the field person covering their ward; <b className="font-[560]">{fmt.format(pv.needs_person ?? 0)}</b> will wait in the zone office’s “Needs a person” list.</p>
            )}
            {pv.will_create > 0 && head && (
              <label className="mt-4 flex flex-col gap-1"><span className="t-micro">Send all to zone</span>
                <select className={field} style={ring} value={z} onChange={(e) => setZone(e.target.value)} aria-label="Send all to zone">
                  {byWard ? <option value="">Each to the zone of its ward (automatic)</option> : !z && <option value="">Choose a zone</option>}
                  {zones.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <span className="t-small ink3">{byWard ? 'Choosing one zone sends them all there instead.' : 'The zone office assigns them to its own field staff.'}</span></label>
            )}
            {pv.will_create > 0 && !head && (oneDept ? (
              <label className="mt-4 flex flex-col gap-1"><span className="t-micro">Assign all to (optional)</span>
                <select className={field} style={ring} value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assign all to">
                  <option value="">{byWard ? 'Automatic: by ward' : 'Not yet: assign later'}</option>
                  {(who.data?.users ?? []).map((u) => <option key={u.id} value={u.id}>{personLabel(u)}</option>)}
                </select>
                <span className="t-small ink3">Only {oneDept.name} field staff are offered.</span></label>
            ) : <p className="t-small ink3 mt-4">These go to more than one department: assign them one by one after creating them.</p>)}
            <div className="mt-4 flex gap-2">
              <button className="btn btn-solid" disabled={busy || !pv.will_create || (head && !z && !byWard)} onClick={create}>{busy ? <Loader2 className="animate-spin" /> : <ClipboardPlus />} Create {fmt.format(pv.will_create)}</button>
              <button className="btn" onClick={onClose}>Cancel</button>
            </div>
            <p className="t-small ink3 mt-2">Every work order is written to the audit log. One open work order per object.</p>
          </>
        )}
        {done && (
          <div className="mt-4">
            <p className="t-body">Created <b className="font-[600]">{plural(done.created?.length ?? 0, 'work order')}</b>{done.created?.length ? `: ${done.created[0].number}${done.created.length > 1 ? ` – ${done.created[done.created.length - 1].number}` : ''}` : ''}.</p>
            <div className="mt-3 flex gap-2">
              <button className="btn btn-solid" onClick={() => { onClose(); useUi.getState().go('workorders') }}><ClipboardList /> Open Work orders</button>
              <button className="btn" onClick={onClose}>Close</button>
            </div>
          </div>
        )}
        {err && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
      </motion.div>
    </motion.div>
  )
}

/** the place on a small plan: the object (outline / point / stretch), the buildings around it, the roads */
export function WoPlanMini({ w, height = 220, you }: { w: WoDetail; height?: number
  /** D72: the field person's own position (GPS), drawn as "You are here" and kept in the frame */
  you?: { lat: number; lon: number } | null }) {
  const p = w.plan
  if (!p?.object) return null
  const tone = w.department === 'revenue' ? 'no_record' : w.department === 'electrical' ? 'sodium' : 'discrepancy'
  const polygons: MiniPolygon[] = p.neighbours.map((ring) => ({ ring, tone: 'unclassified', legend: 'Other buildings' }))
  const points: MiniPoint[] = []
  const lines: MiniLine[] = []
  if (p.object.type === 'polygon') polygons.push({ ring: p.object.ring, hl: true, tone: w.department === 'revenue' ? 'no_record' : 'discrepancy', legend: 'This building', tip: w.title })
  else if (p.object.type === 'point') points.push({ lat: p.object.lat, lon: p.object.lon, tone: tone as MiniPoint['tone'], shape: 'dot', pulse: true, r_m: p.object.uncertainty_m ?? null, dashed: true,
    legend: p.object.asset === 'streetlight' ? 'This streetlight' : 'This pole', tip: w.title })
  else lines.push({ coords: p.object.coords, tone: 'dark', legend: 'This stretch', tip: w.title, measure: true })
  if (you) points.push({ lat: you.lat, lon: you.lon, tone: 'discrepancy', shape: 'diamond', legend: 'You are here', tip: 'You are here' })
  const frame = you ? [{ lat: you.lat, lon: you.lon }, { lat: w.lat, lon: w.lon }] : undefined
  return (
    <GeoMini label={`Where: ${w.street ?? w.number}`} height={height} contextPath={`/workorders/${w.id}/plan`} streets={p.streets}
      highlight={w.street} polygons={polygons} points={points} lines={lines} minSpanM={w.object_type === 'dark_stretch' ? 140 : 90} frame={frame} />
  )
}

/** D75: the field answer in the words the Field app used */
const FIELD_WORD: Record<string, string> = { confirmed: 'yes', not_found: 'no', unsure: 'not sure', different: 'different' }

export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="relative ml-1.5" aria-label="Timeline">
      {events.map((e, i) => (
        <li key={e.id} className="relative pb-3 pl-5">
          {i < events.length - 1 && <span className="absolute left-[4px] top-3 h-full w-px" style={{ background: 'var(--ns-line-strong)' }} aria-hidden />}
          <span className={cn('absolute left-0 top-[6px] size-[9px] rounded-full')} style={{ background: i === events.length - 1 ? 'var(--ns-sodium)' : 'var(--ns-ink3)' }} aria-hidden />
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-[560]">{e.label}</span>
            {e.to && e.from !== e.to && <span className="t-small ink3">{e.from_label ? `${e.from_label} → ` : ''}{e.to_label}</span>}
          </div>
          <div className="t-small ink2">{whenText(e.at)} · {e.who ?? 'system'}{eventDetail(e)}</div>
        </li>
      ))}
    </ol>
  )
}

function eventDetail(e: TimelineEvent) {
  const d = e.details
  if (e.action === 'sent_to_zone' && d.zone) return ` · to ${d.zone} zone${d.from_zone ? ` (was ${d.from_zone})` : ''}${d.cleared_assignee ? `; ${d.cleared_assignee} no longer has it` : ''}`
  if (e.action === 'assigned' && d.assigned_to) return ` · to ${d.assigned_to}${d.reassigned_from ? ` (was ${d.reassigned_from})` : ''}`
  if (e.action === 'visited') return ` · answer: ${FIELD_WORD[String(d.result)] ?? String(d.result ?? '').replace('_', ' ')}`
    + (d.onsite === true ? ` · on site${d.onsite_m != null ? ` (${d.onsite_m} m)` : ''}` : d.onsite === false ? ` · off site${d.onsite_m != null ? ` (${d.onsite_m} m away)` : ' (no location)'}` : d.gps ? ' · location recorded' : '')
  if (e.action === 'notice_drafted' && d.notice_no) return ` · ${d.notice_no}, objection by ${dayText(String(d.objection_due ?? ''))}`
  if (e.action === 'escalated') return ` · ${d.step === 1 ? 'reminder to' : 'to'} ${String(d.to_whom ?? '—')}${d.days_late != null ? ` (${d.days_late} days late)` : ''}`
  if (e.action === 'due_changed') return ` · ${dayText(String(d.from ?? ''))} → ${dayText(String(d.due ?? ''))}`
  if (e.action === 'created' && d.due_date) return ` · due ${dayText(String(d.due_date))}`
  return ''
}

/** the dark-stretch list: each stretch's open work order (one request for the whole area), or "+ Work order" */
export function StretchOrder({ id }: { id: string }) {
  const can = useCan()
  const area = useUi((s) => s.area)
  const offline = useUi((s) => s.offline)
  const m = useWoMap(area, !!can.workorders && !!can.create_workorders && !offline)
  const [open, setOpen] = useState(false)
  if (!can.create_workorders || offline || !m.data) return null
  const w = m.data.orders.find((o) => o.object_type === 'dark_stretch' && o.object_id === id)
  if (w) return (
    <button className="mt-1.5 inline-flex cursor-pointer items-center gap-2 t-small" onClick={() => useUi.getState().go('workorders', String(w.id))}>
      <ClipboardList className="size-3.5" style={{ color: deptColor(w.department) }} /><span className="t-data">{w.number}</span>
      <StatusBadge s={w.status} label={w.status_label} overdue={w.overdue} />
    </button>
  )
  return open ? <div className="mt-2"><CreateForm area={area!} type="dark_stretch" id={id} kinds={['dark_stretch']} onDone={() => setOpen(false)} /></div>
    : <button className="btn btn-line mt-1.5 h-7" onClick={() => setOpen(true)}><ClipboardPlus /> Work order</button>
}
