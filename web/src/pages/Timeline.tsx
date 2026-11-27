/** D82 Property timeline: everything that happened to one building, pole / streetlight or dark stretch. Left: find one
 *  (recent activity first, or search by street, work-order number or id); right: its timeline. Address:
 *  #/timeline/<kind>~<area>~<id> (the drawer's and the work order's "View timeline" links open it). Head office: its
 *  city; Zonal office: its zone (the API enforces both). */
import { Building2, History, Lightbulb, MoonStar, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { tlParse, tlSection, useTimeline, useTimelineSearch, type TlItem } from '@/api/deadlines'
import { Skel } from '@/components/DueChip'
import { ago } from '@/components/Notifications'
import { TimelineView } from '@/components/TimelineView'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'

const KIND_ICON = { building: Building2, asset: Lightbulb, dark_stretch: MoonStar }

export default function TimelinePage() {
  const section = useUi((s) => s.section)
  const go = useUi((s) => s.go)
  const sel = tlParse(section)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(t) }, [text])
  const list = useTimelineSearch(q)
  const tl = useTimeline(sel)
  const pick = (it: TlItem) => go('timeline', tlSection(it.kind, it.area, it.id))
  const openEvidence = () => {
    if (!sel) return
    const ui = useUi.getState()
    if (sel.kind === 'dark_stretch') { if (ui.area !== sel.area) ui.setArea(sel.area); ui.go('explore'); return }
    ui.openObject({ area: sel.area, kind: sel.kind, id: sel.id })
  }
  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-[1240px]">
        <div className="t-micro">Property timeline</div>
        <h1 className="t-display mt-2">What happened, step by step</h1>
        <p className="t-small ink2 mt-1.5 mb-6 max-w-[860px]">From the photo that found it, through the register check and the review, to the work order, the field visit and the notice. Pick a property, or search for one.</p>
        <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <aside className="min-w-0 lg:sticky lg:top-0 lg:self-start">
            <label className="field flex h-11 items-center gap-2 px-1">
              <Search className="size-4 ink3" aria-hidden />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Street, work order or id" aria-label="Search properties"
                className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
              {text && <button className="btn btn-icon h-8 w-8" aria-label="Clear search" onClick={() => setText('')}><X /></button>}
            </label>
            <div className="t-micro mb-2 mt-4">{q ? 'Matches' : 'Recent activity'}</div>
            {list.isPending ? <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skel key={i} className="h-[58px]" />)}</div>
              : list.isError ? <p className="t-small ink2">Couldn’t load the list. <button className="link" onClick={() => list.refetch()}>Try again</button></p>
                : !list.data.items.length ? (
                  <p className="t-small ink2 rounded-[var(--ns-r-control)] px-3 py-3" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}>
                    {q ? `Nothing matches “${q}”. Try a street name or a work-order number (e.g. WO-N-0006).` : 'No activity yet. Open any building on the map and choose “View timeline”.'}</p>
                ) : (
                  <ul className={cn('gc-stagger max-h-[calc(100vh-340px)] space-y-1.5 overflow-y-auto pr-1', list.isFetching && 'opacity-70')}>
                    {list.data.items.map((it) => {
                      const Icon = KIND_ICON[it.kind]
                      const on = sel && sel.kind === it.kind && sel.area === it.area && sel.id === it.id
                      return (
                        <li key={`${it.area}~${it.kind}~${it.id}`}>
                          <button onClick={() => pick(it)} aria-current={on ? 'true' : undefined}
                            className="gc-press flex w-full cursor-pointer items-start gap-3 rounded-[var(--ns-r-control)] px-3 py-2.5 text-left hover:bg-line"
                            style={{ boxShadow: `inset 0 0 0 ${on ? 1.5 : 1}px ${on ? 'var(--ns-sodium)' : 'var(--ns-line)'}`, background: on ? 'var(--ns-sodium-soft)' : undefined }}>
                            <Icon className="mt-0.5 size-4 shrink-0 ink2" aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15.5px] font-[540]" title={it.title}>{it.title}</span>
                              <span className="t-small ink3 block truncate text-[13px]">{[it.number, it.last_at ? ago(it.last_at) : null].filter(Boolean).join(' · ') || it.street}</span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
          </aside>
          <main className="min-w-0 rounded-[var(--ns-r-sheet)] px-6 py-5" style={{ background: 'var(--ns-bg1)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} aria-live="polite">
            {!sel ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <History className="size-10 ink3" strokeWidth={1.4} />
                <p className="t-body mt-3 font-[560]">Pick a property on the left</p>
                <p className="t-small ink2 mt-1 max-w-[380px]">Or open any building, pole or dark stretch on the map and choose “View timeline”.</p>
              </div>
            ) : tl.isPending ? (
              <div className="space-y-4" aria-busy="true"><Skel className="h-6 w-48" /><Skel className="h-8 w-2/3" />
                {[0, 1, 2, 3].map((i) => <div key={i} className="flex gap-3"><Skel className="size-9 shrink-0 rounded-full" /><Skel className="h-14 flex-1" /></div>)}</div>
            ) : tl.isError ? (
              <div className="py-10 text-center" role="alert"><p className="t-body">{(tl.error as Error).message}</p>
                <button className="btn btn-line mt-3" onClick={() => go('timeline')}>Pick another property</button></div>
            ) : <TimelineView key={`${sel.kind}~${sel.area}~${sel.id}`} t={tl.data} onOpenWo={(id) => go('workorders', String(id))} onOpenEvidence={openEvidence} />}
          </main>
        </div>
      </div>
    </div>
  )
}
