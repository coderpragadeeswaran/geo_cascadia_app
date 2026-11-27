/** D76 GIS link, D83 moved and simplified: Admin → Settings → "Connect GIS software" (Head office only; it was "Open in
 *  GIS" in the account menu). First view: one sentence, Copy address, Create key, the list of keys. Everything technical
 *  (QGIS / ArcGIS steps, the one-area filter, the GeoPackage download) sits under "How to connect ▸". Same backend:
 *  a read-only OGC API – Features service (/ogc) opened with a personal GIS access key (shown once, 30 days, revocable). */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronRight, Copy, Download, KeyRound, Loader2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useMe } from '@/api/auth'
import { ApiError } from '@/api/client'
import { createGisKey, downloadGeoPackage, ogcUrl, revokeGisKey, useGisKeys, type NewGisKey } from '@/api/gis'
import { useAreas } from '@/api/queries'
import { REDUCED } from '@/components/DueChip'
import { cn, plural } from '@/lib/utils'
import { useUi } from '@/store/ui'

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

function CopyButton({ text, label, solid }: { text: string; label: string; solid?: boolean }) {
  const [done, setDone] = useState(false)
  return (
    <button className={cn('btn h-9 shrink-0 px-3 gc-press', solid ? 'btn-solid' : 'btn-line')} aria-label={`Copy ${label}`}
      onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800) } catch { /* no clipboard */ } }}>
      {done ? <Check className="size-4" /> : <Copy className="size-4" />} {done ? 'Copied' : `Copy ${label}`}</button>
  )
}

function Code({ text, secret }: { text: string; secret?: boolean }) {
  return <code className="t-data block min-w-0 flex-1 break-all rounded-[var(--ns-r-control)] px-3 py-2 text-[13px]" style={{ background: 'var(--ns-bg2)' }}
    data-copy={secret ? 'key' : 'url'}>{text}</code>
}

