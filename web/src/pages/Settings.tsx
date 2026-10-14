/** D69 Settings (Head office only; the API refuses everyone else): which zone each analysed area belongs to (database +
 *  data/org/zones.json), and the corporation's users (add, move to a zone, switch off, new password). */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useMe, type Role } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { Card } from '@/components/Detail'
import { shortArea } from '@/lib/labels'

interface Zone { id: string; name: string; corporation_id: string }
interface OrgData { corporation: { id: string; name: string } | null; zones: Zone[]; areas: { slug: string; name: string; zone_id: string | null; listed: boolean }[]; file: string }
interface UserRow { id: number; username: string; name: string; title: string | null; role: Role; role_label: string; zone_id: string | null; zone_name: string | null; active: boolean }

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const field = 'h-9 rounded-[var(--ns-r-control)] bg-transparent px-2.5 outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const ring = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }

export default function Settings() {
  const me = useMe().data?.user
  const org = useQuery({ queryKey: ['org'], queryFn: () => api<OrgData>('/org') })
  const users = useQuery({ queryKey: ['org-users'], queryFn: () => api<{ users: UserRow[]; titles: Record<Role, string[]> }>('/org/users') })
  const qc = useQueryClient()
  const [msg, setMsg] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const err = (e: unknown) => setMsg(e instanceof ApiError ? e.message : 'The server didn’t answer.')

  const moveArea = async (slug: string, zone_id: string) => {
    setSaving(slug); setMsg(null)
    try {
      const r = await api<{ zone_name: string }>(`/org/areas/${slug}`, json('PUT', { zone_id }))
      setMsg(`Saved: ${shortArea(org.data?.areas.find((a) => a.slug === slug)?.name ?? slug)} is now in ${r.zone_name} zone.`)
      await qc.invalidateQueries({ queryKey: ['org'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
    } catch (e) { err(e) } finally { setSaving(null) }
  }
  const patchUser = async (id: number, body: Record<string, unknown>, done: string) => {
    setMsg(null)
    try { await api(`/org/users/${id}`, json('PATCH', body)); setMsg(done); qc.invalidateQueries({ queryKey: ['org-users'] }) } catch (e) { err(e) }
  }
  const zones = org.data?.zones ?? []
  return (
    <div className="h-full overflow-y-auto px-10 py-8">
      <div className="mx-auto max-w-[1080px]">
        <div className="t-micro">Settings · Head office</div>
        <h1 className="t-display mt-2 mb-1">{org.data?.corporation?.name ?? 'Your corporation'}</h1>
        <p className="t-small ink2 mb-6">Signed in as {me?.name} ({me?.title}). Only Head office can change these.</p>
        {msg && <p role="status" className="t-small mb-4 rounded-[var(--ns-r-control)] px-3 py-2" style={{ background: 'var(--ns-sodium-soft)' }}>{msg}</p>}

        <Card id="zones" title="Areas and zones" className="mb-8"
          lead={<>A zonal office sees only the areas of its zone. An area that isn’t set yet sits in “Unassigned” (Head office only). Saved to the database and to <span className="t-data">{org.data?.file ?? 'data/org/zones.json'}</span>.</>}>
          {org.isPending ? <p className="t-small ink3 rule-t pt-3">Loading…</p> : org.isError ? <p className="t-small ink2 rule-t pt-3">{(org.error as Error).message}</p> : (
            <table className="w-full text-left">
              <thead><tr className="t-micro"><th className="py-2 font-normal">Area</th><th className="w-[220px] py-2 font-normal">Zone</th></tr></thead>
              <tbody>
                {org.data.areas.map((a) => (
                  <tr key={a.slug} className="rule-t">
                    <td className="py-2.5 pr-4"><span className="text-[16.5px]">{shortArea(a.name)}</span>
                      {!a.listed && <span className="t-small ink3"> · placed by its city (not in the file yet)</span>}</td>
                    <td className="py-2">
                      <span className="flex items-center gap-2">
                        <select aria-label={`Zone of ${shortArea(a.name)}`} value={a.zone_id ?? ''} disabled={saving === a.slug}
                          onChange={(e) => moveArea(a.slug, e.target.value)} className={`${field} w-[180px]`} style={ring}>
                          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                        </select>
                        {saving === a.slug && <Loader2 className="size-4 animate-spin ink3" />}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card id="users" title="Users" lead="Head office sees the whole corporation; Zonal office its zone; Field staff only the review items assigned to them. Passwords are stored as hashes; any change signs the user out.">
          {users.isPending ? <p className="t-small ink3 rule-t pt-3">Loading…</p> : users.isError ? <p className="t-small ink2 rule-t pt-3">{(users.error as Error).message}</p> : (
            <>
              <table className="w-full text-left">
                <thead><tr className="t-micro"><th className="py-2 font-normal">Name</th><th className="py-2 font-normal">User name</th><th className="py-2 font-normal">Role</th><th className="py-2 font-normal">Zone</th><th className="py-2 font-normal" /></tr></thead>
                <tbody>
                  {users.data.users.filter((u) => !u.username.startsWith('pytest.')).map((u) => (
                    <tr key={u.id} className="rule-t" style={{ opacity: u.active ? 1 : 0.5 }}>
                      <td className="py-2.5 pr-3"><span className="text-[16px]">{u.name}</span><span className="t-small ink3 block">{u.title}</span></td>
                      <td className="t-data py-2.5 pr-3 text-[13px]">{u.username}</td>
                      <td className="py-2.5 pr-3">{u.role_label}</td>
                      <td className="py-2.5 pr-3">
                        {u.role === 'head' ? <span className="ink3">whole corporation</span> : (
                          <select aria-label={`Zone of ${u.name}`} value={u.zone_id ?? ''} className={field} style={ring}
                            onChange={(e) => patchUser(u.id, { zone_id: e.target.value }, `${u.name} moved to ${zones.find((z) => z.id === e.target.value)?.name} zone.`)}>
                            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                          </select>)}
                      </td>
                      <td className="py-2.5 text-right">
                        {u.id !== me?.id && <button className="btn h-8" onClick={() => patchUser(u.id, { active: !u.active }, `${u.name} ${u.active ? 'switched off' : 'switched on'}.`)}>{u.active ? 'Switch off' : 'Switch on'}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <NewUser zones={zones} titles={users.data.titles} onDone={(m) => { setMsg(m); qc.invalidateQueries({ queryKey: ['org-users'] }) }} onError={err} />
            </>
          )}
        </Card>
      </div>
    </div>
  )
}

function NewUser({ zones, titles, onDone, onError }: { zones: Zone[]; titles: Record<Role, string[]>; onDone: (m: string) => void; onError: (e: unknown) => void }) {
  const [f, setF] = useState({ username: '', name: '', role: 'field' as Role, title: titles.field[0], zone_id: zones[0]?.id ?? '', password: '' })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v, ...(k === 'role' ? { title: titles[v as Role][0] } : {}) }))
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      await api('/org/users', json('POST', { ...f, zone_id: f.role === 'head' ? null : f.zone_id }))
      onDone(`Added ${f.name} (${f.username}). Give them the password yourself; it isn't shown again.`)
      setF((x) => ({ ...x, username: '', name: '', password: '' }))
    } catch (x) { onError(x) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="rule-t mt-4 grid grid-cols-[1fr_1fr_auto_auto] gap-2 pt-4" aria-label="Add a user">
      <input required placeholder="Full name" value={f.name} onChange={(e) => set('name', e.target.value)} className={field} style={ring} />
      <input required placeholder="user.name" value={f.username} onChange={(e) => set('username', e.target.value)} className={field} style={ring} />
      <select value={f.role} onChange={(e) => set('role', e.target.value)} className={field} style={ring} aria-label="Role">
        <option value="field">Field</option><option value="zonal">Zonal office</option><option value="head">Head office</option>
      </select>
      <select value={f.title} onChange={(e) => set('title', e.target.value)} className={field} style={ring} aria-label="Title">
        {titles[f.role].map((t) => <option key={t}>{t}</option>)}
      </select>
      {f.role !== 'head' ? (
        <select value={f.zone_id} onChange={(e) => set('zone_id', e.target.value)} className={field} style={ring} aria-label="Zone">
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>) : <span className="t-small ink3 self-center">whole corporation</span>}
      <input required type="password" minLength={10} placeholder="Password (10+ characters)" autoComplete="new-password" value={f.password}
        onChange={(e) => set('password', e.target.value)} className={field} style={ring} />
      <span />
      <button type="submit" disabled={busy} className="btn btn-sodium h-9">{busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Add user</button>
    </form>
  )
}
