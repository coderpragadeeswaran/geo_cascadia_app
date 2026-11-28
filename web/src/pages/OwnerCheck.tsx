/** D85: the owner's self-check page, #/owner/<token> — public, no sign-in, phone first, Tamil by default (EN switch).
 *  It shows ONLY the one property the link was made for: area / ward and street (no names), the street photo (through
 *  the server's photo caps, read with no-store into memory, never kept), what was found in plain words, then one
 *  question: "Is this correct?" → ✓ Yes, correct / ✗ Something is wrong (what, optional photo, note, phone) → thank
 *  you with a reference number. After that the link shows the answer it got (one answer per link; the server refuses
 *  a second). The server checks everything again (backend/app/ownercheck.py). */
import { useMutation, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, Building2, Camera, Check, CircleHelp, Clock, Home, Languages, Link2Off, Loader2, MapPin, Minus, MoonStar,
  Plus, Send, ShieldCheck, Store, Sun, Trash2, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/api/client'
import { ownerPage, ownerStreetPhoto, sendOwnerAnswer, type OwnerAnswer, type OwnerPage, type OwnerUse, type OwnerWhat } from '@/api/owner'
import { REDUCED } from '@/components/DueChip'
import { useLang } from '@/lib/i18n'
import { resizePhoto, type ResizedPhoto } from '@/lib/photoResize'
import { cn } from '@/lib/utils'
import { useUi } from '@/store/ui'
import { compareWords, useT, type Key } from './owner/strings'

const LANG_KEY = 'gc.ownerLang'
const WHATS: OwnerWhat[] = ['floors', 'use', 'not_mine', 'other']
const USES: { id: OwnerUse; Icon: typeof Store }[] = [{ id: 'shop', Icon: Store }, { id: 'house', Icon: Home }, { id: 'mixed', Icon: Building2 }, { id: 'other', Icon: CircleHelp }]
const rise = REDUCED ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.22 } }

export const ownerToken = () => /^#\/owner\/([\w-]{20,80})$/.exec(typeof location !== 'undefined' ? location.hash : '')?.[1] ?? null

export default function OwnerCheck({ token }: { token: string }) {
  const lang = useLang((s) => s.lang)
  // Tamil unless this phone chose English on this page before
  useEffect(() => {
    let want: 'ta' | 'en' = 'ta'
    try { want = localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ta' } catch { /* private mode */ }
    useLang.getState().setLang(want)
  }, [])
  const flip = () => { const l = lang === 'ta' ? 'en' : 'ta'; try { localStorage.setItem(LANG_KEY, l) } catch { /* private */ } useLang.getState().setLang(l) }
  const t = useT()
  const mode = useUi((s) => s.mode)
  const q = useQuery({ queryKey: ['owner-page', token], queryFn: () => ownerPage(token), retry: (n, e) => !(e instanceof ApiError && e.status > 0 && e.status < 500) && n < 2, staleTime: Infinity })
  const [done, setDone] = useState<{ ref: string; answer: OwnerAnswer } | null>(null)
  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--ns-bg0)' }} data-owner-page>
      <header className="sticky top-0 z-20 flex h-[60px] items-center gap-2 px-4" style={{ background: 'var(--ns-bg1)', borderBottom: '1px solid var(--ns-line)' }}>
        <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="var(--ns-sodium)" strokeWidth="2.6" /><circle cx="16" cy="16" r="4" fill="var(--ns-sodium)" />
        </svg>
        <span className="flex-1 truncate text-[18px] font-[640]">{t('top.title')}</span>
        <button className="btn btn-line tap-md gc-press" onClick={flip} aria-label={t('top.langLabel')} data-owner-lang><Languages className="hidden size-5 min-[420px]:block" /> {t('top.lang')}</button>
        <button className="btn tap-icon" aria-label={mode === 'night' ? t('top.toDay') : t('top.toNight')}
          onClick={() => useUi.getState().setMode(mode === 'night' ? 'daylight' : 'night')}>{mode === 'night' ? <Sun className="size-5" /> : <MoonStar className="size-5" />}</button>
      </header>
      <main className="mx-auto w-full max-w-[560px] px-4 pb-16 pt-5" lang={lang}>
        {q.isPending ? <Skeleton />
          : q.isError ? <Broken e={q.error} retry={() => q.refetch()} />
            : done ? <Thanks done={done} />
              : <Body token={token} d={q.data} onDone={setDone} />}
      </main>
    </div>
  )
}

