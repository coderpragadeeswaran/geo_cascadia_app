/** geo-admin: the Platform admin's only page (the state / vendor team that runs the platform): the corporations on the
 *  platform and "Add a city". No map, findings, reviews or work orders (the API refuses them for this role).
 *  "Add a city": the city name + the commissioner's name; the server finds the outline in OpenStreetMap, the zones and
 *  ward lists in the stored Gazette data, ward shapes in the known sources (validated), and creates the Head office user
 *  with a temporary password shown ONCE here. Map data for speed is not imported from this screen: it shows the command
 *  and the database-size check. */
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Building2, Check, CircleSlash, Copy, Loader2, Plus, Terminal } from 'lucide-react'
import { useState } from 'react'
import { useMe } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { useCorporations, type AddCityResult, type CheckItem } from '@/api/geo'
import { AccountMenu } from '@/components/AccountMenu'
import { Card } from '@/components/Detail'
import { cn } from '@/lib/utils'

const FIELD = 'h-11 w-full min-w-0 rounded-[var(--ns-r-control)] bg-transparent px-3 text-[16px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const RING = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }
const TH = 't-micro py-2.5 pr-4 font-normal'
const OUTLINE: Record<string, string> = { wards: 'Union of its wards', osm: 'OpenStreetMap boundary', approximate: 'Approximate outline' }

