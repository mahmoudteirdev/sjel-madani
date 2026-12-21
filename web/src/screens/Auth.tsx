// First run, sign-in, the idle lock and choosing a new password (Phase 2, tasks 1 and 5).
import { CircleAlert, Clock, Database, Eye, EyeOff, Info, KeyRound, LockKeyhole, LogIn, LogOut, ShieldAlert, UserPlus, WifiOff } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { changePassword, createUser, login, MIN_PASSWORD, ROLE_TEXT, type LoginResult, type PublicUser } from '../auth/accounts.ts'
import { minutes as minutesText } from '../ui/format.ts'
import { useDevice } from '../ui/settings.ts'
import { IndexPanel, type IndexProps } from './Home.tsx'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000))

function loginError(r: Exclude<LoginResult, { ok: true }>, now = Date.now()) {
  if (r.error === 'locked') return r.reason === 'unusual'
    ? 'قُفل الحساب تلقائيًا بعد نشاط غير معتاد. اطلب من مدير النظام فتحه.'
    : 'الحساب مقفل. اطلب من مدير النظام فتحه.'
  if (r.error === 'tempLocked') return `قُفل الحساب بعد محاولات خاطئة متتالية. حاول بعد ${minutes(r.until - now)} دقيقة.`
  return `اسم المستخدم أو كلمة المرور غير صحيحة. ${r.left === 1 ? 'بقيت محاولة واحدة' : r.left === 2 ? 'بقيت محاولتان' : `بقيت ${r.left} محاولات`} قبل قفل الحساب 15 دقيقة.`
}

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
          {shown ? <EyeOff size={16} {...ic} /> : <Eye size={16} {...ic} />}
        </button>
      </span>
      {error && <span className="sm-field__error" role="alert" id={`${id}-error`}><CircleAlert size={12} {...ic} />{error}</span>}
    </div>
  )
}

function Text({ label, value, onChange, autoComplete, latin, hint }: {
  label: string; value: string; onChange: (v: string) => void; autoComplete: string; latin?: boolean; hint?: string
}) {
  return (
    <label className="sm-field" style={{ width: '100%' }}>
      <span className="sm-field__label">{label}</span>
      <span className="sm-input"><input value={value} onChange={e => onChange(e.target.value)} autoComplete={autoComplete} dir={latin ? 'ltr' : undefined} spellCheck={false} /></span>
      {hint && <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{hint}</span>}
    </label>
  )
}

const Mark = () => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
    <span className="sm-mark auth-mark">س</span>
    <span style={{ display: 'flex', flexDirection: 'column' }}>
      <b style={{ fontSize: 18 }}>سجل مدني</b>
      <span className="caption auth-latin">Sjel Madani</span>
    </span>
  </div>
)

/** The navy side panel of the sign-in and first-run screens. */
function Side({ children }: { children?: ReactNode }) {
  const { idleMinutes } = useDevice()
  return (
    <aside className="auth-side">
      <Mark />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <h2 className="sm-hero__title">البحث في السجل المدني ودليل الموظفين</h2>
        <p className="sm-hero__sub">للاستخدام الرسمي فقط. كل عملية اطلاع على سجل تُحفظ باسم المستخدم ووقتها.</p>
      </div>
      <div className="body-sm auth-points">
        <span><WifiOff size={16} {...ic} />يعمل دون اتصال من قاعدة بيانات محلية</span>
        <span><Clock size={16} {...ic} />تُقفل الجلسة بعد {minutesText(idleMinutes)} من الخمول</span>
        {children}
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
    const r = await login(username, password)
    setBusy(false)
    if (r.ok) onSignedIn(r.user)
    else { setError(loginError(r)); setPassword('') }
  }
  return (
    <div className="auth-page">
      <Side />
      <main className="auth-main">
        <form className="auth-form" onSubmit={submit} noValidate>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
            <h1 className="title-lg" style={{ margin: 0 }}>تسجيل الدخول</h1>
            <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>استخدم الحساب الذي أنشأه لك مدير النظام.</p>
          </div>
          {notice && <div role="alert" className="auth-notice"><ShieldAlert size={16} {...ic} /><span>{notice}</span></div>}
          <Text label="اسم المستخدم" value={username} onChange={setUsername} autoComplete="username" latin />
          <Password label="كلمة المرور" value={password} onChange={setPassword} error={error} autoComplete="current-password" />
          <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg" style={{ width: '100%' }} disabled={busy}><LogIn size={18} {...ic} />دخول</button>
          <div className="caption auth-hint"><Info size={14} {...ic} /><span>نسيت كلمة المرور؟ يعيد تعيينها مدير النظام من شاشة المستخدمين.</span></div>
        </form>
      </main>
    </div>
  )
}

