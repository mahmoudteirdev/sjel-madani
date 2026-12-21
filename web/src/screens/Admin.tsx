// «الإدارة» (Phase 2, task 2), for the admin only: users, roles and the access log. «كشف التكرار» and
// «مؤشرات النجاح» are tabs of the same area.
import { Check, CircleAlert, ShieldAlert, UserPlus, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { adminUpdate, createUser, listUsers, ROLE_TEXT, ROLES, type PublicUser, type Role } from '../auth/accounts.ts'
import { ACTION_TEXT, idHash, KEEP_DAYS, readLog, recentAlerts, type Action, type Entry } from '../auth/log.ts'
import { useUser } from '../auth/session.ts'
import { count } from '../ui/format.ts'
import { Empty, Pager } from '../ui/Pager.tsx'
import { toast } from '../ui/toast.ts'
import { usePrefs, useTableClass } from '../ui/settings.ts'
import { ExportButton } from '../export/ExportButton.tsx'
import { exportLimit, type Field as ExportField } from '../export/export.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

export type AdminTab = 'users' | 'roles' | 'log' | 'dups' | 'metrics'
const TABS: [AdminTab, string][] = [['users', 'المستخدمون'], ['roles', 'الأدوار والصلاحيات'], ['log', 'سجل الاطلاع'], ['dups', 'كشف التكرار'], ['metrics', 'مؤشرات النجاح']]

/** The tabs of the admin area, shown on each of its pages. */
export function AdminTabs({ current, onTab }: { current: AdminTab; onTab: (t: AdminTab) => void }) {
  return (
    <nav className="sm-tabs admin-tabs" aria-label="أقسام الإدارة">
      {TABS.map(([t, label]) => (
        <a key={t} href="/" className="sm-tab" aria-current={t === current ? 'page' : undefined} onClick={e => { e.preventDefault(); onTab(t) }}>{label}</a>
      ))}
    </nav>
  )
}

export function Admin({ tab, tabs, onSelfChange }: { tab: 'users' | 'roles' | 'log'; tabs: ReactNode; onSelfChange: (u: PublicUser) => void }) {
  return (
    <main className="app-page family-page">
      <div className="app-page__head" style={{ flexWrap: 'wrap' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>الإدارة</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)', flex: 1 }}>المستخدمون، الأدوار، وسجل الاطلاع · للمدير فقط</span>
      </div>
      {tabs}
      {tab === 'users' ? <Users onSelfChange={onSelfChange} /> : tab === 'roles' ? <Roles /> : <Log />}
    </main>
  )
}

// ── المستخدمون ──

const timeText = (t: number) => new Date(t).toLocaleString('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

function status(u: PublicUser, now = Date.now()): { text: string; kind: 'success' | 'danger' | 'warning' | '' } {
  if (u.locked) return { text: u.locked.reason === 'unusual' ? 'مقفل · نشاط غير معتاد' : 'مقفل', kind: 'danger' }
  if (u.lockedUntil && u.lockedUntil > now) return { text: 'مقفل مؤقتًا', kind: 'warning' }
  if (u.mustChange && u.lastLogin === null) return { text: 'بانتظار أول دخول', kind: '' }
  return { text: 'نشط', kind: 'success' }
}

type UserFilter = 'all' | 'active' | 'locked'

function Users({ onSelfChange }: { onSelfChange: (u: PublicUser) => void }) {
  const me = useUser()
  const [users, setUsers] = useState(listUsers)
  const [filter, setFilter] = useState<UserFilter>('all')
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const locked = users.filter(u => u.locked).length
  const shown = users.filter(u => filter === 'all' || (filter === 'locked') === (u.locked !== null))
  const saved = (u: PublicUser, text: string) => {
    setUsers(listUsers())
    setEditing(null)
    if (u.id === me.id) onSelfChange(u)
    toast({ kind: 'success', title: text, text: u.name })
  }
  const chip = (f: UserFilter, label: string, n: number) => (
    <button type="button" className="sm-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}<span className="sm-chip__count sm-num">{count(n)}</span></button>
  )
  const edited = editing && editing !== 'new' ? users.find(u => u.id === editing) : null
  return (
    <div className="admin-split">
      <section className="sm-panel" aria-label="المستخدمون" style={{ minWidth: 0 }}>
        <div className="sm-panel__head" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
          <div className="sm-chips" role="group" aria-label="تصفية المستخدمين">
            {chip('all', 'الكل', users.length)}{chip('active', 'نشط', users.length - locked)}{chip('locked', 'مقفل', locked)}
          </div>
          <span style={{ flex: 1 }} />
          <button type="button" className="sm-btn sm-btn--primary sm-btn--sm" onClick={() => setEditing('new')}><UserPlus size={14} {...ic} />إضافة مستخدم</button>
        </div>
        <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
          <table className="sm-table admin-table">
            <thead><tr><th>المستخدم</th><th>الدور</th><th>آخر دخول</th><th>الحالة</th><th className="sm-col-actions"><span className="app-sr">تعديل</span></th></tr></thead>
            <tbody>
              {shown.map(u => {
                const s = status(u)
                return (
                  <tr key={u.id} aria-selected={editing === u.id} onClick={() => setEditing(u.id)}>
                    <td>
                      <span className="admin-user">
                        <span className="sm-avatar" aria-hidden="true">{u.name.trim()[0]}</span>
                        <span><b>{u.name}</b>{u.id === me.id && <span className="caption" style={{ color: 'var(--ink-subtle)' }}> (أنت)</span>}<br /><span className="sm-mono caption">{u.username}</span></span>
                      </span>
                    </td>
                    <td>{ROLE_TEXT[u.role]}</td>
                    <td>{u.lastLogin ? <span className="sm-num">{timeText(u.lastLogin)}</span> : <span style={{ color: 'var(--ink-subtle)' }}>لم يدخل بعد</span>}</td>
                    <td><span className={`sm-badge${s.kind ? ` sm-badge--${s.kind}` : ''}`}>{s.text}</span></td>
                    <td className="sm-col-actions">
                      <button type="button" className="sm-btn sm-btn--ghost sm-btn--sm" aria-label={`تعديل ${u.name}`} onClick={e => { e.stopPropagation(); setEditing(u.id) }}>تعديل</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      {editing === 'new' && <NewUser onCancel={() => setEditing(null)} onSaved={u => saved(u, 'تمت إضافة المستخدم')} />}
      {edited && <EditUser key={edited.id} user={edited} onCancel={() => setEditing(null)} onSaved={(u, text) => saved(u, text)} />}
    </div>
  )
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="sm-field">
      <span className="sm-field__label">{label}</span>
      {children}
      {hint && <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{hint}</span>}
    </label>
  )
}

const RoleSelect = ({ value, onChange }: { value: Role; onChange: (r: Role) => void }) => (
  <span className="sm-input"><select className="app-select" value={value} onChange={e => onChange(e.target.value as Role)}>
    {ROLES.map(r => <option key={r} value={r}>{ROLE_TEXT[r]}</option>)}
  </select></span>
)

const Error = ({ text }: { text: string | null }) => text ? <span className="sm-field__error" role="alert"><CircleAlert size={12} {...ic} />{text}</span> : null

function NewUser({ onCancel, onSaved }: { onCancel: () => void; onSaved: (u: PublicUser) => void }) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<Role>('clerk')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try { onSaved(await createUser({ name, username, role, password, mustChange: true })) } catch (x) { setError((x as Error).message) }
  }
  return (
    <form className="sm-panel admin-edit" aria-labelledby="new-user-t" onSubmit={submit} noValidate>
      <div className="sm-panel__head"><h2 className="sm-panel__title" id="new-user-t">مستخدم جديد</h2></div>
      <div className="sm-panel__body admin-edit__body">
        <Field label="الاسم الكامل"><span className="sm-input"><input value={name} onChange={e => setName(e.target.value)} autoFocus /></span></Field>
        <Field label="اسم المستخدم" hint="أحرف لاتينية صغيرة وأرقام و . _ -"><span className="sm-input"><input value={username} onChange={e => setUsername(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" /></span></Field>
        <Field label="الدور"><RoleSelect value={role} onChange={setRole} /></Field>
        <Field label="كلمة مرور مؤقتة" hint="يختار المستخدم كلمة مروره عند أول دخول."><span className="sm-input"><input value={password} onChange={e => setPassword(e.target.value)} dir="ltr" autoComplete="new-password" /></span></Field>
        <Error text={error} />
      </div>
      <div className="admin-edit__foot">
        <button type="submit" className="sm-btn sm-btn--primary"><Check size={16} {...ic} />إضافة</button>
        <button type="button" className="sm-btn sm-btn--ghost" onClick={onCancel}>إلغاء</button>
      </div>
    </form>
  )
}

function EditUser({ user, onCancel, onSaved }: { user: PublicUser; onCancel: () => void; onSaved: (u: PublicUser, text: string) => void }) {
  const me = useUser()
  const [name, setName] = useState(user.name)
  const [role, setRole] = useState(user.role)
  const [note, setNote] = useState(user.note)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const run = async (patch: Parameters<typeof adminUpdate>[2], text: string) => {
    setError(null)
    try { onSaved(await adminUpdate(me.id, user.id, patch), text) } catch (x) { setError((x as Error).message) }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run({ name, role, note }, 'تم حفظ التغييرات') }
  return (
    <form className="sm-panel admin-edit" aria-labelledby="edit-user-t" onSubmit={submit} noValidate>
      <div className="sm-panel__head">
        <h2 className="sm-panel__title" id="edit-user-t">{user.name}</h2>
        <span className="sm-mono caption" style={{ color: 'var(--ink-subtle)' }}>{user.username}</span>
      </div>
      <div className="sm-panel__body admin-edit__body">
        {user.locked?.reason === 'unusual' && (
          <div className="auth-notice auth-notice--warning" role="note"><ShieldAlert size={16} {...ic} /><span>قُفل تلقائيًا بعد نشاط غير معتاد. راجع سجل الاطلاع قبل فتحه.</span></div>
        )}
        <Field label="الاسم الكامل"><span className="sm-input"><input value={name} onChange={e => setName(e.target.value)} /></span></Field>
        <Field label="الدور"><RoleSelect value={role} onChange={setRole} /></Field>
        <Field label="ملاحظة المدير"><span className="sm-input admin-note"><textarea value={note} onChange={e => setNote(e.target.value)} rows={2} /></span></Field>
        <div className="admin-edit__group">
          <Field label="كلمة مرور مؤقتة جديدة" hint="يختار المستخدم كلمة مروره عند الدخول التالي.">
            <span className="sm-input"><input value={password} onChange={e => setPassword(e.target.value)} dir="ltr" autoComplete="new-password" /></span>
          </Field>
          <button type="button" className="sm-btn sm-btn--sm" onClick={() => run({ password }, 'تمت إعادة تعيين كلمة المرور').then(() => setPassword(''))}>إعادة تعيين كلمة المرور</button>
        </div>
        <div>
          {user.locked
            ? <button type="button" className="sm-btn sm-btn--sm" onClick={() => run({ locked: false }, 'تم فتح الحساب')}>فتح الحساب</button>
            : user.id !== me.id && <button type="button" className="sm-btn sm-btn--sm sm-btn--danger" onClick={() => run({ locked: true }, 'تم قفل الحساب')}>قفل الحساب</button>}
        </div>
        <Error text={error} />
      </div>
      <div className="admin-edit__foot">
        <button type="submit" className="sm-btn sm-btn--primary"><Check size={16} {...ic} />حفظ التغييرات</button>
        <button type="button" className="sm-btn sm-btn--ghost" onClick={onCancel}>إلغاء</button>
      </div>
    </form>
  )
}

// ── الأدوار والصلاحيات (fixed, from the design's grid) ──

const GRID: [string, ReactNode, ReactNode, ReactNode][] = [
  ['البحث في المواطنين وبطاقة الشخص', true, true, true],
  ['تاريخ الميلاد والعنوان الكامل', true, true, true],
  ['نسخ رقم الهوية', true, true, true],
  ['سكان المنزل وروابط العائلة', true, false, true],
  ['دليل الموظفين وبيانات العمل', false, true, true],
  ['البحث الجماعي', false, true, true],
  ['طباعة بطاقة الشخص', true, true, true],
  ['طباعة كشف المنزل', false, false, true],
  ['تصدير القوائم وسجل التصدير', false, `حتى ${count(exportLimit('hr'))} سجل`, `حتى ${count(exportLimit('admin'))} سجل`],
  ['كشف التكرار ومؤشرات النجاح', false, false, true],
  ['المستخدمون وسجل الاطلاع', false, false, true],
  ['استيراد الفهرس وتحديثه', false, false, true],
]
const mark = (v: ReactNode) => v === true ? <><Check size={16} {...ic} className="admin-yes" /><span className="app-sr">مسموح</span></>
  : v === false ? <><X size={16} {...ic} className="admin-no" /><span className="app-sr">غير مسموح</span></> : v

function Roles() {
  return (
    <section className="sm-panel" aria-label="الأدوار والصلاحيات">
      <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
        <table className="sm-table admin-table admin-roles">
          <thead><tr><th>الصلاحية</th>{ROLES.map(r => <th key={r}>{ROLE_TEXT[r]}</th>)}</tr></thead>
          <tbody>{GRID.map(([label, ...cells]) => <tr key={label}><td>{label}</td>{cells.map((c, i) => <td key={i}>{mark(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className="caption" style={{ margin: 0, padding: 'var(--space-3) var(--space-4)', color: 'var(--ink-subtle)' }}>
        الأدوار ثابتة. استخدام تطبيق الهاتف في الخطوة 7.
      </p>
    </section>
  )
}

// ── سجل الاطلاع ──

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const dateValue = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime() }
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour12: false })
const logFields: ExportField<Entry>[] = [
  { key: 'when', label: 'الوقت والمستخدم', required: true, columns: [{ label: 'الوقت', value: e => `${dateValue(e.t)} ${clock(e.t)}` }, { label: 'المستخدم', value: e => e.userName }] },
  { key: 'action', label: 'العملية', required: true, columns: [{ label: 'العملية', value: e => ACTION_TEXT[e.action] }] },
  { key: 'text', label: 'السجل أو الاستعلام', columns: [{ label: 'السجل أو الاستعلام', value: e => e.text }] },
  { key: 'id', label: 'الهوية (مخفية)', columns: [{ label: 'الهوية', value: e => e.idMask }] },
]
const BADGE: Record<Action, string> = { search: '', view: 'sm-badge--info', copy: 'sm-badge--accent', print: '', export: 'sm-badge--warning', alert: 'sm-badge--danger' }

function Log() {
  const { pageSize } = usePrefs()
  const tableClass = useTableClass()
  const users = useMemo(() => listUsers(), [])
  const [day, setDay] = useState(() => dayStart(Date.now()))
  const [user, setUser] = useState('')
  const [action, setAction] = useState<Action | ''>('')
  const [id, setId] = useState('')
  const [rows, setRows] = useState<Entry[] | null>(null)
  const [alerts, setAlerts] = useState<Entry[]>([])
  const [page, setPage] = useState(0)
  const digits = id.replace(/\s/g, '')
  const idValid = digits === '' || /^\d{9}$/.test(digits)

  useEffect(() => { recentAlerts().then(setAlerts, () => {}) }, [])
  useEffect(() => {
    if (!idValid) return
    let live = true
    ;(async () => {
      const r = await readLog({ day, user: user || undefined, action: action || undefined, idHash: digits ? await idHash(digits) : undefined })
      if (live) { setRows(r); setPage(0) }
    })().catch(() => { if (live) setRows([]) })
    return () => { live = false }
  }, [day, user, action, digits, idValid])

  const [today] = useState(() => dayStart(Date.now()))
  return (
    <>
      {alerts.slice(0, 3).map(a => (
        <div key={a.seq} className="auth-notice auth-notice--danger" role="alert">
          <ShieldAlert size={16} {...ic} />
          <span><b>نشاط غير معتاد:</b> {a.userName} — {a.text} <span className="sm-num">{timeText(a.t)}</span></span>
        </div>
      ))}
      <section className="sm-panel" aria-label="سجل الاطلاع" style={{ minWidth: 0 }}>
        <div className="sm-panel__head admin-filters">
          <Field label="التاريخ">
            <span className="sm-input sm-input--sm"><input type="date" value={dateValue(day)} max={dateValue(today)} onChange={e => e.target.value && setDay(parseDate(e.target.value))} /></span>
          </Field>
          <Field label="المستخدم">
            <span className="sm-input sm-input--sm"><select className="app-select" value={user} onChange={e => setUser(e.target.value)}>
              <option value="">الكل</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select></span>
          </Field>
          <Field label="نوع العملية">
            <span className="sm-input sm-input--sm"><select className="app-select" value={action} onChange={e => setAction(e.target.value as Action | '')}>
              <option value="">الكل</option>
              {(Object.keys(ACTION_TEXT) as Action[]).map(a => <option key={a} value={a}>{ACTION_TEXT[a]}</option>)}
            </select></span>
          </Field>
          <Field label="رقم هوية">
            <span className={`sm-input sm-input--sm sm-input--mono${idValid ? '' : ' sm-input--invalid'}`}>
              <input value={id} onChange={e => setId(e.target.value)} inputMode="numeric" aria-invalid={!idValid || undefined} />
            </span>
          </Field>
          <span style={{ flex: 1 }} />
          <span className="body-sm" role="status" style={{ color: 'var(--ink-muted)', alignSelf: 'flex-end' }}>
            {rows && <><span className="sm-num">{count(rows.length)}</span> عملية {day === today ? 'اليوم' : 'في هذا اليوم'}</>}
          </span>
          {rows && (
            <ExportButton
              title="تصدير سجل الاطلاع"
              text="تصدير السجل"
              label="سجل الاطلاع"
              about={`سجل الاطلاع: يوم ${dateValue(day)}${user ? ` · ${users.find(u => u.id === user)?.name}` : ''}${action ? ` · ${ACTION_TEXT[action]}` : ''}${digits ? ' · هوية محددة' : ''}`}
              count={rows.length}
              fields={logFields}
              load={async () => rows}
              alwaysMasked
            />
          )}
        </div>
        {rows && rows.length === 0 ? (
          <Empty icon={<ShieldAlert size={28} {...ic} />} title="لا عمليات" text="لا توجد عمليات تطابق هذا التصفية في هذا اليوم." />
        ) : (
          <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
            <table className={`${tableClass} admin-table admin-log`}>
              <thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>السجل أو الاستعلام</th><th>الهوية</th></tr></thead>
              <tbody>
                {(rows ?? []).slice(page * pageSize, (page + 1) * pageSize).map(e => (
                  <tr key={e.seq}>
                    <td><span className="sm-num">{clock(e.t)}</span></td>
                    <td>{e.userName}</td>
                    <td><span className={`sm-badge ${BADGE[e.action]}`}>{ACTION_TEXT[e.action]}</span></td>
                    <td className="admin-log__text">{e.text}</td>
                    <td>{e.idMask ? <span className="sm-mono">{e.idMask}</span> : <span style={{ color: 'var(--ink-subtle)' }}>—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows && rows.length > pageSize && <Pager total={rows.length} page={page} onPage={setPage} />}
        <p className="caption" style={{ margin: 0, padding: 'var(--space-3) var(--space-4)', color: 'var(--ink-subtle)' }}>
          السجل للقراءة فقط ولا يمكن حذفه من التطبيق. يُحفظ {count(KEEP_DAYS)} يومًا على هذا الجهاز، والهويات فيه مخفية جزئيًا.
        </p>
      </section>
    </>
  )
}
