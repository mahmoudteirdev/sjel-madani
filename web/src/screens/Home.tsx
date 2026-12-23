import { useState } from 'react'
import type { IndexStats } from '../db/protocol.ts'
import { ago, compact, count, results } from '../ui/format.ts'
import type { Recent } from '../ui/recent.ts'
import { shownId } from '../ui/settings.ts'
import { useCan } from '../auth/session.ts'
import { SearchBar } from '../ui/SearchBar.tsx'

interface Props {
  stats: IndexStats | null
  recent: Recent[]
  smart: boolean
  onSmartChange: (smart: boolean) => void
  onSearch: (query: string, smart: boolean) => void
  onSearchEmployees: (query: string, smart: boolean) => void
  onClearRecent: () => void
}

export function Home(p: Props) {
  const [scope, setScope] = useState<'people' | 'employees'>('people')
  const can = useCan()
  return (
    <main className="app-page" style={{ flex: 1, width: '100%', maxWidth: 1200, margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <section className="sm-hero" style={{ padding: 'var(--space-10) clamp(20px, 4vw, 40px)' }}>
        <h1 className="sm-hero__title">ابحث في السجل المدني</h1>
        {scope === 'people'
          ? <SearchBar key="people" smart={p.smart} onSmartChange={p.onSmartChange} onSubmit={q => p.onSearch(q, p.smart)} />
          : <SearchBar
              key="employees" smart={p.smart} onSmartChange={p.onSmartChange} onSubmit={q => p.onSearchEmployees(q, p.smart)}
              label="بحث بالاسم أو الرقم الوظيفي أو رقم الهوية" placeholder="الاسم، الرقم الوظيفي، أو رقم الهوية" validate={() => null}
            />}
        {can('employees') && <div className="sm-chips sm-chips--on-navy" role="group" aria-label="نطاق البحث">
          <button type="button" className="sm-chip" aria-pressed={scope === 'people'} onClick={() => setScope('people')}>
            المواطنون
            {p.stats && <span className="sm-chip__count sm-num">{compact(p.stats.people)}</span>}
          </button>
          <button type="button" className="sm-chip" aria-pressed={scope === 'employees'} onClick={() => setScope('employees')}>
            الموظفون
            {p.stats && <span className="sm-chip__count sm-num">{count(p.stats.employees)}</span>}
          </button>
        </div>}
      </section>

      <RecentPanel recent={p.recent} onSearch={p.onSearch} onClear={p.onClearRecent} />
      {p.stats && <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>آخر تحديث للبيانات <span className="sm-mono">{p.stats.builtAt.slice(0, 10)}</span></p>}
    </main>
  )
}

function RecentPanel({ recent, onSearch, onClear }: { recent: Recent[]; onSearch: Props['onSearch']; onClear: () => void }) {
  return (
    <section className="sm-panel" aria-labelledby="recent-title">
      <div className="sm-panel__head">
        <h2 className="sm-panel__title" id="recent-title">عمليات البحث الأخيرة</h2>
        <span style={{ flex: 1 }} />
        {recent.length > 0 && <button type="button" className="sm-btn sm-btn--ghost sm-btn--sm" onClick={onClear}>مسح السجل</button>}
      </div>
      {recent.length === 0 ? (
        <p className="body-sm" style={{ margin: 0, padding: 'var(--space-4)', color: 'var(--ink-subtle)' }}>لا توجد عمليات بحث بعد.</p>
      ) : (
        <div className="sm-list">
          {recent.map(r => (
            <button
              key={`${r.q}|${r.smart}`}
              type="button"
              className="sm-li"
              style={{ border: 0, borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'start', width: '100%', font: 'inherit', color: 'inherit' }}
              onClick={() => onSearch(r.q, r.smart)}
            >
              <span className="sm-li__main">
                {r.kind === 'id'
                  ? <span className="sm-mono" style={{ textAlign: 'end' }}>{shownId(r.q.replace(/\s/g, ''))}</span>
                  : <span>{r.q}</span>}
              </span>
              <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{r.smart ? '' : 'مطابقة حرفية · '}{results(r.total)} · {ago(r.at)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
