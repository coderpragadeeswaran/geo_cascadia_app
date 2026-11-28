/** D90: the assistant's state in the browser: the panel (closed by default), the conversation, the question in flight,
 *  and the client steps an answer asks for (fly the map to the answer, open a list, start a walkthrough, open a job).
 *  The server keeps the conversation (30 days, per user); "New chat" starts an empty one. */
import type { QueryClient } from '@tanstack/react-query'
import { create } from 'zustand'
import { ApiError } from '@/api/client'
import { askCopilot, cancelAction, confirmAction, getChat, undoAction, type AskContext, type ClientStep, type ListLink, type Msg } from '@/api/copilot'
import { KPI_DEFS, kpiFilter } from '@/lib/derive'
import type { Lang } from '@/lib/i18n'
import { isPhone } from '@/lib/usePhone'
import { useAnalyse } from '@/map/analyse'
import { EMPTY_FILTER, useUi, type Filter, type Page } from '@/store/ui'

export const COPILOT_W = 400
const CHAT_KEY = 'gc.copilot.chat'
const TIMEOUT_MS = 60_000

/** D90: the field app's Today route order (stop 1, 2, …): "next job" follows it when it is on screen */
export const useFieldRoute = create<{ order: number[]; set: (o: number[]) => void }>((set) => ({ order: [], set: (order) => set({ order }) }))

interface CopilotState {
  open: boolean
  chatId: number | null
  msgs: Msg[]
  busy: boolean
  /** set when the list of earlier chats is open */
  history: boolean
  /** D92: the language chosen in the panel (EN / தமிழ்), null = the default (field staff: their app language; offices: English) */
  chosen: Lang | null
  /** the language in use (chosen, else the default): the panel, the chips, the answers, the mic and the voice follow it */
  lang: Lang
  setChosen: (l: Lang) => void
  setOpen: (o: boolean) => void
  toggle: () => void
  send: (text: string) => Promise<void>
  confirm: (actionId: string) => Promise<void>
  cancel: (actionId: string) => Promise<void>
  undo: (undoId: string) => Promise<void>
  newChat: () => void
  openChat: (id: number) => Promise<void>
  restore: (uid: number | undefined) => Promise<void>
  setHistory: (h: boolean) => void
}

let inflight: AbortController | null = null
const LANG_KEY = 'gc.copilot.lang'
const readChosen = (): Lang | null => { try { const v = localStorage.getItem(LANG_KEY); return v === 'ta' || v === 'en' ? v : null } catch { return null } }
const remember = (id: number | null) => { try { if (id == null) sessionStorage.removeItem(CHAT_KEY); else sessionStorage.setItem(CHAT_KEY, String(id)) } catch { /* private mode */ } }

export function askContext(): AskContext {
  const ui = useUi.getState()
  const sel = ui.selected && 'id' in ui.selected && ['building', 'pole', 'streetlight', 'streetlight_gap', 'unmapped_business'].includes(ui.selected.kind)
    ? { kind: ui.selected.kind === 'pole' || ui.selected.kind === 'streetlight' ? 'asset' : ui.selected.kind === 'streetlight_gap' ? 'dark_stretch' : ui.selected.kind,
        area: ui.area ?? '', id: String(ui.selected.id) } : null
  const wo = ui.page === 'workorders' && ui.section && /^\d+$/.test(ui.section) ? Number(ui.section) : null
  const tl = ui.page === 'timeline' && ui.section ? ui.section.split('~') : null
  return {
    page: ui.page, area: ui.area, work_order: wo,
    selected: sel ?? (tl && tl.length === 3 ? { kind: tl[0], area: tl[1], id: tl[2] } : null),
    field_route: ui.page === 'field' ? useFieldRoute.getState().order : null,
  }
}

const errText = (e: unknown, lang: Lang) => {
  if (e instanceof DOMException && e.name === 'AbortError') return lang === 'ta' ? 'பதில் தாமதமானது. சற்று நேரத்தில் மீண்டும் முயலுங்கள்.' : 'The answer took too long. Try again in a moment.'
  if (e instanceof ApiError) return e.message
  return lang === 'ta' ? 'அது செல்லவில்லை. மீண்டும் முயலுங்கள்.' : 'That didn’t go through. Try again.'
}

