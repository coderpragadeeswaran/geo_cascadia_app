/** D90 "Ask GEO-CASCADIA": the assistant's panel — a slide-in side panel on a laptop (right, 400 px, no backdrop: the
 *  rest of the screen stays usable), a bottom sheet on a phone. Closed by default; opened by the round Ask button
 *  (laptop, bottom-right of every signed-in page), the Ask tile (phone home, field app) or a nudge. Conversation, the
 *  input with an optional mic, role- and page-aware suggestion chips, the answer cards, and a cost line per answer. */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, History, Mic, MicOff, Plus, Settings2, Sparkles, Square, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKE } from 'react'
import { useDemo, useMe } from '@/api/auth'
import { usePrefs, useSavePrefs } from '@/api/briefing'
import { dismissNudge, listChats, useNudge, type Msg } from '@/api/copilot'
import { REDUCED, Skel } from '@/components/DueChip'
import { useWelcome } from '@/components/Welcome'
import { Tip } from '@/components/ui/tooltip'
import { CT, type CKey } from '@/lib/copilotStrings'
import { useFieldLang } from '@/lib/fieldT'
import { tr, type Lang } from '@/lib/i18n'
import { usePhone } from '@/lib/usePhone'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { CardView } from './Cards'
import { guideSteps } from './guides'
import { COPILOT_W, retryText, runClient, useCopilot, useGuideRequest } from './store'
import { canListen, canSpeak, listen, speak, stopSpeaking } from './voice'

/** the panel chrome's language: field staff their EN / தமிழ் switch, offices English (D80) */
function useChromeLang(): Lang {
  const role = useMe().data?.user?.role
  const fl = useFieldLang((s) => s.lang)
  return role === 'field' && fl === 'ta' ? 'ta' : 'en'
}
const useT = () => { const l = useChromeLang(); return (k: CKey, v?: Record<string, string | number>) => tr(CT, k, l, v) }

// ------------------------------------------------------------------------------------------------ chips
function useChips(): string[] {
  const role = useMe().data?.user?.role
  const page = useUi((s) => s.page)
  const sel = useUi((s) => (s.selected && 'kind' in s.selected ? s.selected.kind : null))
  const section = useUi((s) => s.section)
  const lang = useChromeLang()
  const c = (k: CKey) => tr(CT, k, lang)
  const woOpen = page === 'workorders' && !!section && /^\d+$/.test(section)
  if (role === 'field') return [c('s.next'), c('s.submit'), c('s.step3')]
  const ctx: string[] = []
  if (sel === 'building') ctx.push(c('s.why'), c('s.history'))
  if (woOpen) ctx.push(c('s.due3'), c('s.owner'))
  const base: Record<string, CKey[]> = role === 'head'
    ? { explore: ['s.shops', 's.zone', 's.today'], workorders: ['s.overdue', 's.zone', 's.best'], scorecard: ['s.zone', 's.remind', 's.best'],
        requests: ['s.requests', 's.page', 's.today'], visits: ['s.page', 's.overdue', 's.today'] }
    : { explore: ['s.shops', 's.overdue.mine', 's.today'], workorders: ['s.overdue.mine', 's.owners', 's.remind'], scorecard: ['s.overdue.mine', 's.remind', 's.today'],
        requests: ['s.page', 's.overdue.mine', 's.today'], visits: ['s.page', 's.overdue.mine', 's.owners'] }
  const list = (base[page] ?? ['s.page', role === 'head' ? 's.zone' : 's.overdue.mine', 's.today']).map(c)
  return [...ctx, ...list].slice(0, 4)
}

