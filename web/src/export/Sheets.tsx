// The A4 sheets (Phase 2, task 6): the citizen's card and the household sheet, in fixed light colours for paper.
import type { ReactNode } from 'react'
import type { PersonRow } from '../db/protocol.ts'
import { formatId } from '../search/search.ts'
import { fullName } from './export.ts'
import type { PrintMeta } from './print.ts'

function Sheet({ meta, title, children }: { meta: PrintMeta; title: string; children: ReactNode }) {
  return (
    <div className="print-sheet">
      <header className="print-head">
        <span className="sm-mark" aria-hidden="true">س</span>
        <div className="print-head__title"><b>سجل مدني · {title}</b><span>مستخرج من قاعدة البيانات المحلية · للاستخدام الرسمي فقط</span></div>
        <div className="print-head__ref"><span>رقم المرجع</span><span className="sm-mono">{meta.ref}</span></div>
      </header>
      {children}
      <footer className="print-foot">
        <div>
          <span>طُبع بواسطة: {meta.user.name} (<bdi>{meta.user.username}</bdi>){meta.device && <> · <bdi>{meta.device}</bdi></>}</span>
          <span>التاريخ: <span className="sm-mono">{meta.at}</span></span>
          <span>تاريخ البيانات: <span className="sm-mono">{meta.indexDate}</span></span>
        </div>
        <div className="print-foot__sign"><span className="print-foot__line" /><span>توقيع الموظف وختم الجهة</span></div>
      </footer>
      <span className="print-mark" aria-hidden="true">للاستخدام الرسمي</span>
    </div>
  )
}

const dl = (title: string, rows: [string, ReactNode][]) => (
  <section className="print-section">
    <h2>{title}</h2>
    <dl className="sm-dl">{rows.map(([label, v]) => [<dt key={label}>{label}</dt>, <dd key={`${label}-v`}>{v || 'غير مسجّل'}</dd>])}</dl>
  </section>
)
const mono = (v: string | number | null) => v !== null && <span className="sm-mono">{v}</span>
const hood = (p: PersonRow) => p.hood ?? (p.hood_no !== null ? `حي ${p.hood_no}` : null)

/** withWork: only for roles that may see work data. */
export function CardSheet({ meta, person: p, withWork }: { meta: PrintMeta; person: PersonRow; withWork: boolean }) {
  return (
    <Sheet meta={meta} title="بطاقة بيانات مواطن">
      <section>
        <h1>{fullName(p) ?? 'سجل بلا اسم'}</h1>
        <span className="print-id">رقم الهوية <span className="sm-mono">{formatId(p.id)}</span></span>
      </section>
      {dl('البيانات الشخصية', [['الاسم', p.first], ['اسم الأب', p.father], ['اسم الجد', p.grand], ['العائلة', p.family], ['اسم الأم', p.mother], ['تاريخ الميلاد', mono(p.dob)]])}
      {dl('العنوان المسجّل', [['المحافظة', p.gov], ['المنطقة', p.area], ['الحي', hood(p)], ['رقم المنزل', p.house_no !== null && p.house_no > 0 && mono(p.house_no)]])}
      {withWork && p.eid && dl('السجل الوظيفي', [['الرقم الوظيفي', mono(p.eid)], ['العمل', p.job], ['مكان العمل', p.workplace]])}
    </Sheet>
  )
}

export function HouseholdSheet({ meta, person, rows }: { meta: PrintMeta; person: PersonRow; rows: { person: PersonRow; relation: string }[] }) {
  return (
    <Sheet meta={meta} title="كشف سكان المنزل">
      <section>
        <h1>سكان المنزل {person.house_no}</h1>
        <span className="print-id">{[person.gov, person.area, hood(person)].filter(Boolean).join(' · ')} · العدد {rows.length}</span>
      </section>
      <table className="print-table">
        <thead><tr><th>م</th><th>الاسم</th><th>رقم الهوية</th><th>الصلة (مستنتجة)</th><th>تاريخ الميلاد</th><th>اسم الأم</th></tr></thead>
        <tbody>
          {rows.map(({ person: r, relation }, i) => (
            <tr key={r.rid}><td>{i + 1}</td><td>{fullName(r) ?? 'غير مسجّل'}</td><td><span className="sm-mono">{formatId(r.id)}</span></td><td>{relation || '—'}</td><td>{mono(r.dob) || '—'}</td><td>{r.mother ?? '—'}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="print-note">الصلة بالنسبة إلى {fullName(person) ?? 'الشخص المحدد'}، وهي مستنتجة من تطابق الأسماء وليست حقلًا في السجل. «؟» تعني محتملة.</p>
    </Sheet>
  )
}
