/** D84 "Visit photos to check" (#/visits). Zonal office: its zone; Head office: its corporation. A field visit whose
 *  photo the local check could not match to the building (Unsure / Doesn't match) waits here: the officer's photo next
 *  to the street photo, what was counted, then Approve (the visit stands: "Verified ✓ (checked by the zonal office)")
 *  or Send back (the job goes back to the officer: visit again). Everything is decided by a person; the check is a hint. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, CheckCircle2, ChevronRight, ImageOff, Loader2, MapPin, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { decideVisitCheck, refreshWo, useVisitChecks, whenText, woPhoto, type VisitCheck } from '@/api/workorders'
import { REDUCED, Skel } from '@/components/DueChip'
import { EvidenceViews } from '@/components/EvidenceViews'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'

const VERDICT: Record<string, { text: string; tone: string }> = {
  mismatch: { text: 'Doesn’t match', tone: 'var(--ns-no-record)' },
  unsure: { text: 'Unsure', tone: 'var(--ns-sodium)' },
  checking: { text: 'Check didn’t finish', tone: 'var(--ns-sodium)' },
}
const USE: Record<string, string> = { shop: 'Shop', house: 'House', mixed: 'Mixed', other: 'Other' }

export default function VisitChecks() {
  const me = useMe().data?.user
  const q = useVisitChecks()
  const section = useUi((s) => s.section)
  const [sel, setSel] = useState<number | null>(null)
  const rows = q.data?.rows ?? []
  useEffect(() => {                                   // a notification opens its visit; otherwise the oldest first
    const want = section ? Number(section) : null
    if (want && rows.some((r) => r.id === want)) setSel(want)
    else if (sel == null || !rows.some((r) => r.id === sel)) setSel(rows[0]?.id ?? null)
  }, [rows, section]) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = rows.find((r) => r.id === sel) ?? null
  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8 sm:py-7">
      <div className="mx-auto max-w-[1240px]">
        <div className="t-micro">Field visits · {me?.role === 'zonal' ? `${me?.zone_name} zone` : 'Head office'}</div>
        <h1 className="t-display mt-2">Visit photos to check</h1>
        <p className="t-small ink2 mt-1.5 mb-6 max-w-[760px]">
          When an officer’s photo doesn’t look like the street photo of the building, the visit waits here for you. Compare the two, then approve it or send it back.
        </p>
        {q.isPending ? <div className="grid gap-4 lg:grid-cols-[320px_1fr]" aria-busy="true"><Skel className="h-[360px]" /><Skel className="h-[460px]" /></div>
          : q.isError ? (
            <div className="sheet max-w-lg p-5" role="alert"><p className="t-body">Couldn’t load the visits.</p>
              <button className="btn btn-line mt-3" onClick={() => q.refetch()}>Try again</button></div>
          ) : !rows.length ? (
            <div className="sheet gc-rise flex max-w-xl items-start gap-4 p-6">
              <CheckCircle2 className="size-8 shrink-0" style={{ color: 'var(--ns-discrepancy)' }} />
              <div><p className="text-[18px] font-[620]">Nothing to check</p>
                <p className="t-small ink2 mt-1">Every visit photo matched its building, or has been decided. New ones appear here, and in your notifications.</p>
                <button className="btn btn-line mt-4" onClick={() => useUi.getState().go('workorders')}>Open work orders <ChevronRight /></button></div>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
              <ul className="gc-stagger space-y-2" aria-label="Visits to check">
                {rows.map((r) => {
                  const v = VERDICT[r.proof?.status ?? 'unsure'] ?? VERDICT.unsure
                  return (
                    <li key={r.id}>
                      <button onClick={() => setSel(r.id)} aria-current={r.id === sel}
                        className={cn('sheet gc-press flex w-full items-center gap-3 px-4 py-3 text-left', r.id === sel && 'ring-2 ring-[var(--ns-sodium)]')} data-visit-check={r.id}>
                        <span className="size-3 shrink-0 rounded-full" style={{ background: v.tone }} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15.5px] font-[580]">{r.street ?? r.title}</span>
                          <span className="t-small ink3 block">{v.text} · {r.visited_by ?? 'Field officer'} · {whenText(r.visited_at)}</span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 ink3" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <AnimatePresence mode="wait">{cur && <VisitCheckDetail key={cur.id} r={cur} />}</AnimatePresence>
            </div>
          )}
        {!!q.data?.decided.length && (
          <section className="mt-10">
            <h2 className="t-micro mb-2">Recently decided</h2>
            <ul className="space-y-1.5">
              {q.data.decided.map((r) => (
                <li key={r.id} className="t-small ink2 flex flex-wrap gap-x-2">
                  <span className="text-ink">{r.street ?? r.title}</span>
                  <span>· {r.status === 'assigned' ? 'sent back: visit again' : 'approved'}</span>
                  <button className="link" onClick={() => useUi.getState().go('workorders', String(r.id))}>open</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

export function VisitCheckDetail({ r }: { r: VisitCheck }) {
  const qc = useQueryClient()
  const photo = useQuery({ queryKey: ['wo', 'photo', r.id], queryFn: () => woPhoto(r.id), enabled: r.has_photo, staleTime: 8 * 60_000 })
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'approve' | 'send_back' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const p = r.proof
  const v = VERDICT[p?.status ?? 'unsure'] ?? VERDICT.unsure
  const d = r.field_details
  const decide = async (k: 'approve' | 'send_back') => {
    setBusy(k); setMsg(null)
    try { await decideVisitCheck(r.id, k, note.trim()); await refreshWo(qc); qc.invalidateQueries({ queryKey: ['notices'] }) }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'It didn’t save. Try again.') } finally { setBusy(null) }
  }
  const anim = REDUCED ? {} : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }
  return (
    <motion.section {...anim} className="sheet p-4 sm:p-5" aria-label={`Visit at ${r.street ?? r.title}`} data-visit-detail>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[20px] font-[640]">{r.street ?? r.title}</h2>
        <span className="t-small inline-flex items-center gap-1.5 font-[600]" style={{ color: v.tone }}><ImageOff className="size-4" />{v.text}</span>
      </div>
      {p?.reason && <p className="t-small ink2 mt-1">{p.reason}.</p>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <figure>
          <figcaption className="t-micro mb-1.5">Officer’s photo</figcaption>
          {!r.has_photo ? <div className="flex aspect-[4/3] items-center justify-center rounded-[var(--ns-r-control)] ink3" style={{ background: 'var(--ns-bg2)' }}>No photo</div>
            : photo.isPending ? <Skel className="aspect-[4/3]" />
              : photo.data ? <img src={photo.data.url} alt="The officer's photo" className="aspect-[4/3] w-full rounded-[var(--ns-r-control)] object-cover" />
                : <div className="flex aspect-[4/3] items-center justify-center rounded-[var(--ns-r-control)] ink3" style={{ background: 'var(--ns-bg2)' }}>Couldn’t load the photo</div>}
          {r.photo_taken_at && <p className="t-small ink3 mt-1">Taken {whenText(r.photo_taken_at)}</p>}
        </figure>
        <figure>
          <figcaption className="t-micro mb-1.5">Street photo of the building</figcaption>
          {r.object_type === 'building' && r.street_views.length
            ? <EvidenceViews plain kind="building" id={r.object_id} at={{ lat: r.lat, lng: r.lon }} target="building" maxPhoto={640} area={r.area} />
            : <div className="flex aspect-[4/3] items-center justify-center rounded-[var(--ns-r-control)] px-6 text-center ink3" style={{ background: 'var(--ns-bg2)' }}>No street photo of this building in the analysis</div>}
        </figure>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Fact k="Officer said">{r.field_result === 'not_found' ? 'Can’t find it' : 'This is the building'}</Fact>
        <Fact k="Floors">{d?.floors != null ? `${d.floors}${p?.floors_system != null ? ` (system ${p.floors_system})` : ''}` : '—'}</Fact>
        <Fact k="Use">{d?.use ? USE[d.use] ?? d.use : '—'}</Fact>
        <Fact k="Location">{p?.front_m != null ? <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{p.front_m} m{p.weak_gps ? ' · weak GPS' : ''}</span> : '—'}</Fact>
      </dl>
      {r.field_note && <p className="t-small mt-3"><span className="ink3">Note: </span>{r.field_note}</p>}
      <label className="t-micro mt-4 block" htmlFor="vc-note">Note to the officer (optional)</label>
      <input id="vc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Take the photo from across the road"
        className="mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[15px] outline-none" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn btn-solid h-12 min-w-[150px] justify-center gc-press" disabled={!!busy} onClick={() => decide('approve')} data-approve>
          {busy === 'approve' ? <Loader2 className="animate-spin" /> : <Check />} Approve</button>
        <button className="btn btn-line h-12 min-w-[150px] justify-center gc-press" disabled={!!busy} onClick={() => decide('send_back')} data-send-back>
          {busy === 'send_back' ? <Loader2 className="animate-spin" /> : <Undo2 />} Send back</button>
        <button className="btn h-12" onClick={() => useUi.getState().go('workorders', String(r.id))}>Open the work order</button>
      </div>
      <p className="t-small ink3 mt-2">Send back returns the job to {r.visited_by ?? 'the officer'} to visit again.</p>
      {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
    </motion.section>
  )
}

const Fact = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-bg2)' }}>
    <dt className="t-micro">{k}</dt><dd className="m-0 mt-0.5 text-[15px] font-[560]">{children}</dd>
  </div>
)
