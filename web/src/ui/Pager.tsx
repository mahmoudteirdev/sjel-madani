import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { count } from './format.ts'
import { usePrefs } from './settings.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

export function Pager({ total, page, onPage }: { total: number; page: number; onPage: (n: number) => void }) {
  const { pageSize } = usePrefs()
  const pages = Math.ceil(total / pageSize)
  const from = page * pageSize + 1
  const to = Math.min(total, (page + 1) * pageSize)
  const start = Math.max(0, Math.min(page - 2, pages - 5))
  const shown = Array.from({ length: Math.min(5, pages) }, (_, i) => start + i)
  return (
    <nav className="sm-pager" aria-label="صفحات النتائج">
      <span>عرض <b>{count(from)}–{count(to)}</b> من <b>{count(total)}</b></span>
      <span style={{ flex: 1 }} />
      {pages > 1 && (
        <div className="sm-pager__pages">
          <button type="button" className="sm-pager__p" aria-label="السابق" disabled={page === 0} onClick={() => onPage(page - 1)}>
            <ChevronRight size={14} {...ic} />
          </button>
          {shown.map(n => (
            <button key={n} type="button" className="sm-pager__p" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>
              {count(n + 1)}
            </button>
          ))}
          <button type="button" className="sm-pager__p" aria-label="التالي" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
            <ChevronLeft size={14} {...ic} />
          </button>
        </div>
      )}
    </nav>
  )
}

export function Empty({ icon, title, text, children }: { icon: ReactNode; title: ReactNode; text?: string; children?: ReactNode }) {
  return (
    <div className="sm-empty">
      <span className="sm-empty__icon">{icon}</span>
      <div className="sm-empty__title">{title}</div>
      {text && <div className="sm-empty__text">{text}</div>}
      {children}
    </div>
  )
}
