// Household page and family links page (Phase 2, task 8). Both read db.family(rid): the household and the
// links that the index infers from names (rules in src/db/query.ts, getFamily). The links are never a field
// of the registry, so both pages say so.
import { Briefcase, CircleCheck, CircleHelp, Home, Info, Network, Printer } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { db } from '../db/client.ts'
import { IdText } from '../ui/IdText.tsx'
import { shownId, usePrefs, useTableClass } from '../ui/settings.ts'
import type { Family, FamilyLink, Gender, PersonRow, Relation, Status } from '../db/protocol.ts'
import { CopyButton } from '../ui/CopyId.tsx'
import { age, residents } from '../ui/format.ts'
import { Missing } from '../ui/Missing.tsx'
import { Empty, Pager } from '../ui/Pager.tsx'
import { useMedia } from '../ui/useMedia.ts'
import { audit } from '../auth/audit.ts'
import { useCan } from '../auth/session.ts'
import { ExportButton } from '../export/ExportButton.tsx'
import { personFields, type Field } from '../export/export.ts'
import { printSheet } from '../export/print.ts'
import { HouseholdSheet } from '../export/Sheets.tsx'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

interface Props {
  status: Status | null
  rid: number
  /** Back to the results the person was opened from, with their card open. */
  onResults: () => void
  /** Opens a person's card (a new search for their ID). */
  onOpenPerson: (id: string, rid: number) => void
  onHousehold: () => void
  onFamily: () => void
}

const fullName = (p: PersonRow) => [p.first, p.father, p.grand, p.family].filter(Boolean).join(' ')

/** «الأب»، «أخت»، «ابن/ابنة» (gender unknown): the relation of a link to the selected person. */
function relationLabel(rel: Relation, gender: Gender): string {
  switch (rel) {
    case 'grandfather': return 'الجد لأب'
    case 'father': return 'الأب'
    case 'mother': return 'الأم'
    case 'sibling': return gender === 'm' ? 'أخ' : gender === 'f' ? 'أخت' : 'أخ/أخت'
    case 'child': return gender === 'm' ? 'ابن' : gender === 'f' ? 'ابنة' : 'ابن/ابنة'
  }
}

type Loaded = { rid: number; family: Family | null } | { rid: number; error: string }

function useFamily(rid: number, ready: boolean) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => {
    if (!ready) return
    let live = true
    db.family(rid).then(
      family => { if (live) setLoaded({ rid, family }) },
      (e: Error) => { if (live) setLoaded({ rid, error: e.message }) },
    )
    return () => { live = false }
  }, [rid, ready])
  return loaded?.rid === rid ? loaded : null
}

