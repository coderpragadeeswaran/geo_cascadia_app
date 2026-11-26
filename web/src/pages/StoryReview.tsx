/** D79 (TEMPORARY, this laptop only): review the landing story's candidate pool — https://localhost:5173/story-review.
 *  Every candidate of data/landing/story_pool.json with its live Google photo (loaded only when its card is on screen,
 *  read into memory with no-store like the landing page: nothing on disk, nothing in the service worker, nothing on our
 *  server) and its 2-3 boxes drawn in the photo's own 640×640 pixels; the dashed outlines are the windows the landing
 *  frame shows (4:3 band, phone square). Approve / Reject saves only the candidate's `approved` flag
 *  (PUT /local/story-pool/{id}); the live pool follows at once. The API refuses any address but this laptop's. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { type StoryItem, useLivePhoto, useSeen } from './landing/data'
import { BoxLabel, boxLabel } from './landing/Story'
import { type Key, useT } from './landing/strings'
import './landing/landing.css'

interface Cand {
  id: string; approved: boolean; score: number; other_boxes: number; fits: boolean
  view: { heading: number; pitch: number; fov: number; size: string; date: string | null }
  url: string | null; story: StoryItem | null
}

export default function StoryReview() {
  const q = useQuery({ queryKey: ['story-pool'], queryFn: () => api<{ candidates: Cand[]; approved: number }>('/local/story-pool', { cache: 'no-store' }) })
  const [show, setShow] = useState<'all' | 'approved' | 'rejected'>('all')
  const list = (q.data?.candidates ?? []).filter((c) => show === 'all' || (show === 'approved') === c.approved)
  return (
    <div className="lp h-full overflow-y-auto" style={{ background: 'var(--ns-bg0)', color: 'var(--ns-ink)' }} data-landing>
      <div className="mx-auto max-w-[1400px] px-5 py-8">
        <h1 className="text-[28px] font-[680]">Story pool review <span className="ink3 text-[16px] font-[500]">(temporary · this laptop only)</span></h1>
        <p className="ink2 mt-2 max-w-[900px] text-[15px] leading-relaxed">
          Each card is one landing-story candidate: the live Street View photo of the exact view its boxes were detected on
          (640×640, same heading / pitch / fov), with the boxes the story draws. Dashed outlines: the window the landing
          frame shows — <b>long dashes</b> laptop (4:3), <b>short dashes</b> phone (square). Photos load live from Google
          only while a card is on screen (≈ US$ 0.007 each, not counted under the landing caps) and are never stored.
          Approve / Reject saves only the flag; the live pool changes at once.
        </p>
        {q.isError && <p className="mt-4" style={{ color: 'var(--ns-no-record)' }}>{(q.error as Error).message}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="lp-badge">{q.data ? `${q.data.approved} approved of ${q.data.candidates.length}` : 'Loading…'}</span>
          {(['all', 'approved', 'rejected'] as const).map((k) => (
            <button key={k} type="button" className="lp-skip" aria-pressed={show === k} style={show === k ? { boxShadow: 'inset 0 0 0 2px var(--ns-sodium)' } : undefined}
              onClick={() => setShow(k)}>{k === 'all' ? 'All' : k === 'approved' ? 'Approved (live pool)' : 'Not approved'}</button>
          ))}
        </div>
        <ul className="mt-6 grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))' }}>
          {list.map((c) => <Card key={c.id} c={c} />)}
        </ul>
      </div>
    </div>
  )
}

function Card({ c }: { c: Cand }) {
  const t = useT()
  const qc = useQueryClient()
  const [ref, seen] = useSeen<HTMLLIElement>('200px 0px 200px 0px')
  const blob = useLivePhoto(seen ? c.url : null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const s = c.story
  // the card (and the count) change at once; the saved flag comes back from the PUT. The full list is NOT reloaded
  // after each click: that reload asks the database for every candidate and took ~25 s, with the buttons disabled.
  type Pool = { candidates: Cand[]; approved: number }
  const flag = (v: boolean) => qc.setQueryData<Pool>(['story-pool'], (d) => d && {
    approved: d.candidates.filter((x) => (x.id === c.id ? v : x.approved)).length,
    candidates: d.candidates.map((x) => (x.id === c.id ? { ...x, approved: v } : x)),
  })
  const set = async (approved: boolean) => {
    const before = c.approved
    setBusy(true); setErr(''); flag(approved)
    try {
      const r = await api<{ approved: boolean }>(`/local/story-pool/${encodeURIComponent(c.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approved }) })
      flag(r.approved)
    } catch (e) { flag(before); setErr((e as Error).message) } finally { setBusy(false) }
  }
  const wide = s ? { x0: s.crop.wide[0], y0: s.crop.wide[1], w: 640, h: 480 } : null
  const sq = s ? { x0: s.crop.square[0], y0: s.crop.square[1], w: 480, h: 480 } : null
  return (
    <li ref={ref} className="sheet overflow-hidden" style={{ borderRadius: 14, boxShadow: c.approved ? 'inset 0 0 0 2px var(--ns-sodium)' : 'inset 0 0 0 1px var(--ns-line)' }}
      data-candidate={c.id} data-approved={c.approved}>
      <div className="relative aspect-square" style={{ background: 'var(--ns-bg1)' }}>
        <svg viewBox="0 0 640 640" className="absolute inset-0 h-full w-full" aria-label={`Candidate ${c.id}`}>
          {blob ? <image href={blob} x="0" y="0" width="640" height="640" preserveAspectRatio="none" />
            : <text x="320" y="320" textAnchor="middle" fontSize="20" fill="var(--ns-ink3)">{c.url ? 'Loading the live photo…' : 'No photo URL (no browser key)'}</text>}
          {s?.boxes.map((b, i) => (
            <rect key={i} x={b.box[0] + 1.5} y={b.box[1] + 1.5} width={b.box[2] - b.box[0] - 3} height={b.box[3] - b.box[1] - 3}
              fill="none" stroke={b.target ? 'var(--ns-sodium)' : '#ffffff'} strokeWidth={b.target ? 4 : 3} />
          ))}
          {wide && s?.boxes.map((b, i) => (
            <BoxLabel key={`l${i}`} b={b} text={boxLabel(t, b)} fill={b.target ? 'var(--ns-sodium)' : '#ffffff'} win={wide} on delay="0s" />
          ))}
          {wide && <rect x={wide.x0 + 1} y={wide.y0 + 1} width={638} height={478} fill="none" stroke="#7fd3ff" strokeWidth="2" strokeDasharray="14 8" />}
          {sq && <rect x={sq.x0 + 2} y={sq.y0 + 2} width={476} height={476} fill="none" stroke="#c8ff7f" strokeWidth="2" strokeDasharray="5 5" />}
        </svg>
        {blob && <span className="lp-attrib absolute bottom-2 right-2">Imagery © Google</span>}
      </div>
      <div className="px-4 py-3 text-[14px] leading-snug">
        <p className="t-data text-[13px] ink3">{c.id} · score {c.score} · {c.other_boxes} other boxes not drawn{c.fits ? '' : ' · boxes reach outside a frame window'}</p>
        {s ? (
          <>
            <p className="mt-1 text-[16px] font-[620]">{s.street}</p>
            <p className="ink2 mt-1">
              Register: <b>{s.register.status === 'no_record' ? 'Not in register' : s.register.status === 'discrepancy' ? 'Differs' : 'Matches'}</b>
              {s.register.differs.length ? ` (${s.register.differs.map((d) => t(`v.diff.${d}` as Key)).join(', ')})` : ''}
              {' · '}{s.route.zone ? `${s.route.zone} zone` : 'no zone'}{s.route.ward != null ? ` · Ward ${s.route.ward}` : ''}
            </p>
            <p className="ink2 mt-1">
              Steps 5–6: {s.order ? <b>real {s.order.number}{s.order.visited ? ` · visited ${s.order.visited} (${s.order.result})` : ' · not visited (step 6 = Example flow)'}</b>
                : <b>Example flow (no real work order)</b>}
            </p>
            <p className="ink3 mt-1">{s.boxes.map((b) => `${boxLabel(t, b)} ${Math.round(b.conf * 100)}%`).join(' · ')} · photo {c.view.date ?? '?'} · heading {c.view.heading}° pitch {c.view.pitch}° fov {c.view.fov}°</p>
          </>
        ) : <p className="ink3 mt-1">No story data (database offline?)</p>}
        <div className="mt-3 flex gap-2">
          <button type="button" className="lp-skip" disabled={busy} aria-pressed={c.approved} onClick={() => set(true)}
            style={c.approved ? { background: 'var(--ns-sodium)', color: '#070a14' } : undefined}><Check className="size-4" aria-hidden />Approve</button>
          <button type="button" className="lp-skip" disabled={busy} aria-pressed={!c.approved} onClick={() => set(false)}><X className="size-4" aria-hidden />Reject</button>
          {err && <span style={{ color: 'var(--ns-no-record)' }}>{err}</span>}
        </div>
      </div>
    </li>
  )
}
