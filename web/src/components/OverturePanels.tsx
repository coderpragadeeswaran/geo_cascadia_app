/** D68 on the VERIFIER pages (Under the Hood, Trust): our businesses vs Overture Places — open data, not an official
 *  register. Every number comes from GET /areas/{slug}/overture (tools/overture_compare.py); nothing is computed here. */
import { useOverture } from '@/api/queries'
import { fmt, plural } from '@/lib/utils'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function OverturePlacesSummary({ area }: { area: string | null }) {
  const { data, isPending } = useOverture(area)
  if (isPending) return <p className="t-small ink3">Loading…</p>
  const p = data?.places
  if (!p?.available || !p.counts) return <p className="t-small ink3">{p?.note ?? 'Not available.'}</p>
  const n = p.counts
  return (
    <>
      <p className="text-[17px]">We read <b className="font-[600]">{plural(n.ours, 'business name', 'business names')}</b>; Overture Places lists <b className="font-[600]">{fmt.format(n.overture)}</b> shops, offices and services along these streets.</p>
      <dl className="t-small mt-2 grid max-w-[560px] grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        <dt>Same business (similar name, within 40 m)</dt><dd className="t-data text-right">{fmt.format(n.same_business)}</dd>
        <dt>{cap(p.near_label ?? 'an Overture place at this building with a different name (often another shop in the same building)')}</dt><dd className="t-data text-right">{fmt.format(n.near_different_name)}</dd>
        <dt>Only seen by our camera</dt><dd className="t-data text-right">{fmt.format(n.only_ours)}</dd>
        <dt>Only in Overture Places</dt><dd className="t-data text-right">{fmt.format(n.only_overture)}</dd>
        {!!n.tamil_skipped && <><dt className="ink3">Tamil names, not compared</dt><dd className="t-data ink3 text-right">{fmt.format(n.tamil_skipped)}</dd></>}
      </dl>
      {!!p.same_business?.length && (
        <ul className="t-small ink2 mt-2 space-y-0.5" aria-label="Same business in Overture Places">
          {p.same_business.slice(0, 6).map((m) => <li key={m.overture.id}>{m.ours.name} → <span className="text-ink">{m.overture.name}</span> <span className="ink3">({fmt.format(m.distance_m)} m)</span></li>)}
        </ul>
      )}
      <p className="t-small ink2 mt-2">{p.rule}</p>
      <p className="t-small ink3 mt-1">{p.label}. {data?.attribution}. A business missing from it says nothing about the street, only about the open data. Ask “Businesses not in Overture” to see them on the map.</p>
    </>
  )
}
