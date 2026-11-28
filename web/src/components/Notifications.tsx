/** D82: the bell in the top bar (every role) and its slide-in panel. Assigned to you, due soon, overdue, escalated,
 *  field visit done; each opens its work order. Mark one read by opening it, or all at once. Read state changes on
 *  screen at once (optimistic) and is then saved; a demo session keeps it on screen only (the API changes nothing). */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { AlarmClock, Bell, CalendarClock, CheckCheck, CircleCheckBig, ImageOff, MessageSquareWarning, ScanEye, Siren, Undo2, UserRoundPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCan, useDemo, useMe } from '@/api/auth'
import { markRead, readLocally, useNotices, type Notice } from '@/api/deadlines'
import { cn } from '@/lib/utils'
import { ft, trServer } from '@/lib/fieldT'
import { useUi } from '@/store/ui'
import { DueChip, REDUCED, Skel } from './DueChip'
import { useBack } from '@/lib/back'

const KIND: Record<Notice['kind'], { Icon: typeof Bell; tone: string; word: string }> = {
  assigned: { Icon: UserRoundPlus, tone: 'var(--ns-sodium)', word: 'Assigned' },
  due_soon: { Icon: CalendarClock, tone: 'var(--ns-sodium)', word: 'Due soon' },
  overdue: { Icon: AlarmClock, tone: 'var(--ns-no-record)', word: 'Overdue' },
  escalated: { Icon: Siren, tone: 'var(--ns-no-record)', word: 'Escalated' },
  verified: { Icon: CircleCheckBig, tone: 'var(--ns-discrepancy)', word: 'Visit done' },
  photo_check: { Icon: ImageOff, tone: 'var(--ns-sodium)', word: 'Photo check' },        // D84: a flagged visit
  sent_back: { Icon: Undo2, tone: 'var(--ns-sodium)', word: 'Visit again' },             // D84
  photo_result: { Icon: ScanEye, tone: 'var(--ns-discrepancy)', word: 'Photo checked' },  // D85: the field officer's result
  owner_reply: { Icon: MessageSquareWarning, tone: 'var(--ns-no-record)', word: 'Owner reply' },   // D85
}