// ------------------------------------------------------------------------------------------------ the host (mount once per layout)
export function CopilotHost() {
  const me = useMe().data?.user
  const open = useCopilot((s) => s.open)
  const msgs = useCopilot((s) => s.msgs)
  const qc = useQueryClient()
  const phone = usePhone()
  const prefs = usePrefs().data
  const topic = useGuideRequest((s) => s.topic)
  const spoken = useRef<string | number | null>(null)
  useEffect(() => { void useCopilot.getState().restore(me?.id) }, [me?.id])
  useEffect(() => { useCopilot.getState().newChat(); useCopilot.getState().setOpen(false) }, [me?.id])   // a new user: a fresh panel
  useEffect(() => { runClient(qc) }, [msgs, qc])
  // a walkthrough asked for by an answer: in the welcome's spotlight, in the language it was asked in
  useEffect(() => {
    if (!topic) return
    const lang = useCopilot.getState().msgs.at(-1)?.lang ?? 'en'
    const steps = guideSteps(topic, lang)
    useGuideRequest.getState().set(null)
    if (steps.length) useWelcome.getState().startGuide({ steps, lang })
  }, [topic])
  // read the newest answer aloud (when switched on)
  useEffect(() => {
    const m = msgs.at(-1)
    if (!m || m.role !== 'assistant' || !m.fresh || spoken.current === m.id || !prefs?.copilot_speak) return
    spoken.current = m.id
    const c = m.cards?.[0]
    const say = m.text || (c && 'title' in c ? c.title : c && 'text' in c ? c.text : c && 'headline' in c ? `${c.headline} ${'label' in c ? c.label : ''}` : '')
    if (say) speak(String(say), m.lang)
  }, [msgs, prefs?.copilot_speak])
  useEffect(() => { if (!open) stopSpeaking() }, [open])
  if (!me || !['head', 'zonal', 'field'].includes(me.role)) return null
  return <AnimatePresence>{open && <Panel key="ask" phone={phone} />}</AnimatePresence>
}

// ------------------------------------------------------------------------------------------------ the round button (laptop)
export function AskFab({ className, style, small = false }: { className?: string; style?: React.CSSProperties; small?: boolean }) {
  const open = useCopilot((s) => s.open)
  const nudge = useNudge().data?.nudge
  const t = useT()
  return (
    <Tip label={nudge ? nudge.text : t('ask.tip')} side="left">
      <button onClick={() => useCopilot.getState().toggle()} aria-expanded={open} aria-label={nudge ? `${t('ask.title')} — ${nudge.text}` : t('ask.title')} data-ask-button
        className={cn('gc-press pointer-events-auto relative flex cursor-pointer', small ? 'size-[48px]' : 'size-[56px]', ' flex-col items-center justify-center gap-0.5 rounded-full text-[11.5px] font-[700] leading-none shadow-[0_10px_30px_-8px_rgb(0_0_0/0.6)]', className)}
        style={{ background: open ? 'var(--ns-bg2)' : 'var(--ns-sodium)', color: open ? 'var(--ns-sodium)' : 'var(--ns-bg0)', boxShadow: open ? 'inset 0 0 0 1.5px var(--ns-sodium)' : undefined, ...style }}>
        {open ? <X className="size-5" aria-hidden /> : <Sparkles className="size-5" aria-hidden />}
        <span style={{ letterSpacing: '0.04em' }}>{t('ask')}</span>
        {nudge && !open && (
          <span className="t-data absolute -right-1 -top-1 flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1 text-[12.5px] font-[700]"
            style={{ background: 'var(--ns-no-record)', color: 'var(--ns-bg0)', boxShadow: '0 0 0 2px var(--ns-bg0)' }} data-ask-badge>{nudge.n > 99 ? '99+' : nudge.n}</span>
        )}
      </button>
    </Tip>
  )
}

/** the Ask button on pages other than the map (the map stacks it above its own controls) */
export function AskFabFixed() {
  const page = useUi((s) => s.page)
  const analyse = useUi((s) => s.analyse)
  if (page === 'explore' || analyse) return null
  return <div className="pointer-events-none absolute bottom-4 right-4 z-[45]"><AskFab small /></div>
}

/** the phone home tile (Head office, zonal office) and the field app's tile */
export function AskTile({ compact = false }: { compact?: boolean }) {
  const nudge = useNudge().data?.nudge
  const t = useT()
  const lang = useChromeLang()
  return (
    <button onClick={() => useCopilot.getState().setOpen(true)} data-phone-tile="ask"
      className={cn('sheet gc-press relative flex w-full cursor-pointer items-center gap-3.5 px-4 text-left transition-transform active:scale-[0.98]', compact ? 'min-h-[68px] py-3' : 'min-h-[92px] py-4')}
      style={{ boxShadow: 'inset 0 0 0 1.5px color-mix(in srgb, var(--ns-sodium) 60%, transparent)' }}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium)', color: 'var(--ns-bg0)' }}><Sparkles className="size-[22px]" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-[640] leading-tight">{t('ask.title')}</span>
        <span className="t-small ink2 block leading-snug">{nudge ? (lang === 'ta' ? nudge.text_ta : nudge.text) : t('ask.tile.sub')}</span>
      </span>
      {nudge && <span className="t-data min-w-[30px] rounded-full px-2 py-0.5 text-center text-[15px] font-[700]" style={{ background: 'var(--ns-no-record)', color: 'var(--ns-bg0)' }} data-ask-badge>{nudge.n}</span>}
    </button>
  )
}

