/** Pole capture: the API's shapes and calls (/pole-capture/*) */
import { useQuery } from '@tanstack/react-query'
import { api, API_URL } from '@/api/client'
import type { Reading } from './sensors'

export type DistanceKind = 'measured' | 'capped' | 'estimated_base_not_visible' | 'no_gps'
export interface Position { lat: number | null; lon: number | null; distance_m: number; distance_kind: DistanceKind
  bearing_deg: number | null; direction_kind: 'compass' | 'no_direction'; uncertainty_m: number | null; offset_deg: number }
export interface DetectBox { cls: 'pole' | 'lamp_head'; conf: number; x1: number; y1: number; x2: number; y2: number; n: number; position?: Position }
export interface Detect { token: string; model: string; width: number; height: number; hfov_deg: number; vfov_deg: number
  poles: number; lamp_heads: number; boxes: DetectBox[]; seconds: number; meta: Reading }

export interface SavedBox { cls: 'pole' | 'lamp_head'; n: number; conf: number; x1: number; y1: number; x2: number; y2: number; kept: boolean
  pole_id: string | null; lat: number | null; lon: number | null; distance_m: number | null; distance_kind: DistanceKind | null
  uncertainty_m: number | null; bearing_deg: number | null; direction_kind: string | null }
export interface CaptureInfo { id: number; mine: boolean; captured_at: string | null; saved_at: string | null; lat: number | null; lon: number | null
  accuracy_m: number | null; heading_deg: number | null; pitch_deg: number | null; orientation: string | null; rotation_deg: number | null
  width: number; height: number }
export interface Capture { capture: CaptureInfo; boxes: SavedBox[] }
export interface PoleRow { id: string; created_at: string; conf: number; distance_m: number | null; distance_kind: DistanceKind | null
  uncertainty_m: number | null; direction_kind: string | null; capture_id: number }
export interface PoleDetail extends Capture {
  pole: { id: string; capture_id: number; lat: number | null; lon: number | null; uncertainty_m: number | null; distance_m: number | null
    distance_kind: DistanceKind | null; bearing_deg: number | null; direction_kind: string | null; conf: number; created_at: string }
  nearby: { id: string; lat: number; lon: number; uncertainty_m: number | null }[]
}

export const photoUrl = (captureId: number) => `${API_URL}/pole-capture/photo/${captureId}`
export const cropUrl = (poleId: string) => `${API_URL}/pole-capture/crop/${encodeURIComponent(poleId)}`

export function detect(blob: Blob, meta: Reading & { width: number; height: number }) {
  const fd = new FormData()
  fd.append('photo', blob, 'pole.jpg')
  fd.append('meta', JSON.stringify(meta))
  return api<Detect>('/pole-capture/detect', { method: 'POST', body: fd })
}
export const save = (token: string, keep: number[]) =>
  api<Capture>('/pole-capture/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, keep }) })

export const useMyPoles = () => useQuery({ queryKey: ['pole-capture', 'mine'], queryFn: () => api<{ poles: PoleRow[] }>('/pole-capture/poles') })
export const usePole = (id: string) => useQuery({ queryKey: ['pole-capture', 'pole', id], queryFn: () => api<PoleDetail>(`/pole-capture/poles/${encodeURIComponent(id)}`) })