export default function Platform() {
  const me = useMe().data?.user
  const corps = useCorporations()
  const qc = useQueryClient()
  const [city, setCity] = useState('')
  const [commissioner, setCommissioner] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [res, setRes] = useState<AddCityResult | null>(null)
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!city.trim() || !commissioner.trim()) return setErr('Type the city and the commissioner’s name.')
    setBusy(true); setErr(null); setRes(null)
    try {
      const r = await api<AddCityResult>('/platform/cities', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: city.trim(), commissioner_name: commissioner.trim() }) })
      setRes(r); setCity(''); setCommissioner('')
      qc.invalidateQueries({ queryKey: ['platform-corporations'] })
    } catch (x) { setErr(x instanceof ApiError ? x.message.replace(/^Not allowed:\s*/, '') : 'The server didn’t answer. Try again in a minute.') } finally { setBusy(false) }
  }
  return (
    <div className="flex h-full flex-col" style={{ background: 'var(--ns-bg0)' }}>
      <header className="surface flex h-[52px] shrink-0 items-center gap-3 pl-8 pr-4" style={{ borderBottom: '1px solid var(--ns-line)' }} data-page-bar>
        <span style={{ fontWeight: 700, fontStretch: '75%', letterSpacing: '0.16em', fontSize: 15.5 }}>GEO·CASCADIA</span>
        <span className="t-micro ink2">Platform admin</span>
        <span className="flex-1" />
        <AccountMenu className="pr-2.5" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-10 pb-10 pt-8">
        <div className="mx-auto max-w-[1080px]">
          <div className="t-micro">Platform · {me?.name}</div>
          <h1 className="t-display mt-2">Corporations</h1>
          <p className="t-small ink2 mt-1.5 mb-6 max-w-[820px]">The city corporations on the platform. You add a city and its first Head office user; everything inside a
            corporation (its findings, reviews and work orders) is for that corporation only, so it is not shown here.</p>

          <Card id="corporations" title="On the platform" className="mb-8"
            lead={corps.data ? `Database ${corps.data.db_mb.toFixed(0)} MB of the free 500 MB (the map-data import stops above ${corps.data.db_limit_mb} MB).` : undefined}>
            {corps.isPending ? <p className="t-small ink3">Loading…</p> : corps.isError ? <p className="t-small ink2">Couldn’t load the corporations.</p> : (
              <table className="w-full table-fixed text-left">
                <colgroup><col /><col className="w-[230px]" /><col className="w-[110px]" /><col className="w-[180px]" /><col className="w-[110px]" /></colgroup>
                <thead><tr><th className={TH}>Corporation</th><th className={TH}>Outline</th><th className={TH}>Zones</th><th className={TH}>Wards (with a shape)</th><th className={TH}>Head office</th></tr></thead>
                <tbody>{corps.data.corporations.map((c) => (
                  <tr key={c.id} className="rule-t">
                    <td className="py-3 pr-4 align-middle"><span className="block truncate text-[16px]">{c.name}</span>
                      <span className="t-small ink3 block truncate">{c.created_by ? `added by ${c.created_by}` : 'on the platform from the start'}{c.wards_source ? ` · wards: ${c.wards_source}` : ''}</span></td>
                    <td className="t-small py-3 pr-4 align-middle">{c.outline_kind ? OUTLINE[c.outline_kind] ?? c.outline_kind : 'None'}{c.km2 ? ` · ${c.km2.toFixed(0)} km²` : ''}</td>
                    <td className="t-data py-3 pr-4 align-middle text-[14px]">{c.zones}</td>
                    <td className="t-data py-3 pr-4 align-middle text-[14px]">{c.wards} ({c.wards_with_shape})</td>
                    <td className="t-data py-3 align-middle text-[14px]">{c.head_users}</td>
                  </tr>))}</tbody>
              </table>)}
          </Card>

          <Card id="add-city" title="Add a city" className="mb-8"
            lead="Type the city and its commissioner. The platform then looks up the corporation outline in OpenStreetMap, the zones and ward lists in the Tamil Nadu Gazette (No. 594, 14 Dec 2021), and ward shapes only in the known open sources (OpenCity, OpenStreetMap), checking each against the Gazette. It takes up to a few minutes.">
            <form onSubmit={add} aria-label="Add a city" className="grid grid-cols-[1fr_1.4fr_auto] items-end gap-4">
              <label className="flex min-w-0 flex-col gap-1.5"><span className="t-micro">City</span>
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Salem" className={FIELD} style={RING} disabled={busy} /></label>
              <label className="flex min-w-0 flex-col gap-1.5"><span className="t-micro">Commissioner’s name</span>
                <input value={commissioner} onChange={(e) => setCommissioner(e.target.value)} placeholder="Full name" className={FIELD} style={RING} disabled={busy} /></label>
              <button type="submit" disabled={busy} className="btn btn-sodium h-11 px-5">{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add the city</button>
            </form>
            {busy && <p role="status" className="t-small ink2 mt-4 flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Looking up OpenStreetMap, the Gazette and OpenCity…</p>}
            {err && <p role="alert" className="t-small mt-4" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
            {res && <Result r={res} />}
          </Card>
        </div>
      </div>
    </div>
  )
}

function Result({ r }: { r: AddCityResult }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-6" aria-label="Result">
      <div className="flex items-center gap-2.5"><Building2 className="size-5" style={{ color: 'var(--ns-sodium)' }} aria-hidden />
        <h3 className="t-title" style={{ fontSize: 19 }}>{r.corporation.name} added</h3></div>
      <p className="t-data mt-2 text-[15px]" data-summary>{r.summary}</p>
      <ol className="mt-4" aria-label="Checklist">
        {r.checks.map((c) => <CheckRow key={c.key} c={c} />)}
      </ol>
      <div className="mt-5 rounded-[var(--ns-r-sheet)] p-4" style={{ background: 'var(--ns-sodium-soft)' }} role="note" aria-label="Temporary password">
        <div className="t-micro">Head office user · shown once</div>
        <div className="mt-2 grid grid-cols-[120px_1fr] gap-y-1.5 text-[15px]">
          <span className="ink2">User name</span><span className="t-data">{r.head_user.username}</span>
          <span className="ink2">Name</span><span>{r.head_user.name} (Commissioner)</span>
          <span className="ink2">Temporary password</span>
          <span className="flex items-center gap-2"><span className="t-data select-all">{r.head_user.temporary_password}</span>
            <button className="btn btn-line h-8" onClick={async () => { try { await navigator.clipboard.writeText(r.head_user.temporary_password); setCopied(true) } catch { /* no clipboard */ } }}>
              <Copy className="size-3.5" /> {copied ? 'Copied' : 'Copy'}</button></span>
        </div>
        <p className="t-small ink2 mt-2.5">Give it to the commissioner yourself. It is not stored anywhere readable and won’t be shown again; they choose their own password at the first sign-in.</p>
      </div>
      <div className="mt-5 rounded-[var(--ns-r-sheet)] p-4" style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line)' }} aria-label="Map data">
        <div className="flex items-center gap-2"><Terminal className="size-4 ink2" aria-hidden /><span className="text-[15.5px] font-[560]">{r.map_data.label}</span></div>
        <p className="t-small ink2 mt-1.5">{r.map_data.why} The local copy is loaded by the platform team, not from this screen ({r.map_data.readme}):</p>
        <pre className="t-data mt-2 overflow-x-auto rounded-[var(--ns-r-control)] px-3 py-2 text-[13px]" style={{ background: 'var(--ns-bg1)' }}>{r.map_data.command}</pre>
        <p className={cn('t-small mt-2', r.map_data.db_mb > r.map_data.db_limit_mb ? '' : 'ink2')}
          style={r.map_data.db_mb > r.map_data.db_limit_mb ? { color: 'var(--ns-no-record)' } : undefined}>{r.map_data.db_check}</p>
      </div>
    </div>
  )
}

function CheckRow({ c }: { c: CheckItem }) {
  const Icon = c.state === 'ok' ? Check : c.state === 'flag' ? AlertTriangle : CircleSlash
  const col = c.state === 'ok' ? 'var(--ns-discrepancy)' : c.state === 'flag' ? 'var(--ns-sodium)' : 'var(--ns-no-record)'
  return (
    <li className="rule-t grid grid-cols-[28px_150px_1fr] gap-3 py-2.5">
      <Icon className="mt-0.5 size-[18px]" style={{ color: col }} aria-label={c.state === 'ok' ? 'found' : c.state === 'flag' ? 'found, check it' : 'not found'} />
      <span className="text-[15.5px] font-[560]">{c.label}</span>
      <span className="t-small ink2">{c.detail}</span>
    </li>
  )
}
