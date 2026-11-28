/** D72: the account menu, top right on every page: an initials badge + the name; it opens a panel with the name, role,
 *  department (Field), zone, corporation and "Sign out". Replaces the rail's bottom role item (which turned into "sign
 *  out" on hover) and the top bar's sign-out icon. Compact (badge only) where space is short.
 *  D75: "About this build" (small, at the bottom): the app's and the server's version, commit, branch and build time, and
 *  the date of the current area's data. */
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Info, LogOut, Sun } from 'lucide-react'
import { useState } from 'react'
import { usePrefs, useSavePrefs } from '@/api/briefing'
import { initials, signOut, useMe } from '@/api/auth'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { buildLine, buildsDiffer, useServerVersion, WEB_BUILD } from '@/lib/build'
import { cn } from '@/lib/utils'
import { fPick, ft } from '@/lib/fieldT'
import { useUi } from '@/store/ui'
import { Clip } from '@/components/ui/clip'

export function AccountMenu({ compact = false, className }: { compact?: boolean; className?: string }) {
  const u = useMe().data?.user
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  if (!u) return null
  // D74: a demo session: a "Demo" badge and "Exit demo" instead of the account menu (it is no one's own account)
  if (u.demo) return <DemoBadge compact={compact} className={className} busy={busy}
    onExit={async () => { setBusy(true); try { await signOut(qc) } finally { setBusy(false) } }}
    name={u.role === 'head' ? 'Head office' : u.role === 'zonal' ? `${u.zone_name ?? ''} zone` : `Field · ${u.zone_name ?? ''}`} />
  // D98 (P14): fPick gives the Tamil words only on the field app's Tamil screens; English everywhere else
  const ta = u.ta
  const rows: [string, string | null | undefined][] = [
    ['Role', fPick(u.role_label, ta?.role) + (u.title ? ` · ${fPick(u.title, ta?.title)}` : '')],
    ['Department', u.role === 'field' ? fPick(u.department_name, ta?.department) : null],
    ['Zone', u.role === 'head' ? 'Whole corporation' : u.role === 'platform' ? null : fPick(u.zone_name, ta?.zone)],
    ['Corporation', u.role === 'platform' ? 'All corporations (adds cities only)' : fPick(u.corporation_name, ta?.corporation)],
  ]
  return (
    <>
    <Popover>
      <PopoverTrigger asChild>
        <button className={cn('group flex h-10 min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-full pl-1 pr-2 transition-colors hover:bg-line', className)}
          aria-label={`Account: ${u.name}, ${u.role_label}. Open the account menu`}>
          <span className="t-data flex size-8 shrink-0 items-center justify-center rounded-full text-[12.5px]"
            style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)', color: 'var(--ns-ink)', background: 'var(--ns-bg1)' }}>{initials(u.name)}</span>
          {/* D96: room for the full name at 1366 px (the ward dropdown and the Ctrl K label left the top bar) */}
          {!compact && <Clip inControl text={u.name} className="max-w-[220px] text-[14.5px] font-[560] text-ink min-[1500px]:max-w-[260px]" />}
          <ChevronDown className={cn('size-4 shrink-0 ink3 transition-transform group-data-[state=open]:rotate-180', compact && 'max-[430px]:hidden')} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[300px] p-0" aria-label="Account">
        <div className="flex items-center gap-3 px-4 pb-3 pt-4">
          <span className="t-data flex size-11 shrink-0 items-center justify-center rounded-full text-[15px]"
            style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-sodium)', background: 'var(--ns-bg1)' }}>{initials(u.name)}</span>
          <div className="min-w-0">
            <div className="text-[16.5px] font-[600] leading-tight [overflow-wrap:anywhere]">{fPick(u.name, ta?.name)}</div>
            <div className="t-small ink3 [overflow-wrap:anywhere]">{u.username}</div>
          </div>
        </div>
        <dl className="px-4 pb-2">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="grid grid-cols-[96px_1fr] gap-3 py-1.5" style={{ borderTop: '1px solid var(--ns-line)' }}>
              <dt className="t-small ink3">{ft(k as string)}</dt><dd className="t-small m-0 text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="px-2 pb-2" style={{ borderTop: '1px solid var(--ns-line)' }}>
          {/* D83: "Open in GIS" moved to Admin → Settings → "Connect GIS software" (Head office); Field's Today card switch */}
          {u.role === 'field' && <FieldTodaySwitch />}
          <button className="btn mt-2 h-11 w-full justify-start px-3 text-[15.5px]" disabled={busy}
            onClick={async () => { setBusy(true); try { await signOut(qc) } finally { setBusy(false) } }}>
            <LogOut className="size-[18px]" /> {ft('Sign out')}
          </button>
        </div>
        <AboutBuild />
      </PopoverContent>
    </Popover>
    </>
  )
}

