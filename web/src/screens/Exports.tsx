// «سجل التصدير» (Phase 2, task 6): every file and printed sheet that left the app, who took it out and what was in it.
// Read from the access log. The admin sees everyone's; HR see their own.
import { useEffect, useState } from 'react'
import { KEEP_DAYS, type FileFormat } from '../auth/entry.ts'
import { db } from '../db/client.ts'
import { usePrefs } from '../ui/settings.ts'
import { count, dayTime, files, records } from '../ui/format.ts'
import { Empty, Pager } from '../ui/Pager.tsx'

const DAY = 86_400_000
const TEXT: Record<FileFormat, string> = { xlsx: 'Excel', csv: 'CSV', print: 'طباعة / PDF' }

type Rows = Awaited<ReturnType<typeof db.files>>

export function Exports() {
  const { pageSize } = usePrefs()
  const [week, setWeek] = useState(true)
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Rows | { error: string } | null>(null)

  useEffect(() => {
    let live = true
    db.files(Date.now() - (week ? 7 : KEEP_DAYS) * DAY).then(r => { if (live) setRows(r) }, (e: Error) => { if (live) setRows({ error: e.message }) })
    return () => { live = false }
  }, [week])

  const list = Array.isArray(rows) ? rows : null
  return (
    <main className="app-page family-page" aria-busy={!rows}>
      <h1 className="title-lg results-head" style={{ margin: 0 }}>سجل التصدير</h1>
      <div className="sm-tablewrap">
        <div className="sm-toolbar" style={{ flexWrap: 'wrap' }}>
          <span className="sm-toolbar__count" role="status">
            {list && <>{files(list.length)} خلال {week ? '7 أيام' : 'سنة'} · {records(list.reduce((n, e) => n + e.file.count, 0))}</>}
          </span>
          <span style={{ flex: 1 }} />
          <button type="button" className="sm-chip" aria-pressed={week} onClick={() => { setWeek(w => !w); setPage(0) }}>آخر 7 أيام</button>
        </div>
        {rows && !list ? (
          <Empty title="تعذّر عرض السجل" text={(rows as { error: string }).error} />
        ) : list?.length === 0 ? (
          <Empty title="لا ملفات" text={week ? 'لم يُصدَّر أو يُطبع شيء خلال آخر 7 أيام.' : 'لم يُصدَّر أو يُطبع شيء بعد.'} />
        ) : (
          <div className="sm-tablescroll" style={{ overflowX: 'auto' }} role="region" aria-label="جدول الملفات" tabIndex={0}>
            <table className="sm-table exports-table">
              <thead><tr>{['الملف', 'السجلات', 'الصيغة', 'الوقت', 'المستخدم', 'الهوية'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>
                {!rows && Array.from({ length: 5 }, (_, i) => (
                  <tr key={i} aria-hidden="true">{[220, 40, 40, 90, 90, 80].map((w, j) => <td key={j}><span className="sm-skel" style={{ width: w }} /></td>)}</tr>
                ))}
                {(list ?? []).slice(page * pageSize, (page + 1) * pageSize).map(e => (
                    <tr key={e.seq}>
                      <td>
                        <span className="exports-file"><bdi dir="ltr" className="exports-file__name">{e.file.name}</bdi><span className="caption">{e.text.replace(` · ${e.file.name}`, '')}</span></span>
                      </td>
                      <td><span className="num sm-num">{count(e.file.count)}</span></td>
                      <td>{TEXT[e.file.format]}</td>
                      <td>{dayTime(e.t)}</td>
                      <td>{e.userName}</td>
                      <td>{e.file.masked
                        ? 'هوية مخفية'
                        : <span className="sm-badge sm-badge--warning">هوية كاملة</span>}</td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list && list.length > pageSize && <Pager total={list.length} page={page} onPage={setPage} />}
      </div>
      <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>لا يحتفظ التطبيق بنسخ من الملفات، فقط بهذا الوصف.</p>
    </main>
  )
}