/** Breadcrumb, title and the states every page shares (loading, error, person not found). */
function Page({ p, here, title, sub, body }: {
  p: Props; here: string; title: (f: Family) => ReactNode; sub: (f: Family) => ReactNode; body: (f: Family) => ReactNode
}) {
  const ready = p.status?.ready === true
  const loaded = useFamily(p.rid, ready)
  const family = loaded && 'family' in loaded ? loaded.family : null
  const error = loaded && 'error' in loaded ? loaded.error : p.status && !ready ? 'الفهرس المحلي غير جاهز.' : null
  // One «اطلاع» for the page, on the selected person (not one per resident or relative shown).
  const person = family?.person
  useEffect(() => { if (person) audit('view', `${fullName(person) || 'سجل بلا اسم'} · ${here}`, person.id) }, [person, here])
  return (
    <main className="app-page family-page" aria-busy={!loaded && !error}>
      <nav aria-label="مسار التنقل" className="caption app-crumbs">
        <a href="/" onClick={e => { e.preventDefault(); p.onResults() }}>نتائج البحث</a>
        <span aria-hidden="true">/</span>
        {family ? <span>{fullName(family.person)}</span> : <span className="sm-skel" style={{ width: 140 }} />}
        <span aria-hidden="true">/</span>
        <span aria-current="page">{here}</span>
      </nav>
      {error ? (
        <Empty icon={<Info size={28} {...ic} />} title="تعذّر عرض الصفحة" text={error} />
      ) : loaded && !family ? (
        <Empty icon={<Info size={28} {...ic} />} title="الشخص غير موجود في الفهرس" text="ربما تغيّر الفهرس منذ فتح الصفحة. ابحث عنه من جديد." />
      ) : (
        <>
          <div className="app-page__head">
            <h1 className="title-lg" style={{ margin: 0 }}>{family ? title(family) : here}</h1>
            {family && <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>{sub(family)}</span>}
          </div>
          {family ? body(family) : <div style={{ display: 'grid', gap: 'var(--space-3)' }}>{[0, 1, 2].map(i => <span key={i} className="sm-skel" style={{ width: `${80 - i * 15}%` }} />)}</div>}
        </>
      )}
    </main>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="caption" style={{ margin: 0, display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start', color: 'var(--ink-subtle)' }}>
      <Info size={16} {...ic} style={{ flex: 'none', marginTop: 2 }} />
      <span>{children}</span>
    </p>
  )
}

const EmployeeBadge = () => useCan()('employees') ? <span className="sm-badge sm-badge--accent"><Briefcase size={12} {...ic} />موظف</span> : null

// ── سكان المنزل ──

type Resident = { person: PersonRow; relation: string }
const residentFields: Field<Resident>[] = [
  ...personFields<Resident>(r => r.person),
  { key: 'relation', label: 'الصلة (مستنتجة)', columns: [{ label: 'الصلة (مستنتجة)', value: r => r.relation }] },
]

export function HouseholdScreen(p: Props) {
  const { pageSize } = usePrefs()
  const tableClass = useTableClass()
  const [page, setPage] = useState(0)
  const phone = useMedia('(max-width: 640px)')
  const can = useCan()
  const address = (f: Family) => {
    const x = f.person
    return [x.gov, x.area, x.hood ?? (x.hood_no !== null ? `حي ${x.hood_no}` : null)].filter(Boolean).join(' · ')
  }
  return (
    <Page
      p={p}
      here="سكان المنزل"
      title={f => (f.household ? <>سكان المنزل <span className="sm-num">{f.person.house_no}</span></> : 'سكان المنزل')}
      sub={address}
      body={f => {
        const links = new Map(f.links.filter(l => l.sameHouse).map(l => [l.person.rid, l]))
        // The selected person first, then their relatives, then everyone else (already by birth date).
        const RANK: Relation[] = ['grandfather', 'father', 'mother', 'sibling', 'child']
        const rank = (r: PersonRow) => (r.rid === f.person.rid ? -1 : links.has(r.rid) ? RANK.indexOf(links.get(r.rid)!.rel) : RANK.length)
        const sorted = (f.household ?? []).map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map(x => x.r)
        const rows = sorted.slice(page * pageSize, (page + 1) * pageSize)
        const residentRows: Resident[] = sorted.map(r => {
          const l = links.get(r.rid)
          return { person: r, relation: r.rid === f.person.rid ? 'الشخص المحدد' : l ? relationLabel(l.rel, l.gender) + (l.sure ? '' : '؟') : '' }
        })
        const about = `سكان المنزل ${f.person.house_no} · ${address(f)}`
        const rel = (r: PersonRow) => {
          if (r.rid === f.person.rid) return <span className="sm-badge sm-badge--primary">الشخص المحدد</span>
          const l = links.get(r.rid)
          if (!l) return null
          const label = relationLabel(l.rel, l.gender)
          return l.sure
            ? <span className="sm-badge">{label}</span>
            : <span className="sm-badge sm-badge--warning" title="محتمل: الأسماء متطابقة دون كل الشروط">{label}؟</span>
        }
        return (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <button type="button" className="sm-btn" onClick={p.onFamily}><Network size={16} {...ic} />عرض روابط العائلة</button>
              {f.household && can('export') && (
                <button type="button" className="sm-btn" onClick={() => printSheet({
                  about, count: residentRows.length, sheet: meta => <HouseholdSheet meta={meta} person={f.person} rows={residentRows} />,
                })}><Printer size={16} {...ic} />طباعة كشف المنزل</button>
              )}
            </div>
            {!f.household ? (
              <Empty icon={<Home size={28} {...ic} />} title="رقم المنزل غير مسجّل" text="لا يمكن عرض سكان المنزل بدونه. روابط العائلة تبقى متاحة بالأسماء." />
            ) : (
              <div className="sm-tablewrap">
                <div className="sm-toolbar">
                  <span className="sm-toolbar__count"><b>{residents(f.household.length)}</b> في هذا المنزل</span>
                  <span style={{ flex: 1 }} />
                  <ExportButton title="تصدير سكان المنزل" label="سكان المنزل" about={about} count={residentRows.length} fields={residentFields} load={async () => residentRows} />
                </div>
                {phone ? (
                  <ul className="sm-cards results-cards">
                    {rows.map(r => (
                      <li key={r.rid} className="sm-rcard results-card" aria-current={r.rid === f.person.rid || undefined} onClick={() => p.onOpenPerson(r.id, r.rid)}>
                        <div className="sm-rcard__top">
                          <div className="sm-li__main">
                            <button type="button" className="row-open">
                              <span className="sm-name">{fullName(r) || <Missing />}</span>
                            </button>
                            <span className="sm-idcell"><IdText id={r.id} /><CopyButton id={r.id} /></span>
                          </div>
                          {rel(r)}
                        </div>
                        <div className="sm-rcard__meta">
                          <span>{r.dob ? <><span className="sm-mono">{r.dob}</span>{age(r.dob) && <> · {age(r.dob)}</>}</> : <>الميلاد: <Missing /></>}</span>
                          <span>الأم: {r.mother ?? <Missing />}</span>
                          {r.eid && <EmployeeBadge />}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
                    <table className={tableClass}>
                      <thead>
                        <tr>
                          <th scope="col">رقم الهوية</th>
                          <th scope="col">الاسم</th>
                          <th scope="col">الصلة (مستنتجة)</th>
                          <th scope="col">تاريخ الميلاد</th>
                          <th scope="col">العمر</th>
                          <th scope="col">اسم الأم</th>
                          <th scope="col">ارتباط</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(r => (
                          <tr key={r.rid} aria-selected={r.rid === f.person.rid || undefined} style={{ cursor: 'default' }}>
                            <td><span className="sm-idcell"><IdText id={r.id} /><CopyButton id={r.id} /></span></td>
                            <td>
                              <button type="button" className="row-open" onClick={() => p.onOpenPerson(r.id, r.rid)}>
                                <span className="cell-clip">{fullName(r) || <Missing />}</span>
                              </button>
                            </td>
                            <td>{rel(r)}</td>
                            <td>{r.dob ? <span className="sm-mono">{r.dob}</span> : <Missing />}</td>
                            <td>{(r.dob && age(r.dob)) ?? <Missing />}</td>
                            <td>{r.mother ?? <Missing />}</td>
                            <td>{r.eid && <EmployeeBadge />}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {f.household.length > pageSize && <Pager total={f.household.length} page={page} onPage={setPage} />}
              </div>
            )}
            {f.household && <Note>«الصلة» يستنتجها التطبيق من اسم الأب والجد والعائلة واسم الأم، وليست حقلًا في السجل. تُعرض للمساعدة ولا تُعتمد رسميًا.</Note>}
          </>
        )
      }}
    />
  )
}

// ── روابط العائلة ──

export function FamilyScreen(p: Props) {
  return (
    <Page
      p={p}
      here="روابط العائلة"
      title={() => 'روابط العائلة'}
      sub={f => <>حول: {fullName(f.person)}</>}
      body={f => {
        const of = (...rels: Relation[]) => f.links.filter(l => rels.includes(l.rel)).sort((a, b) => Number(b.sure) - Number(a.sure))
        const card = (l: FamilyLink) => <LinkCard key={l.person.rid} link={l} onOpen={() => p.onOpenPerson(l.person.id, l.person.rid)} />
        const kids = of('child')
        return (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <button type="button" className="sm-btn" onClick={p.onHousehold}><Home size={16} {...ic} />سكان المنزل</button>
            </div>
            <div className="sm-panel family-tree">
              <Generation title="الجيل الأول" empty="لم يُعثر على الجد لأب بالأسماء.">{of('grandfather').map(card)}</Generation>
              <hr />
              <Generation title="الوالدان" empty="لم يُعثر على الوالدين بالأسماء.">{of('father', 'mother').map(card)}</Generation>
              <hr />
              <Generation title="الشخص وإخوته">
                <button type="button" className="family-card family-card--self" onClick={() => p.onOpenPerson(f.person.id, f.person.rid)}>
                  <span className="caption">الشخص المحدد</span>
                  <b>{fullName(f.person) || <Missing />}</b>
                  <span className="sm-mono family-card__id">{shownId(f.person.id)}</span>
                  {f.person.eid && <span className="family-card__badges"><EmployeeBadge /></span>}
                </button>
                {of('sibling').map(card)}
              </Generation>
              {kids.length > 0 && (
                <>
                  <hr />
                  <Generation title="الأبناء">{kids.map(card)}</Generation>
                </>
              )}
            </div>
            <div className="family-legend caption">
              <span><span className="sm-badge sm-badge--success"><CircleCheck size={12} {...ic} />مؤكد</span> في نفس المنزل، والأسماء متطابقة.</span>
              <span><span className="sm-badge sm-badge--warning"><CircleHelp size={12} {...ic} />محتمل</span> الأسماء متطابقة فقط: في منزل آخر، أو في نفس المنزل دون كل الشروط.</span>
            </div>
            <Note>الروابط يستنتجها التطبيق من اسم الأب والجد والعائلة واسم الأم، وليست حقلًا في السجل. تُعرض للمساعدة ولا تُعتمد رسميًا.</Note>
          </>
        )
      }}
    />
  )
}

function Generation({ title, empty, children }: { title: string; empty?: string; children: ReactNode[] | ReactNode }) {
  const none = Array.isArray(children) && children.length === 0
  return (
    <section className="family-gen">
      <h2 className="label">{title}</h2>
      {none ? <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)', textAlign: 'center' }}>{empty}</p> : <div className="family-gen__cards">{children}</div>}
    </section>
  )
}

function LinkCard({ link, onOpen }: { link: FamilyLink; onOpen: () => void }) {
  const x = link.person
  return (
    <button type="button" className="family-card" onClick={onOpen}>
      <span className="caption">{relationLabel(link.rel, link.gender)}{link.sameHouse ? '' : ' · منزل آخر'}</span>
      <b>{fullName(x) || <Missing />}</b>
      <span className="sm-mono family-card__id">{shownId(x.id)}</span>
      <span className="family-card__badges">
        {link.sure
          ? <span className="sm-badge sm-badge--success"><CircleCheck size={12} {...ic} />مؤكد</span>
          : <span className="sm-badge sm-badge--warning"><CircleHelp size={12} {...ic} />محتمل</span>}
        {x.eid && <EmployeeBadge />}
      </span>
    </button>
  )
}
