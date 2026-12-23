// درج بطاقة الشخص (الويب): الشريط، الرأس، الربط الوظيفي، ثلاثة تبويبات، والتذييل.
// الطباعة: بطاقة A4 عبر نافذة طباعة المتصفح (src/export/print.ts).
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { db } from '../db/client.ts'
import { HOUSEHOLD_PAGE } from '../db/query.ts'
import type { HouseholdPage, PersonRow } from '../db/protocol.ts'
import { IdText } from '../ui/IdText.tsx'
import { age, count } from '../ui/format.ts'
import { CopyButton } from '../ui/CopyId.tsx'
import { copyId, toast } from '../ui/toast.ts'
import { Missing } from '../ui/Missing.tsx'
import { DrawerShell, type DrawerNav } from './DrawerShell.tsx'
import { signedIn, useCan } from '../auth/session.ts'
import { printSheet } from '../export/print.ts'
import { CardSheet } from '../export/Sheets.tsx'

const ic = { 'aria-hidden': true } as const

interface Props extends DrawerNav {
  person: PersonRow
  /** Opens the linked employee in the employees directory. */
  onOpenEmployee: (eid: string) => void
  /** Opens the household page or the family links page (Phase 2, task 8). */
  onPage: (page: PersonPage, rid: number) => void
}

export type PersonPage = 'household' | 'family'

export function PersonDrawer(p: Props) {
  const { rid } = p.person
  // The rows already hold this person's record: the request is for the access log, which counts opened cards. No entry,
  // no card.
  const refused = useEffectEvent((e: Error) => {
    if (!signedIn()) return // the lock or the sign-in screen says why
    toast({ kind: 'danger', title: 'تعذّر فتح البطاقة', text: e.message })
    p.onClose()
  })
  useEffect(() => {
    let live = true
    db.view(rid).catch((e: Error) => { if (live) refused(e) })
    return () => { live = false }
  }, [rid])
  return (
    <DrawerShell label="تفاصيل المواطن" {...p}>
      <Card key={p.person.rid} person={p.person} onOpenEmployee={p.onOpenEmployee} onPage={page => p.onPage(page, p.person.rid)} />
    </DrawerShell>
  )
}

type Tab = 'identity' | 'address' | 'household'
const TABS: { id: Tab; label: string }[] = [
  { id: 'identity', label: 'الهوية والعائلة' },
  { id: 'address', label: 'العنوان' },
  { id: 'household', label: 'سكان المنزل' },
]

