/** D83: the morning briefing ("Today" card) and each user's own preferences (briefing on / off, first-login welcome
 *  done), backend/app/briefing.py. A demo session saves nothing on the server, so its choices live in this browser. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMe } from './auth'
import { api } from './client'

export interface BriefLink { page: 'workorders' | 'explore' | 'requests'; filters?: Record<string, string | boolean>; area?: string; match?: string }
export interface BriefLine { key: 'visits' | 'overdue' | 'flagged' | 'mismatches' | 'requests'; n: number; text: string; sub: string | null
  by_zone?: { zone_id: string; zone: string; overdue: number; escalated: number }[] | null; link: BriefLink | null }
export interface Briefing { role: 'head' | 'zonal'; since: string; first_visit: boolean; enabled: boolean; dismissed_today: boolean
  show: boolean; today: string; scope: string | null; lines: BriefLine[] }
export interface Prefs { briefing_on: boolean; welcome_done: boolean; demo: boolean; copilot_voice?: boolean; copilot_speak?: boolean
  /** D94: the phone's own first-login welcome */
  welcome_phone_done?: boolean }

const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

/** demo sessions: the same choices, kept in this browser per demo role */
const localKey = (role: string | undefined, k: string) => `gc.demo.${role ?? 'x'}.${k}`
const localGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const localSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

export function usePrefs() {
  const me = useMe().data
  const u = me?.user
  return useQuery({
    queryKey: ['prefs', u?.id], enabled: !!u && u.role !== 'platform', staleTime: 5 * 60_000,
    queryFn: async () => {
      const p = await api<Prefs>('/me/prefs')
      if (!p.demo) return p
      return { ...p, welcome_done: localGet(localKey(u?.role, 'welcome')) === '1', welcome_phone_done: localGet(localKey(u?.role, 'welcome_phone')) === '1', briefing_on: localGet(localKey(u?.role, 'briefing')) !== '0',
        copilot_voice: localGet(localKey(u?.role, 'voice')) === '1', copilot_speak: localGet(localKey(u?.role, 'speak')) === '1' }
    },
  })
}

export function useSavePrefs() {
  const qc = useQueryClient()
  const u = useMe().data?.user
  return async (b: Partial<Pick<Prefs, 'briefing_on' | 'welcome_done' | 'welcome_phone_done' | 'copilot_voice' | 'copilot_speak'>>) => {
    qc.setQueryData<Prefs>(['prefs', u?.id], (d) => d && { ...d, ...b })                // at once; the server confirms
    if (u?.demo) {
      if (b.welcome_done != null) localSet(localKey(u.role, 'welcome'), b.welcome_done ? '1' : '0')
      if (b.welcome_phone_done != null) localSet(localKey(u.role, 'welcome_phone'), b.welcome_phone_done ? '1' : '0')   // D94
      if (b.briefing_on != null) localSet(localKey(u.role, 'briefing'), b.briefing_on ? '1' : '0')
      if (b.copilot_voice != null) localSet(localKey(u.role, 'voice'), b.copilot_voice ? '1' : '0')   // D90
      if (b.copilot_speak != null) localSet(localKey(u.role, 'speak'), b.copilot_speak ? '1' : '0')
      qc.invalidateQueries({ queryKey: ['briefing'] })
      return
    }
    try { qc.setQueryData(['prefs', u?.id], await api<Prefs>('/me/prefs', json('PUT', b))) } finally { qc.invalidateQueries({ queryKey: ['briefing'] }) }
  }
}

export const useBriefing = (enabled: boolean) => useQuery({
  queryKey: ['briefing'], enabled, staleTime: 5 * 60_000, refetchOnWindowFocus: false,
  queryFn: () => api<Briefing>('/briefing'),
})
export const dismissBriefing = () => api<{ dismissed: string }>('/briefing/dismiss', json('POST'))

/** "since yesterday, 6:40 pm" / "since Mon 24 Nov" / "in the last day" */
export function sinceText(iso: string, firstVisit: boolean) {
  if (firstVisit) return 'in the last day'
  const d = new Date(iso), now = new Date()
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(now) - day(d)) / 86_400_000)
  const t = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  if (diff <= 0) return `since ${t} today`
  if (diff === 1) return `since yesterday, ${t}`
  return `since ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`
}

/** read a short text aloud (browser speech, English); returns a stop function, or null without speech */
export function speak(text: string, onEnd?: () => void): (() => void) | null {
  const s = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  if (!s || typeof SpeechSynthesisUtterance === 'undefined') return null
  s.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-IN'
  const v = s.getVoices().find((x) => x.lang === 'en-IN') ?? s.getVoices().find((x) => x.lang.startsWith('en'))
  if (v) u.voice = v
  u.rate = 0.98
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  s.speak(u)
  return () => { s.cancel(); onEnd?.() }
}
export const canSpeak = () => typeof window !== 'undefined' && !!window.speechSynthesis