function Skeleton() {
  return <div className="space-y-3" aria-busy="true">{[28, 220, 90, 64, 64].map((h, i) => <div key={i} className="animate-pulse rounded-[var(--ns-r-sheet)] bg-line" style={{ height: h }} />)}</div>
}

function Note({ Icon, title, body, tone = 'var(--ns-ink2)', children }: { Icon: typeof X; title: string; body: string; tone?: string; children?: React.ReactNode }) {
  return (
    <motion.div {...rise} className="flex flex-col items-center pt-10 text-center">
      <span className="flex size-20 items-center justify-center rounded-full" style={{ background: `color-mix(in srgb, ${tone} 18%, transparent)` }}><Icon className="size-10" style={{ color: tone }} /></span>
      <h1 className="mt-5 text-[24px] font-[660]">{title}</h1>
      <p className="t-body ink2 mt-2 max-w-[420px]">{body}</p>
      {children}
    </motion.div>
  )
}

function Broken({ e, retry }: { e: unknown; retry: () => void }) {
  const t = useT()
  const st = e instanceof ApiError ? e.status : 0
  if (st === 404) return <Note Icon={Link2Off} title={t('bad.title')} body={t('bad.body')} />
  return <Note Icon={X} title={st === 429 ? t('err.many') : t('err.net')} body="" tone="var(--ns-no-record)">
    <button className="btn btn-solid tap mt-6 gc-press" onClick={retry}>{t('retry')}</button></Note>
}

const dateText = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

function Body({ token, d, onDone }: { token: string; d: OwnerPage; onDone: (x: { ref: string; answer: OwnerAnswer }) => void }) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  if (d.status === 'expired') return <Note Icon={Clock} title={t('expired.title')} body={t('expired.body')} />
  if (d.status === 'revoked') return <Note Icon={Link2Off} title={t('revoked.title')} body={t('revoked.body')} />
  if (d.answer) return <Answered a={d.answer} ref_={d.ref} />
  const p = d.place!
  return (
    <>
      <p className="t-body ink2">{t('intro')}</p>
      <div className="mt-4 flex items-start gap-2.5">
        <MapPin className="mt-1 size-5 shrink-0" style={{ color: 'var(--ns-sodium)' }} />
        <div>
          <p className="text-[19px] font-[640] leading-snug">{p.street ?? '—'}</p>
          <p className="t-small ink2">{[p.ward ? t('place.ward', { n: p.ward }) : null, p.zone ? t('place.zone', { zone: lang === 'ta' ? p.zone_ta || p.zone : p.zone }) : null,
            lang === 'ta' ? p.corporation_ta || p.corporation : p.corporation].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      {/* D86: the comparison first ("We recorded" vs "Register shows"), then the question; the street photo below it */}
      <Compare c={p.compare} f={p.found} />
      <Ask token={token} onDone={onDone} />
      <StreetPhoto token={token} has={p.photo} />
      <p className="t-small ink3 mt-6 flex items-start gap-1.5"><ShieldCheck className="mt-0.5 size-4 shrink-0" />{t('privacy')} {t('expires', { d: dateText(d.expires_at, lang) })}</p>
    </>
  )
}

/** like the landing page's photo (fetch no-store → an in-memory blob, revoked on leave), with an end: Google refusing
 *  (e.g. the browser key not allowing this address) or 10 s without an answer shows a plain line instead */
function useOwnerPhoto(url: string | null) {
  const [st, setSt] = useState<{ src: string | null; failed: boolean }>({ src: null, failed: false })
  useEffect(() => {
    if (!url) return
    const ac = new AbortController()
    let made: string | null = null
    const t = setTimeout(() => ac.abort(), 10_000)
    fetch(url, { cache: 'no-store', mode: 'cors', credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin', signal: ac.signal })
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? r.blob() : null))
      .then((b) => { if (b) { made = URL.createObjectURL(b); setSt({ src: made, failed: false }) } else setSt({ src: null, failed: true }) })
      .catch(() => setSt({ src: null, failed: true }))
      .finally(() => clearTimeout(t))
    return () => { clearTimeout(t); ac.abort(); if (made) URL.revokeObjectURL(made) }
  }, [url])
  return st
}

