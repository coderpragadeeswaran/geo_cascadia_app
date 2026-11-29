/** D69 Settings: which zone each analysed area belongs to, and the corporation's users (add, move to a zone, department
 *  for Field staff, switch off). D72: departments; no file paths on screen; a proper add-user form.
 *  geo-admin: an area's zone shows how it was decided ("automatic from ward boundaries" with its share of street length,
 *  or "set by Head office"); each Field user covers wards of their zone (work orders of those wards go to them
 *  automatically, by department); a zonal office opens Settings for ITS OWN Field staff only (department and wards);
 *  every new or reset password follows the strong-password rule.
 *  D74: Head office adds and renames zones and assigns areas to them; areas still in "Unassigned" are counted on a badge;
 *  "Reset password" sets a temporary password the person must replace at the next sign-in; plain words only. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, KeyRound, Loader2, MapPinned, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react'
import { useState } from 'react'
import { useMe, type Role } from '@/api/auth'
import { api, ApiError } from '@/api/client'
import { useOrgWards, type WardRef } from '@/api/geo'
import { Card } from '@/components/Detail'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { deptColor } from '@/api/workorders'
import { saveDueDays, saveEscalation, useDueDays } from '@/api/deadlines'
import { saveVisitProof, useVisitProof } from '@/api/workorders'
import { saveOwnerRule, useOwnerRule, type OwnerRule } from '@/api/owner'
import { usePrefs, useSavePrefs } from '@/api/briefing'
import { GisConnect } from '@/components/GisPanel'
import { useToday } from '@/components/Briefing'
import { shortArea } from '@/lib/labels'
import { PASSWORD_RULE, passwordProblem } from '@/lib/password'
import { cn } from '@/lib/utils'
import { PasswordInput } from '@/components/ui/password-input'

interface Zone { id: string; name: string; corporation_id: string; staff?: number; orders?: number }
interface OrgData { corporation: { id: string; name: string } | null; zones: Zone[]
  areas: { slug: string; name: string; zone_id: string | null; listed: boolean; rule: string | null; share: number | null }[] }
interface UserRow { id: number; username: string; name: string; title: string | null; role: Role; role_label: string; zone_id: string | null; zone_name: string | null
  active: boolean; department: string | null; department_name: string | null; wards: { id: string; number: number }[]
  /** D74: "Try the demo" signs in as this account: a reset never asks it to change its password */
  demo_account?: boolean }
interface UsersData { users: UserRow[]; titles: Record<Role, string[]>; field_titles: Record<string, string[]>; departments: { id: string; name: string }[]
  scope: Role; zone_name: string | null }

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const FIELD = 'h-10 w-full min-w-0 rounded-[var(--ns-r-control)] bg-transparent px-3 text-[15.5px] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--ns-sodium)]'
const RING = { boxShadow: 'inset 0 0 0 1px var(--ns-line-strong)' }
const TH = 't-micro py-2.5 pr-4 font-normal'
/** short department names where a column is narrow (the full names: Revenue, Engineering – Electrical, Town Planning) */
const SHORT: Record<string, string> = { revenue: 'Revenue', electrical: 'Electrical', town_planning: 'Town Planning' }
const wardList = (ws: { number: number }[]) => (ws.length ? ws.map((w) => w.number).join(', ') : 'none')