// ------------------------------------------------------------------------------------------------ the panel
function Panel({ phone }: { phone: boolean }) {
  const t = useT()
  const lang = useChromeLang()
  const msgs = useCopilot((s) => s.msgs)
  const busy = useCopilot((s) => s.busy)
  const history = useCopilot((s) => s.history)
  const role = useMe().data?.user?.role
  const name = useMe().data?.user?.name?.split(' ')[0]
  const demo = useDemo()
  const [settings, setSettings] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  // a new question or answer: bring the newest question to the top, so the answer is read from its first line
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const qs = el.querySelectorAll<HTMLElement>('[data-ask-q]')
    const last = qs[qs.length - 1]
    const top = last ? last.offsetTop - 12 : el.scrollHeight
    el.scrollTo({ top: busy ? el.scrollHeight : top, behavior: REDUCED ? 'auto' : 'smooth' })
  }, [msgs.length, busy])
  useEffect(() => { const tm = setTimeout(() => input.current?.focus(), REDUCED ? 0 : 220); return () => clearTimeout(tm) }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useWelcome.getState().step != null) return
      if ((e.target as HTMLElement)?.closest?.('[data-ask-panel]') || phone) { e.stopImmediatePropagation(); useCopilot.getState().setOpen(false) }
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [phone])
  const spring = REDUCED ? { duration: 0 } : { type: 'spring' as const, stiffness: 380, damping: 38 }
  const body = (
    <>
      <header className="flex shrink-0 items-center gap-1.5 px-4 pb-2.5 pt-3.5" style={{ borderBottom: '1px solid var(--ns-line)' }}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium-soft)', color: 'var(--ns-sodium)' }}><Sparkles className="size-[17px]" aria-hidden /></span>
        <h2 id="ask-title" className="min-w-0 flex-1 truncate text-[17px] font-[640]" style={{ fontStretch: '90%' }}>{t('ask.title')}</h2>
        <HeadBtn label={t('ask.new')} onClick={() => useCopilot.getState().newChat()} disabled={!msgs.length}><Plus /></HeadBtn>
        {!demo && <HeadBtn label={t('ask.history')} onClick={() => useCopilot.getState().setHistory(!history)} on={history}><History /></HeadBtn>}
        <HeadBtn label={t('ask.settings')} onClick={() => setSettings(!settings)} on={settings}><Settings2 /></HeadBtn>
        <HeadBtn label={t('ask.close')} onClick={() => useCopilot.getState().setOpen(false)}><X /></HeadBtn>
      </header>
      <AnimatePresence initial={false}>{settings && <VoiceSettings key="vs" onClose={() => setSettings(false)} />}</AnimatePresence>
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite" data-ask-scroll>
        {history ? <Chats /> : (
          <>
            <NudgeRow />
            {!msgs.length && !busy ? (
              <div className="gc-rise pt-2">
                <p className="text-[19px] font-[620] leading-snug">{t('ask.hello', { name: name ? `, ${name}` : '' })}</p>
                <p className="t-small ink2 mt-1.5">{t('ask.hello.sub')}</p>
                <p className="t-micro mt-5">{t('ask.try')}</p>
                <Chips big />
              </div>
            ) : (
              <ol className="space-y-4">
                {msgs.map((m) => <MsgView key={m.id} m={m} />)}
                {busy && <Typing />}
              </ol>
            )}
          </>
        )}
      </div>
      <footer className="shrink-0 px-3 pb-3 pt-2" style={{ borderTop: '1px solid var(--ns-line)', paddingBottom: phone ? 'calc(12px + env(safe-area-inset-bottom))' : undefined }}>
        {msgs.length > 0 && !history && <Chips />}
        <Composer inputRef={input} placeholder={t(role === 'field' ? 'ask.placeholder.field' : 'ask.placeholder')} lang={lang} />
        {demo && <p className="t-small ink3 mt-1.5 px-1">{t('ask.demo')}</p>}
      </footer>
    </>
  )
  if (phone) {
    return (
      <motion.div className="fixed inset-0 z-[62]" initial={{ opacity: 0 }} animate={{ opacity: 1, pointerEvents: 'auto' }} exit={{ opacity: 0, pointerEvents: 'none' }}>
        <div className="absolute inset-0" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 55%, transparent)' }} onClick={() => useCopilot.getState().setOpen(false)} aria-hidden />
        <motion.section role="dialog" aria-modal="true" aria-labelledby="ask-title" data-ask-panel
          className="absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-[18px]" style={{ height: 'min(88dvh, 760px)', background: 'var(--ns-bg1)', boxShadow: '0 -14px 44px rgba(0,0,0,.4)' }}
          initial={REDUCED ? false : { y: 90 }} animate={{ y: 0 }} exit={REDUCED ? { opacity: 0 } : { y: 140 }} transition={spring}
          drag={REDUCED ? false : 'y'} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }} dragListener={false}>
          <DragHandle />
          {body}
        </motion.section>
      </motion.div>
    )
  }
  return (
    <motion.aside role="complementary" aria-labelledby="ask-title" data-ask-panel
      className="fixed bottom-0 right-0 top-0 z-[62] flex flex-col" style={{ width: COPILOT_W, maxWidth: '100vw', background: 'var(--ns-bg1)', borderLeft: '1px solid var(--ns-line-strong)', boxShadow: '-18px 0 48px rgba(0,0,0,.32)' }}
      initial={REDUCED ? false : { x: 48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { x: 48, opacity: 0 }} transition={spring}>
      {body}
    </motion.aside>
  )
}

