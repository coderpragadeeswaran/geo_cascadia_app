/** D90 / D91: the assistant's answers. The sentence above the card carries the answer; a list stays collapsed in one
 *  row ("6 shops ▸") that opens on tap (photos only inside the open list), with small "Show on map" / "Open list"
 *  buttons; "Why?" opens the source and rule; a "why" card's photo opens on "Show photo". A change is a confirm card
 *  first (Confirm / Cancel), then a result card with Undo only where it can really be undone. Every string is in the
 *  language of the message (lib/copilotStrings). */
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle, ArrowUpRight, Building2, Camera, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, Compass, Footprints, Info,
  Lightbulb, Lamp, Map as MapIcon, MapPin, RotateCcw, ShieldCheck, Undo2, X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useDemo, useMe } from '@/api/auth'
import type { Card, Msg, Photo, PlaceItem } from '@/api/copilot'
import { useConfig } from '@/api/queries'
import { EvidencePhoto, staticUrl, usePhotoSwap } from '@/components/EvidencePhoto'
import { REDUCED } from '@/components/DueChip'
import { useHelp } from '@/components/HelpPanel'
import { helpFor } from '@/lib/helpContent'
import { inTamil, trServer } from '@/lib/fieldT'
import { CT, type CKey } from '@/lib/copilotStrings'
import { tr, type Lang } from '@/lib/i18n'
import { showsBoxes, shownView } from '@/lib/photoSwap'
import { cn } from '@/lib/utils'
import { useUi, type Page } from '@/store/ui'
import { openList, showOnMap, useCopilot, useGuideRequest } from './store'

const TONE = { sodium: 'var(--ns-sodium)', rose: 'var(--ns-no-record)', teal: 'var(--ns-discrepancy)', ink3: 'var(--ns-ink3)' }

export function CardView({ card, msg }: { card: Card; msg: Msg }) {
  const lang = msg.lang
  const t = (k: CKey, v?: Record<string, string | number>) => tr(CT, k, lang, v)
  switch (card.type) {
    case 'places': return <Places c={card} t={t} lang={lang} />
    case 'orders': return <Orders c={card} t={t} lang={lang} />
    case 'stat': return <Stat c={card} t={t} />
    case 'notes': return <Notes c={card} t={t} />
    case 'requests': return <Requests c={card} t={t} />
    case 'timeline': return <Timeline c={card} t={t} />
    case 'why': return <WhyCard c={card} t={t} />
    case 'confirm': return <Confirm c={card} t={t} />
    case 'done': return <Done c={card} t={t} />
    case 'notice': return <Notice c={card} />
    case 'guide': return <GuideCard topic={card.topic} t={t} />
    case 'help': return <HelpCard page={card.page} t={t} lang={lang} />
    case 'howto': return <HowTo c={card} t={t} />
    case 'job': return <Job c={card} t={t} />
    case 'step': return <Shell><p className="t-micro" style={{ color: TONE.sodium }}>{t('c.step', { n: card.n, m: card.of })}</p>
      <p className="mt-1 text-[16.5px] font-[620] leading-snug">{card.title}</p><p className="t-small ink2 mt-1">{card.text}</p></Shell>
    case 'steps': return <Shell><ol className="space-y-1.5">{card.steps.map((s) => <li key={s.n} className="t-small flex gap-2.5"><span className="t-data mt-px w-4 shrink-0 text-right" style={{ color: TONE.sodium }}>{s.n}</span>{s.title}</li>)}</ol></Shell>
    case 'chips': return <p className="t-small ink2 px-1">{card.text}</p>
    default: return null
  }
}

type TFn = (k: CKey, v?: Record<string, string | number>) => string

function Shell({ children, className, accent }: { children: ReactNode; className?: string; accent?: string }) {
  return (
    <div className={cn('gc-rise rounded-[var(--ns-r-sheet)] px-3.5 py-3', className)} data-ask-card
      style={{ background: 'var(--ns-bg2)', boxShadow: `inset 0 0 0 1px var(--ns-line)${accent ? `, inset 3px 0 0 ${accent}` : ''}` }}>
      {children}
    </div>
  )
}

/** D91: the collapsed row under an answer's sentence: "6 shops ▸" — the list opens and closes on tap */
function Collapse({ label, tone = TONE.sodium, children }: { label: string; tone?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button className="gc-press -mx-1 flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[var(--ns-r-control)] px-1 text-left text-[15px] font-[600] hover:bg-line"
        onClick={() => setOpen(!open)} aria-expanded={open} data-ask-collapse>
        <span className="size-2 shrink-0 rounded-full" style={{ background: tone }} aria-hidden />
        <span>{label}</span>
        <ChevronRight className={cn('size-4 shrink-0 ink3 transition-transform', open && 'rotate-90')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }} className="overflow-hidden" data-ask-collapsed-body>
            <div className="pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Act({ onClick, children, solid, icon: Icon, label, data }: { onClick: () => void; children?: ReactNode; solid?: boolean; icon: typeof MapIcon; label?: string; data?: string }) {
  return (
    <button className={cn('btn gc-press !h-8 px-2.5 text-left text-[13.5px] leading-tight', solid ? 'btn-solid' : 'btn-line')} onClick={onClick} aria-label={label} data-ask-act={data}>
      <Icon className="!size-3.5" aria-hidden />{children}
    </button>
  )
}

