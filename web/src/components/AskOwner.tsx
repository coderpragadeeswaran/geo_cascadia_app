/** D85: "Ask the owner" on a building work order (Head office, the zone's office). A small section on the order (status
 *  Sent → Opened → Owner confirmed / Owner disputed / Expired, the owner's answer and photo) and, on its own panel, the
 *  new link with a ready message in Tamil + English: Copy, or Open in WhatsApp (a plain wa.me link — free, no gateway;
 *  the officer picks the contact, or types the owner's number to open that chat). The link is shown only once: the
 *  server keeps only its fingerprint. */
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Copy, ImageIcon, Link2, Link2Off, Loader2, MessageCircle, Phone, RefreshCw, Send, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useOwnerShare } from '@/components/copilot/store'
import { ApiError } from '@/api/client'
import { makeOwnerLink, ownerPhoto, revokeOwnerLink, type OwnerCompare, type OwnerStatus, type OwnerSummary } from '@/api/owner'
import { refreshWo, whenText, type WoDetail } from '@/api/workorders'
import { REDUCED } from '@/components/DueChip'
import { ownerMessage } from '@/pages/owner/strings'
import { cn } from '@/lib/utils'
import { ft } from '@/lib/fieldT'

const TONE: Record<OwnerStatus, string> = { sent: 'var(--ns-ink2)', opened: 'var(--ns-sodium)', confirmed: 'var(--ns-discrepancy)',
  disputed: 'var(--ns-no-record)', expired: 'var(--ns-ink3)', revoked: 'var(--ns-ink3)' }
const STEPS: OwnerStatus[] = ['sent', 'opened']
const USE: Record<string, string> = { shop: 'shop', house: 'house', mixed: 'shop + house', other: 'other' }

export function OwnerChip({ o }: { o: OwnerSummary }) {
  return <span className="tag" style={{ color: TONE[o.status], boxShadow: `inset 0 0 0 1px ${TONE[o.status]}` }} data-owner-status={o.status}>{o.label}</span>
}

