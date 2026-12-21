import { Briefcase, ChevronRight, Command, Ellipsis, LayoutDashboard, LockKeyhole, LogOut, Moon, Sun, Users } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Status } from '../db/protocol.ts'
import { compact } from './format.ts'
import type { Theme } from './theme.ts'
import { canSee, ROLE_TEXT } from '../auth/accounts.ts'
import { useUser } from '../auth/session.ts'

export type Screen = 'home' | 'results' | 'employees' | 'bulk' | 'household' | 'family' | 'dups' | 'geo' | 'metrics' | 'admin' | 'exports'
const ADMIN_SCREENS: Screen[] = ['admin', 'dups', 'metrics']

interface Props {
  screen: Screen
  onNavigate: (s: Screen) => void
  status: Status | null
  lastMs: number | null
  theme: Theme
  onToggleTheme: () => void
  onOpenPalette: () => void
  onLock: () => void
  onSignOut: () => void
}

// الشاشات غير المبنية بعد (المرحلة 2) تظهر معطّلة حسب المواصفات: ink-disabled و aria-disabled.
const later = (l: string) => <a aria-disabled="true" title="قريبًا">{l}</a>

const problemText = (s: Status) => (s.ready ? '' : s.problem === 'locked' ? 'مفتوح في تبويب آخر' : s.problem === 'unsupported' ? 'التخزين غير مدعوم'
  : s.problem === 'outdated' ? 'الفهرس قديم الصيغة' : 'لا يوجد فهرس')

export function TopBar({ screen, onNavigate, status, lastMs, theme, onToggleTheme, onOpenPalette, onLock, onSignOut }: Props) {
  const user = useUser()
  const link = (s: Screen, label: string, icon?: ReactNode) => canSee(user.role, s) && (
    <a
      href="/"
      aria-current={screen === s || (s === 'results' && (screen === 'bulk' || screen === 'household' || screen === 'family' || screen === 'geo')) || (s === 'admin' && ADMIN_SCREENS.includes(screen)) ? 'page' : undefined}
      onClick={e => { e.preventDefault(); onNavigate(s) }}
    >
      {icon}{label}
    </a>
  )
  const themeButton = (
    <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon" aria-label="تبديل المظهر" onClick={onToggleTheme}>
      {theme === 'dark' ? <Sun size={18} strokeWidth={1.75} aria-hidden /> : <Moon size={18} strokeWidth={1.75} aria-hidden />}
    </button>
  )
  return (
    <>
    <header className="sm-webbar app-webbar" style={{ flexWrap: 'wrap', height: 'auto', minHeight: 'var(--topbar-h)', rowGap: 'var(--space-2)', paddingBlock: 'var(--space-2)' }}>
      <div className="sm-nav__brand" style={{ padding: 0 }}>
        <span className="sm-mark" aria-hidden="true">س</span>
        <span className="sm-wordmark"><b>سجل مدني</b><span>Sjel Madani</span></span>
      </div>
      <nav className="sm-webbar__nav" aria-label="التنقل الرئيسي" style={{ flexWrap: 'wrap' }}>
        {link('home', 'الرئيسية')}
        {link('results', 'المواطنون')}
        {link('employees', 'الموظفون')}
        {link('exports', 'التصدير')}
        {link('admin', 'الإدارة')}
        {later('الإعدادات')}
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
problemText(status)}</span>
      )}
      <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon" aria-label="بحث سريع" aria-keyshortcuts="Control+K Meta+K" title="بحث سريع (Ctrl K)" onClick={onOpenPalette}>
        <Command size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {themeButton}
      <Account onLock={onLock} onSignOut={onSignOut} />
    </header>

    {/* Phone (≤640px, spec step 8): a short bar on top and the main navigation at the bottom. */}
    <header className="sm-phone__bar phone-bar">
      {screen === 'home' ? (
        <>
          <span className="sm-mark" aria-hidden="true" style={{ width: 28, height: 28, fontSize: 14 }}>س</span>
          <b className="phone-bar__title">سجل مدني</b>
        </>
      ) : (
        <>
          <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon" aria-label="رجوع" onClick={() => onNavigate('home')}>
            <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
          </button>
          <b className="phone-bar__title">{screen === 'employees' ? 'الموظفون' : screen === 'bulk' ? 'البحث الجماعي' : screen === 'household' ? 'سكان المنزل' : screen === 'family' ? 'روابط العائلة' : screen === 'dups' ? 'كشف التكرار' : screen === 'geo' ? 'المستكشف الجغرافي' : screen === 'metrics' ? 'مؤشرات النجاح' : screen === 'admin' ? 'الإدارة' : screen === 'exports' ? 'سجل التصدير' : 'المواطنون'}</b>
        </>
      )}
      <span style={{ flex: 1 }} />
      {status === null ? (
        <span className="sm-status" style={{ fontSize: 12 }}><span className="sm-status__dot" />جارٍ الفتح</span>
      ) : status.ready ? (
        <span className="sm-status" style={{ fontSize: 12 }} title="الفهرس المحلي جاهز للبحث دون اتصال"><span className="sm-status__dot" />دون اتصال</span>
      ) : (
        <span className="sm-status sm-status--danger" style={{ fontSize: 12 }}><span className="sm-status__dot" />{problemText(status)}</span>
      )}
      {themeButton}
      <Account onLock={onLock} onSignOut={onSignOut} />
    </header>
    <nav className="phone-nav" aria-label="التنقل السفلي">
      {link('home', 'الرئيسية', <LayoutDashboard size={20} strokeWidth={1.75} aria-hidden />)}
      {link('results', 'المواطنون', <Users size={20} strokeWidth={1.75} aria-hidden />)}
      {link('employees', 'الموظفون', <Briefcase size={20} strokeWidth={1.75} aria-hidden />)}
      <a aria-disabled="true" title="قريبًا"><Ellipsis size={20} strokeWidth={1.75} aria-hidden />المزيد</a>
    </nav>
    </>
  )
}

/** The signed-in user: name and role, «قفل الجلسة» and «تسجيل الخروج». */
function Account({ onLock, onSignOut }: { onLock: () => void; onSignOut: () => void }) {
  const user = useUser()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus() } }
    addEventListener('pointerdown', onDown)
    addEventListener('keydown', onKey)
    return () => { removeEventListener('pointerdown', onDown); removeEventListener('keydown', onKey) }
  }, [open])
  const pick = (f: () => void) => () => { setOpen(false); f() }
  return (
    <div className="app-user" ref={ref}>
      <button type="button" className="app-user__button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="sm-avatar" aria-hidden="true">{user.name.trim()[0]}</span>
        <span className="app-user__text"><span className="app-sr">الحساب: </span><b>{user.name}</b> <span>{ROLE_TEXT[user.role]}</span></span>
      </button>
      {open && (
        <div className="sm-panel app-user__menu">
          <div className="app-user__who"><b>{user.name}</b><span className="caption">{ROLE_TEXT[user.role]} · <span className="sm-mono">{user.username}</span></span></div>
          <button type="button" className="sm-btn sm-btn--ghost" onClick={pick(onLock)}><LockKeyhole size={16} strokeWidth={1.75} aria-hidden />قفل الجلسة</button>
          <button type="button" className="sm-btn sm-btn--ghost" onClick={pick(onSignOut)}><LogOut size={16} strokeWidth={1.75} aria-hidden />تسجيل الخروج</button>
        </div>
      )}
    </div>
  )
}
