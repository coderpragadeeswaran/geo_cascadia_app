/** D77: English / தமிழ். The chosen language is kept in this browser (localStorage gc.lang) and set on <html lang>.
 *  Each screen keeps its own dictionary next to it ({ key: { en, ta } }) and reads it with makeT(dict); a missing
 *  Tamil string falls back to the English one. The landing page is the first screen in both languages. */
import { create } from 'zustand'

export type Lang = 'en' | 'ta'

const read = (): Lang => {
  try { return localStorage.getItem('gc.lang') === '"ta"' ? 'ta' : 'en' } catch { return 'en' }
}
const mark = (l: Lang) => { if (typeof document !== 'undefined') document.documentElement.lang = l === 'ta' ? 'ta' : 'en' }

export const useLang = create<{ lang: Lang; setLang: (l: Lang) => void }>((set) => {
  const lang = read()
  mark(lang)
  return {
    lang,
    setLang: (l) => {
      try { localStorage.setItem('gc.lang', JSON.stringify(l)) } catch { /* private mode */ }
      mark(l)
      set({ lang: l })
    },
  }
})

export type Entry = { en: string; ta: string }
export type Vars = Record<string, string | number>

const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s)

/** a hook for one dictionary: const t = useT(); t('hero.title', { n: 3 }) */
export function makeT<D extends Record<string, Entry>>(dict: D) {
  return function useT() {
    const lang = useLang((s) => s.lang)
    return (key: keyof D & string, vars?: Vars) => fill(dict[key]?.[lang] || dict[key]?.en || key, vars)
  }
}
