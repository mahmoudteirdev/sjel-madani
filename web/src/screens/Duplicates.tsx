// «كشف التكرار» (Phase 2, task 11): pairs of records suspected to be the same person, computed when the index is
// built (scripts/build.ts, duplicatePairs). Reviews are kept on this device (src/ui/reviews.ts). The app never
// changes or merges records: corrections happen at the civil registry.
import { CopyCheck, GitCompare, Info } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { db } from '../db/client.ts'
import { IdText } from '../ui/IdText.tsx'
import { usePrefs, useTableClass } from '../ui/settings.ts'
import type { DupRow, PersonRow, Status } from '../db/protocol.ts'
import { count } from '../ui/format.ts'
import { Missing } from '../ui/Missing.tsx'
import { Empty, Pager } from '../ui/Pager.tsx'
import { decisionText, dupReason, levelText, loadReviews, pairHash, type Reviews } from '../ui/reviews.ts'

import { ExportButton } from '../export/ExportButton.tsx'
import { fullName, type Field } from '../export/export.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

export type DupFilter = 'high' | 'medium' | 'reviewed'
export interface Pair { a: number; b: number }

interface Props {
  status: Status | null
  filter: DupFilter
  page: number
  onChange: (patch: { filter?: DupFilter; page?: number }) => void
  /** Opens the compare screen for a pair; queue = the pairs after it in the list, to review next. */
  onCompare: (pair: Pair, queue: Pair[]) => void
  /** The admin area's tabs. */
  tabs: ReactNode
}

/** Pairs to review one after another from the compare screen (kept in the history state, so capped). */
const QUEUE_MAX = 100

type Listed = { row: DupRow; hash: string }

/** One line of «تقرير لجهة السجل»: a pair, both people, and the decision if it was reviewed. */
type ReportRow = { row: DupRow; a?: PersonRow; b?: PersonRow; decision: string | null }
const side = (n: 'a' | 'b', name: string): Field<ReportRow>[] => [
  { key: `id-${n}`, label: `هوية ${name}`, required: true, columns: [{ label: `هوية ${name}`, value: r => (n === 'a' ? r.row.id_a : r.row.id_b), id: true }] },
  { key: `name-${n}`, label: `اسم ${name}`, required: true, columns: [{ label: `اسم ${name}`, value: r => { const p = r[n]; return p ? fullName(p) : null } }] },
]
const reportFields: Field<ReportRow>[] = [
  ...side('a', 'السجل الأول'),
  ...side('b', 'السجل الثاني'),
  { key: 'why', label: 'الاحتمال والسبب', columns: [{ label: 'الاحتمال', value: r => levelText(r.row.level) }, { label: 'سبب الاشتباه', value: r => dupReason(r.row, r.a, r.b) }] },
  { key: 'dob', label: 'تاريخ الميلاد', columns: [{ label: 'ميلاد السجل الأول', value: r => r.a?.dob ?? null }, { label: 'ميلاد السجل الثاني', value: r => r.b?.dob ?? null }] },
  { key: 'mother', label: 'اسم الأم', columns: [{ label: 'أم السجل الأول', value: r => r.a?.mother ?? null }, { label: 'أم السجل الثاني', value: r => r.b?.mother ?? null }] },
  { key: 'decision', label: 'قرار المراجعة', columns: [{ label: 'القرار', value: r => r.decision }] },
]
const FILTER_TEXT: Record<DupFilter, string> = { high: 'احتمال عالٍ', medium: 'احتمال متوسط', reviewed: 'رُوجعت' }
// Hashes of a pair's IDs do not change: kept for the whole tab session.
const hashes = new Map<string, string>()
const hashOf = async (r: DupRow) => {
  const k = `${r.id_a}|${r.id_b}`
  let h = hashes.get(k)
  if (!h) hashes.set(k, h = await pairHash(r.id_a, r.id_b))
  return h
}

