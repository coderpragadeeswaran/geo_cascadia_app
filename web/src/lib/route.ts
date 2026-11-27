/** D84: the Field helper's day route (pure; straight-line distances, no paid routing API).
 *  An open path from the start (the phone's location, else the zone office / centre of the wards) through every stop:
 *  nearest-neighbour first, then 2-opt (reverse a stretch while that shortens the path) until nothing improves. The
 *  real walk or ride follows streets, so the km shown is a lower bound ("~"). */
import { metres } from './fieldJobs'

type LL = { lat: number; lon: number }

/** the path length (m) start -> stops in this order */
export function pathLength(start: LL, stops: LL[]): number {
  let d = 0, at = start
  for (const s of stops) { d += metres(at, s); at = s }
  return d
}

function nearestNeighbour<T extends LL>(start: LL, stops: T[]): T[] {
  const left = [...stops], out: T[] = []
  let at: LL = start
  while (left.length) {
    let k = 0, best = Infinity
    left.forEach((s, i) => { const d = metres(at, s); if (d < best) { best = d; k = i } })
    at = left[k]
    out.push(left.splice(k, 1)[0])
  }
  return out
}

/** 2-opt on an open path whose first point (the start) is fixed */
function twoOpt<T extends LL>(start: LL, order: T[], maxRounds = 50): T[] {
  const p: LL[] = [start, ...order]
  const n = p.length
  let improved = true, rounds = 0
  while (improved && rounds++ < maxRounds) {
    improved = false
    for (let i = 0; i < n - 2; i++) {
      for (let k = i + 2; k < n; k++) {
        // edge (i, i+1) and edge (k, k+1); k+1 may be past the end (open path: no closing edge)
        const before = metres(p[i], p[i + 1]) + (k + 1 < n ? metres(p[k], p[k + 1]) : 0)
        const after = metres(p[i], p[k]) + (k + 1 < n ? metres(p[i + 1], p[k + 1]) : 0)
        if (after + 0.01 < before) {
          const mid = p.slice(i + 1, k + 1).reverse()
          p.splice(i + 1, mid.length, ...mid)
          improved = true
        }
      }
    }
  }
  return p.slice(1) as T[]
}

/** the stops in visiting order, and the total straight-line length (m) */
export function planRoute<T extends LL>(start: LL | null, stops: T[]): { order: T[]; metres: number } {
  if (!stops.length) return { order: [], metres: 0 }
  const s = start ?? stops[0]
  const order = stops.length > 2 ? twoOpt(s, nearestNeighbour(s, stops)) : nearestNeighbour(s, stops)
  return { order, metres: pathLength(s, order) }
}

/** Google Maps directions by a plain link (no API key, no cost); with stops in between when there are several */
export function directionsUrl(dest: LL, via: LL[] = [], mode?: 'walking' | 'driving') {
  const ll = (p: LL) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`
  let u = `https://www.google.com/maps/dir/?api=1&destination=${ll(dest)}${mode ? `&travelmode=${mode}` : ''}`
  if (via.length) u += `&waypoints=${via.slice(0, 9).map(ll).join('%7C')}`        // the URL API takes up to 9 stops
  return u
}
