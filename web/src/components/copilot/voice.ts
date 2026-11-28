/** D90 / D91 voice, inside the conversation: the browser's own speech recognition (en-IN / ta-IN) for the mic in the
 *  input box, and speech synthesis for the speaker icon on each answer (read on tap, never automatically). Nothing is
 *  sent anywhere by us: the browser does it. Without support (e.g. Firefox has no recognition) the mic / speaker is not
 *  shown; a device without a Tamil voice reads nothing for a Tamil answer. */
import { create } from 'zustand'
import type { Lang } from '@/lib/i18n'

/** which answer is being read aloud (its speaker icon shows "stop") */
export const useSpeaking = create<{ id: string | number | null; set: (id: string | number | null) => void }>((set) => ({ id: null, set: (id) => set({ id }) }))

type Rec = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start: () => void; stop: () => void; abort: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

const Ctor = (): (new () => Rec) | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
export const canListen = () => !!Ctor()
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

let current: Rec | null = null

/** listen once; onText gets the words so far (interim) and the final text; resolves when it stops */
export function listen(lang: Lang, onText: (t: string, final: boolean) => void, onError: (code: string) => void): () => void {
  const C = Ctor()
  if (!C) { onError('unsupported'); return () => undefined }
  current?.abort()
  const r = new C()
  current = r
  r.lang = lang === 'ta' ? 'ta-IN' : 'en-IN'
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 1
  r.onresult = (e) => {
    let text = '', fin = false
    for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; fin = fin || e.results[i].isFinal }
    onText(text.trim(), fin)
  }
  r.onerror = (e) => onError(e.error)
  r.onend = () => { if (current === r) current = null; onText('', true) }
  try { r.start() } catch { onError('busy') }
  return () => { try { r.stop() } catch { /* already stopped */ } }
}

/** read one answer aloud in its language; a Tamil voice may be missing on the device: then nothing is read */
export function speak(text: string, lang: Lang, id: string | number | null = null) {
  if (!canSpeak() || !text) return false
  const synth = window.speechSynthesis
  synth.cancel()
  useSpeaking.getState().set(null)
  const want = lang === 'ta' ? 'ta' : 'en'
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(want === 'ta' ? 'ta' : 'en-in'))
    ?? synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(want))
  if (want === 'ta' && !voice) return false
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang === 'ta' ? 'ta-IN' : 'en-IN'
  if (voice) u.voice = voice
  u.rate = 1
  const done = () => { if (useSpeaking.getState().id === id) useSpeaking.getState().set(null) }
  u.onend = done
  u.onerror = done
  useSpeaking.getState().set(id)
  synth.speak(u)
  return true
}
export const stopSpeaking = () => { if (canSpeak()) window.speechSynthesis.cancel(); useSpeaking.getState().set(null) }
