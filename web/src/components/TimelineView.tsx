/** D82: one object's timeline (backend/app/timeline.py): a vertical line of events, each with its icon, who, when and
 *  a one-line summary; tap to expand its details. Filter chips All / AI / Office / Field. Used by the Property
 *  timeline page and, minimal, by the Field app. Events rise in as they scroll into view (not with reduced motion). */
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookCheck, Camera, Check, ChevronDown, CircleCheckBig, ClipboardList, Flag, CalendarClock, FileText, ImageIcon, Inbox, Loader2, MapPin,
  MessageSquareQuote, ScanSearch, Send, Siren, Undo2, UserRound, Wrench, X,
} from 'lucide-react'
import { useState } from 'react'
import type { TlCat, TlEvent, Timeline } from '@/api/deadlines'
import { woPhoto } from '@/api/workorders'
import { cn } from '@/lib/utils'
import { ft, fWhen, trServer } from '@/lib/fieldT'
import { DueChip, REDUCED } from './DueChip'

const ICONS: Record<string, typeof Check> = {
  scan: ScanSearch, register: BookCheck, inbox: Inbox, check: Check, x: X, flag: Flag, undo: Undo2, clipboard: ClipboardList,
  send: Send, user: UserRound, calendar: CalendarClock, alarm: Siren, camera: Camera, file: FileText, wrench: Wrench,
  done: CircleCheckBig, message: MessageSquareQuote,
}
export const CAT: Record<TlCat, { label: string; tone: string }> = {
  ai: { label: 'AI', tone: 'var(--ns-discrepancy)' },
  office: { label: 'Office', tone: 'var(--ns-sodium)' },
  field: { label: 'Field', tone: 'var(--ns-prio-high)' },
}
const KIND_WORD = { building: 'Building', asset: 'Pole / streetlight', dark_stretch: 'Dark stretch' }

