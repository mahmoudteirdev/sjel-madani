// Sign-in, the idle lock and choosing a new password (Phase 2, tasks 1 and 5).
import { EyeIcon, EyeSlashIcon, ShieldWarningIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useId, useState, type FormEvent } from 'react'
import { loginError, MIN_PASSWORD, ROLE_TEXT, type PublicUser } from '../auth/accounts.ts'
import { db } from '../db/client.ts'
import { minutes as minutesText } from '../ui/format.ts'
import { useDevice } from '../ui/settings.ts'

const ic = { 'aria-hidden': true } as const

function Password({ label, value, onChange, error, autoComplete, autoFocus, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; error?: string | null; autoComplete: string; autoFocus?: boolean; placeholder?: string
}) {
  const [shown, setShown] = useState(false)
  const id = useId()
  // A div, not a <label> around everything: the show/hide button must not become part of the field's name.
  return (
    <div className="sm-field" style={{ width: '100%' }}>
      <label className="sm-field__label" htmlFor={id}>{label}</label>
      <span className={`sm-input${error ? ' sm-input--invalid' : ''}`}>
        <input id={id} type={shown ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} autoComplete={autoComplete}
          autoFocus={autoFocus} placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} dir="ltr" />
        <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon sm-btn--sm" aria-label={shown ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
          aria-pressed={shown} onClick={() => setShown(s => !s)}>
          {shown ? <EyeSlashIcon size={16} {...ic} /> : <EyeIcon size={16} {...ic} />}
        </button>
      </span>
      {error && <span className="sm-field__error" role="alert" id={`${id}-error`}><WarningCircleIcon size={12} {...ic} />{error}</span>}
    </div>
  )
}

function Text({ label, value, onChange, autoComplete }: {
  label: string; value: string; onChange: (v: string) => void; autoComplete: string
}) {
  return (
    <label className="sm-field" style={{ width: '100%' }}>
      <span className="sm-field__label">{label}</span>
      <span className="sm-input"><input value={value} onChange={e => onChange(e.target.value)} autoComplete={autoComplete} dir="ltr" spellCheck={false} /></span>
    </label>
  )
}

const Mark = () => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
    <span className="sm-mark auth-mark">س</span>
    <span style={{ display: 'flex', flexDirection: 'column' }}>
      <b style={{ fontSize: 'var(--text-lg)' }}>سجل مدني</b>
      <span className="caption auth-latin">Sjel Madani</span>
    </span>
  </div>
)

/** The navy side panel of the sign-in screens. */
function Side() {
  const { idleMinutes } = useDevice()
  return (
    <aside className="auth-side">
      <Mark />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <h2 className="sm-hero__title">البحث في السجل المدني ودليل الموظفين</h2>
        <p className="sm-hero__sub">للاستخدام الرسمي فقط. كل عملية اطلاع على سجل تُحفظ باسم المستخدم ووقتها.</p>
      </div>
      <div className="body-sm auth-points">
        <span>تُقفل الجلسة بعد {minutesText(idleMinutes)} من الخمول</span>
      </div>
    </aside>
  )
}

export function Login({ notice, onSignedIn }: { notice?: string | null; onSignedIn: (u: PublicUser) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) { setError('اكتب اسم المستخدم وكلمة المرور.'); return }
    setBusy(true)
    try {
      const r = await db.login(username, password)
      if (r.ok) onSignedIn(r.user)
      else { setError(loginError(r)); setPassword('') }
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth-page">
      <Side />
      <main className="auth-main">
        <form className="auth-form" onSubmit={submit} noValidate>
          <h1 className="title-lg" style={{ margin: 0 }}>تسجيل الدخول</h1>
          {notice && <div role="alert" className="auth-notice"><ShieldWarningIcon size={16} {...ic} /><span>{notice}</span></div>}
          <Text label="اسم المستخدم" value={username} onChange={setUsername} autoComplete="username" />
          <Password label="كلمة المرور" value={password} onChange={setPassword} error={error} autoComplete="current-password" />
          <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg" style={{ width: '100%' }} disabled={busy}>دخول</button>
          <p className="caption auth-hint">نسيت كلمة المرور؟ يعيد تعيينها مدير النظام.</p>
        </form>
      </main>
    </div>
  )
}

/** The lock: only the password, or sign out. What was on screen comes back after it. ended: the server ended the session. */
export function Lock({ user, ended, onUnlocked, onSignOut }: { user: PublicUser; ended: boolean; onUnlocked: (u: PublicUser) => void; onSignOut: (notice?: string) => void }) {
  const { idleMinutes } = useDevice()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) { setError('أدخل كلمة المرور للمتابعة.'); return }
    setBusy(true)
    try {
      const r = await db.login(user.username, password)
      if (r.ok) onUnlocked(r.user)
      else if (r.error === 'wrong') { setError(loginError(r)); setPassword('') }
      else onSignOut(loginError(r)) // locked meanwhile: back to the sign-in screen with the reason
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth-lock">
      <form className="sm-panel auth-lock__card" role="dialog" aria-modal="true" aria-labelledby="lock-t" onSubmit={submit} noValidate>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
          <h1 id="lock-t" className="title" style={{ margin: 0 }}>الجلسة مقفلة</h1>
          <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>
            {user.name} · {ROLE_TEXT[user.role]}. {ended ? 'انتهت جلستك على الخادم.' : <>قُفلت بعد {minutesText(idleMinutes)} من الخمول لحماية البيانات المعروضة.</>}
          </p>
        </div>
        <Password label="كلمة المرور" value={password} onChange={setPassword} error={error} autoComplete="current-password" autoFocus placeholder="أدخل كلمة المرور للمتابعة" />
        <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg" style={{ width: '100%' }} disabled={busy}>متابعة الجلسة</button>
        <button type="button" className="sm-btn sm-btn--ghost" onClick={() => onSignOut()}>تسجيل الخروج</button>
        <span className="caption" style={{ color: 'var(--ink-subtle)' }}>عملك محفوظ: نتائج البحث الأخيرة تعود كما كانت.</span>
      </form>
    </div>
  )
}

/** After an admin set the password (a new account or a reset): the user picks their own before going on. */
export function ChangePassword({ user, onDone, onSignOut }: { user: PublicUser; onDone: (u: PublicUser) => void; onSignOut: () => void }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password !== again) { setError('كلمتا المرور غير متطابقتين.'); return }
    setBusy(true)
    try { onDone(await db.password(password)) } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  return (
    <div className="auth-page">
      <Side />
      <main className="auth-main">
        <form className="auth-form" onSubmit={submit} noValidate>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
            <h1 className="title-lg" style={{ margin: 0 }}>اختر كلمة مرور جديدة</h1>
            <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>
              {user.name}، عيّن مدير النظام كلمة مرورك. اختر كلمة مرور خاصة بك ({MIN_PASSWORD} أحرف على الأقل) لا يعرفها غيرك.
            </p>
          </div>
          <Password label="كلمة المرور الجديدة" value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
          <Password label="تأكيد كلمة المرور" value={again} onChange={setAgain} error={error} autoComplete="new-password" />
          <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg" style={{ width: '100%' }} disabled={busy}>حفظ والمتابعة</button>
          <button type="button" className="sm-btn sm-btn--ghost" onClick={onSignOut}>تسجيل الخروج</button>
        </form>
      </main>
    </div>
  )
}