export default function Settings() {
  const me = useMe().data?.user
  const zonal = me?.role === 'zonal'
  const org = useQuery({ queryKey: ['org'], queryFn: () => api<OrgData>('/org'), enabled: !zonal })
  const users = useQuery({ queryKey: ['org-users'], queryFn: () => api<UsersData>('/org/users') })
  const wards = useOrgWards()
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const err = (e: unknown) => setMsg({ ok: false, text: e instanceof ApiError ? e.message.replace(/^Not allowed:\s*/, '') : 'The server didn’t answer. Try again.' })

  const moveArea = async (slug: string, zone_id: string) => {
    setSaving(slug); setMsg(null)
    try {
      const r = await api<{ zone_name: string }>(`/org/areas/${slug}`, json('PUT', { zone_id }))
      setMsg({ ok: true, text: `Saved: ${shortArea(org.data?.areas.find((a) => a.slug === slug)?.name ?? 'the area')} is now in ${r.zone_name} zone (set by Head office).` })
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
  const setWards = async (u: UserRow, ids: string[]) => {
    setMsg(null); setSaving(`w${u.id}`)
    try {
      await api(`/org/users/${u.id}/wards`, json('PUT', { wards: ids }))
      const nums = (wards.data?.wards ?? []).filter((w) => ids.includes(w.id)).map((w) => w.number)
      setMsg({ ok: true, text: `${u.name} now covers ${nums.length ? `Ward${nums.length > 1 ? 's' : ''} ${nums.join(', ')}` : 'no ward'}. Work orders of ${nums.length > 1 ? 'these wards' : 'this ward'} for ${SHORT[u.department ?? ''] ?? 'their department'} go to them automatically.` })
      qc.invalidateQueries({ queryKey: ['org-users'] })
    } catch (e) { err(e) } finally { setSaving(null) }
  }
  const zones = org.data?.zones ?? []
  const unassigned = (org.data?.areas ?? []).filter((a) => zones.find((z) => z.id === a.zone_id)?.name === 'Unassigned').length
  const zoneMsg = async (f: () => Promise<{ name: string }>, done: (n: string) => string) => {
    setMsg(null)
    try {
      const r = await f()
      setMsg({ ok: true, text: done(r.name) })
      await qc.invalidateQueries({ queryKey: ['org'] })
      qc.invalidateQueries({ queryKey: ['wo-meta'] }); qc.invalidateQueries({ queryKey: ['me'] })
      return true
    } catch (e) { err(e); return false }
  }
  const resetPassword = async (u: UserRow, password: string) => {
    setMsg(null); setSaving(`p${u.id}`)
    try {
      const r = await api<{ must_change_password: boolean | null }>(`/org/users/${u.id}`, json('PATCH', { password }))
      setMsg({ ok: true, text: r.must_change_password
        ? `New password set for ${u.name}. Give it to them yourself; they choose their own password the next time they sign in.`
        : `New password set for ${u.name}. Give it to them yourself; it isn’t shown again.` })
      qc.invalidateQueries({ queryKey: ['org-users'] })
      return true
    } catch (e) { err(e); return false } finally { setSaving(null) }
  }
  const people = (users.data?.users ?? []).filter((u) => !u.username.startsWith('pytest.'))
  const allWards = wards.data?.wards ?? []
  const shapes = !!wards.data?.has_shapes
  return (
    <div className="h-full overflow-y-auto px-10 pb-10 pt-8">
      <div className="mx-auto max-w-[1120px]">
        <div className="t-micro">Settings · {zonal ? 'Zonal office' : 'Head office'}</div>
        <h1 className="t-display mt-2">{zonal ? `${me?.zone_name} zone · field staff` : org.data?.corporation?.name ?? 'Your corporation'}</h1>
        <p className="t-small ink2 mt-1.5 mb-6">Signed in as {me?.name}{me?.title ? ` (${me.title})` : ''}. {zonal
          ? `You set the department and wards of ${me?.zone_name} zone’s field staff. Head office manages areas, zones and accounts.`
          : 'Only Head office can change these settings.'}</p>
        {msg && <p role="status" className="t-small mb-5 rounded-[var(--ns-r-control)] px-3.5 py-2.5"
          style={{ background: msg.ok ? 'var(--ns-sodium-soft)' : 'color-mix(in srgb, var(--ns-no-record) 16%, transparent)' }}>{msg.text}</p>}

        {!zonal && (
          <Card id="zone-list" title="Zones" className="mb-8"
            lead="Add a zone, or rename one. Then choose each area’s zone below. “Unassigned” holds areas that have no zone yet; only Head office sees them.">
            {org.isPending ? <p className="t-small ink3">Loading…</p> : org.isError ? <p className="t-small ink2">Couldn’t load the zones. Try again in a moment.</p> : (
              <Zones zones={zones} areas={org.data.areas} corporation={org.data.corporation?.name ?? 'your corporation'}
                onRename={(id, name) => zoneMsg(() => api(`/org/zones/${id}`, json('PATCH', { name })), (n) => `Renamed: ${n} zone.`)}
                onAdd={(name) => zoneMsg(() => api('/org/zones', json('POST', { name })), (n) => `Added ${n} zone. Choose its areas below.`)}
                onDelete={(id) => zoneMsg(() => api(`/org/zones/${id}`, { method: 'DELETE' }), (n) => `Deleted ${n} zone.`)} />
            )}
          </Card>
        )}

        {!zonal && (
          <Card id="zones" title={<span className="flex flex-wrap items-center gap-3">Areas and zones
            {unassigned > 0 && <span className="t-micro rounded-[var(--ns-r-hair)] px-2 py-1" data-unassigned
              style={{ color: 'var(--ns-bg0)', background: 'var(--ns-sodium)' }} title="Areas that have no zone yet">Unassigned · {unassigned}</span>}</span>} className="mb-8"
            lead={shapes
              ? 'Each analysed area is placed automatically in the zone that holds most of its street length (the ward boundaries and the Gazette’s ward lists). Head office can still choose another zone; that choice is kept. A zonal office sees only the areas of its zone.'
              : 'This corporation has no ward boundaries yet, so Head office places each area in a zone by hand. An area that isn’t placed yet sits in “Unassigned”, which only Head office sees.'}>
            {org.isPending ? <p className="t-small ink3">Loading…</p> : org.isError ? <p className="t-small ink2">Couldn’t load the areas. Try again in a moment.</p> : (
              <table className="w-full table-fixed text-left">
                <colgroup><col /><col className="w-[300px]" /><col className="w-[230px]" /></colgroup>
                <thead><tr><th className={TH}>Area</th><th className={TH}>How the zone was decided</th><th className={TH}>Zone</th></tr></thead>
                <tbody>
                  {org.data.areas.map((a) => (
                    <tr key={a.slug} className="rule-t">
                      <td className="py-3 pr-4 align-middle"><span className="text-[16.5px]">{shortArea(a.name)}</span>
                        {zones.find((z) => z.id === a.zone_id)?.name === 'Unassigned' && <span className="t-micro ml-2" style={{ color: 'var(--ns-sodium)' }}>no zone yet</span>}</td>
                      <td className="t-small ink2 py-3 pr-4 align-middle">{a.rule === 'automatic from ward boundaries'
                        ? <><b className="font-[560] text-ink">Automatic</b> from the ward boundaries{a.share != null ? ` · ${Math.round(Math.min(1, a.share) * 100)}% of its streets` : ''}</>
                        : a.rule === 'set by Head office' ? 'Set by Head office'
                          : a.rule === 'outside every ward' ? 'Outside every ward: set by hand'
                            : a.listed ? 'Set by hand' : 'Placed by its city; not set yet'}</td>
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
        )}

        {!zonal && <DueDaysCard />}
        {!zonal && <EscalationCard />}
        {!zonal && <VisitProofCard />}
        {!zonal && <OwnerRuleCard />}

        <Card id="users" title={zonal ? `Field staff of ${me?.zone_name} zone` : 'Users'} className="mb-8"
          lead={(zonal ? '' : 'Head office sees the whole corporation; a zonal office its zone; field staff only the work assigned to them. ')
            + 'Each Field user works in one department and covers wards of their zone: a new work order goes automatically to the one person of its department who covers the finding’s ward; with nobody (or more than one) it waits in the zonal office’s “Needs a person” list.'
            + (zonal ? '' : ' Passwords are never stored in readable form; any change signs the person out. A password you reset is temporary: the person chooses their own at the next sign-in.')}>
          {users.isPending ? <p className="t-small ink3">Loading…</p> : users.isError ? <p className="t-small ink2">Couldn’t load the users. Try again in a moment.</p> : (
            <table className="w-full table-fixed text-left">
              <colgroup>{zonal ? <><col /><col className="w-[180px]" /><col className="w-[190px]" /><col className="w-[300px]" /></>
                : <><col /><col className="w-[150px]" /><col className="w-[104px]" /><col className="w-[128px]" /><col className="w-[148px]" /><col className="w-[160px]" /><col className="w-[156px]" /></>}</colgroup>
              <thead><tr><th className={TH}>Name</th><th className={TH}>User name</th>{!zonal && <><th className={TH}>Role</th><th className={TH}>Zone</th></>}
                <th className={TH}>Department</th><th className={TH}>Wards covered</th>{!zonal && <th className={TH} />}</tr></thead>
              <tbody>
                {people.map((u) => (
                  <tr key={u.id} className="rule-t" style={{ opacity: u.active ? 1 : 0.55 }}>
                    <td className="py-3 pr-4 align-middle [overflow-wrap:anywhere]"><span className="block text-[16px] leading-snug">{u.name}</span><span className="t-small ink3 block">{u.title}{u.active ? '' : ' · switched off'}</span></td>
                    {/* D80: names wrap instead of being cut; a user name breaks only after a dot (north.<wbr>electrical1) */}
                    <td className="t-data py-3 pr-4 align-middle text-[13.5px]">{u.username.split('.').map((part, i, a) => <span key={i}>{part}{i < a.length - 1 ? <>.<wbr /></> : null}</span>)}</td>
                    {!zonal && <>
                      <td className="py-3 pr-4 align-middle text-[15px]">{u.role_label}</td>
                      <td className="py-2.5 pr-4 align-middle">
                        {u.role === 'head' ? <span className="t-small ink3">Whole corporation</span> : (
                          <select aria-label={`Zone of ${u.name}`} value={u.zone_id ?? ''} className={FIELD} style={RING} disabled={saving === `u${u.id}`}
                            onChange={(e) => patchUser(u.id, { zone_id: e.target.value }, `${u.name} moved to ${zones.find((z) => z.id === e.target.value)?.name} zone (wards of the old zone removed).`)}>
                            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                          </select>)}
                      </td>
                    </>}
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
                    <td className="py-2.5 pr-4 align-middle">
                      {u.role !== 'field' ? <span className="t-small ink3">—</span>
                        : <WardPicker user={u} wards={allWards.filter((w) => w.zone_id === u.zone_id)} busy={saving === `w${u.id}`} onSave={(ids) => setWards(u, ids)} />}
                    </td>
                    {!zonal && <td className="py-2 text-right align-middle">
                      {u.id !== me?.id && <span className="flex flex-col items-end gap-1">
                        <button className="btn btn-line h-8 w-full justify-center" onClick={() => patchUser(u.id, { active: !u.active }, `${u.name} ${u.active ? 'switched off' : 'switched on'}.`)}>{u.active ? 'Switch off' : 'Switch on'}</button>
                        <ResetPassword user={u} busy={saving === `p${u.id}`} onSave={(pw) => resetPassword(u, pw)} />
                      </span>}
                    </td>}
                  </tr>
                ))}
                {!people.length && <tr><td colSpan={7} className="t-small ink3 py-4">No field staff in this zone yet. Head office adds users.</td></tr>}
              </tbody>
            </table>
          )}
        </Card>

        {/* D93: zonal offices too (GIS keys are Head office + zonal; the API's refusal points here) */}
        <Card id="gis" title="Connect GIS software" className="mb-8">
          <GisConnect />
        </Card>

        <MyPrefsCard />

        {users.data && !zonal && (
          <Card id="add-user" title="Add a user" lead="Give the new person their password yourself; it isn’t shown again. The engineering and building-inspection titles are placeholders to confirm with the corporation.">
            <NewUser zones={zones} wards={allWards} data={users.data} onDone={() => qc.invalidateQueries({ queryKey: ['org-users'] })} />
          </Card>
        )}
      </div>
    </div>
  )
}

/** geo-admin: the wards a Field user covers: a summary button that opens the zone's wards as toggles */
function WardPicker({ user, wards, busy, onSave }: { user: UserRow; wards: WardRef[]; busy: boolean; onSave: (ids: string[]) => void }) {
  const [sel, setSel] = useState<string[]>(user.wards.map((w) => w.id))
  const [open, setOpen] = useState(false)
  const label = user.wards.length ? `Ward${user.wards.length > 1 ? 's' : ''} ${wardList(user.wards)}` : 'No ward yet'
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setSel(user.wards.map((w) => w.id)) }}>
      <PopoverTrigger asChild>
        <button className="btn btn-line h-9 max-w-full justify-start" aria-label={`Wards covered by ${user.name}: ${label}. Change`} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <MapPinned className="size-4" />}<span className="truncate">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[330px]" aria-label={`Wards of ${user.name}`}>
        <div className="t-micro mb-1">{user.name} · {user.zone_name} zone</div>
        <p className="t-small ink3 mb-2.5">Wards of {user.zone_name} zone (the Gazette’s list). Tap to add or remove.</p>
        {!wards.length ? <p className="t-small ink2">This zone has no ward list.</p> : (
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Wards">
            {wards.map((w) => {
              const on = sel.includes(w.id)
              return (
                <button key={w.id} type="button" aria-pressed={on} onClick={() => setSel((s) => (on ? s.filter((x) => x !== w.id) : [...s, w.id]))}
                  className={cn('t-data h-9 rounded-[var(--ns-r-control)] text-[14px]', on ? 'text-ink' : 'ink2 hover:bg-line')}
                  style={on ? { background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' } : { boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}>
                  {w.number}
                </button>
              )
            })}
          </div>)}
        <div className="mt-3 flex items-center gap-2">
          <span className="t-small ink3 flex-1">{sel.length} selected</span>
          <button className="btn btn-line h-9" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn btn-sodium h-9" onClick={() => { onSave(sel); setOpen(false) }}><Check className="size-4" /> Save</button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** a zone name compared ignoring case and the word "zone" (the same rule as the API) */
const zoneKey = (s: string) => s.toLowerCase().replace(/\bzone\b/g, ' ').split(/\s+/).filter(Boolean).join(' ')
const cleanZone = (s: string) => { const n = s.split(/\s+/).filter(Boolean).join(' '); return / zone$/i.test(n) ? n.slice(0, -5).trim() : n }

/** D74: the corporation's zones: rename in place, add a new one (after a confirm step), delete an empty one; how many
 *  areas each holds */
function Zones({ zones, areas, corporation, onRename, onAdd, onDelete }: { zones: Zone[]; areas: OrgData['areas']; corporation: string
  onRename: (id: string, name: string) => Promise<boolean>; onAdd: (name: string) => Promise<boolean>; onDelete: (id: string) => Promise<boolean> }) {
  const [edit, setEdit] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [add, setAdd] = useState('')
  const [ask, setAsk] = useState<string | null>(null)
  const [bad, setBad] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ordered = [...zones.filter((z) => z.name !== 'Unassigned'), ...zones.filter((z) => z.name === 'Unassigned')]
  const save = async (f: () => Promise<boolean>, after: () => void) => { setBusy(true); try { if (await f()) after() } finally { setBusy(false) } }
  const check = () => {
    const n = cleanZone(add)
    if (!zoneKey(n)) return 'Type a name for the zone.'
    if ((n.match(/\p{L}/gu) ?? []).length < 3) return 'A zone name needs at least 3 letters.'
    if (n.toLowerCase() === 'unassigned') return '“Unassigned” is kept for areas with no zone yet. Choose another name.'
    const same = zones.find((z) => zoneKey(z.name) === zoneKey(n))
    return same ? `There is already a zone called ${same.name}.` : null
  }
  return (
    <div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Zones">
        {ordered.map((z) => {
          const n = areas.filter((a) => a.zone_id === z.id).length
          const fixed = z.name === 'Unassigned'
          const empty = !n && !z.staff && !z.orders
          return (
            <li key={z.id} className="flex min-h-[52px] items-center gap-2 rounded-[var(--ns-r-control)] px-3 py-2" style={RING}
              title={!fixed && !empty && edit !== z.id ? 'Move its areas, staff and orders first' : undefined}>
              {edit === z.id ? (
                <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); save(() => onRename(z.id, name), () => setEdit(null)) }}>
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={`New name for ${z.name} zone`} className={cn(FIELD, 'h-9')} style={RING} />
                  <button type="submit" className="btn btn-sodium h-9" disabled={busy || !name.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Save</button>
                  <button type="button" className="btn btn-icon h-9" aria-label="Cancel" onClick={() => setEdit(null)}><X /></button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-[560]">{fixed ? 'Unassigned' : `${z.name} zone`}</span>
                    <span className="t-small ink3">{n === 1 ? '1 area' : `${n} areas`}</span>
                  </span>
                  {fixed ? <span className="t-small ink3">kept</span>
                    : <button className="btn btn-icon h-9" aria-label={`Rename ${z.name} zone`} onClick={() => { setEdit(z.id); setName(z.name) }}><Pencil /></button>}
                  {!fixed && empty && <DeleteZone zone={z} busy={busy} onDelete={() => save(() => onDelete(z.id), () => undefined)} />}
                </>
              )}
            </li>
          )
        })}
      </ul>
      <form className="mt-4 flex max-w-[520px] items-end gap-2" aria-label="Add a zone"
        onSubmit={(e) => { e.preventDefault(); const why = check(); setBad(why); setAsk(why ? null : cleanZone(add)) }}>
        <Field label="Add a zone" className="flex-1"><input value={add} onChange={(e) => { setAdd(e.target.value); setBad(null); setAsk(null) }} maxLength={40}
          placeholder="e.g. North-East" className={FIELD} aria-invalid={!!bad} style={bad ? { boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' } : RING} /></Field>
        <button type="submit" className="btn btn-sodium h-10 px-4" disabled={busy || !!ask}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add zone</button>
      </form>
      {bad && <p role="alert" className="t-small mt-1.5" style={{ color: 'var(--ns-no-record)' }}>{bad}</p>}
      {ask && (
        <div role="alertdialog" aria-label="Confirm the new zone" className="mt-3 max-w-[520px] rounded-[var(--ns-r-control)] px-3.5 py-3" style={RING}>
          <p className="t-small ink2">Add ‘{ask}’ as a new zone of {corporation}? Zones are official divisions; areas and staff can then be moved into it.</p>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn btn-line h-9" onClick={() => setAsk(null)}>Cancel</button>
            <button type="button" autoFocus className="btn btn-sodium h-9" disabled={busy}
              onClick={() => save(() => onAdd(ask), () => { setAdd(''); setAsk(null) })}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** a zone with no areas, staff or work orders: delete it after a confirm step */
function DeleteZone({ zone, busy, onDelete }: { zone: Zone; busy: boolean; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="btn btn-icon h-9" aria-label={`Delete ${zone.name} zone`} disabled={busy}><Trash2 /></button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px]" aria-label={`Delete ${zone.name} zone`}>
        <div className="t-micro mb-1">Delete zone · {zone.name}</div>
        <p className="t-small ink2">Delete {zone.name} zone? It has no areas, staff or work orders. This can’t be undone.</p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="btn btn-line h-9" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="btn btn-sodium h-9" onClick={() => { setOpen(false); onDelete() }}><Trash2 className="size-4" /> Delete</button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** D74: Head office sets a temporary password; the person chooses their own at the next sign-in */
function ResetPassword({ user, busy, onSave }: { user: UserRow; busy: boolean; onSave: (pw: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [touched, setTouched] = useState(false)
  const bad = passwordProblem(pw, user.username)
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) { setPw(''); setTouched(false) } }}>
      <PopoverTrigger asChild>
        <button className="btn h-8 w-full justify-center whitespace-nowrap" aria-label={`Reset the password of ${user.name}`} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Reset password</button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px]" aria-label={`Reset the password of ${user.name}`}>
        <form onSubmit={async (e) => { e.preventDefault(); setTouched(true); if (!bad && await onSave(pw)) setOpen(false) }}>
          <div className="t-micro mb-1">Reset password · {user.name}</div>
          <p className="t-small ink2 mb-2.5">{user.demo_account
            ? `${user.name} is the read-only “Try as…” account, so it is never asked to change its password. Give the new one to whoever uses it.`
            : `A temporary password: ${user.name} chooses their own the next time they sign in. Give it to them yourself.`}</p>
          <PasswordInput autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} onBlur={() => setTouched(true)}
            aria-label="New temporary password" aria-invalid={touched && !!bad} className={FIELD}
            style={touched && bad ? { boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' } : RING} />
          <p className="t-small mt-1.5" style={{ color: touched && bad ? 'var(--ns-no-record)' : 'var(--ns-ink3)' }}>{touched && bad ? bad : PASSWORD_RULE}</p>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn btn-line h-9" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-sodium h-9" disabled={!pw}><Check className="size-4" /> Set password</button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={cn('flex min-w-0 flex-col gap-1.5', className)}><span className="t-micro">{label}</span>{children}</label>
}

/** D93: what is shown is exactly what is sent. Role, Zone, Department and Title start EMPTY ("Choose …"), Add user stays
 *  off until every required field is filled (a short note says what is missing), and the result is shown right next to
 *  the button: "User added: <full name> (<user name>)" and a cleared form, or the server's own sentence. */
function NewUser({ zones, wards, data, onDone }: { zones: Zone[]; wards: WardRef[]; data: UsersData; onDone: () => void }) {
  const titlesFor = (role: Role | '', dept: string) => !role ? [] : role === 'field' ? (dept ? data.field_titles[dept] ?? [] : []) : data.titles[role] ?? []
  const EMPTY = { username: '', name: '', role: '' as Role | '', department: '', title: '', zone_id: '', password: '' }
  const [f, setF] = useState(EMPTY)
  const [ws, setWs] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const set = (k: keyof typeof f, v: string) => { setNote(null); setF((x) => {
    const n = { ...x, [k]: v }
    if ((k === 'role' || k === 'department') && !titlesFor(n.role, n.department).includes(n.title)) n.title = ''
    if (k === 'role' && n.role !== 'field') n.department = ''
    if (k === 'role' && n.role === 'head') n.zone_id = ''
    if (k === 'zone_id' || k === 'role') setWs([])
    return n
  }) }
  const pwBad = passwordProblem(f.password, f.username)
  const zoneWards = wards.filter((w) => w.zone_id === f.zone_id)
  const pickZones = zones.filter((z) => z.name !== 'Unassigned')
  const titles = titlesFor(f.role, f.department)
  const missing = [
    !f.name.trim() && 'full name', !f.username.trim() && 'user name', !f.password && 'password', !f.role && 'role',
    f.role && f.role !== 'head' && !f.zone_id && 'zone', f.role === 'field' && !f.department && 'department',
    titles.length > 0 && !f.title && 'title',
  ].filter(Boolean) as string[]
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true)
    if (missing.length || pwBad) return
    setBusy(true); setNote(null)
    try {
      const r = await api<{ username: string }>('/org/users', json('POST', { ...f, title: f.title || null, zone_id: f.role === 'head' ? null : f.zone_id,
        department: f.role === 'field' ? f.department : null, wards: f.role === 'field' ? ws : null }))
      setNote({ ok: true, text: `User added: ${f.name.trim()} (${r.username}). Give them the password yourself; it isn’t shown again.` })
      setF(EMPTY); setWs([]); setTouched(false)
      onDone()
    } catch (x) {
      setNote({ ok: false, text: x instanceof ApiError ? x.message : 'The server didn’t answer, so nobody was added. Try again.' })
    } finally { setBusy(false) }
  }
  const sel = (on: boolean) => (on ? RING : { ...RING, color: 'var(--ns-ink3)' })
  return (
    <form onSubmit={submit} aria-label="Add a user" className="grid grid-cols-3 gap-x-5 gap-y-4" data-add-user>
      <Field label="Full name"><input required placeholder="e.g. North Bill Collector 2" value={f.name} onChange={(e) => set('name', e.target.value)} className={FIELD} style={RING} data-nu="name" /></Field>
      <Field label="User name"><input required placeholder="e.g. north.field2" value={f.username} onChange={(e) => set('username', e.target.value)} className={FIELD} style={RING} autoComplete="off" data-nu="username" /></Field>
      <Field label="Password">
        <PasswordInput required autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} onBlur={() => setTouched(true)}
          aria-invalid={touched && !!pwBad} aria-describedby="pw-rule" className={FIELD} data-nu="password"
          style={touched && pwBad ? { boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' } : RING} />
      </Field>
      <p id="pw-rule" className="t-small col-span-3 -mt-2" style={{ color: touched && pwBad ? 'var(--ns-no-record)' : 'var(--ns-ink3)' }}>
        {touched && pwBad ? pwBad : `Password: ${PASSWORD_RULE}`}</p>
      <Field label="Role">
        <select value={f.role} onChange={(e) => set('role', e.target.value)} className={FIELD} style={sel(!!f.role)} data-nu="role">
          <option value="" disabled>Choose a role…</option>
          <option value="field">Field</option><option value="zonal">Zonal office</option><option value="head">Head office</option>
        </select>
      </Field>
      <Field label="Zone">
        {f.role === 'head' ? <span className="t-small ink3 flex h-10 items-center">Whole corporation</span> : (
          <select value={f.zone_id} onChange={(e) => set('zone_id', e.target.value)} className={FIELD} style={sel(!!f.zone_id)} data-nu="zone">
            <option value="" disabled>Choose a zone…</option>
            {pickZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>)}
      </Field>
      <Field label="Department">
        {f.role === 'field' ? (
          <select value={f.department} onChange={(e) => set('department', e.target.value)} className={FIELD} style={sel(!!f.department)} data-nu="department">
            <option value="" disabled>Choose a department…</option>
            {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>) : <span className="t-small ink3 flex h-10 items-center">{f.role ? 'Field staff only' : 'Choose a role first'}</span>}
      </Field>
      <Field label="Title">
        <select value={f.title} onChange={(e) => set('title', e.target.value)} disabled={!titles.length} className={FIELD} style={sel(!!f.title)} data-nu="title">
          <option value="" disabled>{!f.role ? 'Choose a role first' : f.role === 'field' && !f.department ? 'Choose a department first' : 'Choose a title…'}</option>
          {titles.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </Field>
      {f.role === 'field' && zoneWards.length > 0 ? (
        <div className="col-span-2 flex min-w-0 flex-col gap-1.5">
          <span className="t-micro">Wards covered ({ws.length})</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Wards covered">
            {zoneWards.map((w) => {
              const on = ws.includes(w.id)
              return <button key={w.id} type="button" aria-pressed={on} onClick={() => setWs((s) => (on ? s.filter((x) => x !== w.id) : [...s, w.id]))}
                className={cn('t-data h-8 min-w-9 rounded-[var(--ns-r-control)] px-1.5 text-[13.5px]', on ? 'text-ink' : 'ink2 hover:bg-line')}
                style={on ? { background: 'var(--ns-sodium-soft)', boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)' } : { boxShadow: 'inset 0 0 0 1px var(--ns-line)' }}>{w.number}</button>
            })}
          </div>
        </div>) : <div className="col-span-2" />}
      <div className="col-span-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        {note ? <p role={note.ok ? 'status' : 'alert'} className="t-small mr-auto rounded-[var(--ns-r-control)] px-3 py-2" data-nu-note={note.ok ? 'ok' : 'error'}
          style={{ background: note.ok ? 'var(--ns-sodium-soft)' : 'color-mix(in srgb, var(--ns-no-record) 16%, transparent)' }}>{note.text}</p>
          : missing.length > 0 && <p className="t-small ink3 mr-auto" data-nu-missing>Still needed: {missing.join(', ')}.</p>}
        <button type="submit" disabled={busy || missing.length > 0} className="btn btn-sodium h-10 px-5" data-nu="add">{busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Add user</button>
      </div>
    </form>
  )
}

/** D82: the default due days per work-order type (this corporation; orders created afterwards). D83: the escalation
 *  steps are their own card below (EscalationCard). */
function DueDaysCard() {
  const q = useDueDays()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const kinds = q.data?.kinds ?? []
  const val = (k: string) => edit[k] ?? kinds.find((x) => x.kind === k)?.days ?? 7
  const dirty = kinds.filter((k) => edit[k.kind] != null && edit[k.kind] !== k.days)
  const bad = dirty.some((k) => !(edit[k.kind] >= 1 && edit[k.kind] <= 90))
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await saveDueDays(Object.fromEntries(dirty.map((k) => [k.kind, edit[k.kind]])))
      qc.setQueryData(['due-days'], r)
      setEdit({})
      setMsg({ ok: true, text: `Saved. New work orders get these due dates; open ones keep theirs.` })
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.' }) } finally { setBusy(false) }
  }
  return (
    <Card id="due-days" title="Due dates" className="mb-8"
      lead="How many days a new work order gets, by type. Open orders keep their own date.">
      {q.isPending ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-[var(--ns-r-control)] bg-line" />)}</div>
        : q.isError ? <p className="t-small ink2">Couldn’t load the due dates. <button className="link" onClick={() => q.refetch()}>Try again</button></p> : (
          <>
            <table className="w-full table-fixed text-left">
              <colgroup><col /><col className="w-[220px]" /><col className="w-[190px]" /></colgroup>
              <thead><tr><th className={TH}>Work-order type</th><th className={TH}>Department</th><th className={TH}>Days to finish</th></tr></thead>
              <tbody>
                {kinds.map((k) => (
                  <tr key={k.kind} className="rule-t">
                    <td className="py-2.5 pr-4 align-middle text-[16px]">{k.label}</td>
                    <td className="t-small ink2 py-2.5 pr-4 align-middle"><span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: deptColor(k.department ?? '') }} />{k.department_name ?? '—'}</span></td>
                    <td className="py-2 align-middle">
                      <label className="inline-flex items-center gap-2">
                        <input type="number" min={1} max={90} value={val(k.kind)} aria-label={`Days for ${k.label}`}
                          onChange={(e) => setEdit((x) => ({ ...x, [k.kind]: Number(e.target.value) }))}
                          className={cn(FIELD, 'w-[76px] text-right t-data')} style={RING} />
                        <span className="t-small ink3">{val(k.kind) === k.default_days ? 'default' : `default ${k.default_days}`}</span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="btn btn-solid" disabled={!dirty.length || bad || busy} onClick={save}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Save due dates</button>
              {dirty.length > 0 && <button className="btn" onClick={() => setEdit({})}>Undo changes</button>}
              {bad && <span className="t-small" style={{ color: 'var(--ns-no-record)' }}>Choose between 1 and 90 days.</span>}
              {msg && <span role="status" className="t-small" style={{ color: msg.ok ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>{msg.text}</span>}
            </div>
          </>
        )}
    </Card>
  )
}

/** D83: when late work moves up (days late per step), Head office, its corporation; the hourly check reads them.
 *  Rules (the same on the server): whole days, the reminder at least 1 day late, each step later than the one before,
 *  Head office within 60 days. */
const STEP_WORDS = ['Reminder to the field officer', 'Escalated to the zonal office', 'Escalated to Head office']
function EscalationCard() {
  const q = useDueDays()
  const qc = useQueryClient()
  const cur = (q.data?.ladder ?? []).map((l) => l.days_late)
  const def = (q.data?.ladder ?? []).map((l) => l.default ?? l.days_late)
  const [edit, setEdit] = useState<(number | null)[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const v = edit ?? cur
  const problem = (() => {
    if (v.length !== 3) return null
    if (v.some((x) => x == null || !Number.isInteger(x))) return 'Use whole days.'
    const [a, b, c] = v as number[]
    if (a < 1) return 'The reminder needs at least 1 day late.'
    if (!(a < b && b < c)) return 'Each step must come later than the one before.'
    if (c > 60) return 'Head office should hear about late work within 60 days.'
    return null
  })()
  const dirty = !!edit && edit.some((x, i) => x !== cur[i])
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const [a, b, c] = v as number[]
      qc.setQueryData(['due-days'], await saveEscalation(a, b, c))
      setEdit(null)
      setMsg({ ok: true, text: `Saved. From the next hourly check: ${a} / ${b} / ${c} days late.` })
      qc.invalidateQueries({ queryKey: ['wo'] }); qc.invalidateQueries({ queryKey: ['scorecard'] })
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.' }) } finally { setBusy(false) }
  }
  return (
    <Card id="escalation" title="When late work moves up" className="mb-8"
      lead="Late work orders move up by themselves, checked every hour. Each step happens once per order.">
      {q.isPending ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-[var(--ns-r-control)] bg-line" />)}</div>
        : q.isError ? <p className="t-small ink2">Couldn’t load the steps. <button className="link" onClick={() => q.refetch()}>Try again</button></p> : (
          <>
            <ol className="grid gap-2 sm:grid-cols-3" aria-label="Escalation steps">
              {STEP_WORDS.map((w, i) => (
                <li key={w} className="rounded-[var(--ns-r-control)] px-3 py-3" style={RING}>
                  <span className="t-micro block">Step {i + 1}</span>
                  <span className="mt-1 block text-[15.5px] font-[560]">{w}</span>
                  <label className="mt-2 inline-flex items-center gap-2">
                    <span className="t-small ink2">after</span>
                    <input type="number" min={i + 1} max={60} value={v[i] ?? ''} aria-label={`${w}: days late`} data-escalation-step={i + 1}
                      onChange={(e) => { const n = e.target.value === '' ? null : Number(e.target.value); setEdit((x) => { const y = [...(x ?? cur)]; y[i] = n; return y }) }}
                      className={cn(FIELD, 'w-[72px] text-right t-data')} style={problem && dirty ? { boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' } : RING} />
                    <span className="t-small ink2">days late</span>
                  </label>
                  <span className="t-small ink3 block">{v[i] === def[i] ? 'default' : `default ${def[i]}`}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="btn btn-solid" disabled={!dirty || !!problem || busy} onClick={save}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Save steps</button>
              {dirty && <button className="btn" onClick={() => setEdit(null)}>Undo changes</button>}
              {!dirty && cur.some((x, i) => x !== def[i]) && <button className="btn" onClick={() => setEdit(def)}>Back to 1 / 3 / 7</button>}
              {dirty && problem && <span className="t-small" role="alert" style={{ color: 'var(--ns-no-record)' }}>{problem}</span>}
              {msg && <span role="status" className="t-small" style={{ color: msg.ok ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>{msg.text}</span>}
            </div>
          </>
        )}
    </Card>
  )
}

/** D84: how close a field officer must be to the building's front to send a visit (Head office; 50 m by default) */
function VisitProofCard() {
  const q = useVisitProof()
  const qc = useQueryClient()
  const [v, setV] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const cur = q.data?.radius_m
  const val = v ?? cur ?? 50
  const lo = q.data?.min_m ?? 20, hi = q.data?.max_m ?? 300
  const bad = !Number.isInteger(val) || val < lo || val > hi
  const save = async () => {
    setBusy(true); setMsg(null)
    try { qc.setQueryData(['visit-proof'], await saveVisitProof(val)); setV(null); setMsg({ ok: true, text: `Saved: within ${val} m.` }); qc.invalidateQueries({ queryKey: ['wo'] }) }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.' }) } finally { setBusy(false) }
  }
  return (
    <Card id="visit-proof" title="How close a visit must be" className="mb-8"
      lead="A field officer can send a building visit only when the phone is this close to the building’s front. With weak GPS the visit can still be sent and is marked “weak GPS”.">
      {q.isPending ? <div className="h-10 w-64 animate-pulse rounded-[var(--ns-r-control)] bg-line" /> : q.isError
        ? <p className="t-small ink2">Couldn’t load it. <button className="link" onClick={() => q.refetch()}>Try again</button></p> : (
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2"><span className="t-small ink2">within</span>
              <input type="number" min={lo} max={hi} step={5} value={val} aria-label="Metres from the building's front" data-visit-radius
                onChange={(e) => setV(e.target.value === '' ? NaN : Number(e.target.value))}
                className={cn(FIELD, 'w-[88px] text-right t-data')} style={bad ? { boxShadow: 'inset 0 0 0 1.5px var(--ns-no-record)' } : RING} />
              <span className="t-small ink2">metres</span></label>
            <button className="btn btn-solid" disabled={v == null || v === cur || bad || busy} onClick={save}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Save</button>
            {cur !== q.data?.default_m && v == null && <button className="btn" onClick={() => setV(q.data?.default_m ?? 50)}>Back to {q.data?.default_m ?? 50} m</button>}
            {bad && <span className="t-small" role="alert" style={{ color: 'var(--ns-no-record)' }}>Choose {lo}–{hi} metres.</span>}
            {msg && <span role="status" className="t-small" style={{ color: msg.ok ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>{msg.text}</span>}
          </div>
        )}
    </Card>
  )
}

/** D85: what an owner's "Yes, correct" (the self-check link) does to the work order (Head office) */
const OWNER_RULES: { id: OwnerRule; title: string; text: string }[] = [
  { id: 'lower_priority', title: 'Keep the visit, lower priority', text: 'The field officer still visits; the order moves down one priority step. (Default)' },
  { id: 'skip_visit', title: 'Skip the field visit', text: 'The order moves on as visited, answered by the owner. Use only when you trust these answers.' },
]
function OwnerRuleCard() {
  const q = useOwnerRule()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<OwnerRule | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const save = async (r: OwnerRule) => {
    if (r === q.data?.on_confirm) return
    setBusy(r); setMsg(null)
    try { qc.setQueryData(['owner-rule'], await saveOwnerRule(r)); setMsg({ ok: true, text: 'Saved.' }) }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'The server didn’t answer. Try again.' }) } finally { setBusy(null) }
  }
  return (
    <Card id="owner-check" title="When an owner confirms" className="mb-8"
      lead="Offices can ask an owner to confirm or correct a finding with a link (on a building work order: “Ask the owner”). A “Something is wrong” answer always raises the priority and tells the zonal office and the field officer.">
      {q.isPending ? <div className="h-16 animate-pulse rounded-[var(--ns-r-control)] bg-line" /> : q.isError
        ? <p className="t-small ink2">Couldn’t load it. <button className="link" onClick={() => q.refetch()}>Try again</button></p> : (
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="When an owner confirms">
            {OWNER_RULES.map((r) => (
              <button key={r.id} role="radio" aria-checked={q.data?.on_confirm === r.id} onClick={() => save(r.id)} disabled={!!busy} data-owner-rule={r.id}
                className="gc-press rounded-[var(--ns-r-control)] px-3 py-3 text-left"
                style={q.data?.on_confirm === r.id ? { boxShadow: 'inset 0 0 0 2px var(--ns-sodium)', background: 'var(--ns-sodium-soft)' } : RING}>
                <span className="flex items-center gap-2 text-[15.5px] font-[600]">{busy === r.id ? <Loader2 className="size-4 animate-spin" /> : q.data?.on_confirm === r.id ? <Check className="size-4" /> : null}{r.title}</span>
                <span className="t-small ink2 mt-1 block">{r.text}</span>
              </button>
            ))}
          </div>
        )}
      {msg && <p role="status" className="t-small mt-2" style={{ color: msg.ok ? 'var(--ns-discrepancy)' : 'var(--ns-no-record)' }}>{msg.text}</p>}
    </Card>
  )
}

/** D83: the signed-in person's own choices (Head office, zonal office): the morning "Today" card on or off */
function MyPrefsCard() {
  const p = usePrefs()
  const save = useSavePrefs()
  const on = p.data?.briefing_on !== false
  return (
    <Card id="my-prefs" title="Just for you" className="mb-8" lead="These only change what you see.">
      <div className="flex flex-wrap items-center gap-4">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-[560]">Morning “Today” card</span>
          <span className="t-small ink2 block">On the first open of each day: what changed since your last visit. Reopen it any time with “Today” in the top bar.</span>
        </span>
        <button role="switch" aria-checked={on} disabled={p.isPending} data-briefing-switch
          onClick={() => { save({ briefing_on: !on }); if (on) useToday.getState().set(false) }}
          className="relative h-8 w-14 shrink-0 cursor-pointer rounded-full transition-colors"
          style={{ background: on ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} aria-label="Morning Today card">
          <span className="absolute top-1 size-6 rounded-full transition-all" style={{ left: on ? 28 : 4, background: 'var(--ns-bg0)' }} />
        </button>
      </div>
    </Card>
  )
}