function StreetPhoto({ token, has }: { token: string; has: boolean }) {
  const t = useT()
  const q = useQuery({ queryKey: ['owner-photo', token], queryFn: () => ownerStreetPhoto(token), enabled: has, staleTime: Infinity, gcTime: Infinity, retry: false })
  const { src, failed } = useOwnerPhoto(q.data?.url ?? null)
  if (!has) return <p className="t-small ink3 mt-3">{t('photo.none')}</p>
  return (
    <figure className="relative mt-5 aspect-square w-full overflow-hidden rounded-[var(--ns-r-sheet)]" style={{ background: 'var(--ns-bg2)' }}>
      {src ? <img src={src} alt={t('photo.alt')} className="gc-rise h-full w-full object-cover" />
        : q.isPending || (q.data?.url && !failed) ? <div className="h-full w-full animate-pulse bg-line" aria-hidden />
          : <p className="t-small ink3 flex h-full items-center justify-center px-6 text-center">{t('photo.later')}</p>}
      {src && <figcaption className="absolute bottom-1.5 right-2 text-[11px] text-white/85" style={{ textShadow: '0 1px 2px #000' }}>Imagery © Google</figcaption>}
    </figure>
  )
}

function Found({ f }: { f: NonNullable<OwnerPage['place']>['found'] }) {
  const t = useT()
  const has = f.use || f.floors || f.sign
  const words = has
    ? [f.use ? t(`found.${f.use}` as Key) : t('found.building'), f.floors ? (f.floors === 1 ? t('found.floor1') : t('found.floors', { n: f.floors })) : null,
      f.sign ? t('found.sign', { s: f.sign }) : null].filter(Boolean).join(' · ')
    : t(`kind.${f.kind}` as Key)
  return (
    <section className="sheet mt-3 px-4 py-3">
      <h2 className="t-micro">{t('found.title')}</h2>
      <p className="mt-1 text-[20px] font-[640] leading-snug" data-owner-found>{words}</p>
    </section>
  )
}

/** D86: what the street survey recorded next to what the property register shows — the same values as the message the
 *  office sent (ownercheck.compare); with nothing to compare (e.g. no analysed street) the plain "What we found" */
function Compare({ c, f }: { c: NonNullable<OwnerPage['place']>['compare']; f: NonNullable<OwnerPage['place']>['found'] }) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const x = compareWords(c, lang)
  const reg = x.notInRegister ? t('cmp.notInReg') : x.reg
  if (!reg || (!x.seen && !x.notInRegister)) return <Found f={f} />
  const seen = x.seen ?? t('found.building')
  return (
    <section className="sheet mt-4 overflow-hidden" aria-label={`${t('cmp.seen')} / ${t('cmp.reg')}`} data-owner-compare>
      <div className="grid grid-cols-2">
        <div className="px-4 py-3" style={{ boxShadow: 'inset 4px 0 0 var(--ns-sodium)' }}>
          <h2 className="t-micro">{t('cmp.seen')}</h2>
          <p className="mt-1 text-[20px] font-[660] leading-snug" data-owner-seen>{seen}</p>
        </div>
        <div className="px-4 py-3" style={{ borderLeft: '1px solid var(--ns-line)' }}>
          <h2 className="t-micro">{t('cmp.reg')}</h2>
          <p className="mt-1 text-[20px] font-[660] leading-snug" style={{ color: x.notInRegister ? 'var(--ns-ink2)' : undefined }} data-owner-reg>{reg}</p>
        </div>
      </div>
      {f.sign && <p className="t-small ink2 px-4 pb-1" style={{ borderTop: '1px solid var(--ns-line)', paddingTop: 8 }}>{t('found.sign', { s: f.sign })}</p>}
      <p className="t-small ink3 px-4 pb-2.5 pt-1">{t('cmp.sample')}</p>
    </section>
  )
}