const DragHandle = () => <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full" style={{ background: 'var(--ns-line-strong)' }} aria-hidden />

function HeadBtn({ label, onClick, children, on, disabled }: { label: string; onClick: () => void; children: React.ReactNode; on?: boolean; disabled?: boolean }) {
  return (
    <Tip label={label}>
      <button className={cn('btn btn-icon gc-press', on && 'btn-solid')} onClick={onClick} aria-label={label} aria-pressed={on} disabled={disabled}>{children}</button>
    </Tip>
  )
}

function Chips({ big = false }: { big?: boolean }) {
  const chips = useChips()
  const busy = useCopilot((s) => s.busy)
  return (
    <ul className={cn(big ? 'gc-stagger mt-2 flex flex-col gap-2' : 'mb-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]')} aria-label="Suggestions">
      {chips.map((c) => (
        <li key={c} className={big ? '' : 'shrink-0'}>
          <button disabled={busy} onClick={() => useCopilot.getState().send(c)} data-ask-chip
            className={cn('gc-press cursor-pointer text-left transition-colors', big
              ? 'flex min-h-[46px] w-full items-center rounded-[var(--ns-r-sheet)] px-3.5 text-[15.5px] font-[560] hover:bg-line'
              : 'h-8 whitespace-nowrap rounded-full px-3 text-[14px] font-[540] hover:bg-line')}
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)', background: big ? 'var(--ns-bg2)' : undefined }}>{c}</button>
        </li>
      ))}
    </ul>
  )
}

function NudgeRow() {
  const q = useNudge()
  const n = q.data?.nudge
  const lang = useChromeLang()
  const t = useT()
  const qc = useQueryClient()
  if (!n) return null
  const hide = () => qc.setQueriesData({ queryKey: ['copilot', 'nudge'] }, { nudge: null })
  return (
    <div className="gc-rise mb-4 rounded-[var(--ns-r-sheet)] px-3.5 py-3" style={{ background: 'var(--ns-sodium-soft)' }} role="status" data-ask-nudge>
      <p className="text-[15.5px] font-[580] leading-snug">{lang === 'ta' ? n.text_ta : n.text}</p>
      <div className="mt-2 flex gap-2">
        <button className="btn btn-solid gc-press h-9" onClick={() => { hide(); void useCopilot.getState().send(n.ask) }}>{t('nudge.do')}</button>
        <button className="btn gc-press h-9" onClick={() => { hide(); dismissNudge(n.key).catch(() => undefined) }}>{t('nudge.dismiss')}</button>
      </div>
    </div>
  )
}

