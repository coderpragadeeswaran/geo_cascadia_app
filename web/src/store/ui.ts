/** The one global UI store (CLAUDE.md §9.2): area, selection, filters, query, layers, camera band, mode, motion,
 *  data mode, page. Map, KPIs, panel and table all read the same `filter` / `query`, so selecting a street or a KPI
 *  filters everything together. At most one panel is open (docs/DESIGN.md): see `panelOf`. */
import { create } from 'zustand'
import type { AnyProps, Band, MatchStatus, QueryResponse } from '@/api/types'
import { applyMode } from '@/design/mode'
import type { Mode } from '@/design/tokens'
import { depthNow, takeGuard } from '@/lib/back'
import { isPhone } from '@/lib/usePhone'

export type LayerKey =
  | 'buildings' | 'assets' | 'uncertainty' | 'gaps' | 'unmapped' | 'missing' | 'cameraBuildings'
  | 'streetHealth' | 'density' | 'review' | 'coverage' | 'overtureMissed' | 'overtureBehind' | 'workOrders' | 'zones' | 'wards'
/** base map in Daylight (Night is always the dark roadmap: Cloud dark-mode styles do not apply to satellite) */
export type MapTypeMode = 'map' | 'satellite'
export type { Mode }
export type Subject = 'buildings' | 'assets' | 'unmapped'
export type Page = 'explore' | 'review' | 'hood' | 'trust' | 'jobs' | 'settings' | 'audit' | 'workorders' | 'field' | 'requests' | 'scorecard' | 'timeline' | 'visits' | 'setup' | 'owners' | 'inbox'   // D87: setup = Set up a city (Head office, laptop), owners = owner answers, inbox = notifications (phone); D84: visits = flagged field visits; D69: settings = Head office only; D70: audit; D71: work orders; D72: field = Field's own app; D82: scorecard, timeline
export const PAGES: Page[] = ['explore', 'review', 'hood', 'trust', 'jobs', 'settings', 'audit', 'workorders', 'field', 'requests', 'scorecard', 'timeline', 'visits', 'setup', 'owners', 'inbox']   // D74: requests; D87: setup, owners, inbox
/** D83: a list to open already filtered (a line of the "Today" card): the page reads it once and clears it */
export interface ListPreset { page: Page; filters: Record<string, string | boolean>; label: string }
/** D70: an object to open on the map once its area has loaded (a link on the Audit page) */
export interface OpenRequest { area: string; kind: 'building' | 'asset' | 'unmapped'; id: string }

export interface Camera { lat: number; lng: number; zoom: number; heading: number; tilt: number; bounds: [number, number, number, number] | null }

export interface Filter {
  subject: Subject
  street: string | null
  match: MatchStatus | null
  /** observed use value, or '__none' = use not known (not classified, D9) */
  use: string | null
  nameQ: 'good' | 'unverified' | null
  google: boolean
  assetType: 'pole' | 'streetlight' | null
  triangulated: boolean
  /** only items waiting in the review queue */
  review: boolean
  /** the streetlight-gap list (dark stretches) */
  gaps: boolean
  /** D92: "Open list" from the assistant: exactly the answer's objects (e.g. its 6 shops, not all 22 not in the register) */
  ask: AskList | null
}
export interface AskList { label: string; buildings: string[]; assets: string[]; gaps: string[] }
export const EMPTY_FILTER: Filter = {
  subject: 'buildings', street: null, match: null, use: null, nameQ: null, google: false, assetType: null, triangulated: false,
  review: false, gaps: false, ask: null,
}
export const filterActive = (f: Filter) =>
  f.subject !== 'buildings' || !!(f.street || f.match || f.use || f.nameQ || f.google || f.assetType || f.triangulated || f.review || f.gaps || f.ask)
/** an attribute filter (not the street, not the record type shown in the table) */
export const attrActive = (f: Filter) => !!(f.match || f.use || f.nameQ || f.google || f.assetType || f.triangulated || f.review || f.gaps || f.ask)

