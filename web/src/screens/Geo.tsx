// «المستكشف الجغرافي» (Phase 2, task 12): the registry by governorate, then area, then hood, from counts computed
// when the index is built (geo_counts). An area is listed under each person's own governorate, so the same area
// can appear under more than one. «البحث في …» opens the citizens search narrowed to the area (and hood).
import { ChevronLeft, Info, Search } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { db } from '../db/client.ts'
import type { GeoResponse, GeoRow, Status } from '../db/protocol.ts'
import { count } from '../ui/format.ts'
import { Empty } from '../ui/Pager.tsx'
import type { GovFilter } from './Results.tsx'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

/** The selection: gov undefined = none picked (null = no governorate); area and hood inside it. */
export interface GeoSelection { gov?: number | null; area?: number; hood?: number }

interface Props {
  status: Status | null
  selection: GeoSelection
  onSelect: (s: GeoSelection) => void
  /** Opens the citizens search narrowed to a place. */
  onSearchIn: (filter: GovFilter) => void
}

const govName = (r: GeoRow) => r.name ?? (r.code === null ? 'غير مسجّلة' : `رمز ${r.code}`)
const areaName = (r: GeoRow) => r.name ?? (r.code === null ? 'المنطقة غير مسجّلة' : `رمز ${r.code}`)

export function Geo({ status, selection, onSelect, onSearchIn }: Props) {
  const ready = status?.ready === true
  const { gov, area, hood } = selection
  const [data, setData] = useState<GeoResponse | { error: string } | null>(null)

  useEffect(() => {
    if (!ready) return
    let live = true
    db.geo(gov, area).then(d => { if (live) setData(d) }, (e: Error) => { if (live) setData({ error: e.message }) })
    return () => { live = false }
  }, [ready, gov, area])

  const geo = data && 'govs' in data ? data : null
  const error = data && 'error' in data ? data.error : status && !ready ? 'الفهرس المحلي غير جاهز.' : null
  const govRow = gov === undefined ? undefined : geo?.govs.find(r => r.code === gov)
  // Until the counts for a new selection arrive, the previous ones stay on screen (aria-busy).
  const areas = gov !== undefined && geo?.areas ? geo.areas : null
  const areaRow = area === undefined ? undefined : areas?.find(r => r.code === area)
  const hoods = area !== undefined && geo?.hoods ? geo.hoods : null
  // On a phone the area panel sits below a long list of areas: bring it into view when an area is picked.
  const asideRef = useRef<HTMLElement>(null)
  const shown = areaRow !== undefined
  useEffect(() => { if (shown) asideRef.current?.scrollIntoView({ block: 'nearest' }) }, [area, shown])
  const busy = !geo || (gov !== undefined && !geo.areas) || (area !== undefined && !geo.hoods)

  const search = () => {
    if (!govRow || !areaRow || areaRow.code === null) return
    const label = [govName(govRow), areaName(areaRow), ...(hood === undefined ? [] : [`حي ${hood}`])].join(' · ')
    onSearchIn({ gov: govRow.code, place: { area: areaRow.code, ...(hood === undefined ? {} : { hood }), label } })
  }

  return (
    <main className="app-page family-page" aria-busy={busy && !error}>
      <div className="app-page__head">
        <h1 className="title-lg" style={{ margin: 0 }}>المستكشف الجغرافي</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>تصفح السجل حسب المحافظة ثم المنطقة ثم الحي</span>
      </div>
      {error ? (
        <Empty icon={<Info size={28} {...ic} />} title="تعذّر عرض الصفحة" text={error} />
      ) : (
        <>
          <nav aria-label="المستوى" className="body-sm geo-crumbs">
            {gov === undefined ? <span aria-current="page">كل المحافظات</span> : (
              <a href="/" onClick={e => { e.preventDefault(); onSelect({}) }}>كل المحافظات</a>
            )}
            {govRow && <>
              <ChevronLeft size={14} {...ic} />
              {area === undefined ? <span aria-current="page">{govName(govRow)}</span> : (
                <a href="/" onClick={e => { e.preventDefault(); onSelect({ gov }) }}>{govName(govRow)}</a>
              )}
            </>}
            {areaRow && <><ChevronLeft size={14} {...ic} /><span aria-current="page">{areaName(areaRow)}</span></>}
          </nav>

          <div className="geo-layout">
            <section className="sm-panel geo-panel" aria-labelledby="geo-govs">
              <h2 id="geo-govs" className="heading geo-panel__title">المحافظات</h2>
              {geo ? (
                <GeoTable
                  caption="عدد المواطنين حسب المحافظة"
                  rows={geo.govs}
                  name={govName}
                  selected={gov}
                  action={r => (
                    <button type="button" className="sm-btn sm-btn--sm sm-btn--ghost" aria-label={`مناطق ${govName(r)}`} aria-pressed={gov === r.code}
                      onClick={() => onSelect({ gov: r.code })}>
                      المناطق<ChevronLeft size={12} {...ic} />
                    </button>
                  )}
                />
              ) : <Skeleton />}
            </section>

            {gov === undefined ? (
              <Hint text="اختر «المناطق» لمحافظة لعرض مناطقها وأعداد سكانها." />
            ) : (
              <section className="sm-panel geo-panel geo-panel--wide" aria-labelledby="geo-areas">
                <h2 id="geo-areas" className="heading geo-panel__title">مناطق {govRow ? govName(govRow) : '…'}</h2>
                {areas ? (
                  <div className="geo-scroll">
                    <GeoTable
                      caption={`عدد المواطنين حسب المنطقة في ${govRow ? govName(govRow) : ''}`}
                      rows={areas}
                      name={areaName}
                      selected={area}
                      pick={r => r.code === null ? undefined : () => onSelect({ gov, area: r.code! })}
                    />
                  </div>
                ) : <Skeleton />}
              </section>
            )}

            {gov !== undefined && (area === undefined || !areaRow ? (
              <Hint text="اختر منطقة لعرض أحيائها والبحث فيها." />
            ) : (
              <aside ref={asideRef} className="sm-panel geo-aside" aria-labelledby="geo-area">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{govRow ? govName(govRow) : ''} · المنطقة المحددة</span>
                  <h2 id="geo-area" className="title" style={{ margin: 0 }}>{areaName(areaRow)}</h2>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-6)' }}>
                  <Figure label="مواطنون" n={areaRow.n} />
                  <Figure label="موظفون" n={areaRow.emps} />
                </div>
                {hoods && hoods.some(h => h.code !== null) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                    <span className="sm-field__label" id="geo-hoods">الأحياء</span>
                    <div className="sm-chips geo-hoods" role="group" aria-labelledby="geo-hoods">
                      {hoods.filter(h => h.code !== null).map(h => (
                        <button key={h.code} type="button" className="sm-chip" aria-pressed={hood === h.code}
                          onClick={() => onSelect({ gov, area, ...(hood === h.code ? {} : { hood: h.code! }) })}>
                          حي {h.code}<span className="sm-chip__count">{count(h.n)}</span>
                        </button>
                      ))}
                    </div>
                    {hoods.some(h => h.code === null) && (
                      <span className="caption" style={{ color: 'var(--ink-subtle)' }}>
                        دون رقم حي: <span className="sm-num">{count(hoods.find(h => h.code === null)!.n)}</span>
                      </span>
                    )}
                  </div>
                )}
                <button type="button" className="sm-btn sm-btn--primary" onClick={search} disabled={!govRow}>
                  <Search size={16} {...ic} />البحث في {areaName(areaRow)}{hood !== undefined && <> · حي {hood}</>}
                </button>
              </aside>
            ))}
          </div>
          <p className="caption" style={{ margin: 0, color: 'var(--ink-subtle)' }}>
            الأشرطة تُقارن داخل الجدول نفسه فقط. المنطقة تُعرض تحت محافظة كل شخص، فقد تظهر المنطقة نفسها في أكثر من محافظة.
          </p>
        </>
      )}
    </main>
  )
}

