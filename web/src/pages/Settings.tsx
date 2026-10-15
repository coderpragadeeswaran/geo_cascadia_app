/** D69 Settings (Head office only; the API refuses everyone else): which zone each analysed area belongs to, and the
 *  corporation's users (add, move to a zone, department for Field staff, switch off). D72: the department of each Field
 *  user (Revenue / Electrical / Town Planning: work orders go only to staff of their own department); no file paths on
 *  screen; a proper add-user form with labelled fields. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useMe, type Role } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { Card } from '@/components/Detail'
import { deptColor } from '@/api/workorders'
import { shortArea } from '@/lib/labels'
import { cn } from '@/lib/utils'

interface Zone { id: string; name: string; corporation_id: string }
interface OrgData { corporation: { id: string; name: string } | null; zones: Zone[]; areas: { slug: string; name: string; zone_id: string | null; listed: boolean }[] }
interface UserRow { id: number; username: string; name: string; title: string | null; role: Role; role_label: string; zone_id: string | null; zone_name: string | null
  active: boolean; department: string | null; department_name: string | null }
interface UsersData { users: UserRow[]; titles: Record<Role, string[]>; field_titles: Record<string, string[]>; departments: { id: string; name: string }[] }

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const FIELD = 'h-10 w-full min-w-0 rounded-[var(--ns-r-control)] bg-transparent px-3 text-[15.5px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const RING = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }
const TH = 't-micro py-2.5 pr-4 font-normal'
/** short department names where a column is narrow (the full names: Revenue, Engineering – Electrical, Town Planning) */
const SHORT: Record<string, string> = { revenue: 'Revenue', electrical: 'Electrical', town_planning: 'Town Planning' }

