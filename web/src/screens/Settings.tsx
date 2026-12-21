// «الإعدادات» (Phase 2, task 4). Everyone has their own search, appearance and privacy settings; the index and the
// device's settings are for the admin, on the desktop. Every change is saved at once.
import { ChevronLeft, CircleAlert, CircleCheck, Database, FolderOutput, Info, Lock, Monitor, Search, ShieldCheck, Sun } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { version } from '../../package.json'
import { useCan, useUser } from '../auth/session.ts'
import { db } from '../db/client.ts'
import { exportLimit } from '../export/export.ts'
import { count, minutes } from '../ui/format.ts'
import { IDLE_MINUTES, MAX_DEVICE_NAME, MAX_STALE_DAYS, PAGE_SIZES, setDevice, setPrefs, useDevice, usePrefs, validStaleDays } from '../ui/settings.ts'
import { toast } from '../ui/toast.ts'
import type { Screen } from '../ui/TopBar.tsx'
import { useMedia } from '../ui/useMedia.ts'
import { IndexPanel, type IndexProps } from './Home.tsx'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

function Section({ id, icon, title, sub, children }: { id: string; icon: ReactNode; title: string; sub?: string; children: ReactNode }) {
  return (
    <section id={id} className="sm-panel settings-section" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} tabIndex={-1} className="heading">{icon}{title}</h2>
      {sub && <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>{sub}</p>}
      <div>{children}</div>
    </section>
  )
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        <span className="body-sm" style={{ fontWeight: 500 }}>{label}</span>
        {hint && <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Choice<T extends string | number | boolean>({ label, hint, options, value, onChange }: {
  label: string; hint?: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void
}) {
  return (
    <Row label={label} hint={hint}>
      <div className="sm-seg" role="group" aria-label={label}>
        {options.map(([v, text]) => <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </Row>
  )
}

function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Row label={label} hint={hint}>
      <button type="button" className="sm-switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </Row>
  )
}

/** Days until an index counts as old. Saved while it is a whole number in range; otherwise says so and keeps the last. */
function StaleDays() {
  const { staleDays } = useDevice()
  const [text, setText] = useState(String(staleDays))
  const bad = !validStaleDays(Number(text || NaN))
  return (
    <Row label="التنبيه عند قِدم الفهرس" hint={bad ? <span role="alert" style={{ color: 'var(--danger-text)' }}>اكتب عدد أيام من 1 إلى {MAX_STALE_DAYS}.</span> : 'يظهر شريط التحذير في النتائج بعد هذه المدة'}>
      <span className={`sm-input${bad ? ' sm-input--invalid' : ''}`} style={{ width: 140 }}>
        <input
          inputMode="numeric" aria-label="عدد الأيام قبل التنبيه" aria-invalid={bad || undefined} value={text} style={{ textAlign: 'center' }}
          onChange={e => {
            setText(e.target.value)
            const n = Number(e.target.value || NaN)
            if (validStaleDays(n)) setDevice({ staleDays: n })
          }}
        />
        <span className="caption" style={{ color: 'var(--ink-subtle)' }}>يومًا</span>
      </span>
    </Row>
  )
}

function DeviceName() {
  const { name } = useDevice()
  const [text, setText] = useState(name)
  return (
    <Row label="اسم الجهاز" hint="يظهر أسفل كل ورقة مطبوعة، مثل «حاسوب الشباك 2»">
      <span className="sm-input" style={{ width: 240, maxWidth: '100%' }}>
        <input aria-label="اسم الجهاز" maxLength={MAX_DEVICE_NAME} value={text} placeholder="غير محدد" onChange={e => { setText(e.target.value); setDevice({ name: e.target.value.trim() }) }} />
      </span>
    </Row>
  )
}

/** Reads the whole index looking for damage. The worker answers one request at a time, so searches wait for it. */
function Check({ builtAt }: { builtAt: string | null }) {
  const { check } = useDevice()
  const [busy, setBusy] = useState(false)
  const last = check && check.builtAt === builtAt ? check : null
  const run = async () => {
    if (!builtAt) return
    setBusy(true)
    try {
      const ok = await db.check()
      setDevice({ check: { at: Date.now(), ok, builtAt } })
    } catch (e) {
      toast({ kind: 'danger', title: 'تعذّر فحص الفهرس', text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Row label="فحص سلامة الفهرس" hint="يقرأ الفهرس كله، وقد يأخذ دقيقتين أو أكثر. البحث يتوقف حتى ينتهي.">
      <span role="status">
        {busy ? <span className="sm-badge">جارٍ الفحص…</span>
          : last?.ok ? <span className="sm-badge sm-badge--success"><CircleCheck size={12} {...ic} />سليم · <span className="sm-mono">{new Date(last.at).toLocaleDateString('en-CA')}</span></span>
          : last ? <span className="sm-badge sm-badge--danger"><CircleAlert size={12} {...ic} />الفهرس تالف: استورده من جديد</span> : null}
      </span>
      <button type="button" className="sm-btn sm-btn--sm" disabled={busy || !builtAt} onClick={run}><ShieldCheck size={14} {...ic} />فحص الآن</button>
    </Row>
  )
}

export function Settings({ index, onSmart, onNavigate }: {
  index: Omit<IndexProps, 'canUpdate'>
  /** The default matching mode also becomes the current one. */
  onSmart: (smart: boolean) => void
  onNavigate: (s: Screen) => void
}) {
  const prefs = usePrefs()
  const device = useDevice()
  const user = useUser()
  const can = useCan()
  const phone = useMedia('(max-width: 640px)')
  const page = useRef<HTMLDivElement>(null)
  const admin = can('admin') && !phone
  const limit = exportLimit(user.role)

  const sections: { id: string; icon: ReactNode; title: string; body: ReactNode; sub?: string }[] = [
    ...(admin ? [{
      id: 's-index', icon: <Database size={16} {...ic} />, title: 'الفهرس', sub: 'ملف البيانات الذي يُبحث فيه. للمدير فقط.',
      body: <>
        <div style={{ display: 'flex', marginBlock: 'var(--space-3)' }}><IndexPanel {...index} canUpdate /></div>
        {index.stats && (
          <Row label="السجلات"><span className="body-sm"><span className="sm-num">{count(index.stats.people)}</span> مواطن · <span className="sm-num">{count(index.stats.employees)}</span> موظف</span></Row>
        )}
        <StaleDays />
        <Check builtAt={index.status?.ready ? index.status.builtAt : null} />
      </>,
    }] : []),
    {
      id: 's-search', icon: <Search size={16} {...ic} />, title: 'البحث', sub: 'خاصة بك على هذا الجهاز.',
      body: <>
        <Choice label="المطابقة الافتراضية" hint="يمكن تبديلها من شارة البحث في أي وقت" options={[[true, 'ذكية'], [false, 'حرفية']]} value={prefs.smart} onChange={smart => { setPrefs({ smart }); onSmart(smart) }} />
        <Choice label="عدد النتائج في الصفحة" options={PAGE_SIZES.map(n => [n, String(n)] as const)} value={prefs.pageSize} onChange={pageSize => setPrefs({ pageSize })} />
        {can('employees') && <Switch label="إظهار شارة «موظف» في نتائج المواطنين" on={prefs.badge} onChange={badge => setPrefs({ badge })} />}
        <Switch label="اقتراح «هل تقصد» عند عدم وجود نتائج" on={prefs.suggest} onChange={suggest => setPrefs({ suggest })} />
      </>,
    },
    {
      id: 's-look', icon: <Sun size={16} {...ic} />, title: 'المظهر', sub: 'خاصة بك على هذا الجهاز.',
      body: <>
        <Choice label="المظهر" options={[['light', 'فاتح'], ['dark', 'داكن'], ['system', 'حسب النظام']]} value={prefs.theme} onChange={theme => setPrefs({ theme })} />
        <Choice label="كثافة الجداول" options={[['compact', 'مضغوط'], ['comfortable', 'مريح']]} value={prefs.density} onChange={density => setPrefs({ density })} />
        <Choice label="حجم الخط" hint="يكبّر كل النصوص؛ مفيد لضعاف البصر" options={[['normal', 'عادي'], ['large', 'كبير'], ['larger', 'أكبر']]} value={prefs.font} onChange={font => setPrefs({ font })} />
      </>,
    },
    {
      id: 's-privacy', icon: <Lock size={16} {...ic} />, title: 'الخصوصية والأمان',
      body: <>
        <Switch label="وضع الخصوصية" hint="خاص بك: أرقام الهوية مخفية حتى تضغط «إظهار»، وتختفي بعد 10 ثوانٍ. مناسب عندما يرى المواطن الشاشة." on={prefs.privacy} onChange={privacy => setPrefs({ privacy })} />
        {admin && <>
          <Choice label="قفل الجلسة بعد الخمول" hint="لكل مستخدمي هذا الجهاز" options={IDLE_MINUTES.map(n => [n, minutes(n)] as const)} value={device.idleMinutes} onChange={idleMinutes => setDevice({ idleMinutes })} />
          <Switch label="إخفاء جزء من الهوية في الملفات المصدّرة" hint="الوضع الذي تبدأ به نافذة التصدير على هذا الجهاز. تظهر آخر 3 أرقام فقط." on={device.maskExports} onChange={maskExports => setDevice({ maskExports })} />
        </>}
        <Row label="التصدير" hint="حسب صلاحية الدور"><span className="body-sm">{limit ? <>حتى <span className="sm-num">{count(limit)}</span> سجل في الملف</> : 'غير متاح لدورك'}</span></Row>
      </>,
    },
    ...(admin ? [{
      id: 's-device', icon: <Monitor size={16} {...ic} />, title: 'هذا الجهاز', sub: 'للمدير فقط.', body: <DeviceName />,
    }] : []),
    {
      id: 's-about', icon: <Info size={16} {...ic} />, title: 'حول',
      body: <p className="body-sm settings-about"><span>الإصدار <span className="sm-num">{version}</span></span><span>يعمل دون اتصال</span></p>,
    },
  ]

  return (
    <main className="app-page family-page">
      <div className="app-page__head">
        <h1 className="title-lg" style={{ margin: 0 }}>الإعدادات</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>التغييرات تُحفظ تلقائيًا</span>
      </div>
      {phone && can('export') && (
        <button type="button" className="sm-panel settings-link" onClick={() => onNavigate('exports')}>
          <FolderOutput size={18} {...ic} /><span>سجل التصدير</span><ChevronLeft size={16} {...ic} />
        </button>
      )}
      <div className="settings-split" ref={page}>
        {!phone && (
          <nav className="sm-panel settings-nav" aria-label="أقسام الإعدادات">
            {sections.map(s => (
              <button key={s.id} type="button" className="sm-nav__item" onClick={() => {
                const h = page.current?.querySelector<HTMLElement>(`#${s.id}-t`)
                h?.focus({ preventScroll: true })
                h?.closest('section')?.scrollIntoView({ block: 'start' })
              }}>{s.icon}<span>{s.title}</span></button>
            ))}
          </nav>
        )}
        <div className="settings-sections">
          {sections.map(s => <Section key={s.id} id={s.id} icon={s.icon} title={s.title} sub={s.sub}>{s.body}</Section>)}
          {phone && can('admin') && <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>إعدادات الفهرس والجهاز وإدارة المستخدمين من شاشة الكمبيوتر.</p>}
        </div>
      </div>
    </main>
  )
}
