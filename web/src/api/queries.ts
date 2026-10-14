import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import type { Position } from 'geojson'
import type { ModelCard } from '@/types/modelCard'
import { api } from './client'
import type { FloorConfidence, OsmLevels, OsmReference } from './types'
import type { AreaCard, AreaDetail, AreaGeoJSON, Asset, Building, EvidenceViewData, Imagery, Job, PhotoStatus, PublicConfig, ReviewItem, ReviewRow, UnmappedBusiness, WorkerStatus } from './types'

export const useConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => api<PublicConfig>('/config/public'), staleTime: Infinity, retry: 1 })

export const useAreas = () =>
  useQuery({ queryKey: ['areas'], queryFn: () => api<{ areas: AreaCard[] }>('/areas').then((r) => r.areas), staleTime: 60_000 })

export const useAreaDetail = (slug: string | null) =>
  useQuery({ queryKey: ['area', slug], queryFn: () => api<AreaDetail>(`/areas/${slug}`), enabled: !!slug, staleTime: 30_000 })

const ALL_LAYERS = 'buildings,assets,gaps,unmapped,missing,streets'
/** P7.3: buildings found only by the camera (no map outline), from the run's files */
export interface CameraBuilding { id: string; lat: number; lon: number; n_cameras: number | null; uncertainty_m: number | null; from: string | null }
export const useCameraBuildings = (slug: string | null) =>
  useQuery({
    queryKey: ['camera-buildings', slug],
    queryFn: () => api<{ points: CameraBuilding[]; count: number; available: boolean }>(`/areas/${slug}/camera-buildings`),
    enabled: !!slug, staleTime: 5 * 60_000,
  })

/** D68: Overture Maps — coverage and the places reference (open data, not an official register) */
export interface OvertureReason { key: 'overture_only' | 'not_faced' | 'other'; label: string; n: number }
export interface OvertureCoverage {
  available: boolean; release?: string; attribution?: string; reach_m?: number; x_analysed?: number; y_overture?: number
  y_analysed?: number; missed?: number; reasons?: OvertureReason[]; sentence?: string; rule?: string
  /** D68 fix: Y = Overture buildings visible from the streets (first outline a sideways ray hits); X = those we analysed */
  y_visible?: number; x_visible?: number; behind_front_row?: number
  /** the first estimate as a smaller line: "N buildings within 40 m, including those behind the front row" */
  within_line?: string
  /** visible missed outlines by distance from the street line */
  missed_by_street_m?: Record<'0-10' | '10-20' | '20-40', number>
}
export interface OverturePlace { id: string; name: string; category: string | null; confidence: number; lat: number; lon: number }
export interface OvertureOurs { kind: 'building' | 'sign'; id: string; street: string | null; lat: number; lon: number; name: string }
export interface OverturePair { ours: OvertureOurs; overture: OverturePlace; distance_m: number; name_similarity: number }
export interface OverturePlaces {
  available: boolean; label?: string; note?: string; rule?: string; scope_m?: number
  counts?: { ours: number; ours_compared: number; tamil_skipped: number; overture: number; same_business: number;
             near_different_name: number; only_ours: number; only_overture: number }
  /** the wording of the near_different_name count (Hood / Trust only, never in the drawer) */
  near_label?: string
  same_business?: OverturePair[]; near_different_name?: OverturePair[]; only_ours?: OvertureOurs[]; only_overture?: OverturePlace[]
}
export const useOverture = (slug: string | null) =>
  useQuery({
    queryKey: ['overture', slug],
    queryFn: () => api<{ coverage: OvertureCoverage; places: OverturePlaces; recall: OvertureRecall; attribution: string }>(`/areas/${slug}/overture`),
    enabled: !!slug, staleTime: 5 * 60_000,
  })
/** D68 fix 4: Overture businesses along these streets that our camera did not name, by where Overture's point lies */
export interface OvertureRecall { available: boolean; not_named?: number; note?: string
  by_where?: { key: 'in_analysed' | 'in_other_outline' | 'no_outline'; label: string; n: number }[] }
