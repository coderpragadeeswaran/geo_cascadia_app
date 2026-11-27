/** geo-admin: where an area's findings lie, by zone and ward (the server's exact placement: the ward that holds each
 *  finding's position), in the side panel; and the Explore ward filter. A click on a ward filters the map, the key
 *  numbers and the lists to that ward. */
import { Check, ChevronDown, MapPinned, X } from 'lucide-react'
import { useAreaWards, type AreaWards } from '@/api/geo'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn, fmt } from '@/lib/utils'
import { useUi } from '@/store/ui'

export function areaZoneLine(w: AreaWards | undefined) {
  const az = w?.area_zone
  if (!az?.zone_name) return null
  if (az.rule === 'automatic from ward boundaries' && az.share != null)
    return `This area is in ${az.zone_name} zone: automatic from the ward boundaries (${Math.round(Math.min(1, az.share) * 100)}% of its streets).`
  return `This area is in ${az.zone_name} zone (${az.rule === 'set by Head office' ? 'set by Head office' : 'set by hand'}).`
}

export function WardCounts() {
  const area = useUi((s) => s.area)
  const { data: w } = useAreaWards(area)
  const ward = useUi((s) => s.wardFilter)
  const setWard = useUi((s) => s.setWardFilter)
  if (!w) return null
  const noBounds = !!w.rules['no ward boundaries']
  const outside = w.rules['outside every ward'] ?? 0
  return (
    <section aria-label="By zone and ward">
      <div className="t-micro px-5 pb-1 pt-5">By zone and ward</div>
      {areaZoneLine(w) && <p className="t-small ink2 px-5 pb-2">{areaZoneLine(w)}</p>}
      {noBounds ? <p className="t-small ink3 px-5">This corporation has no ward boundaries yet, so findings are not placed in wards.</p> : (
        <table className="w-full table-fixed text-left">
          <colgroup><col /><col className="w-[64px]" /><col className="w-[64px]" /><col className="w-[56px]" /><col className="w-[52px]" /></colgroup>
          <thead><tr className="t-micro">
            <th className="px-5 py-1.5 font-normal">Ward · zone</th><th className="py-1.5 font-normal" title="Buildings checked">Bldg</th>
            <th className="py-1.5 font-normal" title="Not in the property register">Not in</th><th className="py-1.5 font-normal" title="Differ from the register">Differ</th>
            <th className="py-1.5 pr-5 font-normal" title="Possible dark stretches">Dark</th></tr></thead>
          <tbody>
            {w.by_ward.map((r) => (
              <tr key={r.id ?? 'none'} className={cn('rule-t', r.id && 'cursor-pointer hover:bg-line')} aria-selected={ward === r.id}
                onClick={() => r.id && setWard(ward === r.id ? null : r.id)} title={r.id ? `Show only ${r.name}` : undefined}
                style={ward === r.id ? { background: 'var(--ns-sodium-soft)' } : undefined}>
                <td className="truncate px-5 py-2" title={`${r.name} · ${r.zone ?? '—'}`}><span className="text-[15.5px]">{r.name}</span><span className="t-small ink3"> · {r.zone ?? '—'}</span></td>
                <td className="t-data py-2 text-[14px]">{fmt.format(r.buildings)}</td>
                <td className="t-data py-2 text-[14px]" style={{ color: r.not_in_register ? 'var(--ns-no-record)' : undefined }}>{fmt.format(r.not_in_register)}</td>
                <td className="t-data py-2 text-[14px]" style={{ color: r.differ ? 'var(--ns-discrepancy)' : undefined }}>{fmt.format(r.differ)}</td>
                <td className="t-data py-2 pr-5 text-[14px]">{fmt.format(r.dark_stretches)}</td>
              </tr>
            ))}
            {w.by_zone.length > 1 && w.by_zone.map((z) => (
              <tr key={`z-${z.id}`} className="rule-t">
                <td className="px-5 py-2 font-[560]">{z.name} zone</td>
                <td className="t-data py-2 text-[14px]">{fmt.format(z.buildings)}</td><td className="t-data py-2 text-[14px]">{fmt.format(z.not_in_register)}</td>
                <td className="t-data py-2 text-[14px]">{fmt.format(z.differ)}</td><td className="t-data py-2 pr-5 text-[14px]">{fmt.format(z.dark_stretches)}</td>
              </tr>))}
          </tbody>
        </table>)}
      {!noBounds && <p className="t-small ink3 px-5 pt-2">Each finding is in the ward that holds its position (a possible dark stretch: the ward holding most of its length); its zone is its ward’s zone (TN Gazette No. 594, 2021).{outside ? ` ${fmt.format(outside)} lie outside every ward.` : ''}</p>}
      {!noBounds && w.confirm_ward && w.confirm_ward.border + w.confirm_ward.approximate > 0 && (
        <p className="t-small ink2 px-5 pt-2" data-confirm-count>
          <b className="font-[560] text-ink">{fmt.format(w.confirm_ward.border + w.confirm_ward.approximate)} findings need a person to confirm their ward</b>:{' '}
          {fmt.format(w.confirm_ward.border)} lie close to another ward and {fmt.format(w.confirm_ward.approximate)} have an approximate position (read from a sign).
          They are counted in the ward above; their work orders wait in “Needs a person” until the zonal office picks the ward.</p>)}
    </section>
  )
}

/** the Explore ward filter: the wards that hold this area's findings */
export function WardFilter() {
  const area = useUi((s) => s.area)
  const { data: w } = useAreaWards(area)
  const ward = useUi((s) => s.wardFilter)
  const setWard = useUi((s) => s.setWardFilter)
  const wards = (w?.by_ward ?? []).filter((r) => r.id)
  if (!wards.length) return null
  const cur = wards.find((r) => r.id === ward)
  return (
    <span className="flex shrink-0 items-center">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className={cn('btn h-8 px-2', cur && 'btn-line')} aria-label={cur ? `Ward filter: ${cur.name}. Change` : 'Filter by ward'}
            style={cur ? { color: 'var(--ns-sodium)', boxShadow: 'inset 0 0 0 1px var(--ns-sodium)' } : undefined}>
            <MapPinned className="size-4" /><span className="text-[14.5px]">{cur ? cur.name : 'All wards'}</span><ChevronDown className="size-3.5 ink3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[60vh] w-[250px] overflow-y-auto">
          <DropdownMenuLabel>Show the findings of</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => setWard(null)}><Check className={cn('size-4 sodium', ward && 'invisible')} /> All wards</DropdownMenuItem>
          {wards.map((r) => (
            <DropdownMenuItem key={r.id} onSelect={() => setWard(r.id)}>
              <Check className={cn('size-4 sodium', ward !== r.id && 'invisible')} />
              <span className="flex-1">{r.name}</span><span className="t-small ink3">{r.zone} · {r.buildings + r.poles_streetlights + r.dark_stretches + r.businesses}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {cur && <button className="btn btn-icon h-7 w-7" onClick={() => setWard(null)} aria-label="Clear the ward filter"><X /></button>}
    </span>
  )
}
