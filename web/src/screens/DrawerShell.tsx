// The side drawer frame shared by the person and employee cards: bar (close, position, prev/next),
// keyboard (Esc closes, ↑/↓ move between results), and, below 1024px where it covers the page,
// an inert page behind it (step 11). The scrim stays clickable and toasts stay announced.
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { count } from '../ui/format.ts'
import { useMedia } from '../ui/useMedia.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

export interface DrawerNav {
  /** Position in all results (from 1) and the total, for «نتائج البحث · 3 من 38». */
  position: number
  total: number
  onPrev: (() => void) | null
  onNext: (() => void) | null
  onClose: () => void
}

export function DrawerShell(p: DrawerNav & { label: string; crumb: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const overlay = useMedia('(max-width: 1023px)')
  useEffect(() => {
    if (!overlay) return
    const changed: HTMLElement[] = []
    for (let n = ref.current; n?.parentElement && n !== document.body; n = n.parentElement) {
      for (const s of n.parentElement.children) {
        if (s !== n && s instanceof HTMLElement && !s.inert && !s.matches('.results-scrim, .sm-toast-stack, script')) {
          s.inert = true
          changed.push(s)
        }
      }
    }
    return () => { for (const s of changed) s.inert = false }
  }, [overlay])
  return (
    <aside
      ref={ref}
      className="sm-drawer results-drawer"
      aria-label={p.label}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); p.onClose() }
        else if (e.key === 'ArrowUp' && p.onPrev) { e.preventDefault(); p.onPrev() }
        else if (e.key === 'ArrowDown' && p.onNext) { e.preventDefault(); p.onNext() }
      }}
    >
      <div className="sm-drawer__bar">
        <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon sm-btn--sm" aria-label="إغلاق" onClick={p.onClose}><X size={16} {...ic} /></button>
        <span className="sm-drawer__crumb">{p.crumb} · <span className="num sm-num">{count(p.position)}</span> من <span className="num sm-num">{count(p.total)}</span></span>
        <span style={{ flex: 1 }} />
        <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon sm-btn--sm" aria-label="السابق" disabled={!p.onPrev} onClick={p.onPrev ?? undefined}><ChevronUp size={16} {...ic} /></button>
        <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon sm-btn--sm" aria-label="التالي" disabled={!p.onNext} onClick={p.onNext ?? undefined}><ChevronDown size={16} {...ic} /></button>
      </div>
      {p.children}
    </aside>
  )
}