export interface OvertureMissedProps { id: string; reason: OvertureReason['key']; reason_label: string; source: string | null; visible: boolean }
/** visible missed outlines; behind = also those behind the front row (a separate layer, off by default) */
export const useOvertureMissed = (slug: string | null, on: boolean, behind = false) =>
  useQuery({
    queryKey: ['overture-missed', slug, behind],
    queryFn: () => api<{ features: { geometry: { coordinates: Position[][] }; properties: OvertureMissedProps }[] }>(`/areas/${slug}/overture/missed${behind ? '?behind=true' : ''}`),
    enabled: !!slug && on, staleTime: 5 * 60_000,
  })

export const useAreaGeo = (slug: string | null) =>
  useQuery({
    queryKey: ['geo', slug],
    queryFn: () => api<AreaGeoJSON>(`/areas/${slug}/geojson?layers=${ALL_LAYERS}`),
    enabled: !!slug,
    staleTime: 30_000,
  })

/** Full records (one request each, cached): the table, KPIs, charts and evidence drawer compute from these (D2). */
export const useBuildings = (slug: string | null) =>
  useQuery({ queryKey: ['buildings', slug], queryFn: () => api<{ rows: Building[] }>(`/areas/${slug}/buildings?page_size=500`).then((r) => r.rows), enabled: !!slug, staleTime: 30_000 })
export const useAssets = (slug: string | null) =>
  useQuery({ queryKey: ['assets', slug], queryFn: () => api<{ rows: Asset[] }>(`/areas/${slug}/assets?page_size=500`).then((r) => r.rows), enabled: !!slug, staleTime: 30_000 })
export const useUnmapped = (slug: string | null) =>
  useQuery({ queryKey: ['unmapped', slug], queryFn: () => api<{ rows: UnmappedBusiness[] }>(`/areas/${slug}/unmapped`).then((r) => r.rows), enabled: !!slug, staleTime: 30_000 })
export const useReviewRows = (slug: string | null) =>
  useQuery({ queryKey: ['review', slug], queryFn: () => api<{ rows: ReviewRow[] }>(`/review${slug ? `?area=${slug}&` : '?'}page_size=500`).then((r) => r.rows), staleTime: 10_000 })

/** extras 3 + 4: our businesses vs OpenStreetMap, and OSM building:levels vs our floor counts (GET /areas/{slug}/osm) */
export const useOsmReference = (slug: string | null) =>
  useQuery({ queryKey: ['osm', slug], queryFn: () => api<OsmReference>(`/areas/${slug}/osm`), enabled: !!slug, staleTime: 60_000 })
export const useObjectDetail = (area: string | null, kind: 'building' | 'asset' | null, id: string | null) =>
  useQuery({
    queryKey: ['detail', area, kind, id],
    queryFn: () => api<{ review_item: ReviewItem | null; building?: Building; asset?: Asset; front_wall?: FrontWall | null; position_check?: PositionCheck | null
      floor_confidence?: FloorConfidence; osm_levels?: OsmLevels
      /** D68: the matching Overture place (open data, not an official register), when there is one */
      overture_place?: { name: string; category: string | null; distance_m: number; outcome: 'same'; label: string } | null }>(`/${kind === 'building' ? 'buildings' : 'assets'}/${area}/${encodeURIComponent(id!)}`),
    enabled: !!(area && kind && id),
  })

/** P8: the building's street-facing wall from its OpenStreetMap outline (backend/app/frontwall.py) */
export interface FrontWall { length_m: number; edge_m: number; longest_side_m: number | null; street: string | null; source: string; longest_note: string }
/** Gate 1 for one building (backend/app/gate1pos.py): `camera` = a camera-derived position with its distance to the middle
 *  of the front wall on the map (Trust's own row when from_trust); `map` = taken from the outline, error not measured. */