export const useCopilot = create<CopilotState>((set, get) => ({
  open: false, chatId: null, msgs: [], busy: false, history: false, chosen: readChosen(), lang: readChosen() ?? 'en',
  setChosen: (l) => { try { localStorage.setItem(LANG_KEY, l) } catch { /* private mode */ } set({ chosen: l, lang: l }) },
  setOpen: (open) => set({ open, history: false }),
  toggle: () => set((s) => ({ open: !s.open, history: false })),
  setHistory: (history) => set({ history }),
  newChat: () => { inflight?.abort(); remember(null); set({ chatId: null, msgs: [], busy: false, history: false }) },
  openChat: async (id) => {
    try {
      const c = await getChat(id)
      remember(c.id)
      set({ chatId: c.id, msgs: c.messages, history: false })
    } catch { set({ history: false }) }
  },
  restore: async (uid) => {
    if (!uid || get().msgs.length) return
    let id: number | null = null
    try { id = Number(sessionStorage.getItem(CHAT_KEY)) || null } catch { /* private mode */ }
    if (id) await get().openChat(id)
  },
  send: async (raw) => {
    const text = raw.trim()
    if (!text || get().busy) return
    const lang: Lang = get().lang                                       // D92: the chosen language, whatever the script
    const mine: Msg = { id: `u${Date.now()}`, role: 'user', lang, text }
    set((s) => ({ msgs: [...s.msgs.filter((m) => !m.failed), mine], busy: true }))
    inflight?.abort()
    const ac = new AbortController()
    inflight = ac
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS)
    try {
      const r = await askCopilot({ chat_id: get().chatId, text, context: askContext(), lang }, ac.signal)
      remember(r.chat_id)
      set((s) => ({ chatId: r.chat_id, msgs: [...s.msgs, { ...r.message, fresh: true }], busy: false }))
      pending.push(...(r.message.client ?? []))
    } catch (e) {
      if (ac.signal.aborted && inflight !== ac) return                     // replaced by a newer question
      set((s) => ({ busy: false, msgs: [...s.msgs, { id: `e${Date.now()}`, role: 'assistant', lang, text: null, failed: true,
        cards: [{ type: 'notice', tone: 'error', text: errText(e, lang) }] }] }))
      retryText = text
    } finally { clearTimeout(timer) }
  },
  confirm: async (actionId) => {
    const id = get().chatId
    if (id == null) return
    mark(set, actionId, 'confirmed')
    try {
      const r = await confirmAction(id, actionId)
      if (r.message.cards?.[0]?.type === 'notice') mark(set, actionId, 'failed')
      set((s) => ({ msgs: [...s.msgs, { ...r.message, fresh: true }] }))
      pending.push(...(r.message.client ?? []))
    } catch (e) {
      mark(set, actionId, 'failed')
      const lang = get().msgs.at(-1)?.lang ?? 'en'
      set((s) => ({ msgs: [...s.msgs, { id: `e${Date.now()}`, role: 'assistant', lang, text: null, cards: [{ type: 'notice', tone: 'error', text: errText(e, lang) }] }] }))
    }
  },
  cancel: async (actionId) => {
    const id = get().chatId
    mark(set, actionId, 'cancelled')
    if (id != null) cancelAction(id, actionId).catch(() => undefined)
  },
  undo: async (undoId) => {
    const id = get().chatId
    if (id == null) return
    set((s) => ({ msgs: s.msgs.map((m) => ({ ...m, cards: m.cards?.map((c) => (c.type === 'done' && c.undo_id === undoId ? { ...c, undo_id: undefined, undone: true } as typeof c : c)) })) }))
    try {
      const r = await undoAction(id, undoId)
      set((s) => ({ msgs: [...s.msgs, { ...r.message, fresh: true }] }))
      pending.push(...(r.message.client ?? []))
    } catch (e) {
      const lang = get().msgs.at(-1)?.lang ?? 'en'
      set((s) => ({ msgs: [...s.msgs, { id: `e${Date.now()}`, role: 'assistant', lang, text: null, cards: [{ type: 'notice', tone: 'error', text: errText(e, lang) }] }] }))
    }
  },
}))

/** the question to send again after a failure ("Try again") */
export let retryText: string | null = null

function mark(set: (f: (s: CopilotState) => Partial<CopilotState>) => void, actionId: string, how: 'confirmed' | 'cancelled' | 'failed') {
  set((s) => ({ msgs: s.msgs.map((m) => ({ ...m, cards: m.cards?.map((c) => (c.type === 'confirm' && c.action_id === actionId ? { ...c, resolved: how } : c)) })) }))
}

// ------------------------------------------------------------------------------------------------ client steps
/** steps an answer asked for, run once by the panel (it has the query client) */
export const pending: ClientStep[] = []