export interface Dive { pano: string; heading: number; pitch: number; fov: number; at: { lat: number; lng: number } | null }
export interface ReviewFocus { area: string; ids: number[]; label: string }
/** D90: what the assistant asked the map to show ("Show on map"): these objects of one area are emphasised and framed */
export interface CopilotFocus { area: string; buildings: string[]; assets: string[]; gaps: string[]; label: string; key: string }
/** D90: what the assistant asked the map to show ("Show on map"): these objects of one area are emphasised and framed */
export interface CopilotFocus { area: string; buildings: string[]; assets: string[]; gaps: string[]; label: string; key: string }
export type DriveView = 'forward' | 'left' | 'right'
export interface Drive { street: string; branch: number; i: number; view: DriveView }
/** Hood / Trust reading level (P5): same numbers, plain sentences or method names + sources */
export type Detail = 'plain' | 'technical'

const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const stored = <T,>(k: string, d: T): T => {
  try { const v = localStorage.getItem(`gc.${k}`); return v == null ? d : (JSON.parse(v) as T) } catch { return d }
}
const persist = (k: string, v: unknown) => { try { localStorage.setItem(`gc.${k}`, JSON.stringify(v)) } catch { /* private mode */ } }

/** Night is the default (docs/DESIGN.md); the key is new, so earlier light/dark test sessions don't carry over. */
export const storedMode = (): Mode => (stored<string>('mode', 'night') === 'daylight' ? 'daylight' : 'night')

export const bandOf = (zoom: number): Band => (zoom < 13.5 ? 'city' : zoom < 16.5 ? 'area' : zoom < 18.5 ? 'street' : 'object')

/** #/trust/detector → page trust, section "detector" */
export function routeFromHash(h = typeof location !== 'undefined' ? location.hash : ''): { page: Page; section: string | null } {
  const m = /^#\/([a-z]+)(?:\/([\w~.-]+))?/.exec(h)        // D82: a timeline's object is kind~area~id
  const page = (m && (PAGES as string[]).includes(m[1]) ? m[1] : 'explore') as Page
  return { page, section: m?.[2] ?? null }
}

interface UiState {
  area: string | null
  mode: Mode
  /** reduce-motion / 2D mode (D3): no tilt, no extrusion, no camera animation */
  flat: boolean
  mapType: MapTypeMode
  layers: Record<LayerKey, boolean>
  minimap: boolean
  band: Band
  camera: Camera | null
  hovered: { props: AnyProps; x: number; y: number } | null
  selected: AnyProps | null
  offline: boolean
  apiReachable: boolean
  filter: Filter
  kpi: string | null
  query: QueryResponse | null
  queryBusy: boolean
  /** the click-only question builder is open (no question typed yet) */
  builder: boolean
  /** the "What stands out" overview panel (opened by the Findings button) */
  panelOpen: boolean
  dive: Dive | null
  svCam: { lat: number; lng: number; heading: number } | null
  analyse: boolean
  drive: Drive | null
  paletteOpen: boolean
  page: Page
  /** anchor inside a verifier page (#/trust/detector) */
  section: string | null
  reviewFocus: ReviewFocus | null
  openRequest: OpenRequest | null
  listPreset: ListPreset | null
  /** D90: the assistant's "Show on map" (cleared by any other filter, question or area) */
  copilotFocus: CopilotFocus | null
  setCopilotFocus: (f: CopilotFocus | null) => void
  /** D83: open a page with its list filtered (the page shows the filter as a chip and can clear it) */
  openList: (p: ListPreset) => void
  /** who is reviewing: asked once, remembered in this browser, saved with every decision (no login) */
  reviewer: string | null
  /** Plain / Technical on Under the Hood and Trust, remembered in this browser */
  detail: Detail
  /** bumps when something asks the map to frame the current filter/query/street */
  frameTick: number
  /** geo-admin: only findings in this ward ("ccmc:29"), on the map, the key numbers and the lists; null = all */
  wardFilter: string | null
  setWardFilter: (w: string | null) => void
  setArea: (slug: string) => void
  setMode: (m: Mode) => void
  setFlat: (f: boolean) => void
  setMapType: (m: MapTypeMode) => void
  toggleLayer: (k: LayerKey) => void
  setMinimap: (on: boolean) => void
  setCamera: (c: Camera) => void
  setHovered: (h: UiState['hovered']) => void
  select: (p: AnyProps | null) => void
  setOffline: (o: boolean) => void
  setApiReachable: (r: boolean) => void
  setFilter: (f: Partial<Filter>, opts?: { kpi?: string | null; frame?: boolean }) => void
  resetFilter: () => void
  selectStreet: (street: string | null) => void
  setQuery: (q: QueryResponse | null) => void
  setQueryBusy: (b: boolean) => void
  setBuilder: (b: boolean) => void
  setPanelOpen: (o: boolean) => void
  closePanel: () => void
  setDive: (d: Dive | null) => void
  setSvCam: (c: UiState['svCam']) => void
  setAnalyse: (a: boolean) => void
  setDrive: (d: Drive | null) => void
  setPaletteOpen: (o: boolean) => void
  go: (page: Page, section?: string | null) => void
  sendToReview: (f: ReviewFocus) => void
  /** D70: switch to the object's area, go to the map and open its drawer (done by Explore once the area has loaded) */
  openObject: (r: OpenRequest | null) => void
  setReviewer: (name: string | null) => void
  setDetail: (d: Detail) => void
  /** geo-admin: forget the last user's view (camera, page, selection, question, panels) when they sign out, so the next
   *  user's map opens on its own corporation / zone and on Explore. Preferences (mode, 3D, layers) stay. */
  forgetView: () => void
}

