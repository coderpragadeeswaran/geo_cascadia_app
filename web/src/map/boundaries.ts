/** geo-admin: the "Zones" and "Wards" map layers (outlines + labels; zone colours subtle) and the ward filter applied to
 *  what the map draws. Outlines come from GET /org/geography (simplified to about 2 m for drawing); which ward a finding
 *  is in comes from the server's exact placement (GET /areas/{slug}/wards), never from these drawn shapes. */
import type { Layer } from '@deck.gl/core'
import { PathLayer, PolygonLayer, TextLayer } from '@deck.gl/layers'
import type { Geography } from '@/api/geo'
import { colors, rgba, type Mode, type RGBA } from '@/design/tokens'
import type { Band } from '@/api/types'
import type { Position, Split } from './layers'

/** five muted hues for zones (fill at ~8 % so findings stay readable); the 6th+ repeat */
const ZONE_HUES: Record<Mode, [number, number, number][]> = {
  night: [[143, 170, 230], [214, 160, 120], [140, 200, 170], [205, 150, 205], [220, 205, 130], [160, 160, 160]],
  daylight: [[60, 90, 190], [180, 100, 40], [40, 140, 100], [150, 70, 150], [150, 130, 30], [100, 100, 100]],
}

type Ring = Position[]
const ringsOf = (g: Geography['zones'][number]['geometry']): Ring[][] =>
  (g.type === 'Polygon' ? [g.coordinates as Ring[]] : (g.coordinates as Ring[][]))

export function boundaryLayers(geo: Geography | undefined, mode: Mode, band: Band, show: { zones: boolean; wards: boolean },
  wardFilter: string | null): Layer[] {
  if (!geo) return []
  const c = colors[mode]
  const ink: RGBA = rgba(c.ink2, 235)
  const halo: RGBA = rgba(c.bg0, 220)
  const out: Layer[] = []
  if (show.zones && geo.zones.length) {
    const polys = geo.zones.flatMap((z, i) => ringsOf(z.geometry).map((rings) => ({ rings, i, name: z.name })))
    out.push(new PolygonLayer({
      id: 'zone-fill', data: polys, getPolygon: (d: { rings: Ring[] }) => d.rings, stroked: true, filled: true,
      getFillColor: (d: { i: number }) => [...ZONE_HUES[mode][d.i % 6], mode === 'night' ? 34 : 26] as RGBA,
      getLineColor: (d: { i: number }) => [...ZONE_HUES[mode][d.i % 6], 210] as RGBA,
      lineWidthUnits: 'pixels', getLineWidth: mode === 'night' ? 2.5 : 2, pickable: false, parameters: { depthTest: false },
    }))
    if (band === 'city' || band === 'area') {
      out.push(new TextLayer({
        id: 'zone-labels', data: geo.zones, getPosition: (d: Geography['zones'][number]) => d.label_at,
        getText: (d: Geography['zones'][number]) => `${d.name.toUpperCase()} ZONE`, getSize: 13, sizeUnits: 'pixels',
        getColor: ink, fontFamily: 'Martian Mono, monospace', fontWeight: 600, characterSet: 'auto',
        outlineWidth: 3, outlineColor: halo, fontSettings: { sdf: true }, getTextAnchor: 'middle', getAlignmentBaseline: 'center',
        pickable: false, parameters: { depthTest: false },
      }))
    }
  }
  const chosen = wardFilter ? geo.wards.filter((w) => w.id === wardFilter) : []
  if (show.wards || chosen.length) {
    const wards = show.wards ? geo.wards : chosen
    const paths = wards.flatMap((w) => ringsOf(w.geometry).flatMap((rings) => rings.map((path) => ({ path, id: w.id }))))
    out.push(new PathLayer({
      id: 'ward-lines', data: paths, getPath: (d: { path: Ring }) => d.path, widthUnits: 'pixels',
      getWidth: (d: { id: string }) => (d.id === wardFilter ? 3 : mode === 'night' ? 1.5 : 1.2),
      // Night: the lighter ink (ink3 reads like a road on the dark map)
      getColor: (d: { id: string }) => (d.id === wardFilter ? rgba(c.sodium, 255) : mode === 'night' ? rgba(c.ink2, 190) : rgba(c.ink3, 215)),
      updateTriggers: { getWidth: wardFilter, getColor: [wardFilter, mode] }, pickable: false, parameters: { depthTest: false },
    }))
    if (band !== 'city' || chosen.length) {
      out.push(new TextLayer({
        id: 'ward-labels', data: show.wards ? geo.wards : chosen, getPosition: (d: Geography['wards'][number]) => d.label_at,
        getText: (d: Geography['wards'][number]) => `W ${d.number}`, getSize: (d: Geography['wards'][number]) => (d.id === wardFilter ? 14 : 11.5),
        sizeUnits: 'pixels', getColor: (d: Geography['wards'][number]) => (d.id === wardFilter ? rgba(c.sodium, 255) : ink),
        fontFamily: 'Martian Mono, monospace', fontWeight: 600, outlineWidth: 3, outlineColor: halo, fontSettings: { sdf: true },
        getTextAnchor: 'middle', getAlignmentBaseline: 'center', updateTriggers: { getSize: wardFilter, getColor: [wardFilter, mode] },
        pickable: false, parameters: { depthTest: false },
      }))
    }
  }
  return out
}

type InWard = (kind: 'building' | 'asset' | 'business' | 'dark_stretch', id: string) => boolean

/** the map draws only the chosen ward's findings (the same rule as the key numbers and lists: useAreaData) */
export function filterSplit(s: Split | null, inWard: InWard, on: boolean): Split | null {
  if (!s || !on) return s
  const extruded = s.extruded.filter((d) => inWard('building', d.p.id))
  const unclassified = s.unclassified.filter((d) => inWard('building', d.p.id))
  const assets = s.assets.filter((d) => inWard('asset', String(d.p.id)))
  const gaps = s.gaps.filter((d) => inWard('dark_stretch', String(d.p.id)))
  const unmapped = s.unmapped.filter((d) => inWard('business', String(d.p.id)))
  const findings: Position[] = [
    ...[...extruded, ...unclassified].filter((d) => d.p.match_status !== 'matched').map((d) => [d.p.lon, d.p.lat] as Position),
    ...assets.filter((d) => d.p.register_status === 'discrepancy' || d.p.register_status === 'unrecorded_asset').map((d) => d.position),
    ...unmapped.map((d) => d.position),
  ]
  // the register's "not seen" records have no position of their own in a ward: hidden while a ward is chosen
  return { ...s, extruded, unclassified, assets, gaps, unmapped, missing: [], findings }
}