/** the section on the order (offices) */
export function OwnerSection({ w, canAsk }: { w: WoDetail; canAsk: boolean }) {
  const qc = useQueryClient()
  const o = w.owner ?? null
  // D90: a link the assistant made (after the person's Confirm) opens here with its share card
  const [made, setMade] = useState<{ url: string; compare: OwnerCompare | null } | null>(() => {
    const s = useOwnerShare.getState().share
    if (s && s.wid === w.id) { useOwnerShare.getState().set(null); return { url: s.url, compare: (s.compare as OwnerCompare | null) ?? null } }
    return null
  })
  const [busy, setBusy] = useState<'make' | 'revoke' | 'photo' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  if (w.object_type !== 'building') return null
  const closed = ['closed', 'no_issue'].includes(w.status)
  // D86 (fix 3): the answer's owner summary goes into the order at once (chip + this section), so "Ask again" shows
  // "Sent" immediately instead of the old "Owner confirmed" until the ~2 s refetch of every order list comes back
  const put = (owner: OwnerSummary) => {
    qc.setQueryData<WoDetail>(['wo', 'one', w.id], (d) => (d ? { ...d, owner } : d))
    void refreshWo(qc)
  }
  const make = async () => {
    setBusy('make'); setMsg(null)
    try { const r = await makeOwnerLink(w.id); put(r.owner); setMade({ url: r.url, compare: r.compare ?? null }) }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'The link couldn’t be made. Try again.') } finally { setBusy(null) }
  }
  const revoke = async () => {
    setBusy('revoke'); setMsg(null)
    try { put((await revokeOwnerLink(w.id)).owner) }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'It couldn’t be cancelled. Try again.') } finally { setBusy(null) }
  }
  const showPhoto = async () => {
    setBusy('photo')
    try { setPhoto((await ownerPhoto(w.id)).url) } catch { setMsg('The owner’s photo couldn’t be opened.') } finally { setBusy(null) }
  }
  return (
    <section className="mt-4" aria-label="Owner" data-owner-section>
      <h3 className="t-micro mb-1.5 flex items-center gap-2">Owner {o && <OwnerChip o={o} />}</h3>
      {!o ? (
        <p className="t-small ink2">Ask the owner to confirm or correct this finding before the visit: a link they open on their phone, no sign-in.</p>
      ) : (
        <>
          {o.active && (
            <ol className="mb-2 flex items-center gap-1.5" aria-label="Link progress">
              {STEPS.map((s, i) => {
                const on = STEPS.indexOf(o.status) >= i
                return <li key={s} className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full" style={{ background: on ? 'var(--ns-sodium)' : 'var(--ns-line-strong)' }} />
                  <span className={cn('t-small', on ? '' : 'ink3')}>{s === 'sent' ? 'Sent' : 'Opened'}</span>
                  {i < STEPS.length - 1 && <span className="mx-1 h-px w-5" style={{ background: 'var(--ns-line-strong)' }} />}</li>
              })}
              <li className="flex items-center gap-1.5"><span className="mx-1 h-px w-5" style={{ background: 'var(--ns-line-strong)' }} /><span className="t-small ink3">Answer</span></li>
            </ol>
          )}
          {o.status === 'confirmed' && <p className="t-body"><b className="font-[600]" style={{ color: TONE.confirmed }}>Owner confirmed</b> the finding · {whenText(o.answered_at)}</p>}
          {o.status === 'disputed' && (
            <div className="rounded-[var(--ns-r-control)] px-3 py-2.5" style={{ boxShadow: `inset 3px 0 0 ${TONE.disputed}`, background: 'var(--ns-bg2)' }} data-owner-answer>
              <p className="t-body"><b className="font-[600]">Owner says something is wrong:</b> {o.what_text}</p>
              {(o.floors || o.use) && <p className="t-small ink2">{[o.floors ? `${o.floors} floors` : null, o.use ? `used as ${USE[o.use]}` : null].filter(Boolean).join(' · ')}</p>}
              {o.note && <p className="t-small mt-1">“{o.note}”</p>}
              {o.phone && <p className="t-small ink2 mt-1 inline-flex items-center gap-1"><Phone className="size-3.5" /><a className="link" href={`tel:${o.phone.replace(/[^\d+]/g, '')}`}>{o.phone}</a></p>}
              {o.has_photo && (photo ? <img src={photo} alt="The owner's photo" className="mt-2 w-full rounded-[var(--ns-r-control)]" />
                : <button className="btn btn-line mt-2 h-8" disabled={busy === 'photo'} onClick={showPhoto}>{busy === 'photo' ? <Loader2 className="animate-spin" /> : <ImageIcon className="size-4" />} Show the owner’s photo</button>)}
              <p className="t-small ink3 mt-1">{whenText(o.answered_at)} · link {o.ref}</p>
            </div>
          )}
          {o.active && <p className="t-small ink3">Link {o.ref} · made by {o.created_by ?? '—'} · works until {whenText(o.expires_at)}</p>}
          {(o.status === 'expired' || o.status === 'revoked') && <p className="t-small ink3">Link {o.ref} · {o.status === 'expired' ? 'expired' : 'cancelled'}</p>}
        </>
      )}
      {canAsk && !closed && (
        <div className="mt-2 flex flex-wrap gap-2">
          {(!o || !o.active) && (
            <button className={cn('btn h-9 gc-press', o ? 'btn-line' : 'btn-sodium')} disabled={!!busy} onClick={make} data-ask-owner>
              {busy === 'make' ? <Loader2 className="animate-spin" /> : <Send className="size-4" />} {o ? 'Ask again' : 'Ask the owner'}</button>)}
          {o?.active && <>
            <button className="btn btn-line h-9 gc-press" disabled={!!busy} onClick={make}>{busy === 'make' ? <Loader2 className="animate-spin" /> : <RefreshCw className="size-4" />} New link</button>
            <button className="btn h-9" disabled={!!busy} onClick={revoke}>{busy === 'revoke' ? <Loader2 className="animate-spin" /> : <Link2Off className="size-4" />} Cancel link</button>
          </>}
        </div>
      )}
      {msg && <p role="alert" className="t-small mt-2" style={{ color: 'var(--ns-no-record)' }}>{msg}</p>}
      <AnimatePresence>{made && <SharePanel key="share" url={made.url} compare={made.compare} corp={w.corporation_name ?? null} onClose={() => setMade(null)} />}</AnimatePresence>
    </section>
  )
}