export interface PositionCheck {
  case: 'camera' | 'map' | 'none'; method: string | null; target_m: number; distance_m: number | null; within: boolean | null
  from_trust: boolean; reference: string; area_stats: { n: number; median_m: number | null; within_3_5_m_pct: number | null } | null
  front_street: string | null; other_walls: { street: string | null; dist_m: number; side: 'side' | 'back' }[]
  corner: boolean; back_street: boolean; roads_checked: string
}
/** detection boxes on each evidence photo of an object (design pass B §2) */
export type EvidenceResponse = { views: EvidenceViewData[]; links?: BuildingLinks }
/** P7.3: what the photos link to one building outline (sign boxes by their own line of sight, and the photos they are in) */
export interface BuildingLinks { sign_boxes: number; photos: number; source: string }
const evidenceQuery = (area: string | null, kind: 'building' | 'asset' | 'unmapped', id: string) => ({
  queryKey: ['evidence', area, kind, id],
  queryFn: () => api<EvidenceResponse>(`/areas/${area}/evidence/${kind}/${encodeURIComponent(id)}`),
  enabled: !!area, staleTime: Infinity,
})
export const useEvidence = (area: string | null, kind: 'building' | 'asset' | 'unmapped', id: string) =>
  useQuery({ ...evidenceQuery(area, kind, id), select: (r: EvidenceResponse) => r.views })
export const useBuildingLinks = (area: string | null, id: string) =>
  useQuery({ ...evidenceQuery(area, 'building', id), select: (r: EvidenceResponse) => r.links ?? null })

/** D60: does Google still serve a stored panorama, and if not, its current one there (aimed at `aim` when given, else
 *  the same heading). The backend answers from its 30-day cache of free metadata calls; no photo is requested. */
export const usePhotoStatus = (v: { pano_id: string; heading: number; pitch?: number | null; fov?: number | null } | null,
  aim?: { lat: number; lon: number } | null, enabled = true) => {
  const q = v ? new URLSearchParams({ heading: String(v.heading), pitch: String(v.pitch ?? 0), fov: String(v.fov ?? 90),
    ...(aim ? { lat: String(aim.lat), lon: String(aim.lon) } : {}) }).toString() : ''
  return useQuery({ queryKey: ['photo', v?.pano_id, q], queryFn: () => api<PhotoStatus>(`/photos/${encodeURIComponent(v!.pano_id)}?${q}`),
    enabled: !!v && enabled, staleTime: Infinity, retry: 0 })
}

/** P8: when the photos were taken; `objects` keyed "building:<id>", "asset:<id>", "gap:<id>", "missing:<asset_no>" */
export const useImagery = (area: string | null) =>
  useQuery({ queryKey: ['imagery', area], queryFn: () => api<Imagery>(`/areas/${area}/imagery`), enabled: !!area, staleTime: Infinity })

export const useModelCard = () =>
  useQuery({ queryKey: ['model-card'], queryFn: () => api<ModelCard>('/model-card'), staleTime: Infinity })

export const useActiveJobs = () =>
  useQuery({
    queryKey: ['jobs', 'active'],
    queryFn: () => api<{ jobs: Job[]; worker_online: boolean; worker: WorkerStatus }>('/jobs?active=1'),
    // P6: live progress and the worker light: every 5 s while a street is being analysed, else 10 s
    refetchInterval: (q) => (q.state.data?.jobs.some((j) => j.status === 'running') ? 5_000 : 10_000),
    staleTime: 4_000,
  })

export const post = <T,>(path: string, body: unknown, signal?: AbortSignal) =>
  api<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })

/** D35 (F5): when an analysis leaves the active list (done, failed, cancelled — started here, from another tab or by a
 *  worker), the area list, jobs and review counts refresh, so a new area appears in the dropdown without a reload. */
export function useFollowJobs() {
  const { data } = useActiveJobs()
  const qc = useQueryClient()
  const prev = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!data) return
    const ids = new Set(data.jobs.map((j) => j.id))
    const gone = prev.current && [...prev.current].some((id) => !ids.has(id))
    prev.current = ids
    if (gone) {
      qc.invalidateQueries({ queryKey: ['areas'] })
      qc.invalidateQueries({ queryKey: ['jobs'] })
      qc.invalidateQueries({ queryKey: ['review'] })
    }
  }, [data, qc])
}