/** D83: Field staff switch their "Today" card on or off here (they have no Settings page) */
function FieldTodaySwitch() {
  const p = usePrefs().data
  const save = useSavePrefs()
  const on = p?.briefing_on !== false
  return (
    <button role="switch" aria-checked={on} className="btn mt-2 h-11 w-full justify-start px-3 text-[15.5px]" onClick={() => save({ briefing_on: !on })} data-field-today-switch>
      <Sun className="size-[18px]" /> <span className="flex-1 text-left">{ft('Today card')}</span>
      <span className="t-small" style={{ color: on ? 'var(--ns-sodium)' : 'var(--ns-ink3)' }}>{ft(on ? 'On' : 'Off')}</span>
    </button>
  )
}

/** D74: shown in every top bar of a demo session (Explore, the pages, the Field app) */
function DemoBadge({ compact, className, busy, onExit, name }: { compact: boolean; className?: string; busy: boolean; onExit: () => void; name: string }) {
  return (
    <div className={cn('flex shrink-0 items-center gap-2', className)} data-demo-badge>
      <span className="t-micro rounded-[var(--ns-r-hair)] px-2 py-1" title={`${name}, read only. Nothing you do is saved.`}
        style={{ color: 'var(--ns-bg0)', background: 'var(--ns-sodium)', letterSpacing: '0.12em' }}>Read only</span>
      {!compact && <span className="hidden min-w-0 xl:block"><Clip text={name} className="t-small ink2 max-w-[190px]" /></span>}
      {/* D75: a touch target on the phone (the Field app's header passes compact) */}
      <button className={cn('btn btn-line px-3', compact ? 'tap-md max-[430px]:px-2.5' : 'h-9')} disabled={busy} onClick={onExit} aria-label="Exit read-only view"><LogOut />{/* D94: an icon on a narrow phone, so the page title keeps its room */}<span className={compact ? 'max-[430px]:hidden' : undefined}>Exit</span></button>
    </div>
  )
}

/** D75: the version stamp, small: open on request */
function AboutBuild() {
  const [open, setOpen] = useState(false)
  const area = useUi((s) => s.area)
  const v = useServerVersion(area, open)
  return (
    <div className="px-4 pb-3" style={{ borderTop: '1px solid var(--ns-line)' }}>
      <button className="link t-small mt-2 inline-flex items-center gap-1.5 ink3" aria-expanded={open} onClick={() => setOpen(!open)} data-about-build>
        <Info className="size-3.5" /> About this build</button>
      {open && (
        <dl className="t-small mt-1.5 space-y-1 text-[12.5px]" data-about-build-open>
          <div><dt className="ink3 inline">App: </dt><dd className="m-0 inline t-data text-ink">{WEB_BUILD ? buildLine(WEB_BUILD) : '—'}</dd></div>
          <div><dt className="ink3 inline">Server: </dt><dd className="m-0 inline t-data text-ink">{v.data ? buildLine(v.data) : v.isError ? 'not answering' : '…'}</dd></div>
          {v.data?.data_snapshot && <div><dt className="ink3 inline">Data: </dt><dd className="m-0 inline text-ink">this area’s analysis of {v.data.data_snapshot}</dd></div>}
          {buildsDiffer(WEB_BUILD, v.data) && <p className="m-0" style={{ color: 'var(--ns-sodium)' }}>The app and the server are different builds: reload the page.</p>}
        </dl>
      )}
    </div>
  )
}
