/** D69 Field (Bill Collector / Revenue Inspector): only the review items assigned to them, phone-first. The same question,
 *  evidence photo and answers as the Review screen (ReviewAsk, EvidenceViews, reviewQuestions), with three big answers:
 *  Yes, No, Not sure (sent back to the zonal office with a note). No map, no other page: the API refuses the rest anyway. */
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, ChevronRight, HelpCircle, Loader2, LogOut, Moon, Sun, Undo2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { signOut, useMe, whoLine } from '@/api/auth'
import { ApiError } from '@/api/client'
import { useObjectDetail, useReviewRows } from '@/api/queries'
import type { ReviewRow } from '@/api/types'
import { EvidenceViews } from '@/components/EvidenceViews'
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
  const cur = rows?.find((r) => r.id === open) ?? null
  useEffect(() => { if (open != null) logOpen({ kind: 'review_item', id: String(open) }) }, [open])   // D70: the item opened
  const waiting = rows?.filter((r) => r.status === 'pending').length ?? 0
  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--ns-bg0)' }}>
      <header className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" />
          <circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <div className="min-w-0 flex-1">
          <div className="t-micro">My review items</div>
          <div className="t-small ink2 truncate">Signed in as {me ? whoLine(me) : '…'}</div>
        </div>
        <button className="btn btn-icon" aria-label={mode === 'night' ? 'Switch to Daylight' : 'Switch to Night'} onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>
          {mode === 'night' ? <Sun /> : <Moon />}</button>
        <button className="btn btn-line h-9" onClick={() => signOut(qc)}><LogOut className="size-4" /> Sign out</button>
      </header>
      <main className="mx-auto max-w-[640px] px-4 pb-10 pt-4">
        {cur ? <Item row={cur} onBack={() => setOpen(null)} /> : (
          <>
            <h1 className="t-title" style={{ fontSize: 22 }}>{isPending ? 'Loading…' : waiting ? `${plural(waiting, 'item')} waiting for you` : 'Nothing waiting for you'}</h1>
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
