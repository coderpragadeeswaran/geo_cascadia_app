/** D70: tell the API that the person OPENED an object (a drawer, an evidence photo, a review item) — never pans or
 *  hovers. The API checks access like reading the object and writes the audit row; this never blocks or shows an error. */
import { api } from '@/api/client'
import { useUi } from '@/store/ui'

export type OpenKind = 'building' | 'asset' | 'unmapped' | 'evidence_photo' | 'review_item' | 'work_order'
export interface OpenBody { kind: OpenKind; area?: string | null; id: string; of?: 'building' | 'asset' | 'unmapped'; photo?: string }

let last = { key: '', t: 0 }

export function logOpen(b: OpenBody) {
  if (useUi.getState().offline) return                       // offline: nobody is signed in, nothing is logged
  const key = JSON.stringify(b)
  const now = Date.now()
  if (key === last.key && now - last.t < 1500) return         // one open, not React's double effect in development
  last = { key, t: now }
  api('/audit/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).catch(() => {})
}

/** the drawer's object kind -> the audit kind (map props kind: building / pole / streetlight / unmapped_business) */
export function openKindOf(propsKind: string): 'building' | 'asset' | 'unmapped' | null {
  if (propsKind === 'building') return 'building'
  if (propsKind === 'pole' || propsKind === 'streetlight') return 'asset'
  if (propsKind === 'unmapped_business') return 'unmapped'
  return null
}

/** log every drawer that opens (one subscription for the whole app: clicks, the table, the ask bar, the tour, links) */
let subscribed = false
export function watchDrawerOpens() {
  if (subscribed) return
  subscribed = true
  useUi.subscribe((s, prev) => {
    const p = s.selected
    if (!p || p === prev.selected || (prev.selected && prev.selected.kind === p.kind && prev.selected.id === p.id)) return
    const kind = openKindOf(p.kind)
    if (kind && s.area) logOpen({ kind, area: s.area, id: String(p.id) })
  })
}
