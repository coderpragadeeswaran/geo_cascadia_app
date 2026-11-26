/** D76: "Open in GIS" (Head office and zonal offices; from the account menu). The city's (or zone's) findings, wards and
 *  zones as a read-only OGC API – Features service for QGIS / ArcGIS Pro, opened with a personal GIS access key (made
 *  here, shown once, 30 days, revocable), plain steps for both programs, and the current area as a GeoPackage. */
import { useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Download, KeyRound, Loader2, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { createGisKey, downloadGeoPackage, ogcUrl, revokeGisKey, useGisKeys, type NewGisKey } from '@/api/gis'
import { useAreas } from '@/api/queries'
import { cn, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

function CopyBox({ text, label, secret }: { text: string; label: string; secret?: boolean }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-stretch gap-2">
      <code className="t-data min-w-0 flex-1 break-all rounded-[var(--ns-r-control)] px-3 py-2 text-[13px]" style={{ background: 'var(--ns-bg2)' }}
        data-copy={secret ? 'key' : 'url'}>{text}</code>
      <button className="btn btn-line h-auto shrink-0 px-3" aria-label={`Copy ${label}`}
        onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800) } catch { /* no clipboard */ } }}>
        {done ? <Check className="size-4" /> : <Copy className="size-4" />} {done ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

export function GisPanel({ onClose }: { onClose: () => void }) {
  const me = useMe().data?.user
  const qc = useQueryClient()
  const keys = useGisKeys(true)
  const area = useUi((s) => s.area)
  const areaName = useAreas().data?.find((a) => a.slug === area)?.name ?? area
  const [label, setLabel] = useState('')
  const [made, setMade] = useState<NewGisKey | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => { close.current?.focus() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [onClose])
  const url = ogcUrl()
  const run = async (key: string, f: () => Promise<unknown>) => {
    setBusy(key); setMsg(null)
    try { await f() } catch (e) { setMsg(e instanceof ApiError ? e.message : 'The server didn’t answer.') } finally { setBusy(null) }
  }
  const active = keys.data?.keys.filter((k) => k.active) ?? []
  const scope = me?.role === 'head' ? `the whole of ${me.corporation_name ?? 'your corporation'}` : `${me?.zone_name ?? 'your'} zone`
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'color-mix(in srgb, var(--ns-bg0) 72%, transparent)' }} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Open in GIS" className="sheet flex max-h-[94vh] w-[760px] max-w-full flex-col" onClick={(e) => e.stopPropagation()} data-gis-panel>
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
          <div className="min-w-0">
            <div className="t-micro">GIS link · read only</div>
            <h2 className="t-title mt-0.5">Open in GIS</h2>
            <p className="t-small ink2 mt-1">Buildings, streetlights, poles, dark stretches, businesses read from signs, wards and zones of {scope}, as an
              OGC API – Features service (QGIS, ArcGIS Pro, GDAL). The same fields as the Excel report; registers are synthetic demo data.</p>
          </div>
          <button ref={close} className="btn btn-icon" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 pb-5">
          <h3 className="t-micro mt-3">1 · The address</h3>
          <div className="mt-1.5"><CopyBox text={url} label="the address" /></div>

          <h3 className="t-micro mt-5">2 · Your GIS access key</h3>
          <p className="t-small ink2 mt-1">A personal key for GIS programs: read only, {keys.data?.days ?? 30} days, shown once. Anyone with it reads what you can read, so keep it like a password; revoke it when a computer is no longer yours.</p>
          {made ? (
            <div className="mt-2 rounded-[var(--ns-r-control)] p-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' }} data-new-key>
              <p className="t-small font-[600]">Your new key — copy it now, it is not shown again:</p>
              <div className="mt-1.5"><CopyBox text={made.key} label="the key" secret /></div>
              <p className="t-small ink2 mt-2">For QGIS, the address with the key in it:</p>
              <div className="mt-1"><CopyBox text={`${url}?key=${made.key}`} label="the address with the key" secret /></div>
              <button className="btn mt-2 h-8" onClick={() => setMade(null)}>Done, I copied it</button>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input className="h-9 min-w-[200px] flex-1 rounded-[var(--ns-r-control)] bg-transparent px-2 outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
                style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} placeholder="A name for it (e.g. QGIS office PC)" maxLength={60}
                value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Key name" />
              <button className="btn btn-solid h-9" disabled={!!busy || active.length >= (keys.data?.max_active ?? 5)}
                onClick={() => run('make', async () => { setMade(await createGisKey(label.trim())); setLabel(''); await qc.invalidateQueries({ queryKey: ['gis-keys'] }) })}>
                {busy === 'make' ? <Loader2 className="animate-spin" /> : <KeyRound className="size-4" />} Create a GIS key</button>
            </div>
          )}
          {keys.data && keys.data.keys.length > 0 && (
            <table className="mt-3 w-full text-left" aria-label="Your GIS keys">
              <thead><tr className="t-micro"><th className="py-1 font-normal">Key</th><th className="py-1 font-normal">Name</th><th className="py-1 font-normal">Expires</th><th className="py-1 font-normal">Last used</th><th /></tr></thead>
              <tbody>
                {keys.data.keys.map((k) => (
                  <tr key={k.id} className={cn('rule-t', !k.active && 'ink3')}>
                    <td className="t-data py-1.5 pr-2 text-[13px]">{k.prefix}…</td>
                    <td className="t-small py-1.5 pr-2">{k.label ?? '—'}</td>
                    <td className="t-small py-1.5 pr-2">{k.revoked_at ? `revoked ${day(k.revoked_at)}` : k.active ? day(k.expires_at) : `expired ${day(k.expires_at)}`}</td>
                    <td className="t-small py-1.5 pr-2">{k.last_used_at ? day(k.last_used_at) : 'never'}</td>
                    <td className="py-1.5 text-right">{k.active && <button className="btn h-8" disabled={!!busy} onClick={() => run(`rev-${k.id}`, async () => { await revokeGisKey(k.id); await qc.invalidateQueries({ queryKey: ['gis-keys'] }) })}>
                      {busy === `rev-${k.id}` ? <Loader2 className="animate-spin" /> : <Trash2 className="size-4" />} Revoke</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {keys.data && <p className="t-small ink3 mt-1">{plural(active.length, 'active key')} of at most {keys.data.max_active}.</p>}

          <h3 className="t-micro mt-5">3 · In QGIS</h3>
          <ol className="t-small mt-1 list-decimal space-y-1 pl-5" data-steps="qgis">
            <li><b>Layer → Add Layer → Add WFS / OGC API – Features Layer…</b></li>
            <li><b>New</b>: a name (GEO-CASCADIA), and as URL the address <b>with your key</b> (step 2: “the address with the key in it”). Version: <b>OGC API – Features</b>. OK.</li>
            <li><b>Connect</b>: the layers appear (buildings, streetlights, utility_poles, dark_stretches, sign_businesses, wards, zones{me?.role === 'head' ? ', city_outline' : ''}). Pick them → <b>Add</b>.</li>
            <li>One area only: the layer’s <b>Filter</b> → <code>"area" = '{area ?? 'ward29'}'</code>.</li>
          </ol>
          <h3 className="t-micro mt-4">4 · In ArcGIS Pro</h3>
          <ol className="t-small mt-1 list-decimal space-y-1 pl-5" data-steps="arcgis">
            <li><b>Insert → Connections → Server → New OGC API Server</b>.</li>
            <li>Server URL: the address <b>with your key</b> (step 2). OK.</li>
            <li>Catalog pane → <b>Servers</b> → the new connection → drag a collection onto the map.</li>
          </ol>
          <h3 className="t-micro mt-5">5 · Or download this area</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <button className="btn btn-line h-9" disabled={!area || !!busy} onClick={() => area && run('gpkg', () => downloadGeoPackage(area))} data-gpkg>
              {busy === 'gpkg' ? <Loader2 className="animate-spin" /> : <Download className="size-4" />} Download GeoPackage</button>
            <span className="t-small ink2">{areaName ? `${areaName}: the same layers and fields, one .gpkg file (opens in QGIS and ArcGIS Pro).` : 'Choose an area on the map first.'}</span>
          </div>
          {msg && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
          <p className="t-small ink3 mt-4">Every GIS read is in the audit log (once per key per hour) and every download. Map data © OpenStreetMap contributors; outlines OpenCity / OpenStreetMap; findings derived from Google Street View (no photo is shared).</p>
        </div>
      </div>
    </div>
  )
}
