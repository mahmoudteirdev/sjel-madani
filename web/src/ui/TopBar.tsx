import { Moon, Sun } from 'lucide-react'
import type { Status } from '../db/protocol.ts'
import { compact } from './format.ts'
import type { Theme } from './theme.ts'

export type Screen = 'home' | 'results'

interface Props {
  screen: Screen
  onNavigate: (s: Screen) => void
  status: Status | null
  lastMs: number | null
  theme: Theme
  onToggleTheme: () => void
}

// الشاشات غير المبنية بعد (المرحلة 2) تظهر معطّلة حسب المواصفات: ink-disabled و aria-disabled.
const LATER = ['الموظفون', 'التصدير', 'الإدارة', 'الإعدادات']

export function TopBar({ screen, onNavigate, status, lastMs, theme, onToggleTheme }: Props) {
  const link = (s: Screen, label: string) => (
    <a
      href="/"
      aria-current={screen === s ? 'page' : undefined}
      onClick={e => { e.preventDefault(); onNavigate(s) }}
    >
      {label}
    </a>
  )
  return (
    <header className="sm-webbar" style={{ flexWrap: 'wrap', height: 'auto', minHeight: 'var(--topbar-h)', rowGap: 'var(--space-2)', paddingBlock: 'var(--space-2)' }}>
      <div className="sm-nav__brand" style={{ padding: 0 }}>
        <span className="sm-mark" aria-hidden="true">س</span>
        <span className="sm-wordmark"><b>سجل مدني</b><span>Sjel Madani</span></span>
      </div>
      <nav className="sm-webbar__nav" aria-label="التنقل الرئيسي" style={{ flexWrap: 'wrap' }}>
        {link('home', 'الرئيسية')}
        {link('results', 'المواطنون')}
        {LATER.map(l => <a key={l} aria-disabled="true">{l}</a>)}
      </nav>
      <span style={{ flex: 1 }} />
      {status === null ? (
        <span className="sm-status"><span className="sm-status__dot" />جارٍ فتح الفهرس</span>
      ) : status.ready ? (
        <span className="sm-status" title="الفهرس المحلي جاهز للبحث دون اتصال">
          <span className="sm-status__dot" />الفهرس جاهز
          <span className="sm-status__meta"><span className="sm-num">{compact(status.people)}</span>{lastMs !== null && <> · <span className="sm-num">{Math.round(lastMs)} ms</span></>}</span>
        </span>
      ) : (
        <span className="sm-status sm-status--danger"><span className="sm-status__dot" />{
          status.problem === 'locked' ? 'مفتوح في تبويب آخر' : status.problem === 'unsupported' ? 'التخزين غير مدعوم'
            : status.problem === 'outdated' ? 'الفهرس قديم الصيغة' : 'لا يوجد فهرس'}</span>
      )}
      <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon" aria-label="تبديل المظهر" onClick={onToggleTheme}>
        {theme === 'dark' ? <Sun size={18} strokeWidth={1.75} aria-hidden /> : <Moon size={18} strokeWidth={1.75} aria-hidden />}
      </button>
    </header>
  )
}