export default function Settings() {
  const me = useMe().data?.user
  const org = useQuery({ queryKey: ['org'], queryFn: () => api<OrgData>('/org') })
  const users = useQuery({ queryKey: ['org-users'], queryFn: () => api<UsersData>('/org/users') })
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const err = (e: unknown) => setMsg({ ok: false, text: e instanceof ApiError ? e.message.replace(/^Not allowed:\s*/, '') : 'The server didn’t answer. Try again.' })

  const moveArea = async (slug: string, zone_id: string) => {
    setSaving(slug); setMsg(null)
    try {
      const r = await api<{ zone_name: string }>(`/org/areas/${slug}`, json('PUT', { zone_id }))
      setMsg({ ok: true, text: `Saved: ${shortArea(org.data?.areas.find((a) => a.slug === slug)?.name ?? 'the area')} is now in ${r.zone_name} zone.` })
      await qc.invalidateQueries({ queryKey: ['org'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      qc.invalidateQueries({ queryKey: ['frame'] })
    } catch (e) { err(e) } finally { setSaving(null) }
  }
  const patchUser = async (id: number, body: Record<string, unknown>, done: string) => {
    setMsg(null); setSaving(`u${id}`)
    try { await api(`/org/users/${id}`, json('PATCH', body)); setMsg({ ok: true, text: done }); qc.invalidateQueries({ queryKey: ['org-users'] }) }
    catch (e) { err(e) } finally { setSaving(null) }
  }
  const zones = org.data?.zones ?? []
  const people = (users.data?.users ?? []).filter((u) => !u.username.startsWith('pytest.'))
  return (
    <div className="h-full overflow-y-auto px-10 pb-10 pt-8">
      <div className="mx-auto max-w-[1080px]">
        <div className="t-micro">Settings · Head office</div>
        <h1 className="t-display mt-2">{org.data?.corporation?.name ?? 'Your corporation'}</h1>
        <p className="t-small ink2 mt-1.5 mb-6">Signed in as {me?.name}{me?.title ? ` (${me.title})` : ''}. Only Head office can change these settings.</p>
        {msg && <p role="status" className="t-small mb-5 rounded-[var(--ns-r-control)] px-3.5 py-2.5"
          style={{ background: msg.ok ? 'var(--ns-sodium-soft)' : 'color-mix(in srgb, var(--ns-no-record) 16%, transparent)' }}>{msg.text}</p>}

        <Card id="zones" title="Areas and zones" className="mb-8"
          lead="A zonal office sees only the areas of its zone. An area that isn’t placed yet sits in “Unassigned”, which only Head office sees. A change is saved at once.">
          {org.isPending ? <p className="t-small ink3">Loading…</p> : org.isError ? <p className="t-small ink2">Couldn’t load the areas. Try again in a moment.</p> : (
            <table className="w-full table-fixed text-left">
              <colgroup><col /><col className="w-[240px]" /></colgroup>
              <thead><tr><th className={TH}>Area</th><th className={TH}>Zone</th></tr></thead>
              <tbody>
                {org.data.areas.map((a) => (
                  <tr key={a.slug} className="rule-t">
                    <td className="py-3 pr-4 align-middle"><span className="text-[16.5px]">{shortArea(a.name)}</span>
                      {!a.listed && <span className="t-small ink3 block">Placed by its city; not set by hand yet</span>}</td>
                    <td className="py-2.5 align-middle">
                      <span className="flex items-center gap-2">
                        <select aria-label={`Zone of ${shortArea(a.name)}`} value={a.zone_id ?? ''} disabled={saving === a.slug}
                          onChange={(e) => moveArea(a.slug, e.target.value)} className={cn(FIELD, 'w-[200px]')} style={RING}>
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

        <Card id="users" title="Users" className="mb-8"
          lead="Head office sees the whole corporation; a zonal office its zone; field staff only the work assigned to them. Field staff belong to one department, and work orders go only to staff of the same department. Passwords are stored only as hashes; any change signs the person out.">
          {users.isPending ? <p className="t-small ink3">Loading…</p> : users.isError ? <p className="t-small ink2">Couldn’t load the users. Try again in a moment.</p> : (
            <table className="w-full table-fixed text-left">
              <colgroup><col /><col className="w-[180px]" /><col className="w-[128px]" /><col className="w-[150px]" /><col className="w-[176px]" /><col className="w-[118px]" /></colgroup>
              <thead><tr><th className={TH}>Name</th><th className={TH}>User name</th><th className={TH}>Role</th><th className={TH}>Zone</th><th className={TH}>Department</th><th className={TH} /></tr></thead>
              <tbody>
                {people.map((u) => (
                  <tr key={u.id} className="rule-t" style={{ opacity: u.active ? 1 : 0.55 }}>
                    <td className="py-3 pr-4 align-middle"><span className="block truncate text-[16px]">{u.name}</span><span className="t-small ink3 block truncate">{u.title}{u.active ? '' : ' · switched off'}</span></td>
                    <td className="t-data truncate py-3 pr-4 align-middle text-[13.5px]">{u.username}</td>
                    <td className="py-3 pr-4 align-middle text-[15px]">{u.role_label}</td>
                    <td className="py-2.5 pr-4 align-middle">
                      {u.role === 'head' ? <span className="t-small ink3">Whole corporation</span> : (
                        <select aria-label={`Zone of ${u.name}`} value={u.zone_id ?? ''} className={FIELD} style={RING} disabled={saving === `u${u.id}`}
                          onChange={(e) => patchUser(u.id, { zone_id: e.target.value }, `${u.name} moved to ${zones.find((z) => z.id === e.target.value)?.name} zone.`)}>
                          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                        </select>)}
                    </td>
                    <td className="py-2.5 pr-4 align-middle">
                      {u.role !== 'field' ? <span className="t-small ink3">—</span> : (
                        <span className="flex items-center gap-2">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: deptColor(u.department ?? '') }} aria-hidden />
                          <select aria-label={`Department of ${u.name}`} value={u.department ?? ''} className={FIELD} style={RING} disabled={saving === `u${u.id}`}
                            onChange={(e) => patchUser(u.id, { department: e.target.value }, `${u.name} now works in ${users.data.departments.find((d) => d.id === e.target.value)?.name}.`)}>
                            {users.data.departments.map((d) => <option key={d.id} value={d.id}>{SHORT[d.id] ?? d.name}</option>)}
                          </select>
                        </span>)}
                    </td>
                    <td className="py-2.5 text-right align-middle">
                      {u.id !== me?.id && <button className="btn btn-line h-9" onClick={() => patchUser(u.id, { active: !u.active }, `${u.name} ${u.active ? 'switched off' : 'switched on'}.`)}>{u.active ? 'Switch off' : 'Switch on'}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {users.data && (
          <Card id="add-user" title="Add a user" lead="Give the new person their password yourself; it isn’t shown again. The engineering and building-inspection titles are placeholders to confirm with the corporation.">
            <NewUser zones={zones} data={users.data} onDone={(m) => { setMsg({ ok: true, text: m }); qc.invalidateQueries({ queryKey: ['org-users'] }) }} onError={err} />
          </Card>
        )}
      </div>
    </div>
  )
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={cn('flex min-w-0 flex-col gap-1.5', className)}><span className="t-micro">{label}</span>{children}</label>
}

function NewUser({ zones, data, onDone, onError }: { zones: Zone[]; data: UsersData; onDone: (m: string) => void; onError: (e: unknown) => void }) {
  const firstZone = zones.find((z) => z.name !== 'Unassigned')?.id ?? zones[0]?.id ?? ''
  const titlesFor = (role: Role, dept: string) => role === 'field' ? data.field_titles[dept] ?? [] : data.titles[role]
  const [f, setF] = useState({ username: '', name: '', role: 'field' as Role, department: 'revenue', title: data.field_titles.revenue?.[0] ?? '', zone_id: firstZone, password: '' })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF((x) => {
    const n = { ...x, [k]: v }
    if (k === 'role' || k === 'department') n.title = titlesFor(n.role, n.department)[0] ?? ''
    return n
  })
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      await api('/org/users', json('POST', { ...f, zone_id: f.role === 'head' ? null : f.zone_id, department: f.role === 'field' ? f.department : null }))
      onDone(`Added ${f.name} (${f.username}). Give them the password yourself; it isn’t shown again.`)
      setF((x) => ({ ...x, username: '', name: '', password: '' }))
    } catch (x) { onError(x) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} aria-label="Add a user" className="grid grid-cols-3 gap-x-5 gap-y-4">
      <Field label="Full name"><input required placeholder="e.g. North Bill Collector 2" value={f.name} onChange={(e) => set('name', e.target.value)} className={FIELD} style={RING} /></Field>
      <Field label="User name"><input required placeholder="e.g. north.field2" value={f.username} onChange={(e) => set('username', e.target.value)} className={FIELD} style={RING} autoComplete="off" /></Field>
      <Field label="Password (10 or more characters)"><input required type="password" minLength={10} autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} className={FIELD} style={RING} /></Field>
      <Field label="Role">
        <select value={f.role} onChange={(e) => set('role', e.target.value)} className={FIELD} style={RING}>
          <option value="field">Field</option><option value="zonal">Zonal office</option><option value="head">Head office</option>
        </select>
      </Field>
      <Field label="Zone">
        {f.role !== 'head' ? (
          <select value={f.zone_id} onChange={(e) => set('zone_id', e.target.value)} className={FIELD} style={RING}>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>) : <span className="t-small ink3 flex h-10 items-center">Whole corporation</span>}
      </Field>
      <Field label="Department">
        {f.role === 'field' ? (
          <select value={f.department} onChange={(e) => set('department', e.target.value)} className={FIELD} style={RING}>
            {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>) : <span className="t-small ink3 flex h-10 items-center">Field staff only</span>}
      </Field>
      <Field label="Title">
        <select value={f.title} onChange={(e) => set('title', e.target.value)} className={FIELD} style={RING}>
          {titlesFor(f.role, f.department).map((t) => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <div className="col-span-2 flex items-end justify-end">
        <button type="submit" disabled={busy} className="btn btn-sodium h-10 px-5">{busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Add user</button>
      </div>
    </form>
  )
}
