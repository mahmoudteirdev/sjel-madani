// The export button and its dialog (Phase 2, task 6): how many records, the format, the fields, and whether the ID is
// masked. The rows are read only when the user confirms. Shown to roles that may export.
import { CircleAlert, Download, Info, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useCan, useUser } from '../auth/session.ts'
import { records } from '../ui/format.ts'
import { useDevice } from '../ui/settings.ts'
import { toast } from '../ui/toast.ts'
import { buildTable, exportFile, limitProblem, type Field, type Format } from './export.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

interface Props<T> {
  /** The dialog's title: «تصدير نتائج البحث». */
  title: string
  /** The button's text. */
  text?: string
  /** The fixed label the file is named after: «نتائج المواطنين». Never a query or an ID. */
  label: string
  /** What is in the list, shown and logged; an ID in it must already be masked. */
  about: string
  count: number
  fields: Field<T>[]
  load: () => Promise<readonly T[]>
  /** The list holds no full ID (the access log): nothing to choose, always masked. */
  alwaysMasked?: boolean
}

export function ExportButton<T>(p: Props<T>) {
  const can = useCan()
  const [open, setOpen] = useState(false)
  if (!can('export') || p.count === 0) return null
  return (
    <>
      <button type="button" className="sm-btn sm-btn--sm" onClick={() => setOpen(true)}><Download size={14} {...ic} />{p.text ?? 'تصدير'}</button>
      {open && <ExportDialog {...p} onClose={() => setOpen(false)} />}
    </>
  )
}

function ExportDialog<T>({ title, label, about, count, fields, load, alwaysMasked = false, onClose }: Props<T> & { onClose: () => void }) {
  const user = useUser()
  const ref = useRef<HTMLDialogElement>(null)
  const base = useId()
  const [format, setFormat] = useState<Format>('xlsx')
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(fields.filter(f => !f.off).map(f => f.key)))
  const { maskExports } = useDevice()
  const [masked, setMasked] = useState(maskExports || alwaysMasked)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const problem = limitProblem(user.role, count)
  const close = () => ref.current?.close()

  useEffect(() => { ref.current?.showModal() }, [])

  const toggle = (key: string) => setChosen(c => { const n = new Set(c); if (!n.delete(key)) n.add(key); return n })
  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      const rows = await load()
      // The file must hold exactly what the dialog said.
      if (rows.length !== count) throw new Error('تغيّرت القائمة منذ فتح النافذة. أغلقها وأعد المحاولة.')
      const name = await exportFile({ label, about, table: buildTable(fields, chosen, rows, masked), format, masked })
      toast({ kind: 'success', title: `تم تصدير ${records(count)}`, text: <bdi dir="ltr">{name}</bdi> })
      close()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} className="sm-panel export-dialog" aria-labelledby={`${base}-t`} onClose={onClose}>
      <div className="export-dialog__head">
        <h2 id={`${base}-t`} className="heading" style={{ margin: 0, flex: 1 }}>{title}</h2>
        <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon sm-btn--sm" aria-label="إغلاق" onClick={close}><X size={16} {...ic} /></button>
      </div>
      <div className="export-dialog__body">
        <div className="export-dialog__count"><Info size={18} {...ic} /><span className="body-sm"><b>{records(count)}</b> · {about}</span></div>
        {problem && <div role="alert" className="bulk-note bulk-note--danger"><CircleAlert size={16} {...ic} /><span>{problem}</span></div>}
        <div className="export-dialog__group">
          <span className="sm-field__label">الصيغة</span>
          <div className="sm-seg" role="group" aria-label="الصيغة" style={{ alignSelf: 'flex-start' }}>
            <button type="button" aria-pressed={format === 'xlsx'} onClick={() => setFormat('xlsx')}>Excel</button>
            <button type="button" aria-pressed={format === 'csv'} onClick={() => setFormat('csv')}>CSV</button>
          </div>
        </div>
        <fieldset className="export-dialog__fields">
          <legend className="sm-field__label">الحقول</legend>
          {fields.map(f => (
            <label key={f.key} className="body-sm" aria-disabled={f.required || undefined}>
              <input type="checkbox" className="results-pick" checked={f.required || chosen.has(f.key)} disabled={f.required} onChange={() => toggle(f.key)} />{f.label}
            </label>
          ))}
          <span className="caption" style={{ color: 'var(--ink-subtle)', gridColumn: '1 / -1' }}>{!alwaysMasked && 'الهوية والاسم إلزاميان. '}صدّر أقل ما يحتاجه العمل.</span>
        </fieldset>
        <div className="export-dialog__mask">
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <span className="body-sm" style={{ fontWeight: 500 }}>إخفاء جزء من الهوية</span>
            <span className="caption" style={{ color: 'var(--ink-subtle)' }}>
              {alwaysMasked ? 'الهويات في هذا السجل مخفية دائمًا.' : masked ? <>يظهر في الملف: <span className="sm-mono">••• ••• 958</span></> : 'الهوية كاملة في الملف، ويُسجَّل ذلك.'}
            </span>
          </div>
          {!alwaysMasked && <button type="button" className="sm-switch" role="switch" aria-checked={masked} aria-label="إخفاء جزء من الهوية" onClick={() => setMasked(m => !m)} />}
        </div>
        {error && <div role="alert" className="bulk-note bulk-note--danger"><CircleAlert size={16} {...ic} /><span>{error}</span></div>}
      </div>
      <div className="export-dialog__foot">
        <span className="caption" style={{ color: 'var(--ink-muted)', flex: '1 1 180px' }}>تُسجَّل هذه العملية في سجل الاطلاع باسمك.</span>
        <button type="button" className="sm-btn sm-btn--ghost" onClick={close}>إلغاء</button>
        <button type="button" className="sm-btn sm-btn--primary" disabled={busy || problem !== null} aria-busy={busy} onClick={run}>
          <Download size={16} {...ic} />{busy ? 'جارٍ تجهيز الملف…' : `تصدير ${records(count)}`}
        </button>
      </div>
    </dialog>
  )
}
