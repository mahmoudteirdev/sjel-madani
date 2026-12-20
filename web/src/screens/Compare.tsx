// «مقارنة سجلين» (Phase 2, task 11): two records field by field. Opened from «كشف التكرار» (with the review
// buttons) or from the search results with two people selected (to tell two people with the same name apart).
import { ArrowLeftRight, Check, Info, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../db/client.ts'
import type { PersonRow, Status } from '../db/protocol.ts'
import { formatId } from '../search/search.ts'
import { CopyButton } from '../ui/CopyId.tsx'
import { Missing } from '../ui/Missing.tsx'
import { Empty } from '../ui/Pager.tsx'
import { decisionText, fieldMatch, loadReviews, pairHash, saveReview, type Decision, type Review } from '../ui/reviews.ts'
import { toast } from '../ui/toast.ts'
import { audit } from '../auth/audit.ts'
import { useCan, useUser } from '../auth/session.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

interface Props {
  status: Status | null
  a: number
  b: number
  /** 'dups': from «كشف التكرار», with the review buttons. 'results': from the search results. */
  from: 'dups' | 'results'
  onBack: () => void
  /** After a decision or «تخطّي»: the next pair, or back to the list. */
  onDone: () => void
}

const FIELDS: { label: string; value: (p: PersonRow) => string | null; names?: boolean }[] = [
  { label: 'الاسم', value: p => p.first, names: true },
  { label: 'اسم الأب', value: p => p.father, names: true },
  { label: 'اسم الجد', value: p => p.grand, names: true },
  { label: 'العائلة', value: p => p.family, names: true },
  { label: 'اسم الأم', value: p => p.mother, names: true },
  { label: 'تاريخ الميلاد', value: p => p.dob },
  { label: 'المحافظة', value: p => p.gov },
  { label: 'المنطقة', value: p => p.area },
  { label: 'رقم المنزل', value: p => (p.house_no !== null && p.house_no > 0 ? String(p.house_no) : null) },
  { label: 'الربط الوظيفي', value: p => p.eid },
]

/** «حقل واحد متطابق»، «حقلان متطابقان»، «7 حقول متطابقة»؛ والمختلفة مثلها. */
function fields(n: number, same: boolean): string {
  if (n === 1) return same ? 'حقل واحد متطابق' : 'حقل واحد مختلف'
  if (n === 2) return same ? 'حقلان متطابقان' : 'حقلان مختلفان'
  return `${n} ${same ? 'حقول متطابقة' : 'مختلفة'}`
}

type Loaded = { people: [PersonRow, PersonRow]; hash: string; review: Review | null } | { missing: true } | { error: string }

export function Compare(p: Props) {
  const ready = p.status?.ready === true
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const user = useUser()
  const can = useCan()

  useEffect(() => {
    if (!ready) return
    let live = true
    db.people([p.a, p.b]).then(async ps => {
      if (ps.length !== 2) { if (live) setLoaded({ missing: true }); return }
      const hash = await pairHash(ps[0].id, ps[1].id)
      if (!live) return
      setLoaded({ people: [ps[0], ps[1]], hash, review: loadReviews()[hash] ?? null })
      for (const x of ps) audit('view', `${[x.first, x.father, x.grand, x.family].filter(Boolean).join(' ') || 'سجل بلا اسم'} · مقارنة`, x.id)
    }, (e: Error) => { if (live) setLoaded({ error: e.message }) })
    return () => { live = false }
  }, [p.a, p.b, ready])

  const decide = (d: Decision) => {
    if (!loaded || !('hash' in loaded)) return
    saveReview(loaded.hash, d, user.name)
    toast({ kind: 'success', title: 'تم حفظ القرار', text: decisionText(d) })
    p.onDone()
  }

  const error = loaded && 'error' in loaded ? loaded.error : p.status && !ready ? 'الفهرس المحلي غير جاهز.' : null
  const pair = loaded && 'people' in loaded ? loaded.people : null
  const rows = pair ? FIELDS.filter(f => can('employees') || f.label !== 'الربط الوظيفي').map(f => {
    const [x, y] = [f.value(pair[0]), f.value(pair[1])]
    return { ...f, x, y, kind: !x && !y ? 'none' as const : fieldMatch(x, y, !!f.names) }
  }) : []
  const same = rows.filter(r => r.kind === 'same' || r.kind === 'normalized').length
  const diff = rows.filter(r => r.kind === 'different').length

  const head = (label: string, x: PersonRow) => (
    <th scope="col" className="cmp-head">
      <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{label}</span>
      <span style={{ fontSize: 15 }}>{[x.first, x.father, x.grand, x.family].filter(Boolean).join(' ') || <Missing />}</span>
      <span className="sm-idcell"><span className="sm-mono">{formatId(x.id)}</span><CopyButton id={x.id} /></span>
    </th>
  )

  return (
    <main className="app-page family-page" aria-busy={!loaded && !error}>
      <nav aria-label="مسار التنقل" className="caption app-crumbs">
        <a href="/" onClick={e => { e.preventDefault(); p.onBack() }}>{p.from === 'dups' ? 'كشف التكرار' : 'نتائج البحث'}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">مقارنة</span>
      </nav>
      {error ? (
        <Empty icon={<Info size={28} {...ic} />} title="تعذّر عرض الصفحة" text={error} />
      ) : loaded && 'missing' in loaded ? (
        <Empty icon={<Info size={28} {...ic} />} title="أحد السجلين غير موجود في الفهرس" text="ربما تغيّر الفهرس منذ فتح الصفحة." />
      ) : (
        <>
          <div className="app-page__head">
            <h1 className="title-lg" style={{ margin: 0 }}>مقارنة سجلين</h1>
            {pair && <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>{diff === 0 ? 'لا اختلاف في الحقول المسجّلة' : `${fields(same, true)} · ${fields(diff, false)}`}</span>}
          </div>
          {pair ? (
            <div className="sm-tablewrap" style={{ overflowX: 'auto' }}>
              <table className="sm-table cmp-table">
                <thead>
                  <tr>
                    <th scope="col" className="cmp-label"><span className="sm-sr">الحقل</span></th>
                    {head('السجل الأول', pair[0])}
                    <th scope="col" className="cmp-mid"><span className="cmp-phone-sr">التطابق</span></th>
                    {head('السجل الثاني', pair[1])}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.label} className={r.kind === 'different' ? 'cmp-diff' : undefined} style={{ cursor: 'default' }}>
                      <th scope="row" className="cmp-label">{r.label}</th>
                      <td className="cmp-value">{r.x ?? <Missing />}</td>
                      <td className="cmp-mid">
                        {r.kind === 'same' ? <span className="cmp-same" role="img" aria-label="متطابق"><Check size={16} {...ic} /></span>
                          : r.kind === 'normalized' ? <span className="cmp-norm caption"><ArrowLeftRight size={14} {...ic} /><span className="cmp-phone-sr">بعد التطبيع</span></span>
                          : r.kind === 'different' ? <span className="cmp-different" role="img" aria-label="مختلف"><X size={16} {...ic} /></span>
                          : <span className="caption" style={{ color: 'var(--ink-subtle)' }}>غير مسجّل</span>}
                      </td>
                      <td className="cmp-value">{r.y ?? <Missing />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 'var(--space-3)' }}>{[0, 1, 2].map(i => <span key={i} className="sm-skel" style={{ width: `${80 - i * 15}%` }} />)}</div>
          )}
          {p.from === 'dups' && pair && loaded && 'hash' in loaded && (
            <div className="cmp-actions">
              <button type="button" className="sm-btn sm-btn--danger" onClick={() => decide('same')}><Check size={16} {...ic} />تأكيد: نفس الشخص</button>
              <button type="button" className="sm-btn" onClick={() => decide('different')}><X size={16} {...ic} />ليسا نفس الشخص</button>
              <button type="button" className="sm-btn sm-btn--ghost" onClick={p.onDone}>تخطّي</button>
              <span style={{ flex: 1 }} />
              <span className="caption" style={{ color: 'var(--ink-subtle)' }}>
                {loaded.review ? <>القرار السابق: <b>{decisionText(loaded.review.d)}</b>. </> : null}
                القرار يُحفظ على هذا الجهاز، ويُربط باسم المستخدم عند إضافة إدارة المستخدمين.
              </span>
            </div>
          )}
          {p.from === 'results' && (
            <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>للتمييز بين شخصين بنفس الاسم. المراجعة وحفظ القرار من «كشف التكرار».</p>
          )}
        </>
      )}
    </main>
  )
}