export const useGuideRequest = create<{ topic: string | null; set: (t: string | null) => void }>((set) => ({ topic: null, set: (topic) => set({ topic }) }))
/** D90: a link the assistant made for the owner: the work order's "Ask the owner" section opens with it (share card) */
export const useOwnerShare = create<{ share: { wid: number; url: string; compare: unknown } | null; set: (s: { wid: number; url: string; compare: unknown } | null) => void }>((set) => ({ share: null, set: (share) => set({ share }) }))

export function runClient(qc: QueryClient) {
  while (pending.length) {
    const s = pending.shift()!
    if (s.refresh) for (const k of s.refresh) qc.invalidateQueries({ queryKey: [k === 'notices' ? 'notices' : k] })
    if (s.owner_share) useOwnerShare.getState().set(s.owner_share)
    if (s.go) useUi.getState().go(s.go.page as Page, s.go.section ?? null)
    if (s.guide) { useCopilot.getState().setOpen(false); setTimeout(() => useGuideRequest.getState().set(s.guide!), 260) }
    if (s.field_open != null) { useCopilot.getState().setOpen(false); window.dispatchEvent(new CustomEvent('gc:field-open', { detail: s.field_open })) }
    if (s.analyse) {
      const ui = useUi.getState()
      useCopilot.getState().setOpen(false)
      if (ui.page !== 'explore') ui.go('explore')
      setTimeout(() => {
        useUi.getState().setAnalyse(true)
        const w = s.analyse?.wards ?? []
        if (w.length) { const a = useAnalyse.getState(); a.setBy('wards'); a.setWards(w) }
      }, 200)
    }
  }
}

/** "Show on map": go to the map, switch area if needed, emphasise and frame the answer's places */
export function showOnMap(items: { kind: string; area?: string; id?: string; object_id?: string }[], label: string) {
  const ui = useUi.getState()
  const area = items.find((i) => i.area)?.area
  if (!area) return
  const of = (k: string) => items.filter((i) => i.area === area && (i.kind === k)).map((i) => String(i.object_id ?? i.id))
  const focus = { area, buildings: of('building'), assets: of('asset'), gaps: of('dark_stretch'), label, key: `${area}:${label}:${items.length}:${Date.now()}` }
  if (ui.page !== 'explore') ui.go('explore')
  if (ui.area !== area) ui.setArea(area)
  // after a possible area switch has started loading, so the map frames the answer, not the area
  setTimeout(() => useUi.getState().setCopilotFocus(focus), ui.area !== area ? 900 : 0)
  if (typeof window !== 'undefined' && window.innerWidth < 900) useCopilot.getState().setOpen(false)
}

/** "Open list" (and "Show all N"): the real page with the SAME filter as the answer, its items highlighted.
 *  D92: the map: when the answer is exactly a key number (+ its street) that key number's own list opens; otherwise
 *  the list holds exactly the answer's objects (`all`: e.g. its 6 shops, never all 22 not in the register, never the
 *  map's previous filter). On a phone the Map list opens with them. Orders: Orders with the answer's filters. */
export function openList(link: ListLink, all?: { kind: string; area?: string; id?: string; object_id?: string }[]) {
  const ui = useUi.getState()
  useCopilot.getState().setOpen(false)
  if (link.page === 'explore') {
    const switching = !!link.area && ui.area !== link.area
    if (switching) ui.setArea(link.area!)
    const phone = isPhone()
    const kpi = !phone && link.exact && link.kpi ? KPI_DEFS.find((d) => d.key === link.kpi) : undefined
    const ids = (k: string) => (all ?? []).filter((i) => i.kind === k && (!link.area || !i.area || i.area === link.area)).map((i) => String(i.id ?? i.object_id))
    const f: Filter = kpi ? kpiFilter(kpi, link.street ?? null)
      : { ...EMPTY_FILTER, ...((link.filter ?? {}) as Partial<Filter>), street: null,
          ask: { label: link.label ?? '', buildings: ids('building'), assets: ids('asset'), gaps: ids('dark_stretch') } }
    if (phone) ui.go('explore', 'list')
    else if (ui.page !== 'explore') ui.go('explore')
    setTimeout(() => useUi.getState().setFilter(f, { kpi: kpi ? kpi.key : null, frame: true }), switching ? 900 : 0)
    return
  }
  if (link.page === 'workorders' && link.filters && Object.keys(link.filters).length) {
    ui.openList({ page: 'workorders', filters: link.filters as Record<string, string | boolean>, label: `Ask: ${link.label ?? ''}` })
    return
  }
  ui.go(link.page as Page, link.section ?? null)
}
