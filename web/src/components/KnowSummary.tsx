/** Officer summary (Head office + Zonal office): ONE plain line about a building or asset, built only from data the
 *  evidence panel already has, and a "More details" toggle (collapsed by default) that brings back the EXISTING
 *  "How do we know?" panels unchanged (they open already expanded). Other viewers (offline read-only view, no role)
 *  keep the original panels as before; Field staff never reach this (their own app, #/field, shows no such panel).
 *
 *  How the gate works: the drawer / Review body is wrapped in <KnowGate>; every HowWeKnow inside it reads the gate and
 *  renders nothing until "More details" is on. Outside a gate HowWeKnow behaves exactly as before (Trust, Under the
 *  Hood, gaps, unmapped businesses, ...).
 *
 *  Confidence word: mapped ONLY from confidence values that already exist (no new thresholds):
 *  - Asset `confidence` (pipeline geometry.py: high = pinpointed from 2+ camera positions; medium = 2+ sightings from
 *    one camera position; low = one sighting; review = no position). The drawer already words them "fairly sure" /
 *    "somewhat sure" / "needs a second look":
 *        high -> "High confidence" · medium -> "Medium confidence" · low -> "Needs check" · review -> "Needs check"
 *  - Building: there is no overall building confidence. The only existing one is the floor count's
 *    (backend osmref.floor_confidence, FLOOR_RULE: High / Medium / Low / Not counted), so the line says what it is about:
 *        high -> "Floors: High confidence" · medium -> "Floors: Medium confidence" · low -> "Floors: Low confidence"
 *        not counted (level null) or not loaded yet -> no confidence word
 */
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { createContext, useContext } from 'react'
import { useMe } from '@/api/auth'
import type { Asset, Building, FloorConfidence } from '@/api/types'
import { matchLabel } from '@/lib/labels'
import { cn, plural } from '@/lib/utils'

interface Gate { gated: boolean; shown: boolean }
const GateCtx = createContext<Gate | null>(null)
/** read by HowWeKnow: null = no gate (original behaviour) */
export const useKnowGate = () => useContext(GateCtx)

/** Head office and Zonal office get the summary line; everyone else keeps the original panels */
export function useOfficerView() {
  const r = useMe().data?.user?.role
  return r === 'head' || r === 'zonal'
}

const ASSET_WORD: Record<string, string> = { high: 'High confidence', medium: 'Medium confidence', low: 'Needs check', review: 'Needs check' }
const FLOOR_WORD: Record<string, string> = { high: 'Floors: High confidence', medium: 'Floors: Medium confidence', low: 'Floors: Low confidence' }
/** the asset register result, in the drawer's own words ("Not listed" = seen once, not yet counted as missing) */
const ASSET_REG_LINE: Record<string, string> = {
  matched: 'In the asset register', discrepancy: 'Differs from the asset register',
  unrecorded_asset: 'Not in the asset register', unconfirmed_detection: 'Not listed in the asset register',
}

export function buildingParts(b: Building, fc?: FloorConfidence): string[] {
  const n = b.evidence?.views?.length ?? 0
  const parts = [n ? `Seen in ${plural(n, 'street photo')}` : 'No street photo of it']
  if (b.match_status) parts.push(matchLabel(b.match_status, true, !!b.attributes?.use?.value))
  if (fc?.level && FLOOR_WORD[fc.level]) parts.push(FLOOR_WORD[fc.level])
  return parts
}

export function assetParts(a: Asset): string[] {
  const parts: string[] = []
  if (a.n_detections != null) parts.push(`Seen in ${plural(a.n_detections, 'street photo')}`)
  const reg = a.register?.status
  if (reg && ASSET_REG_LINE[reg]) parts.push(ASSET_REG_LINE[reg])
  if (a.confidence && ASSET_WORD[a.confidence]) parts.push(ASSET_WORD[a.confidence])
  return parts
}

/** wraps a drawer / Review body: officers get the gate, everyone else nothing (original behaviour) */
export function KnowGate({ children, shown }: { children: React.ReactNode; shown: boolean }) {
  const officer = useOfficerView()
  if (!officer) return <>{children}</>
  return <GateCtx.Provider value={{ gated: true, shown }}>{children}</GateCtx.Provider>
}

/** the one summary line + "More details" toggle; renders nothing for non-officers */
export function KnowSummary({ parts, shown, onToggle, className }: { parts: string[]; shown: boolean; onToggle: (v: boolean) => void; className?: string }) {
  const officer = useOfficerView()
  if (!officer || !parts.length) return null
  return (
    <div className={cn('mt-3 min-w-0', className)} data-know-summary>
      <p className="t-body min-w-0 break-words text-ink" aria-label="Summary">
        {parts.map((p, i) => (
          <span key={p}>{i > 0 && <span className="ink3" aria-hidden> · </span>}{p}</span>
        ))}
      </p>
      <button onClick={(e) => { e.stopPropagation(); onToggle(!shown) }} aria-expanded={shown} data-more-details
        className="t-small mt-1.5 inline-flex cursor-pointer items-center gap-1 rounded-[var(--ns-r-control)] px-1.5 py-0.5 text-ink3 hover:bg-line hover:text-ink2"
        style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}>
        {shown ? 'Fewer details' : 'More details'} <ChevronDown className={cn('size-3.5 transition-transform', shown && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {shown && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
            className="t-small ink3 mt-1">Full evidence: the “How do we know?” sections are shown again.</motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}
