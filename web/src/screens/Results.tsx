// شاشة النتائج (الويب): شريط البحث، أجزاء الاستعلام، رقائق المحافظة، الجدول بصفحات (عددها من الإعدادات).
// الدرج (بطاقة الشخص) في الخطوة 4c، والنسخ والإشعارات في 4d، وبطاقات الجوال في 4e.
import { BadgeCheck, CircleAlert, GitCompare, ListChecks, MapPinned, Search, SearchX, TriangleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db } from '../db/client.ts'
import { GOV_COUNTS_MAX } from '../db/query.ts'
import type { FindResponse, GovCount, PersonRow, Place, Status } from '../db/protocol.ts'
import { isIdQuery, queryParts } from '../search/search.ts'
import { count, isStale, resultNoun, results } from '../ui/format.ts'
import { CopyButton } from '../ui/CopyId.tsx'
import { IdText } from '../ui/IdText.tsx'
import { Missing } from '../ui/Missing.tsx'
import { OpenName } from '../ui/OpenName.tsx'
import { Empty, Pager } from '../ui/Pager.tsx'
import { useRowSelection } from '../ui/useRowSelection.ts'
import { SearchBar } from '../ui/SearchBar.tsx'
import { setPrefs, shownId, useDevice, usePrefs, useTableClass } from '../ui/settings.ts'
import { useMedia } from '../ui/useMedia.ts'
import { PersonDrawer, type PersonPage } from './PersonDrawer.tsx'
import { useCan } from '../auth/session.ts'
import { maskId } from '../auth/log.ts'
import { ExportButton } from '../export/ExportButton.tsx'
import { personFields } from '../export/export.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

/**
 * تصفية بمحافظة: gov null = غير مسجّلة. place: an area (and hood) inside it, from the geo explorer; label names
 * the governorate, area and hood for the chip. A place filter is kept across new searches and the matching mode.
 */
export interface GovFilter { gov: number | null; place?: Place & { label: string } }
const exportFields = personFields<PersonRow>(p => p)

// 640px and below: the table becomes a list of cards (spec, section 4).
const PHONE = '(max-width: 640px)'

interface Props {
  status: Status | null
  query: string
  smart: boolean
  filter: GovFilter | null
  page: number
  /** استعلام جديد (يُضاف إلى سجل المتصفح)، مع فلتر المنطقة إن وُجد. */
  onSearch: (query: string, smart: boolean, filter?: GovFilter | null) => void
  /** تغيير الوضع أو التصفية أو الصفحة للاستعلام نفسه. */
  onChange: (patch: { smart?: boolean; filter?: GovFilter | null; page?: number }) => void
  /** firstView: الصفحة الأولى دون تصفية، أي بحث جديد يُسجَّل في «عمليات البحث الأخيرة». */
  onResult: (r: FindResponse, query: string, smart: boolean, firstView: boolean) => void
  onHome: () => void
  /** A person's card was opened (for «مؤشرات النجاح»). */
  onOpened: () => void
  /** Opens an employee (by employee number) in the employees directory. */
  onOpenEmployee: (eid: string) => void
  /** Opens the household or family links page of a person (Phase 2, task 8). */
  onPersonPage: (page: PersonPage, rid: number) => void
  onBulk: () => void
  /** Opens the geo explorer (Phase 2, task 12). */
  onGeo: () => void
  /** Compare two selected people (Phase 2, task 11). */
  onCompare: (a: number, b: number) => void
  /** Opens this person's card once the results arrive (from the command palette). */
  openRid?: number
}

type Loaded = { key: string; r: FindResponse } | { key: string; error: string }

const govLabel = (c: GovCount | undefined, gov: number | null) =>
  c?.name ?? (gov === null ? 'غير مسجّلة' : `رمز ${gov}`)