export function TimelineView({ t, onOpenWo, onOpenEvidence, big = false }: {
  t: Timeline; onOpenWo?: (id: number) => void; onOpenEvidence?: () => void; big?: boolean
}) {
  const [cat, setCat] = useState<TlCat | 'all'>('all')
  const shown = t.events.filter((e) => cat === 'all' || e.cat === cat)
  const cats = (['ai', 'office', 'field'] as TlCat[]).filter((c) => !t.minimal || t.counts[c] > 0)
  return (
    <div>
      <div className="t-micro">{KIND_WORD[t.kind]}{t.area_name && !t.minimal ? ` · ${t.area_name}` : ''}</div>
      <h2 className="t-title mt-1" style={{ fontSize: big ? 21 : 23 }}>{trServer(t.title)}</h2>
      {t.orders.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {t.orders.map((o) => (
            <button key={o.id} disabled={!onOpenWo} onClick={() => onOpenWo?.(o.id)}
              className="gc-press inline-flex cursor-pointer items-center gap-2 rounded-full py-1 pl-3 pr-2 disabled:cursor-default"
              style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
              {!t.minimal && <span className="t-data text-[13px]">{o.number}</span>}
              <span className="t-small ink2">{trServer(o.status_label)}</span>
              <DueChip due={o.due} />
            </button>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Show">
        <Chip on={cat === 'all'} onClick={() => setCat('all')} label={ft('All')} n={t.events.length} />
        {cats.map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(c)} label={ft(CAT[c].label)} n={t.counts[c]} tone={CAT[c].tone} />)}
      </div>
      {!shown.length ? (
        <p className="t-small ink2 mt-5 rounded-[var(--ns-r-control)] px-4 py-3" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}>
          {ft(cat === 'field' ? 'No field visit yet.' : cat === 'office' ? 'No office step yet.' : 'Nothing here yet.')}</p>
      ) : (
        <ol className="relative mt-5" aria-label="Timeline">
          <span className="absolute bottom-3 left-[17px] top-3 w-px" style={{ background: 'var(--ns-line-strong)' }} aria-hidden />
          {shown.map((e, i) => <Item key={`${cat}-${e.id}`} e={e} i={i} onOpenWo={onOpenWo} onOpenEvidence={onOpenEvidence} big={big} />)}
        </ol>
      )}
    </div>
  )
}

function Chip({ on, onClick, label, n, tone }: { on: boolean; onClick: () => void; label: string; n: number; tone?: string }) {
  return (
    <button onClick={onClick} aria-pressed={on} className="gc-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[14.5px] font-[540]"
      style={on ? { background: 'var(--ns-sodium-soft)', color: 'var(--ns-ink)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' } : { color: 'var(--ns-ink2)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
      {tone && <span className="size-2 rounded-full" style={{ background: tone }} aria-hidden />}{label}
      <span className="t-data ink3 text-[12.5px]">{n}</span>
    </button>
  )
}

function Item({ e, i, onOpenWo, onOpenEvidence, big }: { e: TlEvent; i: number; onOpenWo?: (id: number) => void; onOpenEvidence?: () => void; big: boolean }) {
  const [open, setOpen] = useState(false)
  const Icon = ICONS[e.icon] ?? ClipboardList
  const tone = e.tone === 'no_record' ? 'var(--ns-no-record)' : CAT[e.cat].tone
  const more = e.details.length > 0 || !!e.photo || (e.link?.kind === 'work_order' && !!onOpenWo) || (e.link?.kind === 'evidence' && !!onOpenEvidence)
  return (
    <motion.li className="relative pb-2 pl-12"
      initial={REDUCED ? false : { opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-30px' }}
      transition={{ duration: 0.38, ease: [0.2, 0.7, 0.2, 1], delay: Math.min(i, 6) * 0.03 }} data-tl={e.cat}>
      <span className="absolute left-0 top-1 flex size-[35px] items-center justify-center rounded-full"
        style={{ background: e.future ? 'var(--ns-bg1)' : `color-mix(in srgb, ${tone} 16%, var(--ns-bg1))`, color: tone,
          boxShadow: `inset 0 0 0 ${e.future ? '1.5px' : '1px'} ${e.future ? 'var(--ns-line-strong)' : `color-mix(in srgb, ${tone} 45%, transparent)`}`,
          ...(e.future ? { borderStyle: 'dashed' } : {}) }}>
        <Icon className="size-[17px]" aria-hidden />
      </span>
      <button className={cn('w-full rounded-[var(--ns-r-control)] px-3 py-2 text-left', more && 'cursor-pointer hover:bg-line')} onClick={() => more && setOpen((o) => !o)}
        aria-expanded={more ? open : undefined} disabled={!more}>
        <div className="flex items-start gap-2">
          <span className={cn('min-w-0 flex-1 font-[560] leading-snug', big ? 'text-[17px]' : 'text-[16px]')}>{trServer(e.title)}</span>
          {e.future && <span className="t-micro shrink-0 rounded-full px-2 py-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>upcoming</span>}
          {more && <ChevronDown className={cn('mt-0.5 size-4 shrink-0 ink3 transition-transform', open && 'rotate-180')} aria-hidden />}
        </div>
        <div className="t-small ink2 mt-0.5">
          <span className="font-[560]" style={{ color: CAT[e.cat].tone }}>{ft(CAT[e.cat].label)}</span> · {e.who ?? '—'} · {e.at ? fWhen(e.at) : '—'}
        </div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }} className="overflow-hidden">
            <div className="mx-3 mb-2 mt-1 rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ background: 'var(--ns-bg2)' }}>
              {e.details.map((d) => (
                <div key={d.k} className="grid grid-cols-[110px_1fr] gap-3 py-0.5"><span className="t-small ink3">{ft(d.k)}</span><span className="t-small min-w-0 break-words">{trServer(d.v)}</span></div>
              ))}
              {(e.photo || e.link) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {e.photo && <FieldPhoto id={e.photo.work_order_id} />}
                  {e.link?.kind === 'evidence' && onOpenEvidence && <button className="btn btn-line h-8" onClick={onOpenEvidence}><MapPin className="size-4" /> Open the evidence photo</button>}
                  {e.link?.kind === 'work_order' && onOpenWo && <button className="btn btn-line h-8" onClick={() => onOpenWo((e.link as { id: number }).id)}><ClipboardList className="size-4" /> Open work order</button>}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  )
}

/** the field visit's photo: a 10-minute signed link, asked for only when the person taps (logged by the API) */
function FieldPhoto({ id }: { id: number }) {
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (url) return <img src={url} alt="Field photo" className="mt-1 w-full max-w-[360px] rounded-[var(--ns-r-control)]" />
  return (
    <span className="inline-flex flex-col">
      <button className="btn btn-line h-8" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null)
        try { setUrl((await woPhoto(id)).url) } catch (x) { setErr(x instanceof Error ? x.message : 'The photo couldn’t be loaded.') } finally { setBusy(false) }
      }}>{busy ? <Loader2 className="animate-spin" /> : <ImageIcon className="size-4" />} Show field photo</button>
      {err && <span className="t-small mt-1" style={{ color: 'var(--ns-no-record)' }}>{err}</span>}
    </span>
  )
}
