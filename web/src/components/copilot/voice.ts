/** D90 / D91 / D92 voice, inside the conversation: the browser's own speech recognition (en-IN / ta-IN, the language
 *  chosen in the panel) for the mic in the input box, and speech synthesis for the speaker icon on each answer (read on
 *  tap, never automatically). Nothing is sent anywhere by us: the browser does it. Without support (e.g. Firefox has no
 *  recognition) the mic is not shown.
 *
 *  D92 listening: tap = start; pauses do NOT stop it (continuous; when the browser ends a session on its own after a
 *  silence, a new one starts at once) until the mic is tapped again or after 60 s. The words go INTO the input box,
 *  editable; nothing is ever sent by voice — the person presses Enter / Send.
 *  D92 reading: the whole answer (its sentence + the card's key content), in short chunks so long answers are not cut;
 *  a voice for the answer's language; no Tamil voice on the device = say so (never silence). */
import { create } from 'zustand'
import type { Lang } from '@/lib/i18n'

/** which answer is being read aloud (its speaker icon shows "stop") */
export const useSpeaking = create<{ id: string | number | null; set: (id: string | number | null) => void }>((set) => ({ id: null, set: (id) => set({ id }) }))

type Rec = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start: () => void; stop: () => void; abort: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

const Ctor = (): (new () => Rec) | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
export const canListen = () => !!Ctor()
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export const LISTEN_MAX_MS = 60_000
// Android Chrome repeats words in continuous mode: there one phrase per session, restarted at once (same effect)
const ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

let current: { stop: () => void } | null = null

/** listen until stop() or 60 s. onText(words so far, of which the last part may still change); onEnd once, at the end */
export function listen(lang: Lang, onText: (text: string) => void, onEnd: () => void, onError: (code: string) => void): () => void {
  const C = Ctor()
  if (!C) { onError('unsupported'); onEnd(); return () => undefined }
  current?.stop()
  let wanted = true
  let done = false
  let kept = ''                        // final words of the sessions that already ended
  let session = ''                     // final words of this session
  let r: Rec | null = null
  const t0 = Date.now()
  const join = (...xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).join(' ')
  const finish = () => { if (done) return; done = true; wanted = false; clearTimeout(timer); if (current === handle) current = null; onEnd() }
  const begin = () => {
    const rec = new C()
    r = rec
    rec.lang = lang === 'ta' ? 'ta-IN' : 'en-IN'
    rec.interimResults = true
    rec.continuous = !ANDROID
    rec.maxAlternatives = 1
    session = ''
    rec.onresult = (e) => {
      let fin = '', mid = ''
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0]?.transcript ?? ''
        if (e.results[i].isFinal) fin += ` ${t}`; else mid += ` ${t}`
      }
      session = fin
      onText(join(kept, fin, mid))
    }
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return          // a pause: the session ends, a new one starts
      wanted = false
      onError(e.error)
    }
    rec.onend = () => {
      kept = join(kept, session)
      session = ''
      if (wanted && Date.now() - t0 < LISTEN_MAX_MS) {
        try { begin() } catch { finish() }
        return
      }
      onText(kept)
      finish()
    }
    rec.start()
  }
  const timer = setTimeout(() => { wanted = false; try { r?.stop() } catch { finish() } }, LISTEN_MAX_MS)
  const handle = { stop: () => { wanted = false; try { r?.stop() } catch { finish() } } }
  current = handle
  try { begin() } catch { onError('busy'); finish() }
  return handle.stop
}

// ------------------------------------------------------------------------------------------------ reading aloud
let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null
/** the device's voices (Chrome fills the list a moment after the page loads) */
export function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return Promise.resolve([])
  const now = window.speechSynthesis.getVoices()
  if (now.length) return Promise.resolve(now)
  voicesReady ??= new Promise((res) => {
    const done = () => res(window.speechSynthesis.getVoices())
    window.speechSynthesis.addEventListener?.('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
  return voicesReady.then((v) => { if (!v.length) voicesReady = null; return v })
}

export function pickVoice(all: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  const low = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-')
  if (lang === 'ta') return all.find((v) => low(v).startsWith('ta')) ?? null
  return all.find((v) => low(v) === 'en-in') ?? all.find((v) => low(v).startsWith('en-gb')) ?? all.find((v) => low(v).startsWith('en')) ?? null
}

/** short pieces (a sentence, or up to ~180 characters at a comma), so a long answer is read to the end */
export function chunks(text: string): string[] {
  const out: string[] = []
  for (const s of text.replace(/\s+/g, ' ').split(/(?<=[.!?।:])\s+/)) {
    let rest = s.trim()
    while (rest.length > 180) {
      const cut = Math.max(rest.lastIndexOf(', ', 180), rest.lastIndexOf(' · ', 180), rest.lastIndexOf(' ', 180))
      const at = cut > 40 ? cut : 180
      out.push(rest.slice(0, at).trim())
      rest = rest.slice(at).replace(/^[,·]\s*/, '').trim()
    }
    if (rest) out.push(rest)
  }
  return out
}

/** read one answer aloud in its language. 'no-voice' = the device has no voice for it (e.g. no Tamil voice) */
export async function speak(text: string, lang: Lang, id: string | number | null = null): Promise<'ok' | 'no-voice' | 'none'> {
  if (!canSpeak() || !text.trim()) return 'none'
  const synth = window.speechSynthesis
  synth.cancel()
  useSpeaking.getState().set(id)                                        // the icon shows "stop" at once
  const voice = pickVoice(await voices(), lang)
  if (useSpeaking.getState().id !== id) return 'none'                    // stopped / replaced meanwhile
  if (lang === 'ta' && !voice) { useSpeaking.getState().set(null); return 'no-voice' }
  const parts = chunks(text)
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p)
    u.lang = lang === 'ta' ? 'ta-IN' : 'en-IN'
    if (voice) u.voice = voice
    u.rate = 1
    if (i === parts.length - 1) {
      const done = () => { if (useSpeaking.getState().id === id) useSpeaking.getState().set(null) }
      u.onend = done
      u.onerror = done
    }
    synth.speak(u)
  })
  return 'ok'
}
export const stopSpeaking = () => { if (canSpeak()) window.speechSynthesis.cancel(); useSpeaking.getState().set(null) }
