// «الإعدادات» (Phase 2, task 4). Everyone has their own search, appearance and privacy settings; the device's
// settings are for the admin, on the desktop. Every change is saved at once.
import { CaretLeftIcon } from '@phosphor-icons/react'
import { useRef, useState, type ReactNode } from 'react'
import { version } from '../../package.json'
import { useCan, useUser } from '../auth/session.ts'
import type { IndexStats } from '../db/protocol.ts'
import { exportLimit } from '../export/export.ts'
import { count, minutes } from '../ui/format.ts'
import { IDLE_MINUTES, MAX_DEVICE_NAME, MAX_STALE_DAYS, PAGE_SIZES, setDevice, setPrefs, useDevice, usePrefs, validStaleDays } from '../ui/settings.ts'
import type { Screen } from '../ui/TopBar.tsx'
import { useMedia } from '../ui/useMedia.ts'

const ic = { 'aria-hidden': true } as const

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="sm-panel settings-section" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} tabIndex={-1} className="heading">{title}</h2>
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

/** How large the registry is and when it was last updated. */
function RegistryInfo({ stats }: { stats: IndexStats | null }) {
  const value = (v: string | undefined) => v ?? <span className="sm-skel" style={{ width: 80 }} />
  return (
    <dl className="sm-dl" style={{ gridTemplateColumns: '112px 1fr' }}>
      <dt>آخر تحديث</dt>
      <dd><span className="date sm-mono">{value(stats?.builtAt.slice(0, 10))}</span></dd>
      <dt>المواطنون</dt>
      <dd><span className="num sm-num">{value(stats ? count(stats.people) : undefined)}</span></dd>
      <dt>الموظفون</dt>
      <dd><span className="num sm-num">{value(stats ? count(stats.employees) : undefined)}</span></dd>
    </dl>
  )
}

/** Days until the registry's data counts as old. Saved while it is a whole number in range; otherwise says so and keeps the last. */
function StaleDays() {
  const { staleDays } = useDevice()
  const [text, setText] = useState(String(staleDays))
  const bad = !validStaleDays(Number(text || NaN))
  return (
    <Row label="التنبيه عند قِدم البيانات" hint={bad ? <span role="alert" style={{ color: 'var(--danger-text)' }}>اكتب عدد أيام من 1 إلى {MAX_STALE_DAYS}.</span> : 'يظهر شريط التحذير في النتائج بعد هذه المدة'}>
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

export function Settings({ stats, onSmart, onNavigate }: {
  stats: IndexStats | null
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

  const sections: { id: string; title: string; body: ReactNode }[] = [
    ...(admin ? [{
      id: 's-data', title: 'بيانات السجل',
      body: <>
        <div style={{ marginBlock: 'var(--space-3)' }}><RegistryInfo stats={stats} /></div>
        <StaleDays />
      </>,
    }] : []),
    {
      id: 's-search', title: 'البحث',
      body: <>
        <Choice label="المطابقة الافتراضية" options={[[true, 'ذكية'], [false, 'حرفية']]} value={prefs.smart} onChange={smart => { setPrefs({ smart }); onSmart(smart) }} />
        <Choice label="عدد النتائج في الصفحة" options={PAGE_SIZES.map(n => [n, String(n)] as const)} value={prefs.pageSize} onChange={pageSize => setPrefs({ pageSize })} />
        {can('employees') && <Switch label="إظهار شارة «موظف» في نتائج المواطنين" on={prefs.badge} onChange={badge => setPrefs({ badge })} />}
        <Switch label="اقتراح «هل تقصد» عند عدم وجود نتائج" on={prefs.suggest} onChange={suggest => setPrefs({ suggest })} />
      </>,
    },
    {
      id: 's-look', title: 'المظهر',
      body: <>
        <Choice label="المظهر" options={[['light', 'فاتح'], ['dark', 'داكن'], ['system', 'حسب النظام']]} value={prefs.theme} onChange={theme => setPrefs({ theme })} />
        <Choice label="كثافة الجداول" options={[['compact', 'مضغوط'], ['comfortable', 'مريح']]} value={prefs.density} onChange={density => setPrefs({ density })} />
        <Choice label="حجم الخط" options={[['normal', 'عادي'], ['large', 'كبير'], ['larger', 'أكبر']]} value={prefs.font} onChange={font => setPrefs({ font })} />
      </>,
    },
    {
      id: 's-privacy', title: 'الخصوصية والأمان',
      body: <>
        <Switch label="وضع الخصوصية" hint="خاص بك: أرقام الهوية مخفية حتى تضغط «إظهار»، وتختفي بعد 10 ثوانٍ. مناسب عندما يرى المواطن الشاشة." on={prefs.privacy} onChange={privacy => setPrefs({ privacy })} />
        {admin && <>
          <Choice label="قفل الجلسة بعد الخمول" hint="لكل مستخدمي هذا الجهاز" options={IDLE_MINUTES.map(n => [n, minutes(n)] as const)} value={device.idleMinutes} onChange={idleMinutes => setDevice({ idleMinutes })} />
          <Switch label="إخفاء جزء من الهوية في الملفات المصدّرة" hint="الوضع الذي تبدأ به نافذة التصدير على هذا الجهاز. تظهر آخر 3 أرقام فقط." on={device.maskExports} onChange={maskExports => setDevice({ maskExports })} />
        </>}
        <Row label="التصدير"><span className="body-sm">{limit ? <>حتى <span className="sm-num">{count(limit)}</span> سجل في الملف</> : 'غير متاح لدورك'}</span></Row>
      </>,
    },
    ...(admin ? [{
      id: 's-device', title: 'هذا الجهاز', body: <DeviceName />,
    }] : []),
    {
      id: 's-about', title: 'حول',
      body: <p className="body-sm settings-about">الإصدار <span className="sm-num">{version}</span></p>,
    },
  ]

  return (
    <main className="app-page family-page">
      <h1 className="title-lg results-head" style={{ margin: 0 }}>الإعدادات</h1>
      {phone && can('export') && (
        <button type="button" className="sm-panel settings-link" onClick={() => onNavigate('exports')}>
          <span>سجل التصدير</span><CaretLeftIcon size={16} {...ic} />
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
              }}><span>{s.title}</span></button>
            ))}
          </nav>
        )}
        <div className="settings-sections">
          {sections.map(s => <Section key={s.id} id={s.id} title={s.title}>{s.body}</Section>)}
          {phone && can('admin') && <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>إعدادات الجهاز وإدارة المستخدمين من شاشة الكمبيوتر.</p>}
        </div>
      </div>
    </main>
  )
}
