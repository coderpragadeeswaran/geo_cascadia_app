/** The single map instance (D3). Google vector map (Map ID, Cloud style per mode) + deck.gl overlay + zoom-band behaviour.
 *  Night = the Map ID's dark-mode style on roadmap (Cloud dark mode does not apply to satellite); Daylight = light-mode
 *  style, with satellite as an option. Tilt and extrusion only at street zoom (docs/DESIGN.md). */
import { GoogleMapsOverlay } from '@deck.gl/google-maps'
import { ScatterplotLayer } from '@deck.gl/layers'
import { COPILOT_W, useCopilot } from '@/components/copilot/store'
import type { PickingInfo } from '@deck.gl/core'
import { AdvancedMarker, Map, useMap, type MapCameraChangedEvent } from '@vis.gl/react-google-maps'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useDemo, useFrame as useOrgFrame, useMe } from '@/api/auth'
import { useActiveJobs, useAreaGeo, useAreas, useBuildings, useCameraBuildings, useOvertureMissed } from '@/api/queries'
import { useWoMap } from '@/api/workorders'
import { useAreaWards, useGeography } from '@/api/geo'
import type { AnyProps, GapProps, QueryResponse } from '@/api/types'
import { colors, motion } from '@/design/tokens'
import { queryApplies } from '@/lib/query'
import { useFocus, wardTest } from '@/lib/useAreaData'
import { useUi } from '@/store/ui'
import { pickedLines, setAnalyseCity, useAnalyse } from './analyse'
import { bboxCenter, fitZoom, flyTo, isFlying, OBJECT_TILT, STREET_TILT, tiltTo, yieldToUser } from './camera'
import { useDriveMark } from './drive'
import { mainLine, slice } from './trim'
import { TrimHandles } from './TrimHandles'
import { buildLayers, splitFeatures, type Position, type Split } from './layers'
import { boundaryLayers, filterSplit } from './boundaries'

/** deck.gl draws in its own canvas above the vector map (tilt/heading still synced). Interleaved rendering (one shared
 *  WebGL context) stays blank with deck.gl 9.4 + Maps JS 3.65/3.66: deck sizes itself from Google's canvas, which reports
 *  0×0 when deck attaches, so it renders a 0×0 viewport. ?interleaved=1 re-tests it after library updates. */
const INTERLEAVED = typeof location !== 'undefined' && new URLSearchParams(location.search).get('interleaved') === '1'
const DPR = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.5)   // D3: DPR cap 1.5
const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const WARD29_FALLBACK = { lat: 11.0316, lng: 76.9765 }
const LIGHTS_ON = 'gc:lights-on'

/** colorScheme is fixed when a Google map is created, so Night ↔ Daylight remounts the map. `reuseMaps` keeps one
 *  cached instance per scheme (vis.gl caches by Map ID + rendering type + colour scheme): without it every switch left
 *  another map instance in memory (≈ +10 MB per switch, measured). */
export function MapView({ mapId }: { mapId: string }) {
  const mode = useUi((s) => s.mode)
  return <MapInstance key={mode} mapId={mapId} />
}

function MapInstance({ mapId }: { mapId: string }) {
  const mode = useUi((s) => s.mode)
  const mapType = useUi((s) => s.mapType)
  const band = useUi((s) => s.band)
  const setCamera = useUi((s) => s.setCamera)
  const start = useRef(useUi.getState().camera)       // the view at this (re)mount: kept across a mode switch
  const near = band === 'street' || band === 'object'
  // Night: roadmap only (the Cloud dark-mode style); satellite is a Daylight option
  const mapTypeId = mode === 'daylight' && mapType === 'satellite' ? 'hybrid' : 'roadmap'

  const onCamera = (e: MapCameraChangedEvent) => {
    const { center, zoom, heading, tilt, bounds } = e.detail
    setCamera({ lat: center.lat, lng: center.lng, zoom, heading, tilt, bounds: bounds ? [bounds.west, bounds.south, bounds.east, bounds.north] : null })
  }

  return (
    <Map
      reuseMaps
      id="main"
      mapId={mapId}
      renderingType="VECTOR"
      colorScheme={mode === 'night' ? 'DARK' : 'LIGHT'}
      mapTypeId={mapTypeId}
      defaultCenter={start.current ? { lat: start.current.lat, lng: start.current.lng } : WARD29_FALLBACK}
      defaultZoom={start.current?.zoom ?? 11.5}
      defaultTilt={start.current?.tilt ?? 0}
      defaultHeading={start.current?.heading ?? 0}
      disableDefaultUI
      clickableIcons={false}
      gestureHandling="greedy"
      isFractionalZoomEnabled
      // tilt only at street zoom: a tilted map at area zoom smears (docs/DESIGN.md)
      tiltInteractionEnabled={near}
      headingInteractionEnabled
      keyboardShortcuts
      backgroundColor={colors[mode].bg0}
      onCameraChanged={onCamera}
      style={{ position: 'absolute', inset: 0 }}
    >
      <RestoreCamera cam={start.current} />
      <YieldToUser />
      <DeckLayers introDone={!!start.current} />
      <CameraDirector introDone={!!start.current} />
      <OutsideCity />
      <CoverageLayer />
      <DiveController />
      <AnalyseController />
      <TrimHandles />
    </Map>
  )
}

