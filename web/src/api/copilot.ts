/** D90: the assistant's API (backend/app/copilot.py). The server runs every tool as the signed-in user through the app's
 *  own routes; the app only shows the cards and runs the client steps (fly the map, open a list, a walkthrough). */
import { useQuery } from '@tanstack/react-query'
import type { Lang } from '@/lib/i18n'
import { useMe } from './auth'
import { api } from './client'

export interface Photo { pano_id: string; heading: number; pitch?: number; fov?: number; x1?: number; y1?: number; x2?: number; y2?: number }
export interface PlaceItem { kind: 'building' | 'asset' | 'dark_stretch'; area: string; id: string; street: string | null; lat: number | null; lon: number | null
  title: string | null; what: string; conf: 'high' | 'medium' | 'low' | 'check'; reason: string | null; photo: Photo | null; match?: string; length_m?: number }
export interface OrderItem { id: number; number: string | null; title: string | null; street: string | null; zone?: string | null; due_state?: string | null
  due_label?: string | null; who?: string | null; status?: string | null; kind?: string; area?: string; object_id?: string; lat?: number | null; lon?: number | null }
export interface Why { source: string; rule?: string | null; scanned?: number }
export interface ListLink { page: string; area?: string; filter?: Record<string, unknown>; street?: string | null; filters?: Record<string, unknown>; label?: string; section?: string
  /** D92: the answer is exactly this key number (+ street): open its own list; else the answer's ids */
  exact?: boolean; kpi?: string | null }
export type Card =
  | { type: 'places'; headline: string; label: string; where: string; total: number; items: PlaceItem[]; more: number; kind: string; list: ListLink | null; why: Why; all?: { kind: string; area: string; id: string }[]; noun?: string; note?: string }
  | { type: 'orders'; headline: string; label: string; where?: string; total?: number; items: OrderItem[]; more: number; list: ListLink | null; why: Why; all?: { kind: string; area: string; object_id: string }[]; noun?: string }
  | { type: 'stat'; headline: string; value?: number; value_label?: string; rows: { label: string; value: number | string | null; sub?: string | null; list?: ListLink; link?: ListLink | null }[]; page?: string; analyse?: { wards: number[] }; why: Why }
  | { type: 'notes'; headline: string; label: string; items: { id: number; title: string; body: string | null; at: string; wo: number | null }[]; more: number }
  | { type: 'requests'; headline: string; label: string; items: { id: number | string; number?: string; street: string; zone?: string; status: string; who?: string; ward?: string }[]; more: number; list: ListLink | null; why: Why }
  | { type: 'timeline'; headline: string; street: string | null; events: { at: string | null; title: string; cat: string; future: boolean }[]; open: ListLink; total: number; why: Why }
  | { type: 'why'; headline: string; street: string | null; lines: string[]; photo?: Photo | null; item?: { kind: string; area: string; id: string; lat: number; lon: number }; status?: string; open?: ListLink; why: Why }
  | { type: 'confirm'; title: string; lines: string[]; preview?: { title: string | null; street: string | null; who: string | null }[]; action_id?: string; undoable?: boolean; resolved?: 'confirmed' | 'cancelled' | 'failed'; final?: string }
  | { type: 'done'; title: string; lines: string[]; open?: ListLink & { label?: string }; note?: string; undo_id?: string }
  | { type: 'notice'; tone: 'info' | 'empty' | 'error'; text: string; next?: string }
  | { type: 'guide'; topic: string }
  | { type: 'help'; page: string }
  | { type: 'howto'; topic: string; text: string; steps: string[]; guide: string | null }
  | { type: 'job'; wo: number; street: string | null; title: string | null; due_label: string | null; due_state: string | null; nav: string | null; jobs?: number; late?: number; soon?: number; opened?: boolean; why?: Why }
  | { type: 'step'; n: number; of: number; title: string; text: string }
  | { type: 'steps'; steps: { n: number; title: string }[] }
  | { type: 'chips'; text: string }

export interface ClientStep {
  help?: string; guide?: string; field_open?: number; analyse?: { wards?: number[]; street?: string | null }
  owner_share?: { wid: number; url: string; compare: unknown }; go?: { page: string; section?: string }; refresh?: string[]
}
export interface Cost { usd: number; tokens_in: number; tokens_out: number; google_usd: number; ec2_usd: number }
export interface Msg {
  id: number | string; role: 'user' | 'assistant'; lang: Lang; text: string | null; cards?: Card[]; client?: ClientStep[]
  fallback?: boolean; notice?: string | null; model?: string | null; model_name?: string | null; cost?: Cost; ms?: number; at?: string
  /** D91: at most two next questions, shown as small buttons under the answer */
  next?: string[]
  /** client only: the reply is new (type it in), a failed question can be sent again */
  fresh?: boolean; failed?: boolean
}
export interface AskContext { page: string; area: string | null; selected: { kind: string; area: string; id: string } | null; work_order: number | null; field_route: number[] | null }
export interface Nudge { key: string; n: number; text: string; text_ta: string; ask: string; ask_ta?: string }

const post = <T,>(path: string, body: unknown, signal?: AbortSignal) =>
  api<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })

export const askCopilot = (b: { chat_id: number | null; text: string; context: AskContext; lang: Lang }, signal?: AbortSignal) =>
  post<{ chat_id: number; message: Msg }>('/copilot/ask', b, signal)
export const confirmAction = (chat_id: number, action_id: string) => post<{ chat_id: number; message: Msg }>('/copilot/confirm', { chat_id, action_id })
export const cancelAction = (chat_id: number, action_id: string) => post<{ cancelled: string }>('/copilot/cancel', { chat_id, action_id })
export const undoAction = (chat_id: number, undo_id: string) => post<{ chat_id: number; message: Msg }>('/copilot/undo', { chat_id, undo_id })
export const listChats = () => api<{ chats: { id: number; title: string; updated_at: string }[] }>('/copilot/chats')
export const getChat = (id: number) => api<{ id: number; title: string; messages: Msg[] }>(`/copilot/chats/${id}`)
/** D92: delete one / all of the person's own chats */
export const deleteChat = (id: number) => api<{ deleted: number }>(`/copilot/chats/${id}`, { method: 'DELETE' })
export const deleteAllChats = () => api<{ deleted: number }>('/copilot/chats', { method: 'DELETE' })
export const dismissNudge = (key: string) => post<unknown>('/copilot/nudge/dismiss', { key })

export function useNudge() {
  const u = useMe().data?.user
  const on = !!u && ['head', 'zonal', 'field'].includes(u.role)
  return useQuery({ queryKey: ['copilot', 'nudge', u?.id], queryFn: () => api<{ nudge: Nudge | null }>('/copilot/nudge'), enabled: on,
    staleTime: 5 * 60_000, refetchInterval: 10 * 60_000, refetchOnWindowFocus: false })
}
