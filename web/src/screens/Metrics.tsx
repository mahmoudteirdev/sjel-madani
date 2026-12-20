// «مؤشرات النجاح» (Phase 2, task 12): how citizen searches went on this device in the last 14 days, from the
// local event log (src/ui/metrics.ts). Until users come in step 6g, the figures cover everyone using this device.
import { ChartColumn, CircleCheck, CopyCheck, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { count } from '../ui/format.ts'
import { clearEvents, kindText, loadEvents, PERIOD_DAYS, REASONS, summarize, TARGET } from '../ui/metrics.ts'
import { Empty } from '../ui/Pager.tsx'
import { toast } from '../ui/toast.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`
const secs = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)} ث`

/** A round step for the chart's grid: 1, 2 or 5 times a power of ten, about a third of the largest day. */
function gridStep(max: number) {
  const raw = Math.max(1, max / 3)
  const p = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map(m => m * p).find(s => s >= raw)!
}

export function Metrics({ onDups }: { onDups: () => void }) {
  const [events, setEvents] = useState(() => loadEvents())
  const s = summarize(events)

  const clear = () => {
    clearEvents()
    setEvents([])
    toast({ kind: 'success', title: 'تم مسح سجل المؤشرات' })
  }

  const stat = (head: string, value: string | null, target: string, ok: boolean | null, foot: string | null) => (
    <div className="sm-stat">
      <div className="sm-stat__head">{head}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <span className="sm-stat__value">{value ?? '—'}</span>
        <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{target}</span>
      </div>
      <div className="sm-stat__foot" style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
        {ok === null ? <span>لا بيانات بعد</span> : ok ? (
          <span className="sm-badge sm-badge--success"><CircleCheck size={12} {...ic} />ضمن الهدف</span>
        ) : (
          <span className="sm-badge sm-badge--warning"><TriangleAlert size={12} {...ic} />دون الهدف</span>
        )}
        {foot && <span>{foot}</span>}
      </div>
    </div>
  )

  const max = Math.max(0, ...s.daily.map(d => d.n))
  const step = gridStep(max)
  const top = step * Math.max(1, Math.ceil(max / step))
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const H = 200
  const maxDay = s.daily.findIndex(d => d.n === max)
  const ns = s.daily.map(d => d.n)
  const topReason = Math.max(0, ...s.reasons.map(r => r.share))

  return (
    <main className="app-page family-page metrics-page">
      <div className="app-page__head" style={{ flexWrap: 'wrap' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>مؤشرات النجاح</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)', flex: 1 }}>آخر {PERIOD_DAYS} يومًا · هذا الجهاز</span>
        <button type="button" className="sm-btn sm-btn--sm sm-btn--ghost" onClick={onDups}><CopyCheck size={14} {...ic} />كشف التكرار</button>
      </div>

      <div className="sm-stats">
        {stat('معدل إتمام البحث', s.completion === null ? null : pct(s.completion), 'الهدف: 95% فأكثر',
          s.completion === null ? null : s.completion >= TARGET.completion,
          s.completion !== null && s.completion < TARGET.completion && s.weakest !== null ? `البحث ب${kindText(s.weakest)} يخفضه` : 'بحث بنتائج انتهى بفتح بطاقة')}
        {stat('زمن الوصول إلى السجل', s.openMs === null ? null : secs(s.openMs), 'الهدف: أقل من 10 ث',
          s.openMs === null ? null : s.openMs < TARGET.openMs, 'الوسيط')}
        {stat('البحث بلا نتائج', s.noResults === null ? null : pct(s.noResults), 'الهدف: أقل من 5%',
          s.noResults === null ? null : s.noResults < TARGET.noResults,
          s.noResultsBefore === null ? null : `كان ${pct(s.noResultsBefore)} في الـ${PERIOD_DAYS} يومًا السابقة`)}
      </div>

      <div className="metrics-layout">
        <section className="sm-panel metrics-panel metrics-panel--wide">
          <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <figcaption className="heading">عمليات البحث يوميًا · آخر {PERIOD_DAYS} يومًا</figcaption>
            {s.searches === 0 ? (
              <Empty icon={<ChartColumn size={28} {...ic} />} title="لا عمليات بحث بعد" text={`لم يُسجَّل أي بحث في سجل المواطنين على هذا الجهاز في آخر ${PERIOD_DAYS} يومًا.`} />
            ) : (
              <>
                <div role="img" className="mx-chart"
                  aria-label={`عمليات البحث يوميًا من ${s.daily[0].day} إلى ${s.daily.at(-1)!.day}، بين ${count(Math.min(...ns))} و${count(max)}`}>
                  <div className="mx-plot" style={{ height: H }}>
                    {ticks.map(t => (
                      <div key={t} aria-hidden="true" className="mx-grid" style={{ bottom: (t / top) * H }}>
                        <span className="num caption mx-grid__label">{count(t)}</span>
                      </div>
                    ))}
                    <div className="mx-bars">
                      {s.daily.map((d, i) => (
                        <div key={d.day} className="mx-col" title={`${d.day}: ${count(d.n)} عملية بحث`}>
                          <span className="mx-bar" style={{ height: (d.n / top) * H }} />
                          {(i === maxDay || i === s.daily.length - 1) && d.n > 0 && (
                            <span className="num caption mx-value" style={{ bottom: (d.n / top) * H + 4 }}>{count(d.n)}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mx-days" aria-hidden="true">
                    {s.daily.map((d, i) => (
                      <span key={d.day} className="num caption" style={{ visibility: (s.daily.length - 1 - i) % 2 ? 'hidden' : 'visible' }}>{d.day}</span>
                    ))}
                  </div>
                </div>
                <span className="caption" style={{ color: 'var(--ink-subtle)' }}>الأيام من اليمين (الأقدم) إلى اليسار (الأحدث).</span>
              </>
            )}
          </figure>
        </section>

        <section className="sm-panel metrics-panel" aria-labelledby="mx-reasons">
          <h2 id="mx-reasons" className="heading" style={{ margin: 0 }}>لماذا ينتهي البحث بلا نتائج</h2>
          {topReason === 0 ? (
            <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>لا بحث بلا نتائج في هذه الفترة.</span>
          ) : (
            <table className="sm-table geo-table">
              <caption className="sm-sr">أسباب البحث بلا نتائج</caption>
              <tbody>
                {s.reasons.map(r => (
                  <tr key={r.reason}>
                    <th scope="row" style={{ whiteSpace: 'normal' }}>{REASONS.find(([k]) => k === r.reason)![1]}</th>
                    <td style={{ width: '30%' }}><span className="geo-bar" style={{ width: `${(r.share / topReason) * 100}%`, minWidth: r.share ? 4 : 0 }} /></td>
                    <td className="num geo-n">{Math.round(r.share * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <span className="caption" style={{ color: 'var(--ink-subtle)' }}>لا تُحفظ الأسماء ولا الأرقام المبحوث عنها هنا، فقط نوع السبب.</span>
        </section>
      </div>

      <div className="caption metrics-note">
        <ShieldCheck size={16} {...ic} />
        <span style={{ flex: 1 }}>
          تُقاس المؤشرات من عمليات البحث في سجل المواطنين على هذا الجهاز فقط، ولا يُرسل أي شيء خارجه. يُحفظ السجل 30 يومًا.
        </span>
        <button type="button" className="sm-btn sm-btn--sm" onClick={clear} disabled={!events.length}>
          <Trash2 size={14} {...ic} />مسح سجل المؤشرات
        </button>
      </div>
    </main>
  )
}
