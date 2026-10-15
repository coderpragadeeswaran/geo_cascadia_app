/** D69 Field (Bill Collector / Revenue Inspector): only the review items assigned to them, phone-first.
 *  D71: and the work orders assigned to them, listed first: the photo, the place on a small plan, what to check, and the
 *  visit form (result, note, a photo: required to mark it Visited; GPS optional, the browser gives it only over HTTPS). The same question,
 *  evidence photo and answers as the Review screen (ReviewAsk, EvidenceViews, reviewQuestions), with three big answers:
 *  Yes, No, Not sure (sent back to the zonal office with a note). No map, no other page: the API refuses the rest anyway. */
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Camera, Check, ChevronRight, ClipboardList, HelpCircle, Loader2, LocateFixed, LogOut, Moon, Sun, Undo2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { signOut, useMe, whoLine } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useObjectDetail, useReviewRows } from '@/api/queries'
import type { ReviewRow } from '@/api/types'
import { EvidenceViews } from '@/components/EvidenceViews'
import { dayText, refreshWo, useWo, useWoList, visitWo, whenText, type WoResult, type WorkOrder } from '@/api/workorders'
import { DeptChip, StatusBadge, WoPlanMini } from '@/components/WorkOrder'
import { QuestionBlock } from '@/components/ReviewAsk'
import { logOpen } from '@/lib/audit'
import { reviewLabel, useLabel } from '@/lib/labels'
import { patchReviewCaches, saveDecision, undoDecision, type Decision } from '@/lib/review'
import { reviewQuestions } from '@/lib/reviewQuestions'
import { cn, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'

const ANSWER: Record<string, string> = { approved: 'Yes', rejected: 'No', appealed: 'Not sure' }

function title(r: ReviewRow) {
  if (r.item_type === 'asset') return `${r.asset_cls === 'streetlight' ? 'Streetlight' : 'Pole'} · ${r.street ?? '—'}`
  if (r.object?.name && typeof r.object.name === 'string') return `${r.object.name} · ${r.street ?? '—'}`
  const use = r.object?.use as string | null | undefined
  return `${use ? useLabel(use) : 'Building'} on ${r.street ?? '—'}`
}

export default function Field() {
  const me = useMe().data?.user
  const qc = useQueryClient()
  const mode = useUi((s) => s.mode)
  const { data: rows, isPending, isError, refetch } = useReviewRows(null)
  const [open, setOpen] = useState<number | null>(null)
  const [openWo, setOpenWo] = useState<number | null>(null)
  const wos = useWoList({ page_size: 200 })
  const cur = rows?.find((r) => r.id === open) ?? null
  useEffect(() => { if (open != null) logOpen({ kind: 'review_item', id: String(open) }) }, [open])   // D70: the item opened
  useEffect(() => { if (openWo != null) logOpen({ kind: 'work_order', id: String(openWo) }) }, [openWo])   // D71
  const waiting = rows?.filter((r) => r.status === 'pending').length ?? 0
  const todo = wos.data?.rows.filter((w) => w.status === 'assigned') ?? []
  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--ns-bg0)' }}>
      <header className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <div className="min-w-0 flex-1">
          <div className="t-micro">My work</div>
          <div className="t-small ink2 truncate">Signed in as {me ? whoLine(me) : '…'}</div>
        </div>
        <button className="btn btn-icon" aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'} onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>
          {mode === 'night' ? <Sun /> : <Moon />}</button>
        <button className="btn btn-line h-9" onClick={() => signOut(qc)}><LogOut className="size-4" /> Sign out</button>
      </header>
      <main className="mx-auto max-w-[640px] px-4 pb-10 pt-4">
        {openWo != null ? <WoItem id={openWo} onBack={() => setOpenWo(null)} /> : cur ? <Item row={cur} onBack={() => setOpen(null)} /> : (
          <>
            <h1 className="t-title" style={{ fontSize: 22 }}>{wos.isPending ? 'Loading…' : todo.length ? `${plural(todo.length, 'site visit')} to do` : 'No site visits to do'}</h1>
            <p className="t-small ink2 mt-1">Work orders: go to the place, check what it says, and record what you found with a photo.</p>
            {wos.isError && <p className="t-small mt-3">Couldn’t load your work orders. <button className="link" onClick={() => wos.refetch()}>Try again</button></p>}
            <ul className="mt-4 space-y-2" aria-label="Assigned work orders">
              {(wos.data?.rows ?? []).map((w) => <li key={w.id}><WoRow w={w} onOpen={() => setOpenWo(w.id)} /></li>)}
              {wos.data && !wos.data.rows.length && <li className="t-small ink3">No work orders assigned to you.</li>}
            </ul>
            <h2 className="t-title mt-8" style={{ fontSize: 20 }}>{isPending ? 'Loading…' : waiting ? `${plural(waiting, 'review item')} waiting for you` : 'No review items waiting'}</h2>
            <p className="t-small ink2 mt-1">Your zonal office assigns these. Open one, look at the photo, and answer the question.</p>
            {isError && <p className="t-small mt-3">Couldn’t load your items. <button className="link" onClick={() => refetch()}>Try again</button></p>}
            <ul className="mt-4 space-y-2" aria-label="Assigned review items">
              {(rows ?? []).map((r) => (
                <li key={r.id}>
                  <button onClick={() => r.id != null && setOpen(r.id)} className="sheet flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left hover:bg-line">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.status === 'pending' ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px]">{title(r)}</span>
                      <span className="t-small ink3 block">{r.status === 'pending' ? 'Waiting for your answer' : `Answered: ${ANSWER[r.status] ?? reviewLabel(r.status)}`}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 ink3" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  )
}

function Item({ row, onBack }: { row: ReviewRow; onBack: () => void }) {
  const qc = useQueryClient()
  const kind = row.item_type
  const detail = useObjectDetail(row.area, kind, row.ref_id)
  // EvidenceViews reads the area from the store
  if (useUi.getState().area !== row.area) useUi.setState({ area: row.area })
  const q = reviewQuestions(row, kind === 'building' ? detail.data?.building : null, kind === 'asset' ? detail.data?.asset : null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<Decision | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [last, setLast] = useState<{ event: number; label: string } | null>(null)
  const answer = async (a: Decision) => {
    if (row.id == null) return
    setBusy(a); setMsg(null)
    try {
      const n = note.trim()
      const saved = await saveDecision(row.id, a, { reviewer: '', note: a === 'appeal' ? `Not sure${n ? `: ${n}` : ''}` : undefined, noNote: a === 'reject' ? n : undefined })
      patchReviewCaches(qc, saved)
      qc.invalidateQueries({ queryKey: ['review'] })
      setLast({ event: saved.event_id, label: a === 'approve' ? 'Yes' : a === 'reject' ? 'No' : 'Not sure' })
      setNote('')
    } catch (e) { setMsg(e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.') } finally { setBusy(null) }
  }
  const undo = async () => {
    if (!last || row.id == null) return
    try { const r = await undoDecision(row.id, last.event); patchReviewCaches(qc, r); qc.invalidateQueries({ queryKey: ['review'] }); setLast(null) } catch (e) { setMsg(e instanceof ApiError ? e.message : 'Couldn’t undo.') }
  }
  const pending = row.status === 'pending'
  return (
    <div>
      <button className="btn -ml-2 mb-2" onClick={onBack}><ArrowLeft /> All my items</button>
      <h1 className="t-title" style={{ fontSize: 21 }}>{title(row)}</h1>
      <div className="mt-3">
        <EvidenceViews kind={kind} id={row.ref_id} at={{ lat: row.lat, lng: row.lon }} target={kind === 'building' ? 'building' : row.asset_cls === 'streetlight' ? 'lamp' : 'pole'} maxPhoto={640} />
      </div>
      <div className="sheet mt-4 p-4">
        {detail.isPending ? <p className="t-small ink3">Loading the question…</p> : <QuestionBlock q={q} />}
        {pending ? (
          <>
            <label className="t-micro mt-4 block" htmlFor="fn">Note (optional)</label>
            <textarea id="fn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1900}
              className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-2.5 text-[16px] outline-none" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([['approve', 'Yes', Check], ['reject', 'No', X], ['appeal', 'Not sure', HelpCircle]] as const).map(([a, label, Icon]) => (
                <button key={a} disabled={!!busy} onClick={() => answer(a)}
                  className={cn('btn h-14 flex-col justify-center gap-0.5 text-[16px]', a === 'approve' ? 'btn-solid' : 'btn-line')}>
                  {busy === a ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-5" />}{label}
                </button>
              ))}
            </div>
            <p className="t-small ink3 mt-2">“Not sure” sends it back to your zonal office with your note.</p>
          </>
        ) : (
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-[17px]">Your answer: <b>{ANSWER[row.status] ?? reviewLabel(row.status)}</b></p>
            {last && <button className="btn btn-line h-10" onClick={undo}><Undo2 className="size-4" /> Undo</button>}
          </div>
        )}
        {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
      </div>
    </div>
  )
}

/** one assigned work order in the list (department, what, where, due; overdue in red) */
function WoRow({ w, onOpen }: { w: WorkOrder; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="sheet flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left hover:bg-line">
      <ClipboardList className="size-5 shrink-0" style={{ color: w.status === 'assigned' ? 'var(--ns-sodium)' : 'var(--ns-ink3)' }} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="t-data text-[14px]">{w.number}</span><StatusBadge s={w.status} label={w.status === 'assigned' ? 'To visit' : w.status_label} overdue={w.overdue} /></span>
        <span className="mt-0.5 block text-[16.5px] leading-snug">{w.title}</span>
        <span className="t-small ink3 block truncate">{w.street ?? '—'} · due {dayText(w.due_date)}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 ink3" />
    </button>
  )
}

const RESULTS: { id: WoResult; label: string; hint: string }[] = [
  { id: 'confirmed', label: 'Confirmed', hint: 'What the order says is right' },
  { id: 'not_found', label: 'Not found', hint: 'Nothing like it on site' },
  { id: 'different', label: 'Different', hint: 'Something is there, but not as the order says' },
]

/** one work order on the phone: the photo, the plan, what to check, and the visit form */
function WoItem({ id, onBack }: { id: number; onBack: () => void }) {
  const qc = useQueryClient()
  const q = useWo(id)
  const w = q.data
  if (w && useUi.getState().area !== w.area) useUi.setState({ area: w.area })       // EvidenceViews reads the area
  const [result, setResult] = useState<WoResult | null>(null)
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [gps, setGps] = useState<{ lat: number; lon: number; accuracy: number | null } | 'busy' | string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  if (!w) return <div><button className="btn -ml-2 mb-2" onClick={onBack}><ArrowLeft /> All my work</button><p className="t-small ink3">{q.isError ? (q.error as Error).message : 'Loading…'}</p></div>
  const pick = (f: File | null) => { setPhoto(f); if (preview) URL.revokeObjectURL(preview); setPreview(f ? URL.createObjectURL(f) : null) }
  const locate = () => {
    if (!window.isSecureContext || !navigator.geolocation) { setGps('Location needs a secure (HTTPS) address; it is optional.'); return }
    setGps('busy')
    navigator.geolocation.getCurrentPosition((p) => setGps({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null }),
      (e) => setGps(`No location (${e.message || 'refused'}); it is optional.`), { enableHighAccuracy: true, timeout: 15000 })
  }
  const send = async () => {
    if (!result) { setMsg('Choose what you found.'); return }
    if (!photo) { setMsg('A photo is required to mark it Visited.'); return }
    setBusy(true); setMsg(null)
    try { await visitWo(w.id, { result, note, photo, gps: gps && typeof gps === 'object' ? gps : null }); await refreshWo(qc); pick(null) }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.') } finally { setBusy(false) }
  }
  const canVisit = w.next.includes('visit')
  return (
    <div>
      <button className="btn -ml-2 mb-2" onClick={onBack}><ArrowLeft /> All my work</button>
      <div className="flex flex-wrap items-center gap-2"><span className="t-data text-[15px] font-[600]">{w.number}</span><StatusBadge s={w.status} label={w.status_label} overdue={w.overdue} /></div>
      <h1 className="t-title mt-1" style={{ fontSize: 21 }}>{w.title}</h1>
      <p className="t-small ink2 mt-0.5">{w.street ?? '—'} · <DeptChip id={w.department} name={w.department_name} /> · due {dayText(w.due_date)}{w.overdue ? <b style={{ color: 'var(--ns-no-record)' }}> · overdue</b> : null}</p>
      <div className="sheet mt-3 p-4">
        <div className="t-micro mb-1">What to check</div>
        <p className="text-[17px] leading-snug">{w.check}</p>
      </div>
      {w.object_type !== 'dark_stretch'
        ? <div className="mt-3"><EvidenceViews kind={w.object_type} id={w.object_id} at={{ lat: w.lat, lng: w.lon }} target={w.object_type === 'building' ? 'building' : w.title.startsWith('Pole') ? 'pole' : 'lamp'} maxPhoto={640} /></div>
        : <p className="t-small ink3 mt-3">A dark stretch has no single photo: the plan below shows where it runs.</p>}
      <div className="mt-3"><WoPlanMini w={w} height={230} /></div>
      {canVisit ? (
        <div className="sheet mt-4 p-4" aria-label="Record the visit">
          <div className="t-micro">What did you find?</div>
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Result">
            {RESULTS.map((r) => (
              <button key={r.id} role="radio" aria-checked={result === r.id} onClick={() => setResult(r.id)} title={r.hint}
                className={cn('btn h-14 flex-col justify-center gap-0.5 text-[15.5px]', result === r.id ? 'btn-solid' : 'btn-line')}>
                {r.id === 'confirmed' ? <Check className="size-5" /> : r.id === 'not_found' ? <X className="size-5" /> : <HelpCircle className="size-5" />}{r.label}</button>
            ))}
          </div>
          <label className="t-micro mt-4 block" htmlFor="wo-note">Note (optional)</label>
          <textarea id="wo-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000}
            className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-2.5 text-[16px] outline-none" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="btn btn-line h-11 cursor-pointer text-[15.5px]"><Camera className="size-5" /> {photo ? 'Change photo' : 'Add photo (required)'}
              <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Photo"
                onChange={(e) => pick(e.target.files?.[0] ?? null)} /></label>
            <button className="btn btn-line h-11 text-[15.5px]" onClick={locate} disabled={gps === 'busy'}>{gps === 'busy' ? <Loader2 className="size-5 animate-spin" /> : <LocateFixed className="size-5" />} Add my location</button>
          </div>
          {preview && <img src={preview} alt="The photo you chose" className="mt-2 max-h-48 rounded-[var(--ns-r-control)]" />}
          <p className="t-small ink3 mt-1.5">{gps && typeof gps === 'object' ? `Location: ${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}${gps.accuracy != null ? ` ±${Math.round(gps.accuracy)} m` : ''}` : typeof gps === 'string' && gps !== 'busy' ? gps : 'Location is optional.'}</p>
          <button className="btn btn-solid mt-3 h-12 w-full justify-center text-[16.5px]" disabled={busy} onClick={send}>
            {busy ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} Mark visited</button>
          {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
        </div>
      ) : (
        <div className="sheet mt-4 p-4">
          <p className="text-[17px]">{w.field_result ? <>You recorded: <b>{w.field_result_label}</b> · {whenText(w.visited_at)}</> : w.status_label}</p>
          {w.field_note && <p className="t-small ink2 mt-1">{w.field_note}</p>}
          <p className="t-small ink3 mt-1">Your zonal office takes it from here.</p>
        </div>
      )}
    </div>
  )
}