/** P7.1: a wheel, drag or pinch stops any camera animation, so the person's own zoom / pan is never overridden */
function YieldToUser() {
  const map = useMap('main')
  useEffect(() => (map ? yieldToUser(map.getDiv()) : undefined), [map])
  // dev builds only: the map for the Playwright screenshot script (scripts/screenshots.ts) to move the camera
  useEffect(() => { if (import.meta.env.DEV && map) (window as unknown as { __gcMap?: google.maps.Map }).__gcMap = map }, [map])
  return null
}

/** a cached map comes back where it was left (default* props only apply to a new map): put it on the current view */
function RestoreCamera({ cam }: { cam: ReturnType<typeof useUi.getState>['camera'] }) {
  const map = useMap('main')
  useEffect(() => {
    if (!map) return
    if (cam) map.moveCamera({ center: { lat: cam.lat, lng: cam.lng }, zoom: cam.zoom, tilt: cam.tilt, heading: cam.heading })
  }, [map, cam])
  return null
}

function DeckLayers({ introDone }: { introDone: boolean }) {
  const map = useMap('main')
  const [overlay, setOverlay] = useState<GoogleMapsOverlay | null>(null)
  const { data: areas } = useAreas()
  const area = useUi((s) => s.area)
  const { data: geo } = useAreaGeo(area)
  const { data: jobsRes } = useActiveJobs()
  const band = useUi((s) => s.band)
  const flat = useUi((s) => s.flat)
  const layerToggles = useUi((s) => s.layers)
  const selected = useUi((s) => s.selected)
  const mode = useUi((s) => s.mode)
  const stored = useMemo(() => (geo ? splitFeatures(geo.features) : null), [geo])
  const query = useUi((s) => s.query)
  // geo-admin: the ward filter (the same rule as the key numbers and lists) and the Zones / Wards layers
  const wardFilter = useUi((s) => s.wardFilter)
  const { data: areaWards } = useAreaWards(area)
  const inWard = useMemo(() => wardTest(areaWards, wardFilter), [areaWards, wardFilter])
  const { data: geography } = useGeography(layerToggles.zones || layerToggles.wards || !!wardFilter)
  const split = useMemo(() => filterSplit(withComputedGaps(stored, query), inWard, !!wardFilter && !!areaWards), [stored, query, inWard, wardFilter, areaWards])
  const jobs = jobsRes?.jobs ?? []
  const focus = useFocus()
  const preview = useAnalyse((s) => s.preview)
  const trim = useAnalyse((s) => s.trim)
  const include = useAnalyse((s) => s.include && !!s.preview?.elsewhere)
  const main = useMemo(() => mainLine(preview?.lines), [preview])
  // trimmed (fix 10): the kept stretch is the bright line; the rest of the street stays as a faint guide
  // D57: with "include it?" on, both pieces are bright (no area fill: the preview's polygon covers the clicked piece only);
  // off, the rest of the same name is a dashed guide (analyseElsewhere), so the person sees what "continues elsewhere" means
  const analysePoly = useMemo(() => (preview && !trim && !include ? (preview.polygon.coordinates as Position[][]) : null), [preview, trim, include])
  const analyseLines = useMemo(() => (!preview?.lines ? null : trim && main ? [slice(main, trim.a, trim.b) as Position[]]
    : (pickedLines(preview, include)!.coordinates as Position[][])), [preview, trim, main, include])
  const analyseRest = useMemo(() => (trim && preview?.lines ? (preview.lines.coordinates as Position[][]) : null), [preview, trim])
  const analyseElsewhere = useMemo(() => (!include && preview?.elsewhere ? (preview.elsewhere.lines.coordinates as Position[][]) : null), [preview, include])
  const drive = useDriveMark()
  // extras 3: OpenStreetMap's own shop points, only while a "businesses vs OpenStreetMap" question is on screen
  const q = useUi((s) => s.query)
  const osmPoints = useMemo(() => (q?.intent === 'osm_businesses' && queryApplies(q) ? q.osm?.points ?? null : null), [q])
  const { data: camB } = useCameraBuildings(area)
  // D71: open work orders, fetched only when the layer is on (Head office / Zonal office)
  const woOn = useUi((s) => s.layers.workOrders)
  const { data: woData } = useWoMap(area, woOn)
  const workOrders = useMemo(() => woData?.orders.map((o) => ({ lat: o.lat, lon: o.lon, wo: { id: o.id, number: o.number, department: o.department, overdue: o.overdue, title: o.title } })) ?? null, [woData])
  // D68: Overture outlines we did not check, fetched only when the layer is switched on
  const ovOn = useUi((s) => s.layers.overtureMissed)
  const ovBehind = useUi((s) => s.layers.overtureBehind)
  const { data: ovMissed } = useOvertureMissed(area, ovOn || ovBehind, ovBehind)
  const overtureMissed = useMemo(() => ovMissed?.features.map((f) => ({ polygon: f.geometry.coordinates[0] as Position[], reason: f.properties.reason, visible: f.properties.visible })) ?? null, [ovMissed])
  // clickable: each diamond carries its props, so a click opens the camera-only drawer (Gate 1 case 3)
  const cameraBuildings = useMemo(() => camB?.points?.map((d) => ({ lat: d.lat, lon: d.lon, p: { kind: 'camera_building' as const, id: d.id, lat: d.lat, lon: d.lon,
    n_cameras: d.n_cameras, uncertainty_m: d.uncertainty_m, from: d.from } })) ?? null, [camB])
  // D27: the selected building's predicted position (from its record), drawn at object zoom
  const { data: bRecords } = useBuildings(area)
  const predicted = useMemo(() => {
    if (!selected || !('kind' in selected) || selected.kind !== 'building' || !('id' in selected)) return null
    const p = bRecords?.find((x) => x.id === selected.id)?.predicted_position
    return p ? { position: [p.lon, p.lat] as Position, radius_m: p.uncertainty_m } : null
  }, [selected, bRecords])
  useFrame(map, split, focus)

  // opening: the streetlights fade on after the fly-in (reduced motion / 2D: lit at once)
  const [lightsOn, setLightsOn] = useState(introDone || REDUCED || useUi.getState().flat ? 1 : 0)
  useEffect(() => {
    if (lightsOn >= 1) return
    let raf = 0
    const run = () => {
      const t0 = performance.now()
      const tick = (t: number) => { const k = Math.min(1, (t - t0) / motion.lightsOn); setLightsOn(k); if (k < 1) raf = requestAnimationFrame(tick) }
      raf = requestAnimationFrame(tick)
    }
    window.addEventListener(LIGHTS_ON, run, { once: true })
    const fallback = setTimeout(run, 6000)          // never leave the city dark if the flight is interrupted
    return () => { window.removeEventListener(LIGHTS_ON, run); clearTimeout(fallback); cancelAnimationFrame(raf) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // pulse for running jobs (only animates while a job is running and motion is allowed; 2D / reduced motion: still)
  const [pulse, setPulse] = useState(0)
  const animate = jobs.some((j) => j.status === 'running' && j.display_status !== 'interrupted') && !flat && !REDUCED
  // D35 (F1): the drawn progress eases toward each running job's overall progress and never goes back within an attempt
  const target = useRef<Record<string, number>>({})
  const shown = useRef<Record<string, number>>({})
  const next: Record<string, number> = {}
  for (const j of jobs) {
    if (j.status !== 'running') continue
    const p = j.progress ?? 0
    next[j.id] = j.stage_no == null ? p : Math.max(target.current[j.id] ?? 0, p)   // a fresh attempt starts again
  }
  target.current = next
  if (!animate) shown.current = { ...next }
  useEffect(() => {
    if (!animate) return
    let raf = 0, last = 0
    const loop = (t: number) => {
      if (t - last > 50) {
        const s: Record<string, number> = {}
        for (const [id, v] of Object.entries(target.current)) {
          const cur = Math.min(shown.current[id] ?? 0, v)
          s[id] = v - cur < 0.001 ? v : Math.min(v, cur + Math.max(0.0015, (v - cur) * 0.06))
        }
        shown.current = s
        setPulse((t % 1600) / 1600); last = t
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [animate])

  // A fresh overlay per mount, finalized on cleanup, created one tick later: StrictMode's immediate cleanup then cancels
  // it before Google calls onAdd on a finalized overlay ("reading 'addListener'" inside deck.gl).
  useEffect(() => {
    if (!map) return
    let o: GoogleMapsOverlay | null = null
    const t = setTimeout(() => {
      o = new GoogleMapsOverlay({ interleaved: INTERLEAVED, useDevicePixels: DPR, pickingRadius: 6 })
      o.setMap(map)
      setOverlay(o)
      if (import.meta.env.DEV) Object.assign(window, { __gcMap: map, __gcOverlay: o, __gcUi: useUi })   // dev-only hooks for scripted checks
    }, 0)
    return () => { clearTimeout(t); o?.finalize(); setOverlay(null) }
  }, [map])

  const base = useMemo(
    () => [...boundaryLayers(geography, mode, band, { zones: layerToggles.zones, wards: layerToggles.wards }, wardFilter), ...buildLayers({ mode, band, flat, layers: layerToggles, areas: areas ?? [], activeArea: area, split, jobs, pulse: animate ? pulse : 0,
      jobShown: shown.current,
      selectedId: selected && 'id' in selected ? selected.id : null, focus, lightsOn, analyseLines, analysePoly, analyseRest, analyseElsewhere, drive, predicted, cameraBuildings, osmPoints, overtureMissed, workOrders })],
    [mode, band, flat, layerToggles, areas, area, split, jobs, pulse, animate, selected, focus, lightsOn, analyseLines, analysePoly, analyseRest, analyseElsewhere, drive, predicted, cameraBuildings, osmPoints, overtureMissed, workOrders, geography, wardFilter],
  )
  const ask = useAskPulse(split, area, mode)
  const layers = useMemo(() => (ask ? [...base, ask] : base), [base, ask])

  useEffect(() => {
    if (!overlay) return
    let hovering = false
    overlay.setProps({
      layers,
      onHover: (info: PickingInfo) => {
        const ui = useUi.getState()
        const p = ui.analyse || ui.drive ? null : (info.object as { p?: AnyProps } | null)?.p ?? null
        ui.setHovered(p ? { props: p, x: info.x, y: info.y } : null)
        if (!!p !== hovering) { hovering = !!p; map?.setOptions({ draggableCursor: p ? 'pointer' : null }) }
      },
      onClick: (info: PickingInfo) => {
        const p = (info.object as { p?: AnyProps } | null)?.p
        const ui = useUi.getState()
        if (ui.analyse || ui.drive) return   // Analyse (Head office and zonal offices): the map click picks a street; drive: the strip steers
        const wo = (info.object as { wo?: { id: number } } | null)?.wo
        if (wo) return ui.go('workorders', String(wo.id))       // D71: a work order marker opens the order
        if (!p) return ui.select(null)
        if (p.kind === 'street') return ui.selectStreet(ui.filter.street === p.name ? null : p.name)   // filters everything
        if (p.kind === 'area') {
          if (p.id !== ui.area) ui.setArea(p.id)
          else if (map) flyToArea(map, p.card.bbox, ui.flat)
          return
        }
        ui.select(p)
        const at = 'lat' in p && typeof p.lat === 'number' ? { lat: p.lat, lng: (p as { lon: number }).lon } : info.coordinate ? { lat: info.coordinate[1], lng: info.coordinate[0] } : null
        if (map && at && p.kind !== 'streetlight_gap') {
          flyTo(map, { center: at, zoom: Math.max(map.getZoom() ?? 18, 19), tilt: ui.flat ? 0 : OBJECT_TILT }, { instant: ui.flat })
        }
      },
    })
  }, [overlay, layers, map])

  return null
}

/** D90: the assistant's "Show on map": a sodium ring pulses out from each highlighted object three times (about 4 s),
 *  then stays as a steady ring until the highlight is cleared. Reduced motion / 2D: the steady ring at once. Only this
 *  one small layer changes per frame (the base layers are memoised apart). */
function useAskPulse(split: Split | null, area: string | null, mode: string) {
  const cf = useUi((s) => s.copilotFocus)
  const still = useUi((s) => s.flat) || REDUCED
  const [t, setT] = useState(4)
  useEffect(() => {
    if (!cf || still) { setT(4); return }
    let raf = 0, last = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const k = (now - t0) / 1400
      if (now - last > 33 || k >= 4) { setT(Math.min(4, k)); last = now }
      if (k < 4) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [cf?.key, still])                                       // eslint-disable-line react-hooks/exhaustive-deps
  const pts = useMemo(() => {
    if (!cf || !split || cf.area !== area) return null
    const b = new Set(cf.buildings), a = new Set(cf.assets), g = new Set(cf.gaps)
    const out: Position[] = [
      ...[...split.extruded, ...split.unclassified].filter((d) => b.has(d.p.id)).map((d) => [d.p.lon, d.p.lat] as Position),
      ...split.assets.filter((d) => a.has(d.p.id)).map((d) => d.position as Position),
      ...split.gaps.filter((d) => g.has(d.p.id)).map((d) => d.path[Math.floor(d.path.length / 2)] as Position),
    ]
    return out.length ? out : null
  }, [cf, split, area])
  return useMemo(() => {
    if (!pts) return null
    const hex = colors[mode as 'night' | 'daylight'].sodium.replace('#', '')
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
    const k = t >= 4 ? 1 : t % 1
    const steady = t >= 4
    return new ScatterplotLayer<Position>({
      id: 'ask-pulse', data: pts, getPosition: (d) => d, stroked: true, filled: false, radiusUnits: 'pixels', lineWidthUnits: 'pixels',
      getRadius: steady ? 11 : 7 + 22 * k, getLineWidth: steady ? 2.5 : 3,
      getLineColor: [...rgb, steady ? 230 : Math.round(255 * (1 - k))] as [number, number, number, number],
      pickable: false, updateTriggers: { getRadius: t, getLineColor: [t, mode] },
    })
  }, [pts, t, mode])
}

/** Visible map width left of the right panel (the panel floats over the map). D90: the assistant's panel too. */
export const PANEL_W = 420
export function visibleWidth(map: google.maps.Map) {
  const w = map.getDiv().clientWidth
  const s = useUi.getState()
  const open = !!(s.selected || s.query || s.kpi || s.filter.street || s.panelOpen || s.drive) && !s.analyse
  const ask = useCopilot.getState().open && w > 900 ? COPILOT_W : 0
  const cover = Math.max(open && w > 900 ? PANEL_W : 0, ask)
  return w - cover
}

/** Fit a lon/lat bbox into the part of the map not covered by the right panel (and, with bottomPx, above a bottom
 *  sheet such as Analyse's confirm sheet, so the street's end dots are never under it). */
export function flyToBounds(map: google.maps.Map, bb: [number, number, number, number], opts: { maxZoom?: number; minZoom?: number; bottomPx?: number; rightPx?: number } = {}) {
  const ui = useUi.getState()
  const div = map.getDiv()
  const vw = visibleWidth(map) - (opts.rightPx ?? 0)                        // a card docked on the right (Analyse)
  const bottom = opts.bottomPx ?? 0
  const zoom = Math.max(opts.minZoom ?? 3, Math.min(opts.maxZoom ?? 17.4, fitZoom(bb, vw, div.clientHeight - 170 - bottom, 70)))
  const shiftPx = (div.clientWidth - vw) / 2                                  // keep the target centred in the visible part
  const center = bboxCenter(bb)
  center.lng += (shiftPx * 360) / (256 * 2 ** zoom)
  center.lat -= ((bottom / 2) * 360 * Math.cos((center.lat * Math.PI) / 180)) / (256 * 2 ** zoom)   // target sits above the sheet
  const near = zoom >= 16.5
  return flyTo(map, { center, zoom, tilt: ui.flat || !near ? 0 : STREET_TILT, heading: 0 }, { instant: ui.flat })
}

const bboxOf = (pts: [number, number][]): [number, number, number, number] | null => {
  if (!pts.length) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  const pad = 0.0004
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad]
}

/** A dark-stretch question at an interval the pipeline did not store (fix 2): its computed stretches replace the stored
 *  60 m ones on the map while the question is open (drawn along the road from the API's display path). */
function withComputedGaps(split: Split | null, q: QueryResponse | null): Split | null {
  if (!split || !q?.gaps?.computed || !queryApplies(q)) return split
  const rows = (q.rows ?? []) as unknown as (GapProps & { path?: Position[] | null; start: [number, number]; end: [number, number] })[]
  return { ...split, gaps: rows.map((r) => ({ p: { ...r, kind: 'streetlight_gap' as const }, path: r.path ?? [[r.start[1], r.start[0]], [r.end[1], r.end[0]]] })) }
}

/** When a KPI, query, street or bar click asks for it (frameTick), frame the emphasised objects / street. */
function useFrame(map: google.maps.Map | null, split: Split | null, focus: ReturnType<typeof useFocus>) {
  const tick = useUi((s) => s.frameTick)
  const last = useRef(tick)
  useEffect(() => {
    if (!map || !split || tick === last.current) return
    last.current = tick
    let pts: [number, number][] = []
    const street = useUi.getState().filter.street                // a selected street always wins
    const streets = street ? new Set([street]) : focus.streets
    if (streets) pts = split.streets.filter((d) => streets.has(d.p.name)).flatMap((d) => d.path)
    if (!pts.length) {
      pts = [
        ...(focus.buildings ? [...split.extruded, ...split.unclassified].filter((d) => focus.buildings!.has(d.p.id)).map((d) => [d.p.lon, d.p.lat] as [number, number]) : []),
        ...(focus.assets ? split.assets.filter((d) => focus.assets!.has(d.p.id)).map((d) => d.position) : []),
        ...(focus.unmapped ? split.unmapped.filter((d) => focus.unmapped!.has(d.p.id)).map((d) => d.position) : []),
        ...(focus.gaps ? split.gaps.filter((d) => focus.gaps!.has(d.p.id)).flatMap((d) => d.path) : []),
      ]
    }
    const bb = bboxOf(pts)
    if (bb) flyToBounds(map, bb, { maxZoom: pts.length <= 2 ? 18.2 : 16.4 })
  }, [map, split, focus, tick])
}

export function flyToArea(map: google.maps.Map, bbox: [number, number, number, number], flat: boolean) {
  const div = map.getDiv()
  const zoom = Math.min(15.8, fitZoom(bbox, div.clientWidth, div.clientHeight, 150))
  return flyTo(map, { center: bboxCenter(bbox), zoom, tilt: 0, heading: 0 }, { instant: flat })
}

/** Band transitions: tilt into 3D at street level, back to top-down above it; area changes fly to the area.
 *  The first flight is the opening, after which the streetlights fade on. D72: it frames the user's own corporation
 *  (Head office: its city) or zone (Zonal office: the extent of its zone's areas; the city when it has none yet), not
 *  whichever area happens to be selected; later area changes fly to the area. Offline (nobody signed in): the area. */
function CameraDirector({ introDone }: { introDone: boolean }) {
  const map = useMap('main')
  const band = useUi((s) => s.band)
  const flat = useUi((s) => s.flat)
  const area = useUi((s) => s.area)
  const drive = useUi((s) => !!s.drive)
  const { data: areas } = useAreas()
  const signedIn = !!useMe().data?.user
  const frame = useOrgFrame()
  const intro = useRef(introDone)
  const lastArea = useRef<string | null>(introDone ? area : null)

  useEffect(() => {
    if (!map) return
    if (!intro.current) {
      if (signedIn && frame.isPending) return
      const box = frame.data?.box ?? frame.data?.city_box ?? null
      const target = box ?? areas?.find((x) => x.slug === area)?.bbox ?? null
      if (!target) return
      const t = setTimeout(async () => {
        intro.current = true; lastArea.current = area
        await flyToArea(map, target, flat)
        window.dispatchEvent(new Event(LIGHTS_ON))
      }, 450)                                    // first load: start at city level, then frame
      return () => clearTimeout(t)
    }
    if (!areas || !area) return
    const a = areas.find((x) => x.slug === area)
    if (!a || lastArea.current === area) return
    lastArea.current = area
    flyToArea(map, a.bbox, flat)
  }, [map, areas, area, flat, signedIn, frame.isPending, frame.data])

  useEffect(() => {
    if (!map || drive) return                   // the drive controls its own camera
    if (flat) {
      if ((map.getTilt() ?? 0) > 0 || (map.getHeading() ?? 0) !== 0) map.moveCamera({ tilt: 0, heading: 0 })
      return
    }
    const near = band === 'street' || band === 'object'
    let timer = 0
    const apply = () => {
      if (isFlying()) { timer = window.setTimeout(apply, 120); return }   // let a zoom/fly finish, then tilt
      const tilt = map.getTilt() ?? 0
      // tilt only: centre and zoom stay the person's own (P7.1)
      if (near && tilt < 10) tiltTo(map, STREET_TILT, { duration: 900 })
      if (!near && tilt > 0) tiltTo(map, 0, { heading: 0, duration: 700 })
    }
    apply()
    return () => clearTimeout(timer)
  }, [map, band, flat, drive])

  return null
}

/** D72 / geo-admin: everything outside the user's corporation is dimmed, with a thin outline and a small "Outside <City>
 *  Corporation" label. The outline is the corporation's exact one (the union of its wards); Madurai and Tiruppur: the
 *  stored square, labelled "approximate outline". A zonal office: its zone's real outline ("Outside North zone"), when
 *  the corporation has ward boundaries. The mask lets clicks through: Analyse answers "This street is outside <City>
 *  Corporation" itself, with the same point-in-polygon rule as the server (analyse.ts). */
function OutsideCity() {
  const map = useMap('main')
  const fr = useOrgFrame().data
  const mode = useUi((s) => s.mode)
  const shape = (fr?.zone_outline ?? fr?.outline ?? null) as GeoJSON.Polygon | GeoJSON.MultiPolygon | null
  const box = fr?.city_box ?? null
  useEffect(() => {
    setAnalyseCity(fr?.role === 'head' && box && fr.city_name ? { box, name: fr.city_name, outline: fr.outline ?? null } : null)
    return () => setAnalyseCity(null)
  }, [fr, box])
  const holes = useMemo(() => {
    if (shape) {
      const polys = (shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates) as number[][][][]
      return polys.map((rings) => rings[0].map(([lng, lat]) => ({ lat, lng })))
    }
    if (!box) return null
    const [w, s, e, n] = box
    return [[{ lat: n, lng: w }, { lat: s, lng: w }, { lat: s, lng: e }, { lat: n, lng: e }]]
  }, [shape, box])
  const frameBox = fr?.zone_outline && fr.box ? fr.box : box
  useEffect(() => {
    if (!map || !holes || !frameBox) return
    const [w, s, e, n] = frameBox
    const M = 4                                                    // the dimmed frame reaches 4° beyond the box
    const outer = [{ lat: n + M, lng: w - M }, { lat: n + M, lng: e + M }, { lat: s - M, lng: e + M }, { lat: s - M, lng: w - M }]
    // holes wound opposite to the outer ring (Google's rule for a hole)
    const area = (r: { lat: number; lng: number }[]) => r.reduce((a, p, k) => { const q = r[(k + 1) % r.length]; return a + (q.lng - p.lng) * (q.lat + p.lat) }, 0)
    const sign = Math.sign(area(outer))
    const hs = holes.map((h) => (Math.sign(area(h)) === sign ? [...h].reverse() : h))
    const c = colors[mode]
    const mask = new google.maps.Polygon({ paths: [outer, ...hs], strokeWeight: 0, fillColor: c.bg0, fillOpacity: mode === 'night' ? 0.62 : 0.5,
      clickable: false, map, zIndex: 0 })
    const edges = holes.map((h) => new google.maps.Polyline({ path: [...h, h[0]], strokeColor: c.ink3, strokeOpacity: 0.9, strokeWeight: 1, clickable: false, map, zIndex: 1 }))
    return () => { mask.setMap(null); edges.forEach((x) => x.setMap(null)) }
  }, [map, holes, frameBox, mode])
  // D93: the label never sits on the floating key numbers / panels. After every map move it is measured: when any point of
  // it is covered by something that is not the map (document.elementFromPoint ignores the label: pointer-events none),
  // it moves from the north edge to the south edge, and stays hidden when neither is clear (the dimmed frame still shows
  // the boundary). It is invisible while being measured, so it never flashes over the numbers.
  const [spot, setSpot] = useState(0)                            // 0 north edge, 1 south edge, 2 nowhere clear
  const [shown, setShown] = useState(false)
  const label = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!map || !frameBox) return
    let k = 0, raf = 0
    const later = (f: () => void) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { raf = requestAnimationFrame(f) }) }
    const clear = () => {
      const el = label.current
      const r = el?.getBoundingClientRect()
      if (!r || !r.width) return false
      const div = map.getDiv()
      const pts = [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]
      return pts.every(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && div.contains(e) })
    }
    const step = () => {
      if (clear()) { setShown(true); return }
      k += 1; setSpot(k)
      if (k < 2) later(step)
    }
    const check = () => { k = 0; setShown(false); setSpot(0); later(step) }
    const hide = () => setShown(false)
    const ls = [map.addListener('idle', check), map.addListener('dragstart', hide), map.addListener('zoom_changed', hide)]
    check()
    return () => { ls.forEach((l) => l.remove()); cancelAnimationFrame(raf) }
  }, [map, frameBox])
  if (!frameBox || !fr?.outside_label) return null
  const north = spot === 0
  return (
    <AdvancedMarker position={{ lat: north ? frameBox[3] : frameBox[1], lng: (frameBox[0] + frameBox[2]) / 2 }} clickable={false} zIndex={1}>
      <span ref={label} data-outside-label={north ? 'north' : 'south'} className="t-micro pointer-events-none block whitespace-nowrap"
        style={{ color: 'var(--ns-ink2)', textShadow: '0 0 6px var(--ns-bg0)', visibility: shown && spot < 2 ? 'visible' : 'hidden',
          ...(north ? { paddingBottom: 6 } : { paddingTop: 6, transform: 'translateY(100%)' }) }}>
        {fr.outside_label} {north ? '↑' : '↓'}</span>
    </AdvancedMarker>
  )
}

