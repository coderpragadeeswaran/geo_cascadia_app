/** D78: when a demo can't open ("Try as <role>", "Explore the pilot"): one plain sentence and "Try again" next to the
 *  button that was pressed — never a silent reset to the button. */
import { AlertCircle, RotateCcw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useLang } from '@/lib/i18n'
import type { DemoFail } from './data'
import { useT } from './strings'

export function DemoFailNote({ fail, onRetry, className = '' }: { fail: DemoFail; onRetry: () => void; className?: string }) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [fail])
  const text = fail.kind === 'cookie' ? t('fail.cookie')
    : fail.kind === 'limit' ? (lang === 'en' && fail.text ? fail.text : t('fail.limit'))
    : fail.kind === 'server' ? t('fail.server')
    : (lang === 'en' && fail.text) || t('fail.other')
  return (
    <div ref={box} role="alert" className={`lp-fail ${className}`}>
      <AlertCircle className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--ns-no-record)' }} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-[620] leading-snug" style={{ color: 'var(--ns-ink)' }}>{t('fail.title')}</p>
        <p className="t-small ink2 mt-0.5">{text}</p>
      </div>
      <button className="btn lp-tap shrink-0 justify-center px-3.5" onClick={onRetry}><RotateCcw />{t('fail.retry')}</button>
    </div>
  )
}