function WhyToggle({ why, t, extra }: { why?: { source: string; rule?: string | null; scanned?: number } | null; t: TFn; extra?: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (!why) return null
  return (
    <div className="mt-2">
      <button className="link t-small inline-flex items-center gap-1" aria-expanded={open} onClick={() => setOpen(!open)} data-ask-why>
        <CircleHelp className="size-3.5" aria-hidden />{open ? t('c.why.hide') : t('c.why')}
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }} className="overflow-hidden">
            <div className="mt-1.5 space-y-1.5 rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ background: 'var(--ns-bg1)' }}>
              {extra}
              <p className="t-small"><span className="ink3">{t('c.source')}: </span>{why.source}</p>
              {why.rule && <p className="t-small"><span className="ink3">{t('c.rule')}: </span>{why.rule}</p>}
              {why.scanned != null && <p className="t-small ink3">{t('c.scanned', { n: why.scanned.toLocaleString('en-IN') })}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** a small Street View thumbnail of the item's own evidence view (the same request the drawer makes; D60: a photo
 *  Google no longer serves is never asked for). A demo session shows the icon instead (its photos are counted). */
function Thumb({ photo, kind }: { photo: Photo | null; kind: PlaceItem['kind'] }) {
  const { data: cfg } = useConfig()
  const demo = useDemo()
  const view = photo && !demo ? { ...photo, pitch: photo.pitch ?? 0, fov: photo.fov ?? 90 } : null
  const sw = usePhotoSwap(view)
  const [ok, setOk] = useState<boolean | null>(null)
  const Icon = kind === 'building' ? Building2 : kind === 'asset' ? Lamp : MapPin
  const src = view && cfg?.maps_js_key && (showsBoxes(sw) || sw.state === 'swapped') ? staticUrl(cfg.maps_js_key, shownView(sw, view)) : null
  const box = view && showsBoxes(sw) && [view.x1, view.y1, view.x2, view.y2].every((v) => typeof v === 'number')
  return (
    <span className="relative flex size-[54px] shrink-0 items-center justify-center overflow-hidden rounded-[var(--ns-r-control)]" style={{ background: 'var(--ns-bg1)' }}>
      <Icon className="size-5 ink3" aria-hidden />
      {src && ok !== false && (
        <>
          <img src={src} alt="" className={cn('absolute inset-0 size-full object-cover transition-opacity duration-300', ok ? 'opacity-100' : 'opacity-0')}
            onLoad={() => setOk(true)} onError={() => setOk(false)} referrerPolicy="strict-origin-when-cross-origin" />
          {ok && box && <svg viewBox="0 0 640 640" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
            <rect x={view!.x1!} y={view!.y1!} width={view!.x2! - view!.x1!} height={view!.y2! - view!.y1!} fill="none" stroke="var(--ns-sodium)" strokeWidth="18" rx="6" /></svg>}
          {ok && <span className="absolute inset-x-0 bottom-0 text-center text-[8.5px] leading-[11px] text-white/90" style={{ background: 'rgb(0 0 0 / .55)' }}>© Google</span>}
        </>
      )}
    </span>
  )
}

const CONF_TONE: Record<string, string> = { high: TONE.teal, medium: TONE.ink3, low: TONE.sodium, check: TONE.sodium }

function PlaceRow({ it, t, i }: { it: PlaceItem; t: TFn; i: number }) {
  const [open, setOpen] = useState(false)
  const pick = () => {
    const ui = useUi.getState()
    useCopilot.getState().setOpen(false)
    if (ui.page !== 'explore') ui.go('explore')
    if (ui.area !== it.area) ui.setArea(it.area)
    useUi.getState().openObject({ area: it.area, kind: it.kind === 'asset' ? 'asset' : 'building', id: it.id })
  }
  return (
    <li className="rounded-[var(--ns-r-control)]" style={{ background: open ? 'var(--ns-bg1)' : undefined }}>
      <button className="flex w-full cursor-pointer items-center gap-3 rounded-[var(--ns-r-control)] px-1 py-1.5 text-left transition-colors hover:bg-line"
        onClick={() => setOpen(!open)} aria-expanded={open} data-ask-item={it.id}>
        {i < 3 ? <Thumb photo={it.photo} kind={it.kind} /> : <span className="flex size-[54px] shrink-0 items-center justify-center rounded-[var(--ns-r-control)]" style={{ background: 'var(--ns-bg1)' }}>
          {it.kind === 'asset' ? <Lamp className="size-5 ink3" /> : it.kind === 'dark_stretch' ? <MapPin className="size-5 ink3" /> : <Building2 className="size-5 ink3" />}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-[580] leading-tight" title={it.street ?? undefined}>{it.street ?? '—'}</span>
          <span className="t-small ink2 block truncate leading-snug">{it.title ? `${it.title} · ` : ''}{it.what}</span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-[12.5px] font-[560]" style={{ color: CONF_TONE[it.conf] }}>
            <span className="size-1.5 rounded-full" style={{ background: CONF_TONE[it.conf] }} aria-hidden />{t(`c.conf.${it.conf}` as CKey)}</span>
        </span>
        <ChevronDown className={cn('size-4 shrink-0 ink3 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-2 px-1.5 pb-2.5 pt-1">
              {it.photo && <EvidencePhoto view={{ ...it.photo, pitch: it.photo.pitch ?? 0, fov: it.photo.fov ?? 90 }} label={it.street ?? undefined} plain />}
              {it.reason && <p className="t-small flex items-start gap-1.5"><Info className="mt-0.5 size-4 shrink-0" style={{ color: TONE.sodium }} aria-hidden />{it.reason}</p>}
              <div className="flex flex-wrap gap-1.5">
                {it.lat != null && <Act icon={MapIcon} onClick={() => showOnMap([it], it.street ?? '')}>{t('c.map')}</Act>}
                {it.kind !== 'dark_stretch' && <Act icon={ArrowUpRight} onClick={pick}>{t('c.open')}</Act>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

function Places({ c, t }: { c: Extract<Card, { type: 'places' }>; t: TFn; lang: Lang }) {
  const l = c.label.toLowerCase()
  const tone = c.kind === 'buildings' ? (l.includes('differ') || c.label.includes('வேறுபட') ? TONE.teal
    : l.includes('not in') || c.label.includes('இல்லை') ? TONE.rose : 'var(--ns-matched)') : TONE.sodium
  return (
    <Shell>
      <Collapse label={`${c.total.toLocaleString('en-IN')} ${c.noun ?? c.label}`} tone={tone}>
        <ul className="gc-stagger space-y-0.5">{c.items.map((it, i) => <PlaceRow key={`${it.area}:${it.id}`} it={it} t={t} i={i} />)}</ul>
        {c.more > 0 && <ShowAll n={c.total} t={t} onClick={() => (c.list ? openList({ ...c.list, label: c.list.label ?? c.label }, c.all ?? c.items) : showOnMap(c.all ?? c.items, c.label))} />}
      </Collapse>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Act solid icon={MapIcon} onClick={() => showOnMap(c.all ?? c.items, c.label)}>{t('c.map')}</Act>
        {c.list && <Act icon={ClipboardList} onClick={() => openList({ ...c.list!, label: c.list!.label ?? c.label }, c.all ?? c.items)} data="list">{t('c.list')}</Act>}
      </div>
      <WhyToggle why={c.why} t={t} />
    </Shell>
  )
}

function Orders({ c, t, lang }: { c: Extract<Card, { type: 'orders' }>; t: TFn; lang: string }) {
  const field = useMe().data?.user?.role === 'field'
  // D98 (P14): an answer in Tamil shows the finding's details in Tamil too ("வீடு, 2 தளங்கள் காணப்பட்டன")
  const tt = (s: string | null | undefined) => (lang === 'ta' && s ? inTamil(() => trServer(s)) : s)
  const open = (id: number) => {
    useCopilot.getState().setOpen(false)
    if (field) window.dispatchEvent(new CustomEvent('gc:field-open', { detail: id }))
    else useUi.getState().go('workorders', String(id))
  }
  const onMap = c.items.filter((i) => i.lat != null && i.area)
  return (
    <Shell>
      <Collapse label={`${c.headline} ${c.noun ?? c.label}`}>
      <ul className="gc-stagger space-y-0.5">
        {c.items.map((w) => (
          <li key={w.id}>
            <button className="flex w-full cursor-pointer items-center gap-3 rounded-[var(--ns-r-control)] px-1.5 py-2 text-left transition-colors hover:bg-line" onClick={() => open(w.id)}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-[580] leading-tight">{w.street ?? tt(w.title) ?? "—"}</span>
                <span className="t-small ink2 block truncate">{[w.number, w.title !== w.street ? tt(w.title) : null, w.who].filter(Boolean).join(' · ')}</span>
              </span>
              {w.due_label && <span className="shrink-0 rounded-full px-2 py-0.5 text-[12.5px] font-[580]"
                style={w.due_state === 'overdue' ? { background: TONE.rose, color: 'var(--ns-bg0)' } : { color: w.due_state === 'due_soon' ? TONE.sodium : TONE.teal, boxShadow: 'inset 0 0 0 1px currentColor' }}>{w.due_label}</span>}
            </button>
          </li>
        ))}
      </ul>
      {c.more > 0 && (c.list ? <ShowAll n={c.total ?? Number(c.headline)} t={t} onClick={() => openList(c.list!)} /> : <p className="t-small ink3 mt-1 px-1.5">{t('c.more', { n: c.more })}</p>)}
      </Collapse>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {!field && onMap.length > 0 && <Act solid icon={MapIcon} onClick={() => showOnMap(c.all ?? onMap.map((w) => ({ kind: w.kind ?? 'building', area: w.area, object_id: w.object_id })), c.label)}>{t('c.map')}</Act>}
        {c.list && <Act icon={ClipboardList} onClick={() => openList(c.list!)} data="list">{t('c.list')}</Act>}
      </div>
      <WhyToggle why={c.why} t={t} />
    </Shell>
  )
}

function Stat({ c, t }: { c: Extract<Card, { type: 'stat' }>; t: TFn }) {
  return (
    <Shell>
      <Collapse label={c.page === 'scorecard' ? t('c.zones', { n: c.rows.length }) : t('c.details')}>
      <ul className="gc-stagger divide-y" style={{ borderColor: 'var(--ns-line)' }}>
        {c.rows.map((r, i) => {
          const link = r.list ?? r.link
          const inner = (
            <>
              <span className="min-w-0 flex-1"><span className="block text-[15px] leading-snug">{r.label}</span>{r.sub && <span className="t-small ink3 block truncate">{r.sub}</span>}</span>
              {r.value != null && typeof r.value === 'number' ? <span className="t-data shrink-0 text-[15px]" style={{ color: i === 0 && c.value != null ? TONE.sodium : undefined }}>{r.value}</span>
                : r.value != null && <span className="t-data shrink-0 text-[14px]">{r.value}</span>}
              {link && <ArrowUpRight className="size-4 shrink-0 ink3" aria-hidden />}
            </>
          )
          return (
            <li key={i} style={{ borderColor: 'var(--ns-line)' }}>
              {link ? <button className="flex w-full cursor-pointer items-center gap-3 px-1 py-2 text-left hover:bg-line" onClick={() => openLink({ ...link, label: link.label ?? r.label })}>{inner}</button>
                : <div className="flex items-center gap-3 px-1 py-2">{inner}</div>}
            </li>
          )
        })}
      </ul>
      </Collapse>
      {c.analyse && <div className="mt-2.5"><Act icon={Compass} onClick={() => { useCopilot.getState().setOpen(false); const ui = useUi.getState(); ui.go('explore'); setTimeout(() => useUi.getState().setAnalyse(true), 200) }}>{t('c.start.map')}</Act></div>}
      {c.page === 'scorecard' && <div className="mt-2.5"><Act icon={ArrowUpRight} onClick={() => { useCopilot.getState().setOpen(false); useUi.getState().go('scorecard') }}>{t('c.open')}</Act></div>}
      <WhyToggle why={c.why} t={t} />
    </Shell>
  )
}

/** a stat row's link: the Today card's (BriefLink) or a list preset */
function openLink(l: { page: string; filters?: Record<string, unknown>; area?: string; match?: string; label?: string }) {
  const ui = useUi.getState()
  useCopilot.getState().setOpen(false)
  if (l.page === 'explore') {
    if (l.area && ui.area !== l.area) ui.setArea(l.area)
    ui.go('explore')
    if (l.match) setTimeout(() => useUi.getState().setFilter({ match: l.match as never }, { kpi: null, frame: true }), 600)
    return
  }
  if (l.filters && Object.keys(l.filters).length) ui.openList({ page: l.page as Page, filters: l.filters as Record<string, string | boolean>, label: `Ask: ${l.label ?? ''}` })
  else ui.go(l.page as Page)
}

function Notes({ c, t }: { c: Extract<Card, { type: 'notes' }>; t: TFn }) {
  const lang = useCopilot((s) => s.lang)
  return (
    <Shell>
      <Collapse label={`${c.headline} ${c.label}`}>
      <ul className="space-y-1">{c.items.map((n) => {
        const inner = <><span className="block text-[15px] font-[580] leading-snug">{n.title}</span>{n.body && <span className="t-small ink2 line-clamp-2 block">{n.body}</span>}</>
        // D92: only a notification with a work order is a button (no dead buttons)
        return <li key={n.id}>{n.wo ? <button className="w-full cursor-pointer rounded-[var(--ns-r-control)] px-1.5 py-1.5 text-left hover:bg-line"
          onClick={() => { useCopilot.getState().setOpen(false); useUi.getState().go('workorders', String(n.wo)) }}>{inner}</button>
          : <div className="px-1.5 py-1.5">{inner}</div>}</li>
      })}</ul>
      {c.more > 0 && <p className="t-small ink3 mt-1 px-1.5">{t('c.more', { n: c.more })}</p>}
      </Collapse>
      <div className="mt-2.5"><Act icon={Check} onClick={() => useCopilot.getState().send(lang === 'ta' ? 'எல்லா அறிவிப்புகளையும் படித்ததாகக் குறி' : 'Mark all notifications read')}>{t('c.read.all')}</Act></div>
    </Shell>
  )
}

function Requests({ c, t }: { c: Extract<Card, { type: 'requests' }>; t: TFn }) {
  return (
    <Shell>
      <Collapse label={`${c.headline} ${c.label}`}>
      <ul className="space-y-0.5">{c.items.map((r) => (
        <li key={String(r.id)} className="flex items-center gap-3 px-1.5 py-1.5">
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-[580]">{r.street}</span>
            <span className="t-small ink2 block truncate">{[r.number, r.zone ? `${r.zone} zone` : null, r.ward, r.who].filter(Boolean).join(' · ')}</span></span>
          <span className="tag shrink-0">{r.status}</span>
        </li>))}</ul>
      </Collapse>
      {c.list && <div className="mt-2.5"><Act icon={ArrowUpRight} onClick={() => openList(c.list!)}>{t('c.open')}</Act></div>}
      <WhyToggle why={c.why} t={t} />
    </Shell>
  )
}

function Timeline({ c, t }: { c: Extract<Card, { type: 'timeline' }>; t: TFn }) {
  const dot = { ai: TONE.sodium, office: 'var(--ns-matched)', field: TONE.teal } as Record<string, string>
  return (
    <Shell>
      <Collapse label={t('c.events', { n: c.events.length })}>
      <ol className="gc-stagger space-y-2">{c.events.map((e, i) => (
        <li key={i} className="flex gap-2.5"><span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: dot[e.cat] ?? 'var(--ns-line-strong)', opacity: e.future ? 0.5 : 1 }} />
          <span className="t-small"><span className="text-ink">{e.title}</span>{e.at && <span className="ink3"> · {new Date(e.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>}</span></li>))}</ol>
      </Collapse>
      <div className="mt-2.5"><Act icon={ArrowUpRight} onClick={() => { useCopilot.getState().setOpen(false); useUi.getState().go('timeline', c.open.section ?? null) }}>{t('c.timeline')}</Act></div>
    </Shell>
  )
}

function WhyCard({ c, t }: { c: Extract<Card, { type: 'why' }>; t: TFn }) {
  const [photo, setPhoto] = useState(false)
  return (
    <Shell accent={TONE.sodium}>
      {c.street && <p className="t-small ink3">{c.street}</p>}
      {c.lines.length > 0 && <ul className={cn('space-y-1', c.street && 'mt-1.5')}>{c.lines.map((l, i) => <li key={i} className="t-small flex items-start gap-2"><Lightbulb className="mt-0.5 size-4 shrink-0" style={{ color: TONE.sodium }} aria-hidden />{l}</li>)}</ul>}
      {photo && c.photo && <div className="mt-2.5"><EvidencePhoto view={{ ...c.photo, pitch: c.photo.pitch ?? 0, fov: c.photo.fov ?? 90 }} label={c.street ?? undefined} plain /></div>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {c.photo && <Act icon={Camera} onClick={() => setPhoto(!photo)}>{t(photo ? 'c.photo.hide' : 'c.photo')}</Act>}
        {c.item && <Act icon={MapIcon} onClick={() => showOnMap([c.item!], c.street ?? '')}>{t('c.map')}</Act>}
        {c.open && <Act icon={ArrowUpRight} onClick={() => openList(c.open!)}>{t('c.open')}</Act>}
      </div>
      <WhyToggle why={c.why} t={t} />
    </Shell>
  )
}

function Confirm({ c, t }: { c: Extract<Card, { type: 'confirm' }>; t: TFn }) {
  const [busy, setBusy] = useState(false)
  const r = c.resolved
  const go = async () => { if (!c.action_id || busy) return; setBusy(true); await useCopilot.getState().confirm(c.action_id); setBusy(false) }
  return (
    <Shell accent={r === 'cancelled' || r === 'failed' ? TONE.ink3 : TONE.sodium} className={cn(r && 'opacity-80')}>
      <p className="t-micro flex items-center gap-1.5" style={{ color: r ? undefined : TONE.sodium }}><ShieldCheck className="size-3.5" aria-hidden />{t('c.confirm.head')}</p>
      <p className="mt-1.5 text-[16px] font-[620] leading-snug" data-ask-confirm-title>{c.title}</p>
      {c.lines.filter(Boolean).length > 0 && <ul className="mt-1.5 space-y-0.5">{c.lines.filter(Boolean).map((l, i) => <li key={i} className="t-small ink2">· {l}</li>)}</ul>}
      {c.preview && c.preview.length > 0 && (
        <ul className="mt-2 space-y-0.5 rounded-[var(--ns-r-control)] px-2.5 py-2" style={{ background: 'var(--ns-bg1)' }}>
          {c.preview.map((p, i) => <li key={i} className="t-small truncate">{p.street ?? p.title}{p.who ? <span className="ink3"> → {p.who}</span> : null}</li>)}
        </ul>
      )}
      <p className="t-small ink3 mt-2" data-ask-undo-note>{c.undoable ? t('c.undoable') : (c.final ?? t('c.final'))}</p>
      {r ? (
        <p className="t-small mt-2.5 inline-flex items-center gap-1.5 font-[600]" style={{ color: r === 'confirmed' ? TONE.teal : TONE.ink3 }} role="status">
          {r === 'confirmed' ? <Check className="size-4" /> : <X className="size-4" />}{t(r === 'confirmed' ? 'c.confirmed' : r === 'failed' ? 'c.failed' : 'c.cancelled')}</p>
      ) : (
        <div className="mt-3 flex gap-2">
          <button className="btn btn-solid gc-press h-10 flex-1 justify-center text-[15.5px]" disabled={busy} onClick={go} data-ask-confirm><Check className="!size-4" />{t('c.confirm')}</button>
          <button className="btn btn-line gc-press h-10 flex-1 justify-center text-[15.5px]" disabled={busy} onClick={() => c.action_id && useCopilot.getState().cancel(c.action_id)} data-ask-cancel><X className="!size-4" />{t('c.cancel')}</button>
        </div>
      )}
    </Shell>
  )
}

function Done({ c, t }: { c: Extract<Card, { type: 'done' }> & { undone?: boolean }; t: TFn }) {
  return (
    <Shell accent={TONE.teal}>
      <p className="flex items-start gap-2 text-[16px] font-[620] leading-snug"><span className="gc-pop mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full" style={{ background: TONE.teal, color: 'var(--ns-bg0)' }}><Check className="size-3.5" /></span>{c.title}</p>
      {c.lines.filter(Boolean).map((l, i) => <p key={i} className="t-small ink2 mt-1">{l}</p>)}
      {c.note && <p className="t-small ink3 mt-1.5">{c.note}</p>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {c.open && <Act icon={ArrowUpRight} onClick={() => openList(c.open!)}>{c.open.label ?? t('c.open')}</Act>}
        {c.undo_id && <Act icon={Undo2} onClick={() => useCopilot.getState().undo(c.undo_id!)}>{t('c.undo')}</Act>}
        {c.undone && <span className="t-small ink3 inline-flex items-center gap-1"><RotateCcw className="size-3.5" />{t('c.undone')}</span>}
      </div>
    </Shell>
  )
}

function Notice({ c }: { c: Extract<Card, { type: 'notice' }> }) {
  const Icon = c.tone === 'error' ? AlertCircle : c.tone === 'empty' ? Check : Info
  const tone = c.tone === 'error' ? TONE.rose : c.tone === 'empty' ? TONE.teal : TONE.sodium
  return (
    <Shell accent={tone}>
      <p className="flex items-start gap-2 text-[15.5px] leading-snug" role={c.tone === 'error' ? 'alert' : undefined}><Icon className="mt-0.5 size-[18px] shrink-0" style={{ color: tone }} aria-hidden />{c.text}</p>
      {c.next && <p className="t-small ink2 mt-1 pl-[26px]">{c.next}</p>}
    </Shell>
  )
}

function GuideCard({ topic, t }: { topic: string; t: TFn }) {
  return (
    <Shell>
      <button className="btn btn-line gc-press h-10 w-full justify-center" onClick={() => { useCopilot.getState().setOpen(false); setTimeout(() => useGuideRequest.getState().set(topic), 240) }}>
        <Footprints className="!size-4" />{t('c.guide.again')}</button>
    </Shell>
  )
}

/** D92: the page help in the answer's language: English from lib/helpContent; Tamil written here (the "?" panel itself
 *  stays English for the offices, D80) */
const HELP_TA: Partial<Record<string, { title: string; shows: string; can: string[] }>> = {
  'explore.head': { title: 'வரைபடம்', shows: 'உங்கள் முழு நகரம். நிறக் கட்டடங்கள், கம்பங்கள், தெருவிளக்குகள் தெருப் புகைப்படங்களிலிருந்து சரிபார்த்து, பதிவேடுகளுடன் ஒப்பிட்டவை.',
    can: ['மேலே ஒரு எண்ணைத் தட்டினால் அந்த இடங்கள் வரைபடத்தில் தெரியும்.', 'ஒரு கட்டடத்தைத் தட்டினால் அதன் படம், கண்டது, காரணம் தெரியும்.', 'ஒரு கண்டுபிடிப்புக்குப் பணி ஆணை உருவாக்கி மண்டலத்துக்கு அனுப்பலாம்.', 'புதிய தெருக்களை ஆய்வு செய்யலாம்: செலவைப் பார்த்துத் தொடங்குங்கள்.'] },
  'explore.zonal': { title: 'வரைபடம்', shows: 'உங்கள் மண்டலம். நிறக் கட்டடங்கள், கம்பங்கள், தெருவிளக்குகள் தெருப் புகைப்படங்களிலிருந்து சரிபார்த்து, பதிவேடுகளுடன் ஒப்பிட்டவை.',
    can: ['மேலே ஒரு எண்ணைத் தட்டினால் அந்த இடங்கள் தெரியும்.', 'ஒரு கட்டடத்தைத் தட்டினால் அதன் படமும் காரணமும் தெரியும்.', 'எந்தக் கண்டுபிடிப்புக்கும் களப் பணியாளருக்குப் பணி ஆணை உருவாக்கலாம்.', 'உங்கள் மண்டலத் தெருக்களை ஆய்வு செய்யத் தலைமை அலுவலகத்திடம் கேட்கலாம்.'] },
  'workorders.head': { title: 'பணி ஆணைகள்', shows: 'நகரின் எல்லாப் பணி ஆணைகளும்: துறை, மண்டலம், யாரிடம், கடைசி நாள்.',
    can: ['ஒரு ஆணையை மண்டலத்துக்கு அனுப்பலாம்; மண்டல அலுவலகம் நபரைத் தேர்ந்தெடுக்கும்.', '“தாமதம்” தட்டினால் தாமதமான வேலை மட்டும் தெரியும்.', 'ஒரு ஆணையைத் திறந்தால் அதன் வரலாறும் அடுத்த படியும் தெரியும்.'] },
  'workorders.zonal': { title: 'பணி ஆணைகள்', shows: 'உங்கள் மண்டலத்துக்கு வந்த பணி ஆணைகள்: துறை, யாரிடம், கடைசி நாள்.',
    can: ['அதே துறையின் களப் பணியாளருக்கு ஒதுக்கலாம்.', '“நபர் இல்லை” யாரும் இல்லாத ஆணைகளைக் காட்டும்.', 'பார்வைக்குப் பின் ஆணையை அடுத்த நிலைக்கு நகர்த்தலாம்.'] },
  scorecard: { title: 'மண்டலங்கள்', shows: 'ஒவ்வொரு மண்டலமும் பணி ஆணைகளை எப்படி முடிக்கிறது, ஆணைகளிலிருந்தே எண்ணியது.',
    can: ['நேரத்தில் முடித்தவை, தாமதங்கள் வைத்து மண்டலங்களை ஒப்பிடலாம்.', 'ஒரு மண்டலத்தைத் தட்டினால் அதன் தாமதமான வேலை தெரியும்.'] },
  requests: { title: 'கோரிக்கைகள்', shows: 'மண்டல அலுவலகங்களின் தெரு ஆய்வுக் கோரிக்கைகளும் அவற்றின் பதில்களும்.',
    can: ['ஒவ்வொரு கோரிக்கைக்கும் ஒப்புதல் அல்லது மறுப்பு, குறிப்புடன்.', 'ஒப்புதல் எதையும் தொடங்காது: வரைபடத்தில் செலவைப் பார்த்துத் தொடங்குங்கள்.'] },
  visits: { title: 'சரிபார்க்க வேண்டிய பார்வைப் படங்கள்', shows: 'படம் கட்டடத்தின் தெருப் புகைப்படம் போலத் தெரியாத களப் பார்வைகள். இது ஒரு குறிப்பு மட்டுமே.',
    can: ['அலுவலரின் படத்தைத் தெருப் புகைப்படத்துடன் ஒப்பிடுங்கள்.', 'ஒப்புதல்: பார்வை நிற்கும். திருப்பி அனுப்பு: மீண்டும் பார்வை.'] },
  timeline: { title: 'வரலாறு', shows: 'ஒரு கட்டடம், கம்பம் அல்லது இருண்ட பகுதிக்கு நடந்தவை எல்லாம்: அமைப்பு கண்டது, அலுவலக முடிவு, களப் பார்வை.',
    can: ['தெரு, கட்டடம் அல்லது பணி ஆணை எண்ணைத் தேடலாம்.', 'எந்தப் படியிலிருந்தும் ஆதாரத்தையோ பணி ஆணையையோ திறக்கலாம்.'] },
  review: { title: 'சரிபார்ப்பு', shows: 'அமைப்புக்கு உறுதியில்லாத கண்டுபிடிப்புகள். ஒருவர் முடிவு செய்த பிறகே அவை கணக்கில் வரும்.',
    can: ['ஒப்புதல், நிராகரிப்பு அல்லது குறிப்புடன் மேல்முறையீடு.', 'ஒவ்வொரு முடிவையும் திரும்பப் பெறலாம்.'] },
  field: { title: 'என் பணிகள்', shows: 'உங்கள் மண்டல அலுவலகம் சரிபார்க்கச் சொன்ன இடங்கள்.',
    can: ['ஒரு வேலையைத் தட்டி, படத்தைப் பார்த்து, ஆம், இல்லை அல்லது உறுதியில்லை என்று பதிலளியுங்கள்.', 'உங்கள் படமோ குறிப்போ சேர்த்து அனுப்புங்கள்.', 'Google Maps வழிகாட்டும்.'] },
  settings: { title: 'அமைப்புகள்', shows: 'மாநகராட்சி அமைப்பு: மண்டலங்கள், பயனர்கள், கடைசி நாட்கள்; அல்லது உங்கள் களப் பணியாளர்களின் வார்டுகள்.', can: [] },
  audit: { title: 'தணிக்கைப் பதிவு', shows: 'யார், எப்போது, என்ன செய்தார். ஒவ்வொரு செயலும் இங்கே, பின்னர் மாற்ற முடியாது.', can: [] },
  trust: { title: 'நம்பகத்தன்மை', shows: 'உண்மையான எடுத்துக்காட்டுகளில் அளந்த துல்லியம், இன்னும் செய்ய முடியாதவை.', can: [] },
  hood: { title: 'அமைப்பு', shows: 'ஒரு தெருவின் படங்கள் எப்படிக் கண்டுபிடிப்புகளாக மாறின: படிகள், நேரம், செலவு.', can: [] },
  jobs: { title: 'ஆய்வுகள்', shows: 'ஒவ்வொரு ஆய்வும்: நிலை, நேரம், செலவு.', can: [] },
}

export function helpText(page: string, role: string | null | undefined, lang: Lang): { title: string; shows: string; can: string[] } | null {
  const r = role === 'head' || role === 'zonal' || role === 'field' ? role : null
  if (lang === 'ta') return HELP_TA[`${page}.${r}`] ?? HELP_TA[page] ?? null
  const h = helpFor(page as Page, r)
  return h ? { title: h.title, shows: h.shows, can: h.can } : null
}

function HelpCard({ page, t, lang }: { page: string; t: TFn; lang: Lang }) {
  const role = useMe().data?.user?.role
  const h = helpText(page, role, lang)
  if (!h) return null
  return (
    <Shell>
      <p className="t-micro" style={{ color: TONE.sodium }}>{h.title}</p>
      <p className="t-small mt-1">{h.shows}</p>
      {h.can.length > 0 && <>
        <p className="t-micro mt-2.5">{t('c.help.can')}</p>
        <ul className="mt-1 space-y-1">{h.can.slice(0, 4).map((x) => <li key={x} className="t-small flex items-start gap-2"><span className="mt-[7px] size-1.5 shrink-0 rounded-full" style={{ background: TONE.sodium }} />{x}</li>)}</ul>
      </>}
      {lang === 'en' && <div className="mt-2.5"><Act icon={CircleHelp} onClick={() => { useCopilot.getState().setOpen(false); setTimeout(() => useHelp.getState().set(true), 200) }}>{t('c.help.more')}</Act></div>}
    </Shell>
  )
}

/** D92: a how-to answer: the sentence above says it; here its few short steps, and the walkthrough where one exists */
function HowTo({ c, t }: { c: Extract<Card, { type: 'howto' }>; t: TFn }) {
  if (!c.steps.length && !c.guide) return null
  return (
    <Shell>
      {c.steps.length > 0 && <ol className="space-y-1.5" data-ask-howto>{c.steps.map((s, i) => <li key={i} className="t-small flex gap-2.5"><span className="t-data mt-px w-4 shrink-0 text-right" style={{ color: TONE.sodium }}>{i + 1}</span>{s}</li>)}</ol>}
      {c.guide && <div className={cn(c.steps.length > 0 && 'mt-2.5')}><Act icon={Footprints} onClick={() => { useCopilot.getState().setOpen(false); setTimeout(() => useGuideRequest.getState().set(c.guide!), 240) }}>{t('c.guide.start')}</Act></div>}
    </Shell>
  )
}

/** D92: the end of an opened list: "Show all N" opens the real page with the same filter */
function ShowAll({ n, t, onClick }: { n: number; t: TFn; onClick: () => void }) {
  return (
    <button className="link t-small mt-1.5 inline-flex items-center gap-1 px-1 font-[600]" onClick={onClick} data-ask-showall>
      {t('c.showall', { n: n.toLocaleString('en-IN') })}<ArrowUpRight className="size-3.5" aria-hidden /></button>
  )
}

function Job({ c, t }: { c: Extract<Card, { type: 'job' }>; t: TFn }) {
  const tone = c.due_state === 'overdue' ? TONE.rose : c.due_state === 'due_soon' ? TONE.sodium : TONE.teal
  return (
    <Shell accent={tone}>
      {c.jobs != null && <p className="t-small ink3">{t('c.jobs', { n: c.jobs, late: c.late ?? 0, soon: c.soon ?? 0 })}</p>}
      <p className="mt-1 text-[17px] font-[640] leading-snug">{c.street ?? '—'}</p>
      {c.title && <p className="t-small ink2">{c.title}</p>}
      {c.due_label && <p className="mt-1.5"><span className="rounded-full px-2.5 py-0.5 text-[13px] font-[600]"
        style={c.due_state === 'overdue' ? { background: tone, color: 'var(--ns-bg0)' } : { color: tone, boxShadow: 'inset 0 0 0 1.5px currentColor' }}>{c.due_label}</span></p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {c.nav && <a className="btn btn-line gc-press tap-md !h-auto min-h-[48px] justify-center py-1.5 text-center leading-tight" href={c.nav} target="_blank" rel="noreferrer"><Compass className="!size-5" />{t('c.nav')}</a>}
        {!c.opened && <button className={cn('btn btn-solid gc-press tap-md !h-auto min-h-[48px] justify-center py-1.5 text-center leading-tight', !c.nav && 'col-span-2')}
          onClick={() => { useCopilot.getState().setOpen(false); window.dispatchEvent(new CustomEvent('gc:field-open', { detail: c.wo })) }}><Footprints className="!size-5" />{t('c.visit')}</button>}
      </div>
    </Shell>
  )
}
