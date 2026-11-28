/** geo-admin / D88: the Platform admin's only page (the state / vendor team that runs the platform): the corporations on
 *  the platform and "Add a new corporation" — the full City setup wizard (pages/Setup.tsx `CorporationWizard`): city →
 *  boundaries → manual mode (only when no valid boundaries exist) → coverage → staff including the corporation's Head
 *  office account → cost estimate. "Continue setup" opens the same wizard for a corporation already on the platform.
 *  No map, findings, reviews or work orders (the API refuses them for this role). Passwords are never shown: they are
 *  kept in the laptop's password file (data/org/demo_users.local.json), like every demo account. */
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Building2, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { useMe } from '@/api/auth'
import { useCorporations } from '@/api/geo'
import { AccountMenu } from '@/components/AccountMenu'
import { AiDot, AiNotice } from '@/components/AiStatus'
import { Card } from '@/components/Detail'
import { REDUCED } from '@/components/DueChip'
import { CorporationWizard } from '@/pages/Setup'

const TH = 't-micro py-2.5 pr-4 font-normal'
const OUTLINE: Record<string, string> = { wards: 'Union of its wards', osm: 'OpenStreetMap boundary', approximate: 'Approximate outline' }
const fade = REDUCED ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.2 } }

export default function Platform() {
  const me = useMe().data?.user
  const corps = useCorporations()
  const [wizard, setWizard] = useState<{ corp: string | null } | null>(null)
  return (
    <div className="flex h-full flex-col" style={{ background: 'var(--ns-bg0)' }}>
      <header className="surface flex h-[52px] shrink-0 items-center gap-3 pl-8 pr-4" style={{ borderBottom: '1px solid var(--ns-line)' }} data-page-bar>
        <span style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</span>
        <span className="t-micro ink2">Platform admin</span>
        <span className="flex-1" />
        <AiDot />
        <AccountMenu className="pr-2.5" />
      </header>
      <AiNotice />
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-10 pt-8 sm:px-10">
        <AnimatePresence mode="wait">
          {wizard ? (
            <motion.div key="wizard" {...fade}><CorporationWizard corp={wizard.corp} onExit={() => { setWizard(null); corps.refetch() }} /></motion.div>
          ) : (
            <motion.div key="list" {...fade} className="mx-auto max-w-[1080px]">
              <div className="t-micro">Platform · {me?.name}</div>
              <h1 className="t-display mt-2">Corporations</h1>
              <p className="t-small ink2 mt-1.5 mb-6 max-w-[820px]">The city corporations on the platform. You add a corporation, its boundaries and its people; what happens
                inside a corporation (its findings, reviews and work orders) is for that corporation only, so it is not shown here.</p>

              <button onClick={() => setWizard({ corp: null })} data-add-corporation
                className="sheet gc-press group mb-8 flex min-h-[104px] w-full items-center gap-4 p-5 text-left transition-transform hover:bg-line active:scale-[0.99]">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium-soft)' }}><Plus className="size-7" style={{ color: 'var(--ns-sodium)' }} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[19px] font-[640]">Add a new corporation</span>
                  <span className="t-small ink2 mt-0.5 block">Six short steps: the city, its ward boundaries, manual mode if none pass, coverage, its Head office and staff, a first cost estimate.</span></span>
                <ArrowRight className="size-5 shrink-0 ink3 transition-transform group-hover:translate-x-0.5" />
              </button>

              <Card id="corporations" title="On the platform" className="mb-8"
                lead={corps.data ? `Database ${corps.data.db_mb.toFixed(0)} MB of the free 500 MB (the map-data import stops above ${corps.data.db_limit_mb} MB).` : undefined}>
                {corps.isPending ? <p className="t-small ink3">Loading…</p> : corps.isError ? <p className="t-small ink2">Couldn’t load the corporations.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] table-fixed text-left">
                      <colgroup><col /><col className="w-[210px]" /><col className="w-[80px]" /><col className="w-[150px]" /><col className="w-[100px]" /><col className="w-[150px]" /></colgroup>
                      <thead><tr><th className={TH}>Corporation</th><th className={TH}>Outline</th><th className={TH}>Zones</th><th className={TH}>Wards (with a shape)</th><th className={TH}>Head office</th><th className={TH} /></tr></thead>
                      <tbody>{corps.data.corporations.map((c) => (
                        <tr key={c.id} className="rule-t">
                          <td className="py-3 pr-4 align-middle"><span className="flex items-center gap-2 truncate text-[16px]"><Building2 className="size-4 shrink-0 ink3" />{c.name}</span>
                            <span className="t-small ink3 block truncate">{c.created_by ? `added by ${c.created_by}` : 'on the platform from the start'}{c.wards_source ? ` · wards: ${c.wards_source}` : ''}</span></td>
                          <td className="t-small py-3 pr-4 align-middle">{c.outline_kind ? OUTLINE[c.outline_kind] ?? c.outline_kind : 'None'}{c.km2 ? ` · ${c.km2.toFixed(0)} km²` : ''}</td>
                          <td className="t-data py-3 pr-4 align-middle text-[14px]">{c.zones}</td>
                          <td className="t-data py-3 pr-4 align-middle text-[14px]">{c.wards} ({c.wards_with_shape})</td>
                          <td className="t-data py-3 pr-4 align-middle text-[14px]">{c.head_users}</td>
                          <td className="py-3 align-middle"><button className="btn btn-line h-9 gc-press" onClick={() => setWizard({ corp: c.id })} data-continue-setup={c.id}>Continue setup <ChevronRight className="size-4" /></button></td>
                        </tr>))}</tbody>
                    </table>
                  </div>)}
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