/** Street View coverage (layer toggle; Analyse mode has its own, limited by the flashlight) */
function CoverageLayer() {
  const map = useMap('main')
  const on = useUi((s) => s.layers.coverage && !s.analyse)
  useEffect(() => {
    if (!map || !on) return
    const layer = new google.maps.StreetViewCoverageLayer()
    layer.setMap(map)
    return () => layer.setMap(null)
  }, [map, on])
  return null
}

/** Street View dive (CLAUDE.md §9.3): fly to the object, cross-fade the map into the map's own StreetViewPanorama
 *  (one map instance, D3) at the stored pano / heading / pitch; "Back to map" reverses it. Moving inside the panorama
 *  updates svCam (minimap camera marker, 360° pins). Google attribution stays on the panorama. */
function DiveController() {
  const map = useMap('main')
  const demo = useDemo()                                         // D74: a demo session never opens a panorama
  const dive = useUi((s) => (demo ? null : s.dive))
  const flat = useUi((s) => s.flat)
  const mode = useUi((s) => s.mode)
  const shown = useRef(false)
  useEffect(() => {
    if (!map) return
    const sv = map.getStreetView()
    const veil = veilFor(map, colors[mode].bg0)
    let cancelled = false
    const listeners: google.maps.MapsEventListener[] = []
    const fade = (on: boolean) => new Promise<void>((res) => {
      if (flat) { veil.style.opacity = '0'; return res() }
      veil.style.opacity = on ? '1' : '0'
      setTimeout(res, 260)
    })
    const run = async () => {
      if (dive) {
        if (dive.at && !flat) await flyTo(map, { center: dive.at, zoom: 19.6, tilt: 55 }, { duration: 900 })
        if (cancelled) return
        await fade(true)
        sv.setOptions({
          pano: dive.pano, pov: { heading: dive.heading, pitch: dive.pitch }, zoom: panoZoom(dive.fov || 90),
          visible: true, addressControl: false, fullscreenControl: false, enableCloseButton: false, motionTracking: false,
          motionTrackingControl: false, showRoadLabels: true, zoomControl: true, panControl: false, linksControl: true, clickToGo: true,
        })
        shown.current = true
        const upd = () => {
          const pos = sv.getPosition()
          const pov = sv.getPov()
          if (pos) useUi.getState().setSvCam({ lat: pos.lat(), lng: pos.lng(), heading: pov.heading ?? 0 })
        }
        listeners.push(sv.addListener('position_changed', upd), sv.addListener('pov_changed', upd))
        upd()
        await fade(false)
      } else if (shown.current) {
        await fade(true)
        sv.setVisible(false)
        shown.current = false
        await fade(false)
      }
    }
    run()
    return () => { cancelled = true; listeners.forEach((l) => l.remove()) }
  }, [map, dive, flat, mode])
  return null
}

