/** D87: "is this a phone?" — one rule for the whole app: a window narrower than 640 px (Tailwind's `sm`). Head office and
 *  zonal offices get the phone layout there (components/phone); the same sign-in and permissions, only the layout
 *  changes. Field staff always have their own phone app. */
import { useEffect, useState } from 'react'
import type { Page } from '@/store/ui'

const Q = '(max-width: 639px)'
export const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.(Q).matches

export function usePhone() {
  const [p, setP] = useState(isPhone)
  useEffect(() => {
    const m = window.matchMedia?.(Q)
    if (!m) return
    const f = () => setP(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return p
}

/** pages that need a laptop's screen: not on the phone (D98: opened there, the phone goes home); the reasons stay as notes */
export const LAPTOP_ONLY: Partial<Record<Page, string>> = {
  review: 'Reviewing findings compares Street View photos, the map and the register side by side.',
  settings: 'Settings has wide tables of zones, users, due dates and the GIS link.',
  audit: 'The audit log is a wide table with filters and exports.',
  trust: 'Trust shows charts and tables of measured accuracy.',
  hood: 'System explains an analysis with wide charts and diagrams.',
  jobs: 'Jobs lists every analysis with its time and cost, and starts new ones.',
  setup: 'City setup uses ward boundary maps, file uploads and cost estimates.',
}
