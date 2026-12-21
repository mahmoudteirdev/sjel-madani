// Employees directory (Phase 2, task 3): search by name, employee number or national ID; link status
// with the civil registry; the «غير مرتبط» filter; table on desktop, cards on phones; employee drawer.
import { CircleAlert, SearchX, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { db } from '../db/client.ts'
import { shownId, usePrefs, useTableClass } from '../ui/settings.ts'
import type { EmployeeRow, EmployeesResponse, IndexStats, Status } from '../db/protocol.ts'
import { CopyButton } from '../ui/CopyId.tsx'
import { count, employeesCount } from '../ui/format.ts'
import { Missing } from '../ui/Missing.tsx'
import { OpenName } from '../ui/OpenName.tsx'
import { Empty, Pager } from '../ui/Pager.tsx'
import { SearchBar } from '../ui/SearchBar.tsx'
import { useMedia } from '../ui/useMedia.ts'
import { useRowSelection } from '../ui/useRowSelection.ts'
import { EmployeeDrawer, LinkBadge } from './EmployeeDrawer.tsx'
import { maskId } from '../auth/log.ts'
import { ExportButton } from '../export/ExportButton.tsx'
import { employeeFields } from '../export/export.ts'
import { isIdQuery } from '../search/search.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

interface Props {
  status: Status | null
  stats: IndexStats | null
  query: string
  smart: boolean
  unlinked: boolean
  page: number
  onSearch: (query: string, smart: boolean) => void
  onChange: (patch: { smart?: boolean; unlinked?: boolean; page?: number }) => void
  /** Opens a citizen (by national ID) in the citizens results. */
  onOpenPerson: (id: string) => void
  onHome: () => void
  /** Opens this employee's card once the results arrive (from the command palette). */
  openRid?: number
}

type Loaded = { key: string; r: EmployeesResponse } | { key: string; error: string }

export function Employees(p: Props) {
  const { query, smart, unlinked, page } = p
  const ready = p.status?.ready === true
  const key = `${query}|${smart}|${unlinked}|${page}`
  const { pageSize } = usePrefs()
  const tableClass = useTableClass()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const phone = useMedia('(max-width: 640px)')

  useEffect(() => {
    if (!ready) return
    let live = true
    db.findEmployees(query, { smart, unlinked, offset: page * pageSize, limit: pageSize }).then(
      r => { if (live) setLoaded({ key, r }) },
      (e: Error) => { if (live) setLoaded({ key, error: e.message }) },
    )
    return () => { live = false }
  }, [key, query, smart, unlinked, page, pageSize, ready])

  const current = loaded?.key === key ? loaded : null
  const res = current && 'r' in current ? current.r : null
  const failed = current && 'error' in current ? current.error : p.status && !p.status.ready ? 'الفهرس المحلي غير جاهز.' : null
  const { open, openAt, select, close, buttonRef } = useRowSelection(key, res?.rows.length ?? 0, res && p.openRid !== undefined ? res.rows.findIndex(r => r.rid === p.openRid) : -1)

  // A page that came back through the browser history can be past the end once the rows per page changed.
  const pastEnd = res !== null && res.total > 0 && res.rows.length === 0
  useEffect(() => { if (pastEnd) p.onChange({ page: 0 }) }, [pastEnd, p])

  const goPage = (n: number) => {
    p.onChange({ page: n })
    if ((tableRef.current?.getBoundingClientRect().top ?? 0) < 0) tableRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <main className="app-page" style={{ flex: 1, width: '100%', maxWidth: 1440, margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <div className="results-head" style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>دليل الموظفين</h1>
        {p.stats && (
          <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>
            {employeesCount(p.stats.employees)} · <span className="sm-num">{count(p.stats.linkedEmployees)}</span> مرتبطون بالسجل المدني
          </span>
        )}
      </div>

      <SearchBar
        key={query}
        size="md"
        initialQuery={query}
        smart={smart}
        onSmartChange={s => p.onChange({ smart: s, page: 0 })}
        onSubmit={q => p.onSearch(q, smart)}
        disabled={!ready}
        label="بحث بالاسم أو الرقم الوظيفي أو رقم الهوية"
        placeholder="الاسم، الرقم الوظيفي، أو رقم الهوية"
        validate={() => null}
      />
      <span className="caption" style={{ color: 'var(--ink-subtle)' }}>
        {smart ? 'مطابقة ذكية: تتجاهل اختلاف الهمزات والتاء المربوطة والياء.' : 'مطابقة حرفية: تطابق الكتابة كما هي حرفًا بحرف.'}
        {' '}الأرقام تطابق الرقم الوظيفي كاملًا، أو بداية رقم الهوية من خمسة أرقام.
      </span>

      {res && (unlinked || res.unlinked > 0) && (
        <div className="sm-chips" role="group" aria-label="الفلاتر">
          <button type="button" className="sm-chip" aria-pressed={unlinked} onClick={() => p.onChange({ unlinked: !unlinked, page: 0 })}>
            <TriangleAlert size={14} {...ic} />غير مرتبط<span className="sm-chip__count">{count(res.unlinked)}</span>
          </button>
        </div>
      )}

      <div className="results-split">
        <div ref={tableRef} className="sm-tablewrap results-split__main" style={{ scrollMarginTop: 'var(--space-4)' }}>
          {failed ? (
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
            <Empty
              icon={<SearchX size={22} {...ic} />}
              title={query ? <>لا يوجد موظفون لـ «{isIdQuery(query) ? shownId(query.replace(/\s/g, '')) : query}»</> : 'لا يوجد موظفون'}
              text="جرّب الاسم الأول والعائلة فقط، أو الرقم الوظيفي كاملًا."
            />
          ) : (
            <>
              <div className="sm-toolbar">
                <span className="sm-toolbar__count">
                  {res ? <>{employeesCount(res.total)} · <b className="sm-num">{Math.round(res.ms)} ms</b></> : <span className="sm-skel" style={{ width: 120 }} />}
                </span>
                <span style={{ flex: 1 }} />
                {res && (
                  <ExportButton
                    title="تصدير دليل الموظفين"
                    label="دليل الموظفين"
                    about={`الموظفون${query ? `: «${isIdQuery(query) ? maskId(query.replace(/\s/g, '')) : query}»` : ''}${unlinked ? ' · غير مرتبط' : ''}`}
                    count={res.total}
                    fields={employeeFields}
                    load={() => db.findEmployees(query, { smart, unlinked, limit: res.total }).then(r => r.rows)}
                  />
                )}
              </div>
              {phone ? (
                <ul className="sm-cards results-cards" aria-busy={!res}>
                  {res
                    ? res.rows.map((row, i) => <Card key={row.rid} row={row} query={query} smart={smart} selected={open === i} onOpen={() => openAt(i)} buttonRef={buttonRef(i)} />)
                    : Array.from({ length: 5 }, (_, i) => (
                      <li key={i} className="sm-rcard" aria-hidden="true"><span className="sm-skel" style={{ width: 200 }} /><span className="sm-skel" style={{ width: 240 }} /></li>
                    ))}
                </ul>
              ) : (
                <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
                  <table className={tableClass} aria-busy={!res}>
                    <thead>
                      <tr>
                        <th scope="col">الرقم الوظيفي</th>
                        <th scope="col">الاسم</th>
                        <th scope="col">العمل</th>
                        <th scope="col">الدرجة</th>
                        <th scope="col">مكان العمل</th>
                        <th scope="col">بداية العمل</th>
                        <th scope="col">السجل المدني</th>
                      </tr>
                    </thead>
                    <tbody>
                      {res
                        ? res.rows.map((row, i) => <Row key={row.rid} row={row} query={query} smart={smart} selected={open === i} onOpen={() => openAt(i)} buttonRef={buttonRef(i)} />)
                        : Array.from({ length: 8 }, (_, i) => (
                          <tr key={i} aria-hidden="true" style={{ cursor: 'default' }}>
                            {[70, 220, 80, 60, 140, 80, 60].map((w, j) => <td key={j}><span className="sm-skel" style={{ width: w }} /></td>)}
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
            <EmployeeDrawer
              row={res.rows[open]}
              position={page * pageSize + open + 1}
              total={res.total}
              onPrev={open > 0 ? () => select(open - 1) : null}
              onNext={open < res.rows.length - 1 ? () => select(open + 1) : null}
              onClose={close}
              onOpenPerson={p.onOpenPerson}
            />
          </>
        )}
      </div>
      <p className="caption" style={{ color: 'var(--ink-subtle)', margin: 0 }}>
        «غير مرتبط»: لم يُعثر على سجل مدني يطابق رقم الهوية والاسم الأول؛ يحتاج مراجعة من شؤون الموظفين.
      </p>
      <div className="sm-sr" aria-live="polite">{res ? employeesCount(res.total) : ''}</div>
    </main>
  )
}

type ItemProps = {
  row: EmployeeRow; query: string; smart: boolean; selected: boolean
  onOpen: () => void; buttonRef: (el: HTMLButtonElement | null) => void
}

const Eid = ({ eid }: { eid: string | null }) =>
  eid ? <span className="sm-idcell"><span className="sm-mono">{eid}</span><CopyButton id={eid} what="eid" /></span> : <Missing />

function Row({ row, query, smart, selected, onOpen, buttonRef }: ItemProps) {
  return (
    <tr aria-selected={selected || undefined} onClick={onOpen}>
      <td><Eid eid={row.eid} /></td>
      <td><OpenName name={row} query={query} smart={smart} selected={selected} buttonRef={buttonRef} /></td>
      <td>{row.job ? <span className="cell-clip" title={row.job} style={{ maxWidth: 180 }}>{row.job}</span> : <Missing />}</td>
      <td>{row.grade ?? <Missing />}</td>
      <td>{row.workplace ? <span className="cell-clip" title={row.workplace} style={{ maxWidth: 220 }}>{row.workplace}</span> : <Missing />}</td>
      <td className="date">{row.start ? <span className="sm-mono">{row.start}</span> : <Missing />}</td>
      <td><LinkBadge link={row.link} /></td>
    </tr>
  )
}

function Card({ row, query, smart, selected, onOpen, buttonRef }: ItemProps) {
  return (
    <li className="sm-rcard results-card" aria-current={selected || undefined} onClick={onOpen}>
      <div className="sm-rcard__top">
        <div className="sm-li__main">
          <OpenName name={row} query={query} smart={smart} selected={selected} buttonRef={buttonRef} />
          <Eid eid={row.eid} />
        </div>
        <LinkBadge link={row.link} />
      </div>
      <div className="sm-rcard__meta">
        <span>{[row.job, row.grade].filter(Boolean).join(' · ') || <>العمل: <Missing /></>}</span>
        <span>{row.workplace ?? <>مكان العمل: <Missing /></>}</span>
      </div>
    </li>
  )
}
