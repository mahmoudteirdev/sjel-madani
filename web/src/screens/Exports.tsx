// «سجل التصدير» (Phase 2, task 6): every file and printed sheet that left the app, who took it out and what was in it.
// Read from the access log. The admin sees everyone's; HR see their own.
import { CalendarDays, CircleAlert, Eye, EyeOff, FileSpreadsheet, FileText, FolderOutput, Info, Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { can } from '../auth/accounts.ts'
import { KEEP_DAYS, readFiles, type FileFormat } from '../auth/log.ts'
import { useUser } from '../auth/session.ts'
import { usePrefs } from '../ui/settings.ts'
import { exportLimit } from '../export/export.ts'
import { count, dayTime, files, records } from '../ui/format.ts'
import { Empty, Pager } from '../ui/Pager.tsx'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const
const DAY = 86_400_000
const ICON = { xlsx: FileSpreadsheet, csv: FileText, print: Printer }
const TEXT: Record<FileFormat, string> = { xlsx: 'Excel', csv: 'CSV', print: 'طباعة / PDF' }

type Rows = Awaited<ReturnType<typeof readFiles>>

export function Exports() {
  const user = useUser()
  const all = can(user.role, 'admin')
  const own = all ? undefined : user.id
  const { pageSize } = usePrefs()
  const [week, setWeek] = useState(true)
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Rows | { error: string } | null>(null)

  useEffect(() => {
    let live = true
    readFiles(Date.now() - (week ? 7 : KEEP_DAYS) * DAY, own).then(r => { if (live) setRows(r) }, (e: Error) => { if (live) setRows({ error: e.message }) })
    return () => { live = false }
  }, [week, own])

  const list = Array.isArray(rows) ? rows : null
  return (
    <main className="app-page family-page" aria-busy={!rows}>
      <div className="app-page__head" style={{ flexWrap: 'wrap' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>سجل التصدير</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>{all ? 'كل ملف خرج من التطبيق، ومن صدّره، وما فيه' : 'الملفات التي صدّرتها أنت، وما فيها'}</span>
      </div>
      <div className="sm-tablewrap">
        <div className="sm-toolbar" style={{ flexWrap: 'wrap' }}>
          <span className="sm-toolbar__count" role="status">
            {list && <>{files(list.length)} خلال {week ? '7 أيام' : 'سنة'} · {records(list.reduce((n, e) => n + e.file.count, 0))}</>}
          </span>
          <span style={{ flex: 1 }} />
          <button type="button" className="sm-chip" aria-pressed={week} onClick={() => { setWeek(w => !w); setPage(0) }}><CalendarDays size={14} {...ic} />آخر 7 أيام</button>
        </div>
        {rows && !list ? (
          <Empty icon={<CircleAlert size={28} {...ic} />} title="تعذّر عرض السجل" text={(rows as { error: string }).error} />
        ) : list?.length === 0 ? (
          <Empty icon={<FolderOutput size={28} {...ic} />} title="لا ملفات" text={week ? 'لم يُصدَّر أو يُطبع شيء خلال آخر 7 أيام.' : 'لم يُصدَّر أو يُطبع شيء بعد.'} />
        ) : (
          <div className="sm-tablescroll" style={{ overflowX: 'auto' }} role="region" aria-label="جدول الملفات" tabIndex={0}>
            <table className="sm-table exports-table">
              <thead><tr>{['الملف', 'السجلات', 'الصيغة', 'الوقت', 'المستخدم', 'الهوية'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>
                {(list ?? []).slice(page * pageSize, (page + 1) * pageSize).map(e => {
                  const Icon = ICON[e.file.format]
                  return (
                    <tr key={e.seq}>
                      <td>
                        <span className="exports-file"><Icon size={16} {...ic} /><span><bdi dir="ltr" className="exports-file__name">{e.file.name}</bdi><span className="caption">{e.text.replace(` · ${e.file.name}`, '')}</span></span></span>
                      </td>
                      <td><span className="num sm-num">{count(e.file.count)}</span></td>
                      <td>{TEXT[e.file.format]}</td>
                      <td>{dayTime(e.t)}</td>
                      <td>{e.userName}</td>
                      <td>{e.file.masked
                        ? <span className="sm-badge sm-badge--primary"><EyeOff size={12} {...ic} />هوية مخفية</span>
                        : <span className="sm-badge sm-badge--warning"><Eye size={12} {...ic} />هوية كاملة</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {list && list.length > pageSize && <Pager total={list.length} page={page} onPage={setPage} />}
      </div>
      <p className="caption" style={{ margin: 0, display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start', color: 'var(--ink-subtle)' }}>
        <Info size={16} {...ic} style={{ flex: 'none', marginTop: 2 }} />
        <span>التطبيق لا يحتفظ بنسخ من الملفات؛ يحفظ وصفها فقط، على هذا الجهاز. التصدير فوق {count(exportLimit('hr'))} سجل يحتاج صلاحية المدير.</span>
      </p>
    </main>
  )
}