/** the new link, on its own panel: the message (Tamil + English), Copy, WhatsApp */
function SharePanel({ url, compare, corp, onClose }: { url: string; compare: OwnerCompare | null; corp: string | null; onClose: () => void }) {
  const [phone, setPhone] = useState('')
  const [copied, setCopied] = useState<'link' | 'msg' | null>(null)
  const text = ownerMessage(compare, url, corp)              // D86: says why — the finding's real values, Tamil + English
  const digits = phone.replace(/\D/g, '')
  const num = digits.length === 10 ? `91${digits}` : digits                     // a 10-digit Indian mobile gets +91
  const wa = `https://wa.me/${num.length >= 11 ? num : ''}?text=${encodeURIComponent(text)}`
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const copy = async (what: 'link' | 'msg') => {
    try { await navigator.clipboard.writeText(what === 'link' ? url : text); setCopied(what); setTimeout(() => setCopied(null), 1800) } catch { /* the text stays selectable */ }
  }
  const panel = REDUCED ? {} : { initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 24 }, transition: { duration: 0.22 } }
  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose} role="dialog" aria-modal="true" aria-label="Send the link to the owner" data-share-panel>
      <motion.div {...panel} className="sheet m-0 w-full max-w-[560px] p-5 sm:m-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ns-sodium-soft)' }}><Link2 className="size-5" style={{ color: 'var(--ns-sodium)' }} /></span>
          <div className="flex-1"><h2 className="text-[19px] font-[640]">Send the link to the owner</h2>
            <p className="t-small ink2">One property, 15 days, one answer. The message says what was recorded and what the register shows. Shown only now — if it is lost, make a new link (the old one stops).</p></div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        <pre className="t-small mt-4 max-h-[220px] overflow-y-auto whitespace-pre-wrap rounded-[var(--ns-r-control)] p-3 font-[inherit]" style={{ background: 'var(--ns-bg2)' }} data-owner-message>{text}</pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-line h-10 gc-press" onClick={() => copy('msg')} data-copy-message>{copied === 'msg' ? <Check className="size-4" /> : <Copy className="size-4" />} {copied === 'msg' ? 'Copied' : 'Copy message'}</button>
          <button className="btn btn-line h-10 gc-press" onClick={() => copy('link')} data-copy-link>{copied === 'link' ? <Check className="size-4" /> : <Link2 className="size-4" />} {copied === 'link' ? 'Copied' : 'Copy link only'}</button>
        </div>
        <label className="t-micro mt-4 block" htmlFor="ow-wa">Owner’s WhatsApp number (optional)</label>
        <input id="ow-wa" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 98xxxxxx10"
          className="mt-1.5 h-11 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[15px] outline-none" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
        <p className="t-small ink3 mt-1">Not saved. Empty: WhatsApp asks you to pick the contact.</p>
        <a className="btn btn-solid mt-4 h-12 w-full justify-center gc-press" href={wa} target="_blank" rel="noreferrer" data-whatsapp>
          <MessageCircle className="size-5" /> Open in WhatsApp</a>
      </motion.div>
    </motion.div>
  )
}

/** the owner's dispute, for the field officer's job (Look step): plain words, the photo on tap */
export function OwnerSays({ w }: { w: WoDetail }) {
  const o = w.owner
  const [photo, setPhoto] = useState<string | null>(null)
  if (!o || (o.status !== 'disputed' && o.status !== 'confirmed')) return null
  if (o.status === 'confirmed') return <p className="sheet mt-3 px-4 py-3 text-[16px]" data-owner-says="confirmed"><b style={{ color: TONE.confirmed }}>{ft('Owner confirmed what was found.')}</b></p>
  return (
    <div className="sheet mt-3 px-4 py-3" style={{ boxShadow: `inset 4px 0 0 ${TONE.disputed}` }} data-owner-says="disputed">
      <p className="text-[17px] font-[620]">{ft('Owner says: {w}', { w: (o.what_text ?? '').split(', ').map((x) => ft(x)).join(', ') })}</p>
      {(o.floors || o.use) && <p className="t-body ink2">{[o.floors ? ft('{n} floors', { n: o.floors }) : null, o.use ? ft('used as {u}', { u: ft(USE[o.use]) }) : null].filter(Boolean).join(' · ')}</p>}
      {o.note && <p className="t-body mt-1">“{o.note}”</p>}
      {o.has_photo && (photo ? <img src={photo} alt={ft('Owner’s photo')} className="mt-2 w-full rounded-[var(--ns-r-control)]" />
        : <button className="btn btn-line tap-md mt-2" onClick={async () => { try { setPhoto((await ownerPhoto(w.id)).url) } catch { /* stays a button */ } }}><ImageIcon className="size-5" /> {ft('Owner’s photo')}</button>)}
    </div>
  )
}