/** The idle lock: only the password, or sign out. What was on screen comes back after it. */
export function Lock({ user, onUnlocked, onSignOut }: { user: PublicUser; onUnlocked: (u: PublicUser) => void; onSignOut: (notice?: string) => void }) {
  const { idleMinutes } = useDevice()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) { setError('أدخل كلمة المرور للمتابعة.'); return }
    setBusy(true)
    const r = await login(user.username, password)
    setBusy(false)
    if (r.ok) onUnlocked(r.user)
    else if (r.error === 'wrong') { setError(loginError(r)); setPassword('') }
    else onSignOut(loginError(r)) // locked meanwhile: back to the sign-in screen with the reason
  }
  return (
    <div className="auth-lock">
      <div aria-hidden="true" className="auth-lock__grid" />
      <form className="sm-panel auth-lock__card" role="dialog" aria-modal="true" aria-labelledby="lock-t" onSubmit={submit} noValidate>
        <span className="sm-avatar sm-avatar--lg" style={{ borderRadius: '50%' }}>{user.name.trim()[0]}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
          <h1 id="lock-t" className="title" style={{ margin: 0 }}>الجلسة مقفلة</h1>
          <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>
            {user.name} · {ROLE_TEXT[user.role]}. قُفلت بعد {minutesText(idleMinutes)} من الخمول لحماية البيانات المعروضة.
          </p>
        </div>
        <Password label="كلمة المرور" value={password} onChange={setPassword} error={error} autoComplete="current-password" autoFocus placeholder="أدخل كلمة المرور للمتابعة" />
        <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg" style={{ width: '100%' }} disabled={busy}><LockKeyhole size={18} {...ic} />متابعة الجلسة</button>
        <button type="button" className="sm-btn sm-btn--ghost" onClick={() => onSignOut()}><LogOut size={16} {...ic} />تسجيل الخروج</button>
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
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password !== again) { setError('كلمتا المرور غير متطابقتين.'); return }
    try { onDone(await changePassword(user.id, password)) } catch (x) { setError((x as Error).message) }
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
          <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg" style={{ width: '100%' }}><KeyRound size={18} {...ic} />حفظ والمتابعة</button>
          <button type="button" className="sm-btn sm-btn--ghost" onClick={onSignOut}><LogOut size={16} {...ic} />تسجيل الخروج</button>
        </form>
      </main>
    </div>
  )
}

/** First run on this device: the index, then the first admin account. */
export function Setup({ index, onCreated }: { index: Omit<IndexProps, 'canUpdate'>; onCreated: (u: PublicUser) => void }) {
  const ready = index.status?.ready === true
  const [step, setStep] = useState<1 | 2>(ready ? 2 : 1)
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password !== again) { setError('كلمتا المرور غير متطابقتين.'); return }
    try { onCreated(await createUser({ name, username, password, role: 'admin', mustChange: false, signedIn: true })) } catch (x) { setError((x as Error).message) }
  }
  const stepMark = (n: 1 | 2, label: string) => (
    <li className="auth-step" aria-current={step === n ? 'step' : undefined}>
      <span className="auth-step__n">{n}</span>{label}
    </li>
  )
  return (
    <div className="auth-page">
      <Side />
      <main className="auth-main">
        <div className="auth-form auth-form--wide">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
            <span className="caption" style={{ color: 'var(--ink-subtle)' }}>سجل مدني · الإعداد الأول</span>
            <ol className="auth-steps" aria-label="خطوات الإعداد">{stepMark(1, 'الفهرس')}{stepMark(2, 'حساب المدير')}</ol>
          </div>
          {step === 1 ? (
            <>
              <h1 className="title-lg" style={{ margin: 0 }}><Database size={22} {...ic} /> استيراد الفهرس</h1>
              <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>
                اختر ملف الفهرس <span className="sm-mono">sjel-index.sqlite</span> المبني من قاعدة بيانات السجل. يبقى على هذا الجهاز ولا يُرفع إلى أي مكان.
              </p>
              <IndexPanel {...index} canUpdate />
              <button type="button" className="sm-btn sm-btn--primary sm-btn--lg" disabled={!ready} onClick={() => setStep(2)}>التالي: حساب المدير</button>
            </>
          ) : (
            <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              <h1 className="title-lg" style={{ margin: 0 }}>حساب مدير النظام</h1>
              <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>
                المدير ينشئ حسابات الموظفين ويحدد أدوارهم ويطّلع على سجل الاطلاع.
              </p>
              <Text label="الاسم الكامل" value={name} onChange={setName} autoComplete="name" />
              <Text label="اسم المستخدم" value={username} onChange={setUsername} autoComplete="username" latin hint="أحرف لاتينية صغيرة وأرقام و . _ - ، مثل mahmoud.a" />
              <Password label="كلمة المرور" value={password} onChange={setPassword} autoComplete="new-password" />
              <Password label="تأكيد كلمة المرور" value={again} onChange={setAgain} error={error} autoComplete="new-password" />
              <div role="note" className="auth-notice auth-notice--warning">
                <ShieldAlert size={16} {...ic} />
                <span>
                  الحسابات محفوظة في هذا المتصفح على هذا الجهاز فقط. إن نُسيت كلمة مرور آخر مدير فلا سبيل لاستعادتها: يلزم مسح بيانات التطبيق
                  واستيراد الفهرس من جديد، ويضيع معها سجل الاطلاع. الدخول يمنع الاستخدام العادي، لكن ملف الفهرس نفسه غير مشفّر.
                </span>
              </div>
              <button type="submit" className="sm-btn sm-btn--primary sm-btn--lg"><UserPlus size={18} {...ic} />إنشاء الحساب والبدء</button>
              {!ready && <button type="button" className="sm-btn sm-btn--ghost" onClick={() => setStep(1)}>رجوع إلى الفهرس</button>}
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
