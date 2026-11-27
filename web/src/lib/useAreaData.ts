/** One place that loads an area's records and indexes them; map, KPIs, table, charts and drawer all read from it. */
import { useCan } from '@/api/auth'
import { useAreaWards, wardOf, type AreaWards } from '@/api/geo'
import { useMemo } from 'react'
import { useAreaDetail, useAreaGeo, useAssets, useBuildings, useReviewRows, useUnmapped } from '@/api/queries'
import type { AnyProps, GapProps, StreetProps } from '@/api/types'
import { useUi } from '@/store/ui'
import { focusOf, type Records } from './derive'

const NO_REVIEW: never[] = []

export function useAreaData() {
  const area = useUi((s) => s.area)
  const geo = useAreaGeo(area)
  const buildings = useBuildings(area)
  const assets = useAssets(area)
  const unmapped = useUnmapped(area)
  const review = useReviewRows(area)
  const detail = useAreaDetail(area)
  // D69: no review for this role or offline -> the area still loads, with no review items (the query is disabled)
  const canReview = !!useCan().review
  const reviewRows = canReview ? review.data : NO_REVIEW
  // geo-admin: the ward filter (Explore): only the findings whose exact position lies in that ward; key numbers, the
  // lists, charts and panels all read these records, the map reads the same ward map (MapView)
  const wardFilter = useUi((s) => s.wardFilter)
  const wards = useAreaWards(area).data
  const inWard = useMemo(() => wardTest(wards, wardFilter), [wards, wardFilter])

  const props = useMemo(() => {
    const m = new Map<string, AnyProps>()
    for (const f of geo.data?.features ?? []) if (f.properties.kind !== 'street') m.set(`${f.properties.kind}:${f.properties.id}`, f.properties)
    return m
  }, [geo.data])
  const streets = useMemo(() => (geo.data?.features ?? []).filter((f) => f.properties.kind === 'street')
    .map((f) => ({ props: f.properties as StreetProps, geometry: f.geometry as GeoJSON.MultiLineString })), [geo.data])
  const gaps = useMemo(() => (geo.data?.features ?? []).filter((f) => f.properties.kind === 'streetlight_gap'
      && inWard('dark_stretch', String(f.properties.id)))
    .map((f) => ({ props: f.properties as GapProps, geometry: f.geometry as GeoJSON.LineString })), [geo.data, inWard])

  const records: Records | null = useMemo(() => (buildings.data && assets.data && unmapped.data && reviewRows
    ? { buildings: buildings.data.filter((b) => inWard('building', b.id)), assets: assets.data.filter((a) => inWard('asset', a.id)),
        unmapped: unmapped.data.filter((u) => inWard('business', u.id)),
        review: reviewRows.filter((q) => inWard(q.item_type === 'building' ? 'building' : 'asset', String(q.ref_id))),
        gaps: gaps.map((g) => g.props) }
    : null), [buildings.data, assets.data, unmapped.data, reviewRows, gaps, inWard])

  return { area, geo: geo.data, detail: detail.data, records, props, streets, gaps, wards, wardFilter, inWard,
    loading: !records || geo.isPending, error: buildings.error ?? assets.error ?? geo.error }
}

/** props object for an id, as the map/hover cards use it */
export const propsFor = (m: Map<string, AnyProps>, kind: string, id: string) => m.get(`${kind}:${id}`) ?? null

export function useFocus() {
  const { records, gaps, area } = useAreaData()
  const filter = useUi((s) => s.filter)
  const query = useUi((s) => s.query)
  const cf = useUi((s) => s.copilotFocus)
  return useMemo(() => {
    // D90: the assistant's "Show on map": exactly its objects are emphasised (and framed, frameTick)
    if (cf && cf.area === area && records) {
      return { buildings: new Set(cf.buildings), assets: new Set(cf.assets), unmapped: new Set<string>(), gaps: new Set(cf.gaps), streets: null, key: `ask:${cf.key}` }
    }
    return focusOf(records, filter, query, new Map(gaps.map((g) => [g.props.id, g.props.street])))
  }, [records, filter, query, gaps, cf, area])
}

/** geo-admin: is this object in the chosen ward? (no ward chosen, or the ward map not loaded yet: everything) */
export function wardTest(wards: AreaWards | undefined, ward: string | null) {
  return (kind: 'building' | 'asset' | 'business' | 'dark_stretch', id: string) =>
    !ward || !wards ? true : wardOf(wards, kind, id) === ward
}