export function GisConnect() {
  const me = useMe().data?.user
  const qc = useQueryClient()
  const keys = useGisKeys(true)
  const area = useUi((s) => s.area)
  const areaName = useAreas().data?.find((a) => a.slug === area)?.name ?? area
  const [label, setLabel] = useState('')
  const [made, setMade] = useState<NewGisKey | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [how, setHow] = useState(false)
  const url = ogcUrl()
  const run = async (key: string, f: () => Promise<unknown>) => {
    setBusy(key); setMsg(null)
    try { await f() } catch (e) { setMsg(e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.') } finally { setBusy(null) }
  }
  const active = keys.data?.keys.filter((k) => k.active) ?? []
  const full = active.length >= (keys.data?.max_active ?? 5)
  return (
    <div data-gis-connect>
      <p className="t-body">Use {me?.corporation_name ?? 'this city'}’s map data in QGIS or ArcGIS.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Code text={url} />
        <CopyButton text={url} label="address" />
      </div>

      {made ? (
        <div className="gc-rise mt-4 rounded-[var(--ns-r-control)] p-3" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' }} data-new-key>
          <p className="t-small font-[600]">Your new key. Copy it now: it is not shown again.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2"><Code text={made.key} secret /><CopyButton text={made.key} label="key" solid /></div>
          <p className="t-small ink2 mt-2.5">The address with the key in it (paste this one into QGIS or ArcGIS):</p>
          <div className="mt-1 flex flex-wrap items-center gap-2"><Code text={`${url}?key=${made.key}`} secret /><CopyButton text={`${url}?key=${made.key}`} label="both" /></div>
          <button className="btn mt-2.5 h-8" onClick={() => setMade(null)}>Done, I copied it</button>
        </div>
      ) : (
        <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run('make', async () => { setMade(await createGisKey(label.trim())); setLabel(''); await qc.invalidateQueries({ queryKey: ['gis-keys'] }) }) }}>
          <input className="h-9 min-w-[220px] flex-1 rounded-[var(--ns-r-control)] bg-transparent px-3 outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]"
            style={{ boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }} placeholder="A name for the key, e.g. Office PC" maxLength={60}
            value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Key name" />
          <button type="submit" className="btn btn-solid h-9 gc-press" disabled={!!busy || full}>
            {busy === 'make' ? <Loader2 className="animate-spin" /> : <KeyRound className="size-4" />} Create key</button>
          {full && <span className="t-small ink2">At most {keys.data?.max_active} keys: remove one first.</span>}
        </form>
      )}

      {keys.isPending ? <div className="mt-3 h-10 animate-pulse rounded-[var(--ns-r-control)] bg-line" /> : keys.data && keys.data.keys.length > 0 ? (
        <ul className="gc-stagger mt-3" aria-label="Your GIS keys">
          {keys.data.keys.map((k) => (
            <li key={k.id} className={cn('rule-t flex flex-wrap items-center gap-x-4 gap-y-1 py-2', !k.active && 'ink3')}>
              <span className="t-data text-[13px]">{k.prefix}…</span>
              <span className="t-small min-w-0 flex-1">{k.label ?? 'No name'}</span>
              <span className="t-small ink2">{k.revoked_at ? `removed ${day(k.revoked_at)}` : k.active ? `until ${day(k.expires_at)}` : `ended ${day(k.expires_at)}`} · {k.last_used_at ? `used ${day(k.last_used_at)}` : 'not used yet'}</span>
              {k.active && <button className="btn h-8" disabled={!!busy} aria-label={`Remove key ${k.label ?? k.prefix}`}
                onClick={() => run(`rev-${k.id}`, async () => { await revokeGisKey(k.id); await qc.invalidateQueries({ queryKey: ['gis-keys'] }) })}>
                {busy === `rev-${k.id}` ? <Loader2 className="animate-spin" /> : <Trash2 className="size-4" />} Remove</button>}
            </li>
          ))}
        </ul>
      ) : <p className="t-small ink3 mt-3">No keys yet. A key is personal, read only and lasts {keys.data?.days ?? 30} days.</p>}
      {keys.data && keys.data.keys.length > 0 && <p className="t-small ink3 mt-1">{plural(active.length, 'key')} in use · each is personal and read only; anyone holding it sees what you see, so keep it like a password.</p>}
      {msg && <p role="alert" className="t-small mt-3" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}

      <button className="link t-small mt-4 inline-flex items-center gap-1" aria-expanded={how} onClick={() => setHow(!how)} data-gis-how>
        <ChevronRight className={cn('size-4 transition-transform', how && 'rotate-90')} /> How to connect</button>
      <AnimatePresence initial={false}>
        {how && (
          <motion.div key="how" initial={REDUCED ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={REDUCED ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: REDUCED ? 0 : 0.22 }} className="overflow-hidden">
            <div className="mt-2 grid gap-5 rounded-[var(--ns-r-control)] p-4 md:grid-cols-2" style={{ background: 'var(--ns-bg1)' }}>
              <section>
                <h4 className="t-micro">QGIS</h4>
                <ol className="t-small mt-1.5 list-decimal space-y-1 pl-5" data-steps="qgis">
                  <li><b>Layer → Add Layer → Add WFS / OGC API – Features Layer…</b></li>
                  <li><b>New</b>: a name (GEO-CASCADIA); URL = the address <b>with your key</b>. Version: <b>OGC API – Features</b>. OK.</li>
                  <li><b>Connect</b>, pick the layers (buildings, streetlights, utility_poles, dark_stretches, sign_businesses, wards, zones, city_outline) → <b>Add</b>.</li>
                  <li>One area only: the layer’s <b>Filter</b> → <code>"area" = '{area ?? 'ward29'}'</code>.</li>
                </ol>
              </section>
              <section>
                <h4 className="t-micro">ArcGIS Pro</h4>
                <ol className="t-small mt-1.5 list-decimal space-y-1 pl-5" data-steps="arcgis">
                  <li><b>Insert → Connections → Server → New OGC API Server</b>.</li>
                  <li>Server URL: the address <b>with your key</b>. OK.</li>
                  <li>Catalog pane → <b>Servers</b> → the new connection → drag a layer onto the map.</li>
                </ol>
              </section>
              <section className="md:col-span-2">
                <h4 className="t-micro">Or download one area</h4>
                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                  <button className="btn btn-line h-9" disabled={!area || !!busy} onClick={() => area && run('gpkg', () => downloadGeoPackage(area))} data-gpkg>
                    {busy === 'gpkg' ? <Loader2 className="animate-spin" /> : <Download className="size-4" />} Download GeoPackage</button>
                  <span className="t-small ink2">{areaName ? `${areaName}: the same layers in one .gpkg file.` : 'Choose an area on the map first.'}</span>
                </div>
              </section>
              <p className="t-small ink3 md:col-span-2">Read only: an OGC API – Features service (also works with GDAL). Register: sample data (no real register provided). Every GIS read and download is in the audit log. Map data © OpenStreetMap contributors; findings derived from Google Street View (no photo is shared).</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