/** live panorama zoom for a horizontal field of view: tan(fov/2) = 2^(1 − zoom) (zoom 1 = 90°), as PanoPins assumes */
export const panoZoom = (fov: number) => Math.max(0, 1 - Math.log2(Math.tan(((fov * Math.PI) / 180) / 2)))

function veilFor(map: google.maps.Map, color: string) {
  const host = map.getDiv()
  let v = host.querySelector<HTMLDivElement>(':scope > .gc-veil')
  if (!v) {
    v = document.createElement('div')
    v.className = 'gc-veil'
    Object.assign(v.style, { position: 'absolute', inset: '0', opacity: '0', transition: 'opacity 250ms ease', pointerEvents: 'none', zIndex: '5' })
    host.appendChild(v)
  }
  v.style.background = color
  return v
}

/** Analyse mode: Street View coverage is the snapping guide (shown only near the pointer by the flashlight overlay),
 *  a crosshair cursor, and a map click picks the street under it (a new click cancels a pending lookup). Fix 1: only on
 *  the flow's Pick step with "On the map" chosen; on Coverage / Cost (or with ward numbers) the map is just a map. */
function AnalyseController() {
  const map = useMap('main')
  const flowOn = useUi((s) => s.analyse)
  const picking = useAnalyse((s) => s.step === 'pick' && s.by === 'street')
  const on = flowOn && picking
  useEffect(() => {
    if (!map || !on) return
    const cov = new google.maps.StreetViewCoverageLayer()
    cov.setMap(map)
    map.setOptions({ draggableCursor: 'crosshair' })
    const l = map.addListener('click', (e: google.maps.MapMouseEvent) => {
      if (e.latLng) useAnalyse.getState().pick(e.latLng.lat(), e.latLng.lng())
    })
    return () => { cov.setMap(null); l.remove(); map.setOptions({ draggableCursor: null }) }
  }, [map, on])
  return null   // Esc: the flow panel (components/AnalysePanel.tsx) closes itself from any step
}
