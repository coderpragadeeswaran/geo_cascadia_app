/** Pole capture: the API's shapes and calls (/pole-capture/*) */
import { useQuery } from '@tanstack/react-query'
import { api, API_URL } from '@/api/client'
import type { Reading } from './sensors'

export type DistanceKind = 'measured' | 'capped' | 'estimated_base_not_visible' | 'no_gps'
export type Verdict = 'no_change' | 'minor_change' | 'changed' | 'not_found'
export interface Position { lat: number | null; lon: number | null; distance_m: number; distance_kind: DistanceKind
  bearing_deg: number | null; direction_kind: 'compass' | 'no_direction'; uncertainty_m: number | null; offset_deg: number }
export interface MatchOption { pole_id: string; img: number; crop: number; ctx: number; similarity: number; dist_m: number | null
  z: number | null; loc_ok: boolean | null; lamp_ok: boolean; crop_v?: string | null }
/** what the matcher says for one box: QR / Same as (strong) / ask the officer / new; "recheck" = the pole being re-checked */
export interface Decision { kind: 'strong' | 'ask' | 'new' | 'qr' | 'recheck'; pole_id: string | null; suggested?: string
  options: MatchOption[]; reason: string }
export interface DetectBox { cls: 'pole' | 'lamp_head'; conf: number; x1: number; y1: number; x2: number; y2: number; n: number
  position?: Position; lamp?: boolean; decision?: Decision
  /** under the detector's LOW_CONF: shown as "low confidence" (still ticked) */
  low?: boolean
  /** marked by the officer by hand (no detector confidence: "manual") */
  manual?: boolean }
export interface Detect { token: string; model: string; width: number; height: number; hfov_deg: number; vfov_deg: number
  poles: number; lamp_heads: number; boxes: DetectBox[]; seconds: number; match_seconds: number; meta: Reading
  recheck: { pole_id: string; found: boolean; n: number | null } | null; qr: { pole_id: string; n: number }[] }

export interface Comparison { verdict: Verdict; score: number | null; reasons: string[]; crop_sim: number | null; ctx_sim: number | null
  lamp_before: boolean | null; lamp_now: boolean | null }
export interface SavedBox { cls: 'pole' | 'lamp_head'; n: number; conf: number; x1: number; y1: number; x2: number; y2: number; kept: boolean
  pole_id: string | null; lat: number | null; lon: number | null; distance_m: number | null; distance_kind: DistanceKind | null
  uncertainty_m: number | null; bearing_deg: number | null; decision: 'new' | 'match' | 'none' | null; decided_by: 'auto' | 'officer' | 'qr' | null
  auto_kind: string | null; score: number | null; similarity: number | null; lamp: boolean | null; pole_deleted: boolean; manual?: boolean; comparison: Comparison | null }
export interface CaptureInfo { id: number; mine: boolean; captured_at: string | null; saved_at: string | null; lat: number | null; lon: number | null
  accuracy_m: number | null; heading_deg: number | null; pitch_deg: number | null; orientation: string | null; rotation_deg: number | null
  width: number; height: number; photo_v: string | null; kind: 'capture' | 'recheck'; recheck_pole_id: string | null; not_found: Comparison | null }
export interface Capture { capture: CaptureInfo; boxes: SavedBox[] }
export interface PoleRow { id: string; created_at: string; conf: number; distance_m: number | null; distance_kind: DistanceKind | null
  uncertainty_m: number | null; direction_kind: string | null; capture_id: number; last_checked_at: string | null
  last_verdict: Verdict | null; last_score: number | null; observations: number; crop_v: string | null }
export interface Shot { capture_id: number; photo_v: string | null; width: number; height: number; box: { x1: number; y1: number; x2: number; y2: number } }
export interface PoleDetail extends Capture {
  pole: { id: string; capture_id: number; lat: number | null; lon: number | null; uncertainty_m: number | null; distance_m: number | null
    distance_kind: DistanceKind | null; bearing_deg: number | null; direction_kind: string | null; conf: number; created_at: string
    mine: boolean; observations: number; last_checked_at: string | null; last_verdict: Verdict | null; last_score: number | null; manual?: boolean }
  history: { capture_id: number; at: string; kind: string; found: boolean; verdict: Verdict | null; score: number | null; reasons: string[]
    decided_by: string | null; first: boolean }[]
  last_photo: Shot | null
  latest: { verdict: Verdict; score: number | null; reasons: string[]; crop_sim: number | null; ctx_sim: number | null; lamp_before: boolean | null
    lamp_now: boolean | null; at: string; new: Shot | null; prev: Shot | null; prev_at: string | null } | null
  nearby: { id: string; lat: number; lon: number; uncertainty_m: number | null }[]
}
export interface SaveItem { n: number; choice: 'new' | 'match'; pole_id?: string }

/** every stored photo / crop has its own random key (?v=): an address never shows another image, also after a reset */
const v = (key?: string | null) => (key ? `?v=${encodeURIComponent(key)}` : '')
export const photoUrl = (captureId: number, key?: string | null) => `${API_URL}/pole-capture/photo/${captureId}${v(key)}`
export const cropUrl = (poleId: string, key?: string | null) => `${API_URL}/pole-capture/crop/${encodeURIComponent(poleId)}${v(key)}`
export const qrUrl = (poleId: string) => `${API_URL}/pole-capture/qr/${encodeURIComponent(poleId)}`

export function detect(blob: Blob, meta: Reading & { width: number; height: number; zoom?: number; zoom_kind?: 'camera' | 'digital' }, recheck?: string | null) {
  const fd = new FormData()
  fd.append('photo', blob, 'pole.jpg')
  fd.append('meta', JSON.stringify(meta))
  if (recheck) fd.append('recheck', recheck)
  return api<Detect>('/pole-capture/detect', { method: 'POST', body: fd })
}
const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
/** a pole the detector missed: the officer's box (pixels of the photo the result shows); the photo is analysed again */
export const mark = (token: string, b: { x1: number; y1: number; x2: number; y2: number }) => api<Detect>('/pole-capture/mark', json({ token, ...b }))
export const save =(token: string, items: SaveItem[], notFound = false) => api<Capture>('/pole-capture/save', json({ token, items, not_found: notFound }))
export const deletePole = (id: string) => api<{ deleted: boolean }>(`/pole-capture/poles/${encodeURIComponent(id)}/delete`, json({}))

export const useMyPoles = () => useQuery({ queryKey: ['pole-capture', 'mine'], queryFn: () => api<{ poles: PoleRow[] }>('/pole-capture/poles') })
export const usePole = (id: string) => useQuery({ queryKey: ['pole-capture', 'pole', id], queryFn: () => api<PoleDetail>(`/pole-capture/poles/${encodeURIComponent(id)}`) })