/** محتوى البطاقة لشخص واحد. يُعاد إنشاؤه عند التنقل، فيعود التبويب إلى «الهوية» وينتقل التركيز إلى الاسم. */
function Card({ person, onOpenEmployee, onPage }: { person: PersonRow; onOpenEmployee: (eid: string) => void; onPage: (page: PersonPage) => void }) {
  const [tab, setTab] = useState<Tab>('identity')
  const [offset, setOffset] = useState(0)
  const [household, setHousehold] = useState<{ offset: number; page: HouseholdPage } | null>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const base = useId()
  const name = [person.first, person.father, person.grand, person.family].filter(Boolean).join(' ')
  const years = person.dob ? age(person.dob) : null
  const can = useCan()
  const tabs = can('household') ? TABS : TABS.filter(t => t.id !== 'household')

  useEffect(() => nameRef.current?.focus(), [])

  useEffect(() => {
    if (!can('household')) return
    let live = true
    db.household(person.rid, offset).then(page => { if (live) setHousehold({ offset, page }) }, () => {})
    return () => { live = false }
  }, [person.rid, offset, can])

  const hh = household?.page
  const hhLoading = household?.offset !== offset

  // ← = التبويب التالي في RTL، → = السابق، Home/End الأول والأخير (المواصفات، القسم 10).
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex(t => t.id === tab)
    const next = { ArrowLeft: i + 1, ArrowRight: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const j = (next + tabs.length) % tabs.length
    setTab(tabs[j].id)
    tabRefs.current[j]?.focus()
  }

  return (
    <>
      <div className="sm-drawer__head">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 ref={nameRef} tabIndex={-1} className="sm-drawer__name" style={{ outline: 'none' }}>{name || <Missing />}</h2>
          <div className="sm-idline">
            <span className="sm-idchip"><IdText id={person.id} /><CopyButton id={person.id} /></span>
            {years && <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>{years}</span>}
          </div>
        </div>
        {person.eid && can('employees') && (
          <div className="sm-xref">
            <div style={{ flex: 1, lineHeight: '18px' }}>
              <b>مسجّل في قائمة الموظفين</b><br />
              {[person.job, person.workplace].filter(Boolean).join(' · ')}
              {(person.job || person.workplace) && ' · '}<span className="sm-mono">{person.eid}</span>
            </div>
            <button type="button" className="sm-btn sm-btn--sm" onClick={() => onOpenEmployee(person.eid!)}>ملف الموظف</button>
          </div>
        )}
      </div>

      <div className="sm-tabs" role="tablist" aria-label="أقسام بطاقة الشخص" onKeyDown={onTabKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={el => { tabRefs.current[i] = el }}
            type="button"
            className="sm-tab"
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-controls={`${base}-panel`}
            aria-selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'household' && hh?.complete && <span className="sm-tab__count">{count(hh.total)}</span>}
          </button>
        ))}
      </div>

      <div className="sm-drawer__body drawer-fade" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${tab}`} key={tab}>
        {tab === 'identity' ? (<>
            <dl className="sm-dl">
              <Field label="الاسم" value={person.first} />
              <Field label="اسم الأب" value={person.father} />
              <Field label="اسم الجد" value={person.grand} />
              <Field label="العائلة" value={person.family} />
              <Field label="اسم الأم" value={person.mother} />
            </dl>
            <dl className="sm-dl">
              <Field label="تاريخ الميلاد" value={person.dob && <span className="sm-mono sm-ltr">{person.dob}</span>} />
              <Field label="المحافظة" value={person.gov} />
              <Field label="المنطقة" value={person.area} />
            </dl>
        </>) : tab === 'address' ? (
            <dl className="sm-dl">
              <Field label="المحافظة" value={person.gov} />
              <Field label="المنطقة" value={person.area} />
              <Field label="الحي" value={person.hood} />
              <Field label="رقم الحي" value={person.hood_no !== null && <span className="sm-mono">{person.hood_no}</span>} />
              <Field label="الناحية" value={person.nahia !== null && <span className="sm-mono">{person.nahia}</span>} />
              <Field label="رقم المنزل" value={person.house_no !== null && person.house_no > 0 && <span className="sm-mono">{person.house_no}</span>} />
            </dl>
        ) : (
          <Household page={hh} loading={hhLoading} offset={offset} onOffset={setOffset} onPage={onPage} />
        )}
      </div>

      <div className="sm-drawer__foot">
        <button type="button" className="sm-btn sm-btn--primary" onClick={async e => { if (await copyId(person.id, e.currentTarget.closest('.sm-drawer')?.querySelector('.sm-idchip .sm-mono'))) db.logCopy('رقم الهوية', person.id) }}>
          نسخ الهوية
        </button>
        <button type="button" className="sm-btn" onClick={() => printSheet({
          about: `بطاقة: ${name || 'سجل بلا اسم'}`, count: 1, id: person.id,
          sheet: meta => <CardSheet meta={meta} person={person} withWork={can('employees')} />,
        })}>
          طباعة
        </button>
        {can('household') && <button type="button" className="sm-btn" onClick={() => onPage('family')}>روابط العائلة</button>}
      </div>
    </>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value === null || value === undefined || value === false || value === '' ? <Missing /> : value}</dd>
    </>
  )
}

function Household({ page, loading, offset, onOffset, onPage }: {
  page: HouseholdPage | undefined; loading: boolean; offset: number; onOffset: (n: number) => void; onPage: (page: PersonPage) => void
}) {
  const pages = page?.complete && <button type="button" className="sm-btn sm-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => onPage('household')}>صفحة سكان المنزل</button>
  if (!page) {
    return <div style={{ display: 'grid', gap: 'var(--space-3)' }}>{[0, 1, 2].map(i => <span key={i} className="sm-skel" style={{ width: `${80 - i * 15}%` }} />)}</div>
  }
  if (!page.complete) {
    return <>{pages}<p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>رقم المنزل غير مسجّل، فلا يمكن عرض سكان المنزل.</p></>
  }
  if (page.total === 0) {
    return <>{pages}<p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>لا يوجد سكان آخرون مسجّلون في هذا المنزل.</p></>
  }
  const to = Math.min(page.total, offset + HOUSEHOLD_PAGE)
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }} aria-busy={loading}>
      {pages}
      <h3 className="sm-section-title" style={{ margin: 0 }}>نفس المنطقة ورقم الحي ورقم المنزل</h3>
      <div className="sm-list sm-list--plain" style={{ opacity: loading ? 0.6 : 1 }}>
        {page.people.map(m => (
          <div key={m.rid} className="sm-li" style={{ cursor: 'default' }}>
            <span className="sm-li__main">
              <span>{[m.first, m.father, m.grand, m.family].filter(Boolean).join(' ') || <Missing />}</span>
              <span className="sm-li__sub"><IdText id={m.id} />{m.dob && <> · <span className="sm-mono">{m.dob}</span></>}</span>
            </span>
          </div>
        ))}
      </div>
      {page.total > HOUSEHOLD_PAGE && (
        <div className="sm-pager" style={{ borderTop: 0, paddingInline: 0 }}>
          <span>عرض <b>{count(offset + 1)}–{count(to)}</b> من <b>{count(page.total)}</b></span>
          <span style={{ flex: 1 }} />
          <div className="sm-pager__pages">
            <button type="button" className="sm-pager__p" aria-label="الصفحة السابقة من سكان المنزل" disabled={offset === 0} onClick={() => onOffset(offset - HOUSEHOLD_PAGE)}><CaretRightIcon size={14} {...ic} /></button>
            <button type="button" className="sm-pager__p" aria-label="الصفحة التالية من سكان المنزل" disabled={to >= page.total} onClick={() => onOffset(offset + HOUSEHOLD_PAGE)}><CaretLeftIcon size={14} {...ic} /></button>
          </div>
        </div>
      )}
    </section>
  )
}