const DEFAULT_LAYERS: Record<LayerKey, boolean> = {
  buildings: true, assets: true, uncertainty: true, gaps: true, unmapped: true, missing: true, cameraBuildings: true,
  // declutter (docs/DESIGN.md): findings density and street-health colouring are opt-in; coverage lines belong to Analyse
  streetHealth: false, density: false, review: false, coverage: false,
  overtureMissed: false,          // D68: Overture buildings visible from the streets that we did not check
  overtureBehind: false,          // D68 fix: the ones behind the front row (within 40 m, no street camera can see them)
  workOrders: false,              // D71: open work orders, coloured by department, a ring when overdue
  zones: false, wards: false,     // geo-admin: zone and ward outlines with labels (from the ward boundaries)
}

export const useUi = create<UiState>((set, get) => ({
  area: stored('area', 'ward29'),
  mode: storedMode(),
  // 3D is on by default; OS reduced-motion still starts in 2D (D3)
  flat: !stored('threeD', !prefersReducedMotion),
  mapType: stored<string>('mapType', 'map') === 'satellite' ? 'satellite' : 'map',
  layers: { ...DEFAULT_LAYERS, ...stored('layers.v2', {}) },
  minimap: stored('minimap', false),
  band: 'area',
  camera: null,
  hovered: null,
  selected: null,
  offline: false,
  apiReachable: true,
  filter: EMPTY_FILTER,
  kpi: null,
  query: null,
  queryBusy: false,
  builder: false,
  panelOpen: false,
  dive: null,
  svCam: null,
  analyse: false,
  drive: null,
  paletteOpen: false,
  ...routeFromHash(),
  reviewFocus: null,
  openRequest: null,
  listPreset: null,
  copilotFocus: null,
  setCopilotFocus: (copilotFocus) => set((s) => ({ copilotFocus, frameTick: copilotFocus ? s.frameTick + 1 : s.frameTick,
    ...(copilotFocus ? { selected: null, query: null, kpi: null, builder: false, panelOpen: false, filter: { ...EMPTY_FILTER } } : {}) })),
  openList: (listPreset) => { get().go(listPreset.page); set({ listPreset }) },
  reviewer: stored<string | null>('reviewer', null),
  detail: stored<string>('detail', 'plain') === 'technical' ? 'technical' : 'plain',
  frameTick: 0,
  wardFilter: null,
  setWardFilter: (wardFilter) => set({ wardFilter, selected: null }),
  setArea: (area) => {
    persist('area', area)
    set((s) => ({ area, selected: null, filter: EMPTY_FILTER, kpi: null, query: null, dive: null, drive: null, reviewFocus: null, wardFilter: null,
      copilotFocus: s.copilotFocus?.area === area ? s.copilotFocus : null }))
  },
  setMode: (mode) => { persist('mode', mode); applyMode(mode); set({ mode }) },
  setFlat: (flat) => { persist('threeD', !flat); set({ flat }) },
  setMapType: (mapType) => { persist('mapType', mapType); set({ mapType }) },
  toggleLayer: (k) => { const layers = { ...get().layers, [k]: !get().layers[k] }; persist('layers.v2', layers); set({ layers }) },
  setMinimap: (minimap) => { persist('minimap', minimap); set({ minimap }) },
  setCamera: (camera) => {
    const band = bandOf(camera.zoom)
    set(band === get().band ? { camera } : { camera, band })
  },
  setHovered: (hovered) => set({ hovered }),
  select: (selected) => set({ selected, ...(selected ? {} : { dive: null }) }),
  setOffline: (offline) => { if (offline !== get().offline) set({ offline }) },
  setApiReachable: (apiReachable) => { if (apiReachable !== get().apiReachable) set({ apiReachable }) },
  setFilter: (f, opts) => set((s) => ({
    filter: { ...s.filter, ...f }, query: null, selected: null, copilotFocus: null,
    kpi: opts && 'kpi' in opts ? opts.kpi ?? null : s.kpi,
    frameTick: opts?.frame ? s.frameTick + 1 : s.frameTick,
  })),
  resetFilter: () => set({ filter: EMPTY_FILTER, kpi: null, query: null, copilotFocus: null }),
  // a by-street question (grouped chart) stays open while you pick its streets; other questions give way to the street
  selectStreet: (street) => set((s) => ({ filter: { ...s.filter, street }, query: s.query?.groups ? s.query : null, selected: null, copilotFocus: null,
    frameTick: s.frameTick + 1 })),
  // one scope (review fix 3): a question replaces the street / KPI filter with its own street (Street chip), so the
  // KPIs, map and list never show one street while the answer counts another. A by-street chart covers every street.
  setQuery: (query) => set((s) => ({ query, selected: null, builder: query ? s.builder : false, ...(query ? { copilotFocus: null } : {}),
    ...(query ? { kpi: null, filter: { ...EMPTY_FILTER, street: query.groups ? null : query.parsed_filters.street ?? null } } : {}),
    frameTick: query && (query.accepted || !query.understanding || query.understanding.status === 'ok') ? s.frameTick + 1 : s.frameTick })),
  setQueryBusy: (queryBusy) => set({ queryBusy }),
  setBuilder: (builder) => set({ builder, ...(builder ? { selected: null, analyse: false } : {}) }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  /** close whatever the one panel shows (selection → question → KPI → street → overview), innermost first */
  closePanel: () => {
    const s = get()
    if (s.selected) return set({ selected: null, dive: null })
    if (s.copilotFocus) return set({ copilotFocus: null })           // D90: Esc clears the assistant's highlight
    if (s.query || s.builder) return set({ query: null, builder: false })
    if (s.kpi || attrActive(s.filter)) return set({ kpi: null, filter: { ...EMPTY_FILTER, street: s.filter.street } })
    if (s.filter.street) return set({ filter: { ...s.filter, street: null } })
    set({ panelOpen: false })
  },
  setDive: (dive) => set({ dive, ...(dive ? {} : { svCam: null }) }),
  setSvCam: (svCam) => set({ svCam }),
  setAnalyse: (analyse) => set({ analyse, ...(analyse ? { selected: null, dive: null, drive: null } : {}) }),
  setDrive: (drive) => set({ drive, ...(drive ? { analyse: false, dive: null, selected: null } : {}) }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  go: (page, section = null) => {
    // D94: the phone's explore sections (Today, the Map list) have addresses of their own (#/explore/today), so Back
    // returns to them; every page entry remembers how far above home it is (lib/back.ts)
    const h = page === 'explore' && !section ? '' : `#/${page}${section ? `/${section}` : ''}`
    const url = h || location.pathname + location.search
    if (page === 'explore' && !section && isPhone()) {
      // the phone's home: go BACK to the home entry rather than adding one, so Back on home leaves the app
      const d = depthNow()
      if (d > 0) history.go(-d)
      else if (location.hash) history.replaceState({ gcDepth: 0 }, '', url)
    } else if (location.hash !== h) {
      const depth = depthNow()
      if (takeGuard()) history.replaceState({ gcDepth: depth }, '', url)      // a sheet's guard: this page takes its place
      else history.pushState({ gcDepth: depth + 1 }, '', url)
    }
    set({ page, section, dive: null, ...(page === 'explore' ? {} : { hovered: null }) })
  },
  sendToReview: (reviewFocus) => {
    history.pushState(null, '', '#/review')
    set({ reviewFocus, page: 'review', section: null, dive: null })
  },
  openObject: (openRequest) => {
    if (!openRequest) return set({ openRequest: null })
    if (get().area !== openRequest.area) get().setArea(openRequest.area)
    get().go('explore')
    set({ openRequest })
  },
  setReviewer: (name) => { const reviewer = name?.trim().slice(0, 120) || null; persist('reviewer', reviewer); set({ reviewer }) },
  setDetail: (detail) => { persist('detail', detail); set({ detail }) },
  forgetView: () => {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
    set({ camera: null, band: 'area', page: 'explore', section: null, hovered: null, selected: null, filter: EMPTY_FILTER,
      kpi: null, query: null, queryBusy: false, builder: false, panelOpen: false, dive: null, svCam: null, analyse: false,
      drive: null, paletteOpen: false, reviewFocus: null, openRequest: null, wardFilter: null, listPreset: null, copilotFocus: null })
  },
}))

if (typeof window !== 'undefined') {
  const sync = () => useUi.setState(routeFromHash())
  window.addEventListener('hashchange', sync)
  window.addEventListener('popstate', sync)
}

/** Which single panel the map shows (docs/DESIGN.md: panels only for a question or a selection). */
export type PanelKind = 'evidence' | 'drive' | 'query' | 'kpi' | 'street' | 'overview' | null
export function panelOf(s: Pick<UiState, 'selected' | 'drive' | 'query' | 'builder' | 'kpi' | 'filter' | 'panelOpen' | 'analyse'>): PanelKind {
  if (s.analyse) return null
  if (s.drive) return 'drive'
  // D57: a possible dark stretch picked while a dark-stretch list is open stays IN that list (its card highlighted), so
  // the list and the map keep pointing at the same stretch; anywhere else a selection opens the evidence drawer
  if (s.selected && s.selected.kind !== 'area' && s.selected.kind !== 'street' && !(s.selected.kind === 'streetlight_gap' && gapListOpen(s))) return 'evidence'
  if (s.query || s.builder) return 'query'
  if (s.kpi || attrActive(s.filter)) return 'kpi'
  if (s.filter.street) return 'street'
  return s.panelOpen ? 'overview' : null
}
export const usePanel = () => useUi((s) => panelOf(s))
/** D57: does the panel (without a selection) show a list of possible dark stretches? (a key number's list or a gap question) */
export function gapListOpen(s: Pick<UiState, 'query' | 'builder' | 'kpi' | 'filter'>) {
  if (s.query) return s.query.intent === 'streetlight_gaps' && !!s.query.rows
  return !s.builder && !!s.filter.gaps
}