export function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 60) return ft('just now')
  if (s < 3600) return ft('{n} min ago', { n: Math.floor(s / 60) })
  if (s < 86400) return ft('{n} h ago', { n: Math.floor(s / 3600) })
  if (s < 172800) return ft('yesterday')
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** `onOpen`: what opening an item does (the Field app opens its job; elsewhere the work order's page) */
export function NotificationBell({ onOpen, big = false, className }: { onOpen?: (workOrderId: number) => void; big?: boolean; className?: string }) {
  const field = useMe().data?.user?.role === 'field'              // D72: the Field app shows no work-order numbers
  const can = useCan()
  const demo = useDemo()
  const qc = useQueryClient()
  const q = useNotices(!!can.notifications)
  const [open, setOpen] = useState(false)
  useBack(open, () => setOpen(false), { level: 30 })                          // D94: the phone's Back closes it
  const btn = useRef<HTMLButtonElement>(null)
  const unread = q.data?.unread ?? 0
  const [bump, setBump] = useState(0)
  const last = useRef(unread)
  useEffect(() => { if (unread > last.current) setBump((b) => b + 1); last.current = unread }, [unread])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])
  if (!can.notifications) return null
  const save = async (ids: number[] | 'all') => {
    readLocally(qc, ids)
    if (demo) return                                   // demo: on screen only
    try { await markRead(ids === 'all' ? { all: true } : { ids }) } catch { /* the next refresh shows the truth */ }
    qc.invalidateQueries({ queryKey: ['notices'] })
  }
  const go = (n: Notice) => {
    if (!n.read) void save([n.id])
    setOpen(false)
    if (n.work_order_id == null) return
    if (onOpen) onOpen(n.work_order_id)
    else if (n.kind === 'photo_check') useUi.getState().go('visits', String(n.work_order_id))   // D84: the review view
    else useUi.getState().go('workorders', String(n.work_order_id))
  }
  const fresh = (q.data?.items ?? []).filter((n) => !n.read)
  const earlier = (q.data?.items ?? []).filter((n) => n.read)
  return (
    <>
      <button ref={btn} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread ? `${ft('Notifications')}, ${unread}` : ft('Notifications')} data-bell
        className={cn('btn relative shrink-0 justify-center gc-press', big ? 'tap-icon' : 'btn-icon', className)}>
        <motion.span key={bump} className="inline-flex" animate={REDUCED || !bump ? undefined : { rotate: [0, -16, 13, -8, 5, 0] }} transition={{ duration: 0.7 }}>
          <Bell className={big ? 'size-5' : 'size-[18px]'} strokeWidth={1.7} />
        </motion.span>
        <AnimatePresence>
          {unread > 0 && (
            <motion.span key="n" initial={REDUCED ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }}
              className="t-data absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full px-1 text-center text-[11.5px] leading-[18px]"
              style={{ background: 'var(--ns-no-record)', color: 'var(--ns-bg0)', fontWeight: 600 }} data-unread={unread}>
              {unread > 99 ? '99+' : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      {createPortal(
        <AnimatePresence>
          {open && (
            <div className="fixed inset-0 z-[70]" role="presentation">
              <motion.div className="absolute inset-0" style={{ background: 'rgb(0 0 0 / 0.32)' }} onClick={() => setOpen(false)}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: REDUCED ? 0 : 0.18 }} />
              <motion.aside role="dialog" aria-label={ft('Notifications')} aria-modal="true"
                className="absolute bottom-0 right-0 top-0 flex w-full max-w-[400px] flex-col"
                style={{ background: 'var(--ns-bg1)', borderLeft: '1px solid var(--ns-line-strong)', boxShadow: '-24px 0 60px -30px rgb(0 0 0 / 0.6)' }}
                initial={REDUCED ? { opacity: 0 } : { x: 420 }} animate={REDUCED ? { opacity: 1 } : { x: 0 }} exit={REDUCED ? { opacity: 0 } : { x: 420 }}
                transition={{ type: 'spring', stiffness: 420, damping: 40 }}>
                <header className="flex h-[60px] shrink-0 items-center gap-2 px-4" style={{ borderBottom: '1px solid var(--ns-line)' }}>
                  <Bell className="size-[18px]" style={{ color: 'var(--ns-sodium)' }} />
                  <h2 className="t-title flex-1" style={{ fontSize: 19 }}>{ft('Notifications')}</h2>
                  <button className="btn h-9" disabled={!unread} onClick={() => save('all')}><CheckCheck /> {ft('Mark all read')}</button>
                  <button className="btn btn-icon h-9 w-9" aria-label={ft('Close')} onClick={() => setOpen(false)} autoFocus><X /></button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                  {q.isPending ? <div className="space-y-2 p-1">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-[74px]" />)}</div>
                    : q.isError ? (
                      <div className="p-4 text-center"><p className="t-body">{ft('Couldn’t load your notifications.')}</p>
                        <button className="btn btn-line mt-3" onClick={() => q.refetch()}>{ft('Try again')}</button></div>
                    ) : !q.data.items.length ? (
                      <div className="flex flex-col items-center px-6 py-14 text-center" data-empty>
                        <CircleCheckBig className="size-9" style={{ color: 'var(--ns-discrepancy)' }} strokeWidth={1.5} />
                        <p className="t-body mt-3 font-[560]">{ft('You’re all caught up ✓')}</p>
                        <p className="t-small ink2 mt-1">{ft('New jobs, due dates and escalations will show up here.')}</p>
                      </div>
                    ) : (
                      <>
                        {fresh.length > 0 && <Group label={ft('New · {n}', { n: fresh.length })} items={fresh} onGo={go} numbers={!field} />}
                        {earlier.length > 0 && <Group label={ft('Earlier')} items={earlier} onGo={go} numbers={!field} />}
                        {!fresh.length && <p className="t-small ink3 px-2 pb-2">{ft('Nothing new — all good ✓')}</p>}
                      </>
                    )}
                </div>
                <footer className="t-small ink3 shrink-0 px-4 py-2.5" style={{ borderTop: '1px solid var(--ns-line)' }}>
                  {ft('Checked every hour: 1 day late → reminder, 3 days → zonal office, 7 days → Head office.')}
                </footer>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>, document.body)}
    </>
  )
}

function Group({ label, items, onGo, numbers }: { label: string; items: Notice[]; onGo: (n: Notice) => void; numbers: boolean }) {
  return (
    <section className="mb-3">
      <div className="t-micro mb-1.5 px-2">{label}</div>
      <ul className="gc-stagger space-y-1.5">
        <AnimatePresence initial={false}>
          {items.map((n) => {
            // D98 (B2): an owner's confirmation is good news (the disputed answer keeps the warning)
            const k = n.kind === 'owner_reply' && n.title.startsWith('Owner confirmed') ? { ...KIND.verified, word: KIND.owner_reply.word } : KIND[n.kind] ?? KIND.assigned
            return (
              <motion.li key={n.id} layout={!REDUCED} initial={false} exit={{ opacity: 0 }}>
                <button onClick={() => onGo(n)} data-notice={n.kind}
                  className="gc-press flex w-full cursor-pointer items-start gap-3 rounded-[var(--ns-r-control)] px-3 py-2.5 text-left hover:bg-line"
                  style={{ background: n.read ? undefined : 'color-mix(in srgb, var(--ns-sodium) 7%, transparent)', boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}>
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in srgb, ${k.tone} 16%, transparent)`, color: k.tone }}>
                    <k.Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <b className={cn('min-w-0 flex-1 text-[15.5px] leading-snug', n.read ? 'font-[520]' : 'font-[640]')}>{trServer(n.title)}</b>
                      <span className="t-small ink3 shrink-0 text-[13px]">{ago(n.at)}</span>
                    </span>
                    {n.body && <span className="t-small ink2 line-clamp-2 block">{trServer(n.body)}</span>}
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      {numbers && n.number && <span className="t-data ink3 text-[12.5px]">{n.number}</span>}
                      <DueChip due={n.due} />
                    </span>
                  </span>
                  {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full" style={{ background: 'var(--ns-sodium)' }} aria-label={ft('unread')} />}
                </button>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </section>
  )
}