export function Results(p: Props) {
  const { query, smart, filter, page } = p
  const can = useCan()
  const { pageSize, density, suggest } = usePrefs()
  const tableClass = useTableClass()
  const { staleDays } = useDevice()
  const ready = p.status?.ready === true
  const place = useMemo(() => filter?.place ? { area: filter.place.area, hood: filter.place.hood } : undefined, [filter])
  const key = `${query}|${smart}|${filter ? String(filter.gov) : '*'}|${place ? `${place.area}/${place.hood}` : ''}|${page}`
  // A place filter stays when the query or the matching mode changes; a governorate chip does not.
  const keep = filter?.place ? filter : null
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  // undefined = قيد التحميل، null = النتائج أكثر من أن تُوزَّع على المحافظات.
  const [counts, setCounts] = useState<GovCount[] | null | undefined>(undefined)
  const tableRef = useRef<HTMLDivElement>(null)
  const phone = useMedia(PHONE)
  const { onResult } = p

  useEffect(() => {
    if (!query || !ready) return
    let live = true
    const firstView = !filter && page === 0
    db.find(query, { smart, offset: page * pageSize, limit: pageSize, gov: filter?.gov, place }).then(
      r => { if (live) { setLoaded({ key, r }); onResult(r, query, smart, firstView) } },
      (e: Error) => { if (live) setLoaded({ key, error: e.message }) },
    )
    return () => { live = false }
  }, [key, query, smart, filter, place, page, pageSize, ready, onResult])

  // توزيع المحافظات مرة لكل استعلام (الشاشة يُعاد إنشاؤها عند تغيّر الاستعلام أو الوضع).
  const inPlace = keep !== null
  useEffect(() => {
    if (!query || !ready || inPlace) return
    let live = true
    db.govCounts(query, smart).then(c => { if (live) setCounts(c) }, () => {})
    return () => { live = false }
  }, [query, smart, ready, inPlace])

  const current = loaded?.key === key ? loaded : null
  const res = current && 'r' in current ? current.r : null
  const failed = current && 'error' in current ? current.error : p.status && !p.status.ready ? 'الفهرس المحلي غير جاهز.' : null

  // Up to two people picked for «مقارنة»; kept across pages and filters of the same search.
  const [picked, setPicked] = useState<{ rid: number; name: string }[]>([])
  const pick = (row: PersonRow) => setPicked(ps => ps.some(x => x.rid === row.rid) ? ps.filter(x => x.rid !== row.rid)
    : ps.length < 2 ? [...ps, { rid: row.rid, name: [row.first, row.father, row.grand, row.family].filter(Boolean).join(' ') }] : ps)
  const pickProps = (row: PersonRow) => {
    const on = picked.some(x => x.rid === row.rid)
    return { picked: on, pickDisabled: !on && picked.length >= 2, onPick: () => pick(row) }
  }

  const { open, openAt, select, close, buttonRef } = useRowSelection(key, res?.people.length ?? 0, res && p.openRid !== undefined ? res.people.findIndex(r => r.rid === p.openRid) : -1)

  const exportAbout = `نتائج «${isIdQuery(query) ? maskId(query.replace(/\s/g, '')) : query}»`
    + (filter?.place ? ` · المنطقة: ${filter.place.label}` : filter ? ` · المحافظة: ${govLabel(counts?.find(c => c.gov === filter.gov), filter.gov)}` : '')

  const { onOpened } = p
  useEffect(() => { if (open !== null) onOpened() }, [open, onOpened])

  // A page that came back through the browser history can be past the end once the rows per page changed.
  const pastEnd = res !== null && res.total > 0 && res.people.length === 0
  useEffect(() => { if (pastEnd) p.onChange({ page: 0 }) }, [pastEnd, p])

  const goPage = (n: number) => {
    p.onChange({ page: n })
    const top = tableRef.current?.getBoundingClientRect().top ?? 0
    if (top < 0) tableRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <main className="app-page" style={{ flex: 1, width: '100%', maxWidth: 1440, margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {p.status?.ready && isStale(p.status.builtAt, staleDays) && (
        // Issue #3 (step 10): results from an old index say so, with the date and a way to update.
        <div role="status" className="results-stale">
          <TriangleAlert size={16} {...ic} />
          <span style={{ flex: 1 }}>الفهرس قديم · آخر تحديث <span className="sm-mono">{p.status.builtAt.slice(0, 10)}</span></span>
          <button type="button" className="sm-btn sm-btn--sm" onClick={p.onHome}>تحديث</button>
        </div>
      )}
      <div className="results-head" style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-3)' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>سجل المواطنين</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>نتائج البحث</span>
      </div>

      <SearchBar
        key={query}
        size="md"
        initialQuery={query}
        smart={smart}
        onSmartChange={s => p.onChange({ smart: s, filter: keep, page: 0 })}
        onSubmit={q => p.onSearch(q, smart, keep)}
        disabled={!ready}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-2) var(--space-4)' }}>
        <span className="caption" style={{ color: 'var(--ink-subtle)', flex: '1 1 240px' }}>
          {smart ? 'مطابقة ذكية: تتجاهل اختلاف الهمزات والتاء المربوطة والياء.' : 'مطابقة حرفية: تطابق الكتابة كما هي حرفًا بحرف.'}
        </span>
        <button type="button" className="sm-btn sm-btn--sm" onClick={p.onGeo}><MapPinned size={14} {...ic} />المستكشف الجغرافي</button>
        {can('bulk') && <button type="button" className="sm-btn sm-btn--sm" onClick={p.onBulk}><ListChecks size={14} {...ic} />بحث جماعي بقائمة هويات</button>}
      </div>

      {query && (
        <div className="sm-search__parse">
          {isIdQuery(query)
            ? <span className="sm-parse">رقم الهوية يبدأ بـ <b className="sm-mono">{shownId(query.replace(/\s/g, ''))}</b></span>
            : queryParts(query).map((x, i) => <span key={i} className="sm-parse">{x.label} <b>{x.text}</b></span>)}
        </div>
      )}

      {filter?.place ? (
        <div className="sm-chips">
          <span className="sm-chip sm-chip--filter">
            المنطقة: <b>{filter.place.label}</b>
            <button type="button" className="sm-chip__x" aria-label="إزالة فلتر المنطقة" onClick={() => p.onChange({ filter: null, page: 0 })}>
              <X size={12} {...ic} />
            </button>
          </span>
        </div>
      ) : filter ? (
        <div className="sm-chips">
          <span className="sm-chip sm-chip--filter">
            المحافظة: <b>{govLabel(counts?.find(c => c.gov === filter.gov), filter.gov)}</b>
            <button type="button" className="sm-chip__x" aria-label="إزالة فلتر المحافظة" onClick={() => p.onChange({ filter: null, page: 0 })}>
              <X size={12} {...ic} />
            </button>
          </span>
        </div>
      ) : counts === null ? (
        <span className="caption" style={{ color: 'var(--ink-subtle)' }}>
          أكثر من <span className="sm-num">{count(GOV_COUNTS_MAX)}</span> نتيجة: أضف جزءًا آخر من الاسم لتظهر رقائق المحافظات.
        </span>
      ) : counts && counts.length > 1 ? (
        <div className="sm-chips" role="group" aria-label="تضييق حسب المحافظة">
          {counts.map(c => (
            <button key={String(c.gov)} type="button" className="sm-chip" aria-pressed="false" onClick={() => p.onChange({ filter: { gov: c.gov }, page: 0 })}>
              {govLabel(c, c.gov)}<span className="sm-chip__count">{count(c.n)}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="results-split">
      <div ref={tableRef} className="sm-tablewrap results-split__main" style={{ scrollMarginTop: 'var(--space-4)' }}>
        {!query ? (
          filter?.place
            ? <Empty icon={<Search size={22} {...ic} />} title={<>البحث في {filter.place.label}</>} text="اكتب الاسم أو رقم الهوية في شريط البحث أعلاه، وتظهر النتائج من هذه المنطقة فقط." />
            : <Empty icon={<Search size={22} {...ic} />} title="ابدأ البحث" text="اكتب الاسم (من جزء إلى أربعة أجزاء) أو رقم الهوية في شريط البحث أعلاه." />
        ) : failed ? (
          <div className="sm-empty" role="alert">
            <span className="sm-empty__icon" style={{ color: 'var(--danger)' }}><CircleAlert size={22} {...ic} /></span>
            <div className="sm-empty__title">تعذّر فتح قاعدة البيانات</div>
            <div className="sm-empty__text">{failed} أعد المحاولة، أو افتح لوحة الفهرس المحلي في الرئيسية.</div>
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <button type="button" className="sm-btn sm-btn--primary" onClick={() => location.reload()}>إعادة المحاولة</button>
              <button type="button" className="sm-btn" onClick={p.onHome}>الفهرس المحلي</button>
            </div>
          </div>
        ) : res && res.total === 0 ? (
          <NoResults query={query} smart={smart} suggestion={suggest ? res.suggestion : null} scope={keep} onSearch={p.onSearch} onSmart={() => p.onChange({ smart: true, filter: keep, page: 0 })} />
        ) : (
          <>
            <div className="sm-toolbar" style={{ flexWrap: 'wrap' }}>
              <span className="sm-toolbar__count">
                {res ? (
                  <>{res.total > 2 ? <><b>{count(res.total)}</b> {resultNoun(res.total)}</> : results(res.total)} · <b className="sm-num">{Math.round(res.ms)} ms</b></>
                ) : <span className="sm-skel" style={{ width: 120 }} />}
              </span>
              <span style={{ flex: 1 }} />
              {res && (
                <ExportButton
                  title="تصدير نتائج البحث"
                  label="نتائج المواطنين"
                  about={exportAbout}
                  count={res.total}
                  fields={exportFields}
                  load={() => db.find(query, { smart, gov: filter?.gov, place, limit: res.total }).then(r => r.people)}
                />
              )}
              {!phone && (
                <div className="sm-seg" role="group" aria-label="الكثافة">
                  <button type="button" aria-pressed={density === 'compact'} onClick={() => setPrefs({ density: 'compact' })}>مضغوط</button>
                  <button type="button" aria-pressed={density === 'comfortable'} onClick={() => setPrefs({ density: 'comfortable' })}>مريح</button>
                </div>
              )}
            </div>
            {picked.length > 0 && (
              <div className="results-pickbar" role="region" aria-label="المقارنة">
                <span className="body-sm" style={{ flex: '1 1 200px' }}>
                  {picked.length === 1 ? <>تم تحديد <b>{picked[0].name}</b>. حدّد شخصًا آخر للمقارنة.</> : <>تم تحديد شخصين للمقارنة.</>}
                </span>
                <button type="button" className="sm-btn sm-btn--sm sm-btn--primary" disabled={picked.length !== 2} onClick={() => p.onCompare(picked[0].rid, picked[1].rid)}>
                  <GitCompare size={14} {...ic} />مقارنة
                </button>
                <button type="button" className="sm-btn sm-btn--sm sm-btn--ghost" onClick={() => setPicked([])}>إلغاء التحديد</button>
              </div>
            )}
            {phone ? (
              <ul className="sm-cards results-cards" aria-busy={!res}>
                {res
                  ? res.people.map((row, i) => (
                    <Card key={row.rid} row={row} query={query} smart={smart} selected={open === i} onOpen={() => openAt(i)} buttonRef={buttonRef(i)} {...pickProps(row)} />
                  ))
                  : Array.from({ length: 5 }, (_, i) => (
                    <li key={i} className="sm-rcard" aria-hidden="true">
                      <span className="sm-skel" style={{ width: 200 }} />
                      <span className="sm-skel" style={{ width: 90 }} />
                      <span className="sm-skel" style={{ width: 240 }} />
                    </li>
                  ))}
              </ul>
            ) : (
            <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
              <table className={tableClass} aria-busy={!res}>
                <thead>
                  <tr>
                    <th scope="col"><span className="sm-sr">تحديد للمقارنة</span></th>
                    <th scope="col">رقم الهوية</th>
                    <th scope="col">الاسم الكامل</th>
                    <th scope="col">اسم الأم</th>
                    <th scope="col">تاريخ الميلاد</th>
                    <th scope="col">المحافظة</th>
                    <th scope="col">المنطقة</th>
                    <th scope="col">ارتباط</th>
                  </tr>
                </thead>
                <tbody>
                  {res
                    ? res.people.map((row, i) => (
                      <Row key={row.rid} row={row} query={query} smart={smart} selected={open === i} onOpen={() => openAt(i)} buttonRef={buttonRef(i)} {...pickProps(row)} />
                    ))
                    : Array.from({ length: 8 }, (_, i) => (
                      <tr key={i} aria-hidden="true" style={{ cursor: 'default' }}>
                        {[18, 90, 220, 60, 80, 70, 90, 40].map((w, j) => <td key={j}><span className="sm-skel" style={{ width: w }} /></td>)}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            )}
            {res && <Pager total={res.total} page={page} onPage={goPage} />}
          </>
        )}
      </div>
      {res && open !== null && (
        <>
          <div className="results-scrim" aria-hidden="true" onClick={close} />
          <PersonDrawer
            person={res.people[open]}
            position={page * pageSize + open + 1}
            total={res.total}
            onPrev={open > 0 ? () => select(open - 1) : null}
            onNext={open < res.people.length - 1 ? () => select(open + 1) : null}
            onClose={close}
            onOpenEmployee={p.onOpenEmployee}
            onPage={p.onPersonPage}
          />
        </>
      )}
      </div>
      <div className="sm-sr" aria-live="polite">{res ? results(res.total) : ''}</div>
    </main>
  )
}

type ItemProps = {
  row: PersonRow; query: string; smart: boolean; selected: boolean
  onOpen: () => void; buttonRef: (el: HTMLButtonElement | null) => void
  picked: boolean; pickDisabled: boolean; onPick: () => void
}

/** The checkbox that picks a person for «مقارنة». Clicking it never opens the card. */
function PickBox({ row, picked, pickDisabled, onPick }: Pick<ItemProps, 'row' | 'picked' | 'pickDisabled' | 'onPick'>) {
  const name = [row.first, row.father, row.grand, row.family].filter(Boolean).join(' ')
  return (
    <label className="results-pickcell" onClick={e => e.stopPropagation()} title={pickDisabled ? 'يمكن مقارنة شخصين فقط' : undefined}>
      <input type="checkbox" className="results-pick" checked={picked} disabled={pickDisabled} onChange={onPick} aria-label={`تحديد ${name || shownId(row.id)} للمقارنة`} />
    </label>
  )
}

const badge = <span className="sm-badge sm-badge--accent"><BadgeCheck size={12} {...ic} />موظف</span>
/** «موظف» shows employment, so only to roles that may see the employees directory (and can be switched off). */
function Employee() {
  const can = useCan()
  const prefs = usePrefs()
  return can('employees') && prefs.badge ? badge : null
}

function Row({ row, query, smart, selected, onOpen, buttonRef, ...pick }: ItemProps) {
  return (
    // النقر على الصف أو الاسم يفتح الدرج؛ زر الاسم هو ما يصله Tab ويعود إليه التركيز عند الإغلاق.
    <tr aria-selected={selected || undefined} onClick={onOpen}>
      <td><PickBox row={row} {...pick} /></td>
      <td><span className="sm-idcell"><IdText id={row.id} /><CopyButton id={row.id} /></span></td>
      <td><OpenName name={row} query={query} smart={smart} selected={selected} buttonRef={buttonRef} /></td>
      <td>{row.mother ?? <Missing />}</td>
      <td className="date">{row.dob ? <span className="sm-mono">{row.dob}</span> : <Missing />}</td>
      <td>{row.gov ?? <Missing />}</td>
      <td>{row.area ?? <Missing />}</td>
      <td>{row.eid && <Employee />}</td>
    </tr>
  )
}

/** Phone layout of one result, as in the step 8 design, plus a copy button next to the ID. */
function Card({ row, query, smart, selected, onOpen, buttonRef, ...pick }: ItemProps) {
  const place = [row.gov, row.area].filter(Boolean).join(' · ')
  return (
    <li className="sm-rcard results-card" aria-current={selected || undefined} onClick={onOpen}>
      <div className="sm-rcard__top">
        <div className="sm-li__main">
          <OpenName name={row} query={query} smart={smart} selected={selected} buttonRef={buttonRef} />
          <span className="sm-idcell"><IdText id={row.id} /><CopyButton id={row.id} /></span>
        </div>
        {row.eid && <Employee />}
        <PickBox row={row} {...pick} />
      </div>
      <div className="sm-rcard__meta">
        <span>الأم: {row.mother ?? <Missing />}</span>
        <span className="date">{row.dob ? <span className="sm-mono">{row.dob}</span> : <>الميلاد: <Missing /></>}</span>
        <span>{place || <>المكان: <Missing /></>}</span>
      </div>
    </li>
  )
}

/** صفر نتائج: يقتبس الاستعلام ثم اقتراح واحد محدد (المواصفات، القسم 7). */
function NoResults({ query, smart, suggestion, scope, onSearch, onSmart }: {
  query: string; smart: boolean; suggestion: string | null
  /** The place filter that stays on, if any: the smart count is taken inside it. */
  scope: GovFilter | null
  onSearch: (q: string, smart: boolean) => void; onSmart: () => void
}) {
  const id = isIdQuery(query)
  const { privacy } = usePrefs()
  // Strict mode found nothing: show how many smart matching would find before the user switches.
  const offerSmart = !suggestion && !smart && !id
  const [smartTotal, setSmartTotal] = useState<number | null>(null)
  useEffect(() => {
    if (!offerSmart) return
    let live = true
    db.find(query, { smart: true, gov: scope?.gov, place: scope?.place && { area: scope.place.area, hood: scope.place.hood } })
      .then(r => { if (live) setSmartTotal(r.total) }, () => {})
    return () => { live = false }
  }, [offerSmart, query, scope])
  return (
    <Empty
      icon={<SearchX size={22} {...ic} />}
      title={<>لا توجد نتائج لـ «{id && privacy ? shownId(query) : query}»</>}
      text={suggestion || (offerSmart && smartTotal !== 0) ? undefined : scope?.place
        ? `لا نتائج داخل ${scope.place.label}. أزل فلتر المنطقة للبحث في كل السجل.`
        : id
        ? 'تحقق من أرقام الهوية، أو اكتب أول خمسة أرقام فقط.'
        : 'جرّب حذف اسم الجد، أو ابحث بالاسم والعائلة فقط.'}
    >
      {suggestion ? (
        <button type="button" className="sm-btn sm-btn--primary" onClick={() => onSearch(suggestion, smart)}>هل تقصد «{suggestion}»؟</button>
      ) : offerSmart && smartTotal !== 0 ? (
        <button type="button" className="sm-btn sm-btn--primary" onClick={onSmart}>
          تفعيل المطابقة الذكية{smartTotal !== null && <> · {results(smartTotal)}</>}
        </button>
      ) : null}
    </Empty>
  )
}
