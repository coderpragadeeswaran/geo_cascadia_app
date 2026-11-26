/** D78: "See the real screen" — the role's real screenshot (web/public/landing/*.webp, captured from the demo by
 *  tools/capture_landing_shots.mjs) full size. Click / Enter on the picture zooms it to 1:1 (scroll or drag to look
 *  around; pinch works on a phone); Esc, the ✕ or a tap outside the picture closes it and focus goes back. */
import { X, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from './strings'

export function Lightbox({ src, alt, w, h, onClose }: { src: string; alt: string; w: number; h: number; onClose: () => void }) {
  const t = useT()
  const [zoom, setZoom] = useState(false)
  const close = useRef<HTMLButtonElement>(null)
  const back = useRef<Element | null>(null)
  useEffect(() => {
    back.current = document.activeElement
    close.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      if (e.key === 'Tab') {                                   // keep focus inside the dialog
        const f = Array.from(document.querySelectorAll<HTMLElement>('.lp-lightbox button'))
        if (!f.length) return
        const i = f.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus() }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() }
      }
    }
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('keydown', key); (back.current as HTMLElement | null)?.focus?.() }
  }, [onClose])
  return createPortal(
    <div className="lp-lightbox ns" role="dialog" aria-modal="true" aria-label={alt} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lp-lightbox-bar">
        <p className="t-small min-w-0 flex-1 truncate" style={{ color: '#ebe6da' }} title={alt}>{alt}</p>
        <button className="lp-lb-btn" onClick={() => setZoom(!zoom)} aria-pressed={zoom}>
          {zoom ? <ZoomOut /> : <ZoomIn />}<span className="max-sm:hidden">{zoom ? t('lb.fit') : t('lb.zoom')}</span>
        </button>
        <button ref={close} className="lp-lb-btn" onClick={onClose} aria-label={t('nav.close')}><X /></button>
      </div>
      <div className="lp-lightbox-body" data-zoom={zoom} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
        <img src={src} alt={alt} width={w} height={h} decoding="async" onClick={() => setZoom(!zoom)}
          style={zoom ? { width: w, maxWidth: 'none', height: 'auto', cursor: 'zoom-out' } : { cursor: 'zoom-in' }} />
      </div>
    </div>,
    document.body,
  )
}