export function Duplicates(p: Props) {
  const ready = p.status?.ready === true
  const { pageSize } = usePrefs()
  const tableClass = useTableClass()
  const [list, setList] = useState<Listed[] | { error: string } | null>(null)
  const [reviews] = useState<Reviews>(loadReviews)
  const [people, setPeople] = useState<Map<number, PersonRow>>(new Map())

  useEffect(() => {
    if (!ready) return
    let live = true
    db.dupPairs()
      .then(rows => Promise.all(rows.map(async row => ({ row, hash: await hashOf(row) }))))
      .then(l => { if (live) setList(l) }, (e: Error) => { if (live) setList({ error: e.message }) })
    return () => { live = false }
  }, [ready])

  const all = Array.isArray(list) ? list : null
  const reviewed = all?.filter(x => reviews[x.hash]) ?? []
  const open = (level: 1 | 2) => all?.filter(x => x.row.level === level && !reviews[x.hash]) ?? []
  const shown = p.filter === 'reviewed' ? reviewed : open(p.filter === 'high' ? 1 : 2)
  // The page number comes back through the browser history: the list or the rows per page may have changed since.
  const page = Math.min(p.page, Math.max(0, Math.ceil(shown.length / pageSize) - 1))
  const rows = shown.slice(page * pageSize, (page + 1) * pageSize)
  const rids = rows.flatMap(x => [x.row.a, x.row.b])
  const ridKey = rids.join(',')

  useEffect(() => {
    if (!ridKey) return
    let live = true
    db.people(ridKey.split(',').map(Number)).then(ps => { if (live) setPeople(new Map(ps.map(x => [x.rid, x]))) }, () => {})
    return () => { live = false }
  }, [ridKey])

  const error = list && !Array.isArray(list) ? list.error : p.status && !ready ? 'الفهرس المحلي غير جاهز.' : null
  const chip = (f: DupFilter, label: string, n: number) => (
    <button type="button" className="sm-chip" aria-pressed={p.filter === f} onClick={() => p.onChange({ filter: f, page: 0 })}>
      {label}<span className="sm-chip__count">{all ? count(n) : '…'}</span>
    </button>
  )
  const stat = (label: string, n: number, color: string) => (
    <div className="sm-stat">
      <div className="sm-stat__head">{label}</div>
      <div className="sm-stat__value" style={{ color }}>{all ? count(n) : <span className="sm-skel" style={{ width: 60 }} />}</div>
    </div>
  )
  const compare = (i: number) => {
    const at = page * pageSize + i
    const pair = (x: Listed) => ({ a: x.row.a, b: x.row.b })
    p.onCompare(pair(shown[at]), shown.slice(at + 1, at + 1 + QUEUE_MAX).map(pair))
  }
  const record = (rid: number, id: string) => {
    const x = people.get(rid)
    const name = x ? [x.first, x.father, x.grand, x.family].filter(Boolean).join(' ') : null
    return (
      <span style={{ display: 'flex', flexDirection: 'column', lineHeight: '20px' }}>
        {x ? <span className="sm-name">{name || <Missing />}</span> : <span className="sm-skel" style={{ width: 160 }} />}
        <IdText id={id} style={{ direction: 'ltr', unicodeBidi: 'isolate', textAlign: 'end' }} />
      </span>
    )
  }

  return (
    <main className="app-page family-page" aria-busy={!list && !error}>
      <div className="app-page__head" style={{ flexWrap: 'wrap' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>كشف التكرار</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)', flex: 1 }}>سجلات يُشتبه أنها لنفس الشخص</span>
      </div>
      {p.tabs}
      {error ? (
        <Empty icon={<Info size={28} {...ic} />} title="تعذّر عرض الصفحة" text={error} />
      ) : (
        <>
          <div className="sm-stats dup-stats">
            {stat('احتمال عالٍ', open(1).length, 'var(--danger-text)')}
            {stat('احتمال متوسط', open(2).length, 'var(--warning-text)')}
            {stat('رُوجعت', reviewed.length, 'var(--success-text)')}
          </div>
          <div className="sm-tablewrap">
            <div className="sm-toolbar" style={{ flexWrap: 'wrap' }}>
              <div className="sm-chips" role="group" aria-label="تصفية حسب الاحتمال">
                {chip('high', 'احتمال عالٍ', open(1).length)}
                {chip('medium', 'متوسط', open(2).length)}
                {chip('reviewed', 'رُوجعت', reviewed.length)}
              </div>
              <span style={{ flex: 1 }} />
              {all && (
                <ExportButton
                  title="تقرير لجهة السجل"
                  text="تقرير لجهة السجل"
                  label="تقرير التكرار"
                  about={`كشف التكرار: ${FILTER_TEXT[p.filter]}`}
                  count={shown.length}
                  fields={reportFields}
                  load={async () => {
                    const by = new Map((await db.people([...new Set(shown.flatMap(x => [x.row.a, x.row.b]))])).map(x => [x.rid, x]))
                    return shown.map(({ row, hash }) => ({ row, a: by.get(row.a), b: by.get(row.b), decision: reviews[hash] ? decisionText(reviews[hash].d) : null }))
                  }}
                />
              )}
            </div>
            {all && shown.length === 0 ? (
              <Empty
                icon={<CopyCheck size={28} {...ic} />}
                title={p.filter === 'reviewed' ? 'لم تُراجع أي حالة بعد' : 'لا حالات تنتظر المراجعة هنا'}
                text={p.filter === 'reviewed' ? 'افتح «مقارنة» لأي حالة واختر قرارًا، فتظهر هنا.' : undefined}
              />
            ) : (
              <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
                <table className={tableClass} aria-busy={!all}>
                  <thead>
                    <tr>
                      <th scope="col">السجل الأول</th>
                      <th scope="col">السجل الثاني</th>
                      <th scope="col">الاحتمال</th>
                      <th scope="col">سبب الاشتباه</th>
                      {p.filter === 'reviewed' && <th scope="col">القرار</th>}
                      <th scope="col"><span className="sm-sr">مقارنة</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {all ? rows.map((x, i) => {
                      const r = reviews[x.hash]
                      return (
                        <tr key={`${x.row.a}|${x.row.b}`} style={{ cursor: 'default' }}>
                          <td>{record(x.row.a, x.row.id_a)}</td>
                          <td>{record(x.row.b, x.row.id_b)}</td>
                          <td><span className={`sm-badge ${x.row.level === 1 ? 'sm-badge--danger' : 'sm-badge--warning'}`}>{levelText(x.row.level)}</span></td>
                          <td><span className="caption" style={{ color: 'var(--ink-muted)' }}>{dupReason(x.row, people.get(x.row.a), people.get(x.row.b))}</span></td>
                          {p.filter === 'reviewed' && <td>{r && <span className={`sm-badge ${r.d === 'same' ? 'sm-badge--danger' : 'sm-badge--success'}`}>{decisionText(r.d)}</span>}</td>}
                          <td><button type="button" className="sm-btn sm-btn--sm" onClick={() => compare(i)}><GitCompare size={14} {...ic} />مقارنة</button></td>
                        </tr>
                      )
                    }) : Array.from({ length: 5 }, (_, i) => (
                      <tr key={i} aria-hidden="true" style={{ cursor: 'default' }}>
                        {[160, 160, 50, 220, 70].map((w, j) => <td key={j}><span className="sm-skel" style={{ width: w }} /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {shown.length > pageSize && <Pager total={shown.length} page={page} onPage={n => p.onChange({ page: n })} />}
          </div>
          <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>
            التطبيق لا يعدّل السجلات ولا يدمجها. المراجعة تُعلَّم هنا وتُحفظ على هذا الجهاز، والتصحيح يتم لدى جهة السجل المدني.
          </p>
        </>
      )}
    </main>
  )
}
