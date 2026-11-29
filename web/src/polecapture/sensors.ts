/** Pole capture: the phone's readings while the camera is open, read at the moment of capture.
 *  - GPS: watchPosition (high accuracy); the latest fix.
 *  - Compass: `deviceorientationabsolute` (Android Chrome: alpha against north) → the direction the BACK camera points,
 *    from alpha / beta / gamma; iPhone: `webkitCompassHeading` (after the permission asked on the tile's tap).
 *  - Tilt: the camera's angle above / below the horizon, from beta / gamma (any deviceorientation event).
 *  Anything missing is null; nothing here blocks the photo. */
import { useEffect, useRef } from 'react'

export interface Reading {
  lat: number | null; lon: number | null; accuracy_m: number | null
  heading_deg: number | null; heading_source: string | null; pitch_deg: number | null
  alpha: number | null; beta: number | null; gamma: number | null
  /** how the phone was held, and how far (clockwise) the camera frame must turn to stand upright */
  orientation: 'upright' | 'sideways' | 'upside_down' | 'unknown'; rotation_deg: 0 | 90 | 180 | 270; screen_angle: number
  captured_at: string
}

/** the turn (clockwise, degrees) that makes the camera frame upright: where "up" (gravity) points in the phone's screen
 *  plane, from beta / gamma (W3C: up in device axes = (-sin γ·cos β, sin β, cos γ·cos β)), minus the screen's own
 *  rotation (a screen that rotated with the phone already gives upright frames). Flat phone / no sensor: no turn. */
export function uprightTurn(beta: number | null, gamma: number | null, screenAngle: number) {
  if (beta == null || gamma == null) return { orientation: 'unknown' as const, rotation_deg: 0 as const }
  const ux = -Math.sin(gamma * rad) * Math.cos(beta * rad), uy = Math.sin(beta * rad)
  if (Math.hypot(ux, uy) < 0.5) return { orientation: 'unknown' as const, rotation_deg: 0 as const }
  const up = ((Math.round((Math.atan2(ux, uy) / rad) / 90) * 90) + 360) % 360          // 0 top, 90 right edge, 180, 270 left edge
  const rel = (up - screenAngle + 720) % 360                                               // "up" in the camera frame
  // up at the frame's right edge -> turn the frame 90° anticlockwise (= 270° clockwise), and so on
  const rotation_deg = ((360 - rel) % 360) as 0 | 90 | 180 | 270
  const orientation = up === 0 ? 'upright' as const : up === 180 ? 'upside_down' as const : 'sideways' as const
  return { orientation, rotation_deg }
}
const screenAngle = () => {
  const a = (screen as Screen & { orientation?: { angle?: number } }).orientation?.angle
  const w = (window as unknown as { orientation?: number }).orientation
  return (((typeof a === 'number' ? a : typeof w === 'number' ? w : 0) % 360) + 360) % 360
}

const rad = Math.PI / 180
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d

/** the back camera's direction in the Earth frame (W3C DeviceOrientation: R = Rz(alpha)·Rx(beta)·Ry(gamma), camera = -z) */
export function cameraAngles(alpha: number, beta: number, gamma: number) {
  const ca = Math.cos(alpha * rad), sa = Math.sin(alpha * rad), cb = Math.cos(beta * rad), sb = Math.sin(beta * rad)
  const cg = Math.cos(gamma * rad), sg = Math.sin(gamma * rad)
  const east = -ca * sg - sa * sb * cg
  const north = -sa * sg + ca * sb * cg
  const up = -cb * cg
  return { heading: ((Math.atan2(east, north) / rad) + 360) % 360, pitch: Math.asin(Math.max(-1, Math.min(1, up))) / rad }
}
export function cameraPitch(beta: number, gamma: number) {
  return Math.asin(Math.max(-1, Math.min(1, -Math.cos(beta * rad) * Math.cos(gamma * rad)))) / rad
}

/** iPhone: the compass needs a permission asked from a tap (call it from the tile's onClick) */
export function askOrientationPermission() {
  const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
  if (D?.requestPermission) void D.requestPermission().catch(() => undefined)
}

export function useCaptureSensors(active: boolean) {
  const gps = useRef<{ lat: number; lon: number; accuracy_m: number | null } | null>(null)
  const abs = useRef<{ alpha: number; beta: number; gamma: number } | null>(null)
  const rel = useRef<{ beta: number; gamma: number; webkit: number | null } | null>(null)
  useEffect(() => {
    if (!active) return
    let watch: number | null = null
    if (window.isSecureContext && navigator.geolocation) {
      watch = navigator.geolocation.watchPosition(
        (p) => { gps.current = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy_m: p.coords.accuracy ?? null } },
        () => undefined, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 })
    }
    const onAbs = (e: DeviceOrientationEvent) => {
      if (e.alpha != null && e.beta != null && e.gamma != null) abs.current = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }
    }
    const onRel = (e: DeviceOrientationEvent) => {
      const w = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading
      if (e.beta != null && e.gamma != null) rel.current = { beta: e.beta, gamma: e.gamma, webkit: typeof w === 'number' ? w : null }
      if (e.absolute && e.alpha != null && e.beta != null && e.gamma != null && !abs.current) abs.current = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }
    }
    window.addEventListener('deviceorientationabsolute' as 'deviceorientation', onAbs)
    window.addEventListener('deviceorientation', onRel)
    return () => {
      if (watch != null) navigator.geolocation.clearWatch(watch)
      window.removeEventListener('deviceorientationabsolute' as 'deviceorientation', onAbs)
      window.removeEventListener('deviceorientation', onRel)
    }
  }, [active])

  /** the readings now (call at the shutter) */
  return (): Reading => {
    const g = gps.current, a = abs.current, r = rel.current
    let heading: number | null = null, source: string | null = null, pitch: number | null = null
    if (a) { const c = cameraAngles(a.alpha, a.beta, a.gamma); heading = c.heading; pitch = c.pitch; source = 'deviceorientationabsolute' }
    else if (r?.webkit != null) { heading = r.webkit; source = 'webkitCompassHeading' }
    if (pitch == null && r) pitch = cameraPitch(r.beta, r.gamma)
    const raw = a ?? (r ? { alpha: null, beta: r.beta, gamma: r.gamma } : null)
    const sa = screenAngle()
    const turn = uprightTurn(r?.beta ?? a?.beta ?? null, r?.gamma ?? a?.gamma ?? null, sa)
    return {
      ...turn, screen_angle: sa,
      lat: g?.lat ?? null, lon: g?.lon ?? null, accuracy_m: g?.accuracy_m != null ? round(g.accuracy_m) : null,
      heading_deg: heading != null ? round(heading) : null, heading_source: source, pitch_deg: pitch != null ? round(pitch) : null,
      alpha: raw?.alpha != null ? round(raw.alpha, 2) : null, beta: raw ? round(raw.beta, 2) : null, gamma: raw ? round(raw.gamma, 2) : null,
      captured_at: new Date().toISOString(),
    }
  }
}
