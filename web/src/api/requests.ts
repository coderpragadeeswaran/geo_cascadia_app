/** D74 + Fix 1: analysis requests (backend/app/analysisreq.py). A zonal office uses the map's Analyse flow and sends the
 *  pick to Head office; Head office approves / declines on Requests, then opens it on the map and presses Start (the job is
 *  linked and the request shows "Started"). The API checks every rule. */
import { useQuery } from '@tanstack/react-query'
import { useCan } from './auth'
import { api } from './client'
import { post } from './queries'

export type ReqStatus = 'requested' | 'approved' | 'declined' | 'done'
export interface AnalysisRequest {
  id: number; number: string; zone_id: string; zone_name: string | null; ward_name: string | null
  lat: number; lon: number; street: string; note: string | null; status: ReqStatus; status_label: string
  requested_by: string | null; created_at: string; decided_by: string | null; decided_at: string | null
  decision_note: string | null; done_by: string | null; done_at: string | null
  /** Fix 1: what the map's Analyse flow picked, and the job Head office started from it */
  pick: RequestPick | null; job_id: string | null
}
export interface RequestPick { by: 'street' | 'wards'; street?: string | null; length_m?: number | null; trim?: { a: number; b: number } | null
  include_elsewhere?: boolean; wards?: number[] }
export interface RequestList { rows: AnalysisRequest[]; counts: Record<ReqStatus, number>; waiting: number; scope: 'head' | 'zonal' }
export interface RequestCheck { ok: boolean; message?: string; street?: string; named?: boolean; ward_name?: string | null; zone_name?: string | null }

export const useRequests = () => {
  const on = !!useCan().requests
  return useQuery({ queryKey: ['requests'], queryFn: () => api<RequestList>('/requests'), enabled: on, staleTime: 30_000, refetchInterval: on ? 60_000 : false })
}
export const checkRequest = (lat: number, lon: number) => api<RequestCheck>(`/requests/check?lat=${lat}&lon=${lon}`)
export const sendRequest = (lat: number, lon: number, note: string, pick?: RequestPick) => post<AnalysisRequest>('/requests', { lat, lon, note, ...(pick ? { pick } : {}) })
export const decideRequest = (id: number, decision: 'approve' | 'decline', note: string) => post<AnalysisRequest>(`/requests/${id}/decide`, { decision, note })