function GeoTable({ caption, rows, name, selected, action, pick }: {
  caption: string
  rows: GeoRow[]
  name: (r: GeoRow) => string
  selected: number | null | undefined
  /** A button at the end of the row (governorates). */
  action?: (r: GeoRow) => ReactNode
  /** Makes the name a button that selects the row (areas); undefined for a row that cannot be picked. */
  pick?: (r: GeoRow) => (() => void) | undefined
}) {
  const max = Math.max(1, ...rows.map(r => r.n))
  return (
    <table className="sm-table geo-table">
      <caption className="sm-sr">{caption}</caption>
      <tbody>
        {rows.map(r => {
          const on = selected !== undefined && r.code === selected
          const onPick = pick?.(r)
          return (
            <tr key={String(r.code)} className={on ? 'geo-row--on' : undefined}>
              <th scope="row" className={r.code === null ? 'geo-none' : undefined}>
                {onPick ? <button type="button" className="geo-pick" aria-pressed={on} onClick={onPick}>{name(r)}</button> : name(r)}
              </th>
              <td className="geo-barcell"><span className="geo-bar" title={`${name(r)}: ${count(r.n)}`} style={{ width: `${(r.n / max) * 100}%` }} /></td>
              <td className="num geo-n">{count(r.n)}</td>
              {action && <td className="geo-action">{action(r)}</td>}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

const Figure = ({ label, n }: { label: string; n: number }) => (
  <div style={{ display: 'flex', flexDirection: 'column' }}>
    <span className="caption" style={{ color: 'var(--ink-subtle)' }}>{label}</span>
    <b className="num" style={{ fontSize: 24 }}>{count(n)}</b>
  </div>
)

const Hint = ({ text }: { text: string }) => (
  <div className="sm-panel geo-hint">
    <Info size={18} {...ic} /><span className="body-sm">{text}</span>
  </div>
)

const Skeleton = () => (
  <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', padding: 'var(--space-3)' }}>
    {[70, 90, 55, 40, 30].map((w, i) => <span key={i} className="sm-skel" style={{ width: `${w}%` }} />)}
  </div>
)