function Ask({ token, onDone }: { token: string; onDone: (x: { ref: string; answer: OwnerAnswer }) => void }) {
  const t = useT()
  const [wrong, setWrong] = useState(false)
  const [what, setWhat] = useState<OwnerWhat[]>([])
  const [floors, setFloors] = useState(2)
  const [use, setUse] = useState<OwnerUse | null>(null)
  const [photo, setPhoto] = useState<ResizedPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busyPhoto, setBusyPhoto] = useState(false)
  const [note, setNote] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const m = useMutation({
    mutationFn: (answer: 'confirmed' | 'disputed') => sendOwnerAnswer(token, answer === 'confirmed' ? { answer } : {
      answer, what, floors: what.includes('floors') ? floors : null, use: what.includes('use') ? use : null, note, phone, photo: photo?.blob ?? null }),
    onSuccess: (r) => onDone({ ref: r.ref, answer: r.answer }),
    onError: (e) => {
      const st = e instanceof ApiError ? e.status : 0
      const msg = e instanceof ApiError ? e.message : ''
      setErr(st === 0 ? t('err.net') : st === 429 ? t('err.many') : st === 410 ? t('expired.title') : st === 409 ? t('done.once')
        : /phone/i.test(msg) ? t('err.phone') : /photo/i.test(msg) || st === 415 ? t('err.photo') : t('err.check'))
    },
  })
  const pick = async (f: File | null) => {
    if (!f) return
    setBusyPhoto(true); setErr(null)
    try { const r = await resizePhoto(f); if (preview) URL.revokeObjectURL(preview); setPhoto(r); setPreview(URL.createObjectURL(r.blob)) }
    catch { setErr(t('err.photo')) } finally { setBusyPhoto(false) }
  }
  const toggle = (w: OwnerWhat) => setWhat((x) => (x.includes(w) ? x.filter((y) => y !== w) : [...x, w]))
  const ok = what.length > 0 && (!what.includes('use') || !!use)
  useEffect(() => { if (wrong) top.current?.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' }) }, [wrong])
  return (
    <div ref={top} className="mt-5 scroll-mt-20">
      <AnimatePresence mode="wait" initial={false}>
        {!wrong ? (
          <motion.div key="q" {...rise}>
            <p className="text-[25px] font-[680] leading-tight">{t('q')}</p>
            <div className="mt-4 grid gap-3">
              <button className="btn btn-solid tap tap-lg w-full justify-start gap-4 text-[20px] gc-press" style={{ height: 80 }} disabled={m.isPending}
                onClick={() => { setErr(null); m.mutate('confirmed') }} data-owner-yes>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgb(0 0 0 / 0.14)' }}>{m.isPending ? <Loader2 className="size-7 animate-spin" /> : <Check className="size-7" />}</span>{t('yes')}</button>
              <button className="btn btn-line tap tap-lg w-full justify-start gap-4 text-[20px] gc-press" style={{ height: 80, boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }}
                disabled={m.isPending} onClick={() => { setErr(null); setWrong(true) }} data-owner-no>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--ns-no-record) 18%, transparent)' }}><X className="size-7" style={{ color: 'var(--ns-no-record)' }} /></span>{t('no')}</button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="w" {...rise}>
            <button className="btn tap-md -ml-2" onClick={() => setWrong(false)}><ArrowLeft className="size-5" /> {t('back')}</button>
            <p className="mt-2 text-[25px] font-[680] leading-tight">{t('what.title')}</p>
            <p className="t-small ink2 mt-1">{t('what.hint')}</p>
            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={t('what.title')}>
              {WHATS.map((w) => (
                <button key={w} aria-pressed={what.includes(w)} onClick={() => toggle(w)} data-owner-what={w}
                  className={cn('btn gc-press justify-center whitespace-normal text-center', what.includes(w) ? 'btn-solid' : 'btn-line')}
                  style={{ minHeight: 64, fontSize: 17, ...(what.includes(w) ? {} : { boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }) }}>{t(`what.${w}` as Key)}</button>
              ))}
            </div>
            {what.includes('floors') && (
              <div className="gc-rise sheet mt-3 px-4 py-3">
                <p className="text-[17px] font-[600]">{t('floors.q')}</p>
                <div className="mt-2 flex items-center justify-center gap-5">
                  <button className="btn btn-line gc-press" style={{ width: 64, height: 64, borderRadius: 999, padding: 0, justifyContent: 'center' }} aria-label={t('floors.less')}
                    onClick={() => setFloors((f) => Math.max(1, f - 1))}><Minus style={{ width: 30, height: 30 }} /></button>
                  <span className="t-data w-[80px] text-center" style={{ fontSize: 52, fontWeight: 700, lineHeight: 1 }} aria-live="polite" data-owner-floors>{floors}</span>
                  <button className="btn btn-line gc-press" style={{ width: 64, height: 64, borderRadius: 999, padding: 0, justifyContent: 'center' }} aria-label={t('floors.more')}
                    onClick={() => setFloors((f) => Math.min(60, f + 1))}><Plus style={{ width: 30, height: 30 }} /></button>
                </div>
              </div>
            )}
            {what.includes('use') && (
              <div className="gc-rise sheet mt-3 px-4 py-3">
                <p className="text-[17px] font-[600]">{t('use.q')}</p>
                <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('use.q')}>
                  {USES.map(({ id, Icon }) => (
                    <button key={id} role="radio" aria-checked={use === id} onClick={() => setUse(id)} data-owner-use={id}
                      className={cn('btn gc-press flex-col justify-center', use === id ? 'btn-solid' : 'btn-line')} style={{ height: 76, gap: 6, fontSize: 14.5 }}>
                      <Icon style={{ width: 24, height: 24 }} />{t(`use.${id}` as Key)}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-3">
              {!photo ? (
                <label className="flex h-[84px] w-full cursor-pointer items-center justify-center gap-3 rounded-[var(--ns-r-sheet)] text-[17px] font-[560] gc-press"
                  style={{ background: 'var(--ns-bg1)', boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} data-owner-photo>
                  {busyPhoto ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-6" />}{busyPhoto ? t('photo.busy') : t('photo.add')}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0] ?? null); e.target.value = '' }} />
                </label>
              ) : (
                <div className="flex items-center gap-3">
                  {preview && <img src={preview} alt="" className="gc-pop h-20 w-28 rounded-[var(--ns-r-control)] object-cover" />}
                  <label className="btn btn-line tap-md cursor-pointer">{t('photo.change')}
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
                  <button className="btn tap-icon" aria-label={t('photo.remove')} onClick={() => { if (preview) URL.revokeObjectURL(preview); setPhoto(null); setPreview(null) }}><Trash2 className="size-5" /></button>
                </div>
              )}
            </div>
            <label className="t-micro mt-4 block" htmlFor="ow-note">{t('note.label')}</label>
            <textarea id="ow-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('note.ph')}
              className="mt-1.5 w-full rounded-[var(--ns-r-control)] bg-transparent p-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
            <label className="t-micro mt-3 block" htmlFor="ow-phone">{t('phone.label')}</label>
            <input id="ow-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)}
              className="mt-1.5 h-14 w-full rounded-[var(--ns-r-control)] bg-transparent px-3 text-[17px] outline-none focus:shadow-[inset_0_0_0_2px_var(--ns-sodium)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--ns-line-strong)' }} />
            <p className="t-small ink3 mt-1">{t('phone.hint')}</p>
            <button className="btn btn-solid tap tap-lg mt-5 w-full justify-center gc-press" disabled={!ok || m.isPending || busyPhoto} onClick={() => { setErr(null); m.mutate('disputed') }} data-owner-send>
              {m.isPending ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}{m.isPending ? t('sending') : t('send')}</button>
          </motion.div>
        )}
      </AnimatePresence>
      {err && <p role="alert" className="t-body mt-3" style={{ color: 'var(--ns-no-record)' }}>{err}</p>}
    </div>
  )
}

function whatText(a: OwnerAnswer, t: ReturnType<typeof useT>) {
  return a.what.map((w) => t(`what.${w}` as Key)).join(', ')
}

function Thanks({ done }: { done: { ref: string; answer: OwnerAnswer } }) {
  const t = useT()
  return (
    <Note Icon={Check} title={t('thanks.title')} body={done.answer.answer === 'confirmed' ? t('thanks.yes') : t('thanks.no')} tone="var(--ns-discrepancy)">
      <RefBox ref_={done.ref} />
    </Note>
  )
}

function RefBox({ ref_ }: { ref_: string }) {
  const t = useT()
  return (
    <div className="sheet mt-6 w-full max-w-[420px] px-4 py-4" data-owner-ref>
      <p className="t-micro">{t('ref')}</p>
      <p className="t-data mt-1 text-[28px] font-[700] tracking-wider">{ref_}</p>
      <p className="t-small ink2 mt-1">{t('ref.keep')}</p>
    </div>
  )
}

function Answered({ a, ref_ }: { a: OwnerAnswer; ref_: string }) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  return (
    <Note Icon={a.answer === 'confirmed' ? Check : X} tone={a.answer === 'confirmed' ? 'var(--ns-discrepancy)' : 'var(--ns-sodium)'}
      title={t('done.title')} body={a.answer === 'confirmed' ? t('done.yes') : t('done.no', { what: whatText(a, t) })}>
      <p className="t-small ink3 mt-1">{t('done.on', { d: dateText(a.at, lang) })}</p>
      <RefBox ref_={ref_} />
      <p className="t-small ink2 mt-4 max-w-[420px]">{t('done.once')}</p>
    </Note>
  )
}