function Chats() {
  const t = useT()
  const [rows, setRows] = useState<{ id: number; title: string; updated_at: string }[] | null>(null)
  useEffect(() => { listChats().then((r) => setRows(r.chats)).catch(() => setRows([])) }, [])
  if (!rows) return <div className="space-y-2"><Skel className="h-12" /><Skel className="h-12" /><Skel className="h-12" /></div>
  if (!rows.length) return <p className="t-small ink2">{t('ask.history.none')}</p>
  return (
    <ul className="gc-stagger space-y-1.5">
      {rows.map((c) => (
        <li key={c.id}><button className="w-full cursor-pointer rounded-[var(--ns-r-control)] px-3 py-2.5 text-left hover:bg-line" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}
          onClick={() => useCopilot.getState().openChat(c.id)}>
          <span className="block truncate text-[15px] font-[560]">{c.title}</span>
          <span className="t-small ink3">{new Date(c.updated_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></button></li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------------------------------------ messages
function MsgView({ m }: { m: Msg }) {
  const t = (k: CKey, v?: Record<string, string | number>) => tr(CT, k, m.lang, v)
  if (m.role === 'user') {
    return (
      <li className="flex justify-end" data-ask-q>
        <p className="gc-rise max-w-[85%] rounded-[16px] rounded-br-[6px] px-3.5 py-2 text-[15.5px] leading-snug" style={{ background: 'var(--ns-sodium-soft)' }}>{m.text}</p>
      </li>
    )
  }
  const cost = m.cost
  return (
    <li className="space-y-2" data-ask-answer>
      {m.notice && <p className="t-small ink2 rounded-[var(--ns-r-control)] px-3 py-2" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }} data-ask-fallback>{m.notice}</p>}
      {m.text && <Typed text={m.text} fresh={!!m.fresh} />}
      {(m.cards ?? []).map((c, i) => (c.type === 'chips'
        ? <div key={i}><p className="t-small ink2">{c.text}</p><Chips big /></div>
        : <CardView key={i} card={c} msg={m} />))}
      {m.failed && retryText && <button className="btn btn-line gc-press h-9" onClick={() => useCopilot.getState().send(retryText!)}>{t('ask.retry')}</button>}
      {cost && !m.failed && (m.model || m.fallback) && (
        <p className="t-small ink3 text-[12.5px]" title={m.model ? t('ask.cost.tokens', { model: m.model_name ?? m.model, in: cost.tokens_in.toLocaleString('en-IN'), out: cost.tokens_out.toLocaleString('en-IN'), ms: ((m.ms ?? 0) / 1000).toFixed(1) }) : undefined} data-ask-cost>
          {m.model ? t('ask.cost', { usd: `$${cost.usd < 0.0001 ? cost.usd.toFixed(6) : cost.usd.toFixed(5)}` }) : t('ask.cost.rules')}
        </p>
      )}
    </li>
  )
}

/** the answer's sentence types itself in (about 30 ms a word, at most 0.9 s); reduced motion: at once */
function Typed({ text, fresh }: { text: string; fresh: boolean }) {
  const words = useMemo(() => text.split(/(\s+)/), [text])
  const [n, setN] = useState(fresh && !REDUCED ? 0 : words.length)
  useEffect(() => {
    if (n >= words.length) return
    const step = Math.max(12, Math.min(30, 900 / words.length))
    const tm = setTimeout(() => setN((x) => x + 2), step)
    return () => clearTimeout(tm)
  }, [n, words.length])
  return <p className="text-[16px] leading-[1.45]">{words.slice(0, n).join('')}{n < words.length && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse" style={{ background: 'var(--ns-sodium)' }} />}</p>
}

function Typing() {
  const t = useT()
  return (
    <li className="space-y-2" aria-label={t('ask.thinking')} role="status">
      <span className="inline-flex items-center gap-2 rounded-full px-3 py-1.5" style={{ background: 'var(--ns-bg2)' }}>
        {[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full" style={{ background: 'var(--ns-sodium)', animation: REDUCED ? undefined : `gc-dot 1s ${i * 0.15}s infinite ease-in-out` }} />)}
        <span className="t-small ink2">{t('ask.thinking')}</span>
      </span>
      <Skel className="h-[118px] w-full" />
    </li>
  )
}

// ------------------------------------------------------------------------------------------------ the input
function Composer({ inputRef, placeholder, lang }: { inputRef: React.RefObject<HTMLTextAreaElement>; placeholder: string; lang: Lang }) {
  const [text, setText] = useState('')
  const busy = useCopilot((s) => s.busy)
  const prefs = usePrefs().data
  const t = useT()
  const [listening, setListening] = useState(false)
  const [micLang, setMicLang] = useState<Lang>(lang)
  const [micErr, setMicErr] = useState<string | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => { const el = inputRef.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(120, el.scrollHeight)}px` }, [text, inputRef])
  const send = () => { const v = text.trim(); if (!v || busy) return; setText(''); void useCopilot.getState().send(v) }
  const onKey = (e: RKE<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }
  const mic = () => {
    if (listening) { stop.current?.(); setListening(false); return }
    setMicErr(null); setListening(true)
    let last = ''
    stop.current = listen(micLang, (s, fin) => {
      if (s) { last = s; setText(s) }
      if (fin) { setListening(false); if (last) { setText(''); void useCopilot.getState().send(last); last = '' } }
    }, (code) => { setListening(false); setMicErr(code === 'not-allowed' || code === 'service-not-allowed' ? t('ask.mic.denied') : code === 'unsupported' ? t('ask.voice.none') : null) })
  }
  const voice = !!prefs?.copilot_voice && canListen()
  return (
    <>
      <div className="flex items-end gap-1.5 rounded-[var(--ns-r-sheet)] px-2 py-1.5 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
        style={{ background: 'var(--ns-bg2)', boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }}>
        {voice && (
          <button className={cn('btn btn-icon gc-press shrink-0', listening && 'btn-solid')} onClick={mic} aria-label={listening ? t('ask.mic.on') : t('ask.mic')} aria-pressed={listening} data-ask-mic>
            {listening ? <MicOff /> : <Mic />}</button>
        )}
        {voice && (
          <button className="t-data h-[34px] shrink-0 rounded-[var(--ns-r-control)] px-1.5 text-[12.5px] ink2 hover:bg-line" onClick={() => setMicLang(micLang === 'en' ? 'ta' : 'en')}
            aria-label={`${t('ask.mic.lang')}: ${micLang === 'ta' ? 'தமிழ்' : 'English'}`} title={t('ask.mic.lang')}>{micLang === 'ta' ? 'தமி' : 'EN'}</button>
        )}
        <textarea ref={inputRef} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} maxLength={600}
          placeholder={listening ? t('ask.mic.on') : placeholder} aria-label={placeholder} data-ask-input
          className="min-h-[34px] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-[7px] text-[15.5px] leading-[1.3] outline-none placeholder:text-[var(--ns-ink3)]" />
        <button className="btn btn-solid btn-icon gc-press shrink-0 rounded-full" onClick={busy ? () => undefined : send} disabled={!text.trim() && !busy} aria-label={t('ask.send')} data-ask-send>
          {busy ? <Square className="!size-3.5" /> : <ArrowUp />}</button>
      </div>
      {micErr && <p className="t-small mt-1.5 px-1" style={{ color: 'var(--ns-no-record)' }} role="alert">{micErr}</p>}
    </>
  )
}

function VoiceSettings({ onClose }: { onClose: () => void }) {
  const t = useT()
  const prefs = usePrefs().data
  const save = useSavePrefs()
  const row = (k: 'copilot_voice' | 'copilot_speak', label: string, ok: boolean, none: string) => (
    <label className={cn('flex min-h-[44px] items-center gap-3', !ok && 'opacity-60')}>
      <input type="checkbox" className="size-4 accent-[var(--ns-sodium)]" checked={!!prefs?.[k] && ok} disabled={!ok} onChange={(e) => save({ [k]: e.target.checked })} />
      <span className="min-w-0 flex-1"><span className="block text-[15px]">{label}</span>{!ok && <span className="t-small ink3 block">{none}</span>}</span>
    </label>
  )
  return (
    <motion.div initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }} className="shrink-0 overflow-hidden" style={{ borderBottom: '1px solid var(--ns-line)' }}>
      <div className="px-4 py-2">
        {row('copilot_voice', t('ask.voice'), canListen(), t('ask.voice.none'))}
        {row('copilot_speak', t('ask.speak'), canSpeak(), t('ask.speak.none'))}
        <button className="link t-small" onClick={onClose}>{t('ask.close')}</button>
      </div>
    </motion.div>
  )
}
