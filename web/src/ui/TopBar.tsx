import { BriefcaseIcon, CaretRightIcon, CommandIcon, DotsThreeIcon, MoonIcon, SquaresFourIcon, SunIcon, UsersIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useOnline } from '../db/client.ts'
import type { Theme } from './settings.ts'
import { canSee, ROLE_TEXT } from '../auth/accounts.ts'
import { useUser } from '../auth/session.ts'

export type Screen = 'home' | 'results' | 'employees' | 'bulk' | 'household' | 'family' | 'dups' | 'geo' | 'metrics' | 'admin' | 'exports' | 'settings'
const ADMIN_SCREENS: Screen[] = ['admin', 'dups', 'metrics']

interface Props {
  screen: Screen
  onNavigate: (s: Screen) => void
  theme: Theme
  onToggleTheme: () => void
  onOpenPalette: () => void
  onLock: () => void
  onSignOut: () => void
}

export function TopBar({ screen, onNavigate, theme, onToggleTheme, onOpenPalette, onLock, onSignOut }: Props) {
  const user = useUser()
  const online = useOnline()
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
      {theme === 'dark' ? <SunIcon size={18} aria-hidden /> : <MoonIcon size={18} aria-hidden />}
    </button>
  )
  return (
    <>
    <header className="sm-webbar app-webbar" style={{ flexWrap: 'wrap', height: 'auto', minHeight: 'var(--topbar-h)', rowGap: 'var(--space-2)', paddingBlock: 'var(--space-2)' }}>
      <div className="sm-nav__brand" style={{ padding: 0 }}>
        <span className="sm-mark" aria-hidden="true">س</span>
        <span className="sm-wordmark"><b>سجل مدني</b></span>
      </div>
      <nav className="sm-webbar__nav" aria-label="التنقل الرئيسي" style={{ flexWrap: 'wrap' }}>
        {link('home', 'الرئيسية')}
        {link('results', 'المواطنون')}
        {link('employees', 'الموظفون')}
        {link('exports', 'التصدير')}
        {link('admin', 'الإدارة')}
        {link('settings', 'الإعدادات')}
      </nav>
      <span style={{ flex: 1 }} />
      <span className={`sm-status${online ? '' : ' sm-status--danger'}`} role="status"><span className="sm-status__dot" />{online ? 'متصل' : 'لا يوجد اتصال'}</span>
      <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon" aria-label="بحث سريع" aria-keyshortcuts="Control+K Meta+K" title="بحث سريع (Ctrl K)" onClick={onOpenPalette}>
        <CommandIcon size={18} aria-hidden />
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
            <CaretRightIcon size={20} aria-hidden />
          </button>
          <b className="phone-bar__title">{screen === 'employees' ? 'الموظفون' : screen === 'bulk' ? 'البحث الجماعي' : screen === 'household' ? 'سكان المنزل' : screen === 'family' ? 'روابط العائلة' : screen === 'dups' ? 'كشف التكرار' : screen === 'geo' ? 'المستكشف الجغرافي' : screen === 'metrics' ? 'مؤشرات النجاح' : screen === 'admin' ? 'الإدارة' : screen === 'exports' ? 'سجل التصدير' : screen === 'settings' ? 'الإعدادات' : 'المواطنون'}</b>
        </>
      )}
      <span style={{ flex: 1 }} />
      {!online && <span className="sm-status sm-status--danger"><span className="sm-status__dot" />لا يوجد اتصال</span>}
      {themeButton}
      <Account onLock={onLock} onSignOut={onSignOut} />
    </header>
    <nav className="phone-nav" aria-label="التنقل السفلي">
      {link('home', 'الرئيسية', <SquaresFourIcon size={20} aria-hidden />)}
      {link('results', 'المواطنون', <UsersIcon size={20} aria-hidden />)}
      {link('employees', 'الموظفون', <BriefcaseIcon size={20} aria-hidden />)}
      {/* «المزيد» is the settings page; on phones it also leads to the export log. */}
      {link('settings', 'المزيد', <DotsThreeIcon size={20} aria-hidden />)}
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
        <span className="app-user__text"><span className="app-sr">الحساب: </span><b>{user.name}</b><span className="app-sr"> {ROLE_TEXT[user.role]}</span></span>
      </button>
      {open && (
        <div className="sm-panel app-user__menu">
          <div className="app-user__who"><b>{user.name}</b><span className="caption">{ROLE_TEXT[user.role]} · <span className="sm-mono">{user.username}</span></span></div>
          <button type="button" className="sm-btn sm-btn--ghost" onClick={pick(onLock)}>قفل الجلسة</button>
          <button type="button" className="sm-btn sm-btn--ghost" onClick={pick(onSignOut)}>تسجيل الخروج</button>
        </div>
      )}
    </div>
  )
}
