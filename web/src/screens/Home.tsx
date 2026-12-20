import { Briefcase, CircleCheck, CircleAlert, Database, History, IdCard, Map as MapIcon, MapPin, RefreshCw, Search, Upload, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import type { IndexStats, Status } from '../db/protocol.ts'
import { formatId } from '../search/search.ts'
import { ago, compact, count, results, size } from '../ui/format.ts'
import type { Recent } from '../ui/recent.ts'
import { useCan } from '../auth/session.ts'
import { Missing } from '../ui/Missing.tsx'
import { SearchBar } from '../ui/SearchBar.tsx'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

export interface ImportState { done: number; size: number }

interface Props {
  status: Status | null
  stats: IndexStats | null
  recent: Recent[]
  lastMs: number | null
  smart: boolean
  onSmartChange: (smart: boolean) => void
  onSearch: (query: string, smart: boolean) => void
  onSearchEmployees: (query: string, smart: boolean) => void
  onClearRecent: () => void
  onImport: (source: File | string) => void
  importing: ImportState | null
  importError: string | null
  imported: boolean
}

/** The index panel's part of the props (also used by the first-run screen). */
export type IndexProps = Pick<Props, 'status' | 'stats' | 'lastMs' | 'onImport' | 'importing' | 'importError' | 'imported'> & {
  /** Only admins import or update the index; others see its state. */
  canUpdate: boolean
}

/** سبب تعذّر فتح التخزين، إن وُجد. */
const problemOf = (s: Status | null) => (s && !s.ready ? s.problem : undefined)

export function Home(p: Props) {
  const ready = p.status?.ready === true
  const [scope, setScope] = useState<'people' | 'employees'>('people')
  const can = useCan()
  return (
    <main className="app-page" style={{ flex: 1, width: '100%', maxWidth: 1200, margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <section className="sm-hero" style={{ padding: 'var(--space-10) clamp(20px, 4vw, 40px)' }}>
        <h1 className="sm-hero__title">ابحث في السجل المدني</h1>
        <p className="sm-hero__sub">
          {ready || p.status === null
            ? 'اكتب الاسم من جزء إلى أربعة أجزاء، أو رقم الهوية. يعمل البحث دون اتصال.'
            : problemOf(p.status) === 'outdated'
              ? 'الفهرس المحلي بصيغة قديمة. استورد فهرسًا جديدًا من لوحة «الفهرس المحلي» أدناه.'
              : problemOf(p.status)
              ? 'تعذّر فتح الفهرس المحلي. التفاصيل في لوحة «الفهرس المحلي» أدناه.'
              : 'استورد ملف الفهرس أولًا من لوحة «الفهرس المحلي» أدناه.'}
        </p>
        {scope === 'people'
          ? <SearchBar key="people" smart={p.smart} onSmartChange={p.onSmartChange} onSubmit={q => p.onSearch(q, p.smart)} disabled={!ready} />
          : <SearchBar
              key="employees" smart={p.smart} onSmartChange={p.onSmartChange} onSubmit={q => p.onSearchEmployees(q, p.smart)} disabled={!ready}
              label="بحث بالاسم أو الرقم الوظيفي أو رقم الهوية" placeholder="الاسم، الرقم الوظيفي، أو رقم الهوية" validate={() => null}
            />}
        {can('employees') && <div className="sm-chips sm-chips--on-navy" role="group" aria-label="نطاق البحث">
          <button type="button" className="sm-chip" aria-pressed={scope === 'people'} onClick={() => setScope('people')}>
            <Users size={14} {...ic} />المواطنون
            {p.stats && <span className="sm-chip__count sm-num">{compact(p.stats.people)}</span>}
          </button>
          <button type="button" className="sm-chip" aria-pressed={scope === 'employees'} onClick={() => setScope('employees')}>
            <Briefcase size={14} {...ic} />الموظفون
            {p.stats && <span className="sm-chip__count sm-num">{count(p.stats.employees)}</span>}
          </button>
        </div>}
      </section>

      {p.stats && (
        <div className="sm-stats">
          <Stat icon={<Users size={16} {...ic} />} label="إجمالي المواطنين" value={p.stats.people} foot="مفهرسة محليًا · SQLite" />
          <Stat
            icon={<Briefcase size={16} {...ic} />} accent label="إجمالي الموظفين" value={p.stats.employees}
            foot={<><CircleCheck size={12} {...ic} /><span className="sm-num">{count(p.stats.linkedEmployees)}</span> مرتبطون بسجل مدني</>}
          />
          <Stat icon={<MapIcon size={16} {...ic} />} label="المحافظات" value={p.stats.govs} foot="من جدول المحافظات" />
          <Stat icon={<MapPin size={16} {...ic} />} label="المناطق" value={p.stats.areas} foot="من جدول المناطق" />
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-6)', alignItems: 'flex-start' }}>
        {ready && <RecentPanel recent={p.recent} onSearch={p.onSearch} onClear={p.onClearRecent} />}
        <IndexPanel {...p} canUpdate={can('admin')} />
      </div>
    </main>
  )
}

function Stat({ icon, accent, label, value, foot }: { icon: React.ReactNode; accent?: boolean; label: string; value: number; foot: React.ReactNode }) {
  return (
    <div className="sm-stat">
      <div className="sm-stat__head"><span className={`sm-stat__icon${accent ? ' sm-stat__icon--accent' : ''}`}>{icon}</span>{label}</div>
      <div className="sm-stat__value">{count(value)}</div>
      <div className="sm-stat__foot">{foot}</div>
    </div>
  )
}

function RecentPanel({ recent, onSearch, onClear }: { recent: Recent[]; onSearch: Props['onSearch']; onClear: () => void }) {
  return (
    <section className="sm-panel" style={{ flex: '2 1 420px', minWidth: 0 }} aria-labelledby="recent-title">
      <div className="sm-panel__head">
        <span style={{ color: 'var(--ink-subtle)', display: 'flex' }}><History size={16} {...ic} /></span>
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
              <span className="sm-li__icon">{r.kind === 'id' ? <IdCard size={16} {...ic} /> : <Search size={16} {...ic} />}</span>
              <span className="sm-li__main">
                {r.kind === 'id'
                  ? <span className="sm-mono" style={{ textAlign: 'end' }}>{formatId(r.q.replace(/\s/g, ''))}</span>
                  : <span>{r.q}</span>}
                <span className="sm-li__sub">{results(r.total)} · {r.kind === 'id' ? 'رقم هوية' : 'مواطنون'}{r.smart ? '' : ' · مطابقة حرفية'}</span>
              </span>
              <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{ago(r.at)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function IndexPanel(p: IndexProps) {
  const file = useRef<HTMLInputElement>(null)
  const ready = p.status?.ready === true
  // الفهرس القديم يُستبدل بالاستيراد؛ القفل وعدم الدعم لا يحلّهما إلا إعادة التحميل.
  const problem = problemOf(p.status)
  const blocked = problem === 'locked' || problem === 'unsupported'
  return (
    <section className="sm-panel" style={{ flex: '1 1 300px', minWidth: 0 }} aria-labelledby="index-title">
      <div className="sm-panel__head">
        <span style={{ color: 'var(--ink-subtle)', display: 'flex' }}><Database size={16} {...ic} /></span>
        <h2 className="sm-panel__title" id="index-title">الفهرس المحلي</h2>
      </div>
      <div className="sm-panel__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <dl className="sm-dl" style={{ gridTemplateColumns: '112px 1fr' }}>
          <dt>الحالة</dt>
          <dd>
            {ready
              ? <span className="sm-badge sm-badge--success"><CircleCheck size={12} {...ic} />جاهز</span>
              : p.status === null
                ? <span className="sm-badge">جارٍ الفتح</span>
                : <span className="sm-badge sm-badge--danger"><CircleAlert size={12} {...ic} />{problem === 'outdated' ? 'صيغة قديمة' : problem ? 'تعذّر الفتح' : 'غير موجود'}</span>}
          </dd>
          <dt>آخر تحديث</dt>
          <dd>{p.stats ? <span className="date sm-mono">{p.stats.builtAt.slice(0, 10)}</span> : <Missing label="غير متوفر" />}</dd>
          <dt>زمن الاستعلام</dt>
          <dd>{p.lastMs !== null ? <span className="num sm-num">{Math.round(p.lastMs)} ms</span> : <Missing label="غير متوفر" />}</dd>
          <dt>الحجم</dt>
          <dd>{p.stats ? <span className="num sm-num">{size(p.stats.sizeBytes)}</span> : <Missing label="غير متوفر" />}</dd>
        </dl>

        {blocked ? (
          <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', alignItems: 'flex-start' }}>
            <span className="body-sm">{problem === 'locked'
              ? 'سجل مدني مفتوح في تبويب أو نافذة أخرى، ولا يفتح الفهرس إلا تبويب واحد. أغلقها ثم أعد تحميل هذه الصفحة.'
              : 'هذا المتصفح لا يدعم التخزين المحلي المطلوب (OPFS). استخدم إصدارًا حديثًا من Chrome أو Edge أو Firefox أو Safari، خارج وضع التصفح الخاص.'}</span>
            <button type="button" className="sm-btn" onClick={() => location.reload()}><RefreshCw size={16} {...ic} />إعادة التحميل</button>
          </div>
        ) : p.importing ? (
          <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <span className="body-sm">استيراد <span className="sm-num">{size(p.importing.done)}</span> من <span className="sm-num">{size(p.importing.size)}</span></span>
            <div className="sm-stat__bar"><i style={{ width: `${p.importing.size ? (100 * p.importing.done) / p.importing.size : 0}%`, background: 'var(--accent)' }} /></div>
          </div>
        ) : !p.canUpdate ? (
          <span className="caption" style={{ color: 'var(--ink-subtle)' }}>يستورد مدير النظام الفهرس ويحدّثه.</span>
        ) : (
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <button type="button" className="sm-btn sm-btn--accent" onClick={() => file.current?.click()}>
              {ready ? <RefreshCw size={16} {...ic} /> : <Upload size={16} {...ic} />}
              {ready ? 'تحديث الفهرس' : 'استيراد الفهرس'}
            </button>
            {import.meta.env.DEV && (
              <button type="button" className="sm-btn sm-btn--ghost" onClick={() => p.onImport('/__dev/index.sqlite')}>من خادم التطوير</button>
            )}
            <input ref={file} type="file" accept=".sqlite" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) p.onImport(f) }} />
          </div>
        )}
        {!ready && !p.importing && p.status !== null && !blocked && p.canUpdate && (
          <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>
            {problem === 'outdated' ? 'بُني الفهرس المستورد بإصدار أقدم. ' : ''}اختر ملف الفهرس <span className="sm-mono">sjel-index.sqlite</span> لبدء البحث.
          </p>
        )}
        {p.imported && !p.importing && <span role="status" className="sm-badge sm-badge--success" style={{ alignSelf: 'flex-start' }}>اكتمل تحديث الفهرس</span>}
        {p.importError && <span role="alert" className="sm-badge sm-badge--danger" style={{ alignSelf: 'flex-start' }}>تعذّر استيراد الفهرس: {p.importError}</span>}
      </div>
    </section>
  )
}
