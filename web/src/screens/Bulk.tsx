// Bulk ID search (Phase 2, task 10): 1 enter the list (paste, or a CSV / text file), check it,
// 2 match it against the local index and review every line, 3 export what the filter shows.
// The list lives in App state only: never in the URL, the history state or the logs.
import { Check, CircleAlert, CircleCheck, CircleX, ClipboardPaste, Copy, Pencil, Search, TriangleAlert, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { db } from '../db/client.ts'
import { usePrefs, useTableClass } from '../ui/settings.ts'
import type { PersonRow, Status } from '../db/protocol.ts'
import { BULK_MAX, check, parseIds, parseSheet, problemText, type Entry } from '../search/bulk.ts'
import { count } from '../ui/format.ts'
import { IdText } from '../ui/IdText.tsx'
import { Missing } from '../ui/Missing.tsx'
import { Pager } from '../ui/Pager.tsx'
import { audit } from '../auth/audit.ts'
import { maskId } from '../auth/log.ts'
import { ExportButton } from '../export/ExportButton.tsx'
import { personFields, type Field } from '../export/export.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

/** Checked before reading: a list of 5,000 IDs is far smaller, even with other columns. */
const FILE_MAX = 10 * 1024 ** 2

export interface BulkInput {
  text: string
  /** The file the list came from, if any (shown, never stored). */
  source: string | null
  /** A line to select when going back to correct it. */
  focusLine: number | null
}

interface Props {
  status: Status | null
  step: 'input' | 'results'
  input: BulkInput
  onInput: (input: BulkInput) => void
  onStep: (step: 'input' | 'results') => void
}

/** «1,828 رقمًا»، «7 أرقام»: how many IDs, for the match button and the subtitle. */
/** The agreeing adjective after ids(): «7 أرقام فريدة»، «1,828 رقمًا فريدًا». */
const unique = (n: number) => (n >= 11 ? ' فريدًا' : n >= 3 ? ' فريدة' : '')
const ids = (n: number) => (n === 1 ? 'رقمًا واحدًا' : n === 2 ? 'رقمين' : n >= 3 && n <= 10 ? `${n} أرقام` : `${count(n)} رقمًا`)

export function Bulk(p: Props) {
  const checked = useMemo(() => check(parseIds(p.input.text)), [p.input.text])
  return (
    <main className="app-page" style={{ flex: 1, width: '100%', maxWidth: 1200, margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
      <div className="results-head" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 'var(--space-3)' }}>
        <h1 className="title-lg" style={{ margin: 0 }}>البحث الجماعي</h1>
        <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>
          {p.step === 'results'
            ? <>{p.input.source && <>{p.input.source} · </>}{ids(checked.entries.length)}</>
            : 'طابق قائمة أرقام هوية مع السجل دفعة واحدة'}
        </span>
      </div>
      <Steps step={p.step} onInput={() => p.onStep('input')} />
      {p.step === 'input'
        ? <InputStep {...p} checked={checked} />
        : <ResultsStep entries={checked.entries} unique={checked.unique} ready={p.status?.ready === true}
            onCorrect={line => { p.onInput({ ...p.input, focusLine: line }); p.onStep('input') }} />}
    </main>
  )
}

function Steps({ step, onInput }: { step: 'input' | 'results'; onInput: () => void }) {
  const dot = (n: ReactNode, on: boolean, done = false) => (
    <span aria-hidden="true" style={{
      width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 600,
      background: done ? 'var(--success)' : on ? 'var(--primary)' : 'var(--surface-sunken)',
      color: done || on ? 'var(--on-primary)' : 'var(--ink-subtle)',
    }}>{n}</span>
  )
  const label = (text: string, on: boolean) => <span className="body-sm" style={{ fontWeight: on ? 600 : 400 }}>{text}</span>
  return (
    <ol aria-label="خطوات البحث الجماعي" className="bulk-steps">
      <li aria-current={step === 'input' ? 'step' : undefined}>
        {step === 'input'
          ? <>{dot(1, true)}{label('إدخال القائمة', true)}</>
          : <button type="button" className="bulk-steps__back" onClick={onInput}>{dot(<Check size={14} {...ic} />, false, true)}{label('إدخال القائمة', false)}<span className="sm-sr"> (مكتمل، للعودة والتعديل)</span></button>}
      </li>
      <li aria-current={step === 'results' ? 'step' : undefined}>{dot(2, step === 'results')}{label('المطابقة والمراجعة', step === 'results')}</li>
      <li>{dot(3, false)}{label('التصدير', false)}</li>
    </ol>
  )
}

function InputStep(p: Props & { checked: ReturnType<typeof check> }) {
  const { checked, input } = p
  const area = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const over = checked.entries.length > BULK_MAX
  const firstBad = checked.entries.find(e => e.problem)
  const ready = p.status?.ready === true

  // Back from «تصحيح»: select the line to correct.
  const { focusLine } = input
  useEffect(() => {
    const t = area.current
    if (!t || focusLine === null) return
    const lines = t.value.split('\n')
    const start = lines.slice(0, focusLine - 1).reduce((n, l) => n + l.length + 1, 0)
    t.focus()
    t.setSelectionRange(start, start + (lines[focusLine - 1]?.length ?? 0))
    const lineHeight = parseFloat(getComputedStyle(t).lineHeight) || 22
    t.scrollTop = Math.max(0, (focusLine - 3) * lineHeight)
  }, [focusLine])

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setFileError(null)
    if (/\.xls$/i.test(f.name)) { setFileError('صيغة Excel القديمة (xls) غير مدعومة: احفظ الملف بصيغة xlsx أو CSV ثم ارفعه.'); return }
    if (f.size > FILE_MAX) { setFileError(`الملف أكبر من ${FILE_MAX / 1024 ** 2} MB. اترك فيه عمود أرقام الهوية فقط ثم ارفعه.`); return }
    // A file becomes the list of its ID column, one per line, so it can be checked and corrected here.
    let entries: Entry[]
    try {
      entries = /\.xlsx$/i.test(f.name)
        ? parseSheet(await (await import('read-excel-file/browser')).readSheet(f))
        : parseIds(await f.text(), true)
    } catch {
      setFileError('تعذّرت قراءة الملف. تأكد أنه ملف Excel سليم وغير محمي بكلمة مرور.')
      return
    }
    if (!entries.length) { setFileError('لم يُعثر في الملف على عمود أرقام هوية.'); return }
    p.onInput({ text: entries.map(e => e.raw.replace(/"/g, '')).join('\n'), source: f.name, focusLine: null })
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)', alignItems: 'stretch' }}>
      <section className="sm-panel" aria-label="القائمة" style={{ flex: '3 1 480px', padding: 'var(--space-5)', gap: 'var(--space-3)' }}>
        <div className="sm-seg" role="group" aria-label="طريقة الإدخال" style={{ alignSelf: 'flex-start' }}>
          <button type="button" aria-pressed={!input.source} onClick={() => { p.onInput({ ...input, source: null, focusLine: null }); area.current?.focus() }}>
            <ClipboardPaste size={14} {...ic} />لصق
          </button>
          <button type="button" aria-pressed={!!input.source} onClick={() => fileRef.current?.click()}>
            <Upload size={14} {...ic} />رفع ملف Excel أو CSV
          </button>
        </div>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.txt,text/csv,text/plain" hidden onChange={e => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
        {fileError && <div role="alert" className="bulk-note bulk-note--danger"><CircleAlert size={16} {...ic} /><span>{fileError}</span></div>}
        {input.source && <span className="body-sm" style={{ color: 'var(--ink-muted)' }}>من الملف: <b>{input.source}</b> (عمود أرقام الهوية فقط)</span>}
        <label className="sm-field">
          <span className="sm-field__label">أرقام الهوية، رقم في كل سطر</span>
          <textarea
            ref={area}
            className="sm-mono bulk-area"
            rows={12}
            value={input.text}
            onChange={e => p.onInput({ ...input, text: e.target.value, focusLine: null })}
            spellCheck={false}
            aria-describedby="bulk-hint"
          />
          <span id="bulk-hint" className="sm-field__hint">تُقبل الفواصل والمسافات والأرقام العربية (٠–٩). الحد: {count(BULK_MAX)} رقم في المرة. من ملف Excel تُقرأ الورقة الأولى.</span>
        </label>
      </section>

      <aside className="sm-panel" aria-label="فحص القائمة" style={{ flex: '2 1 300px', padding: 'var(--space-5)', gap: 'var(--space-4)' }}>
        <h2 className="heading" style={{ margin: 0 }}>فحص القائمة</h2>
        <dl className="sm-dl" style={{ gridTemplateColumns: '1fr auto' }}>
          <dt>أرقام مُدخلة</dt><dd className="num sm-num">{count(checked.entries.length)}</dd>
          <dt>صالحة (9 أرقام)</dt><dd><span className="num sm-num" style={{ color: 'var(--success-text)' }}>{count(checked.valid)}</span></dd>
          <dt>صيغة خاطئة</dt><dd><span className="num sm-num" style={{ color: checked.invalid ? 'var(--danger-text)' : undefined }}>{count(checked.invalid)}</span></dd>
          <dt>مكررة في القائمة</dt><dd><span className="num sm-num" style={{ color: checked.dups ? 'var(--warning-text)' : undefined }}>{count(checked.dups)}</span></dd>
        </dl>
        {over ? (
          <div role="alert" className="bulk-note bulk-note--danger">
            <CircleAlert size={16} {...ic} /><span>القائمة فيها {ids(checked.entries.length)}، والحد {count(BULK_MAX)} في المرة. قسّمها إلى أكثر من دفعة.</span>
          </div>
        ) : firstBad?.problem && (
          <div role="status" className="bulk-note bulk-note--danger">
            <CircleAlert size={16} {...ic} />
            <span>سطر {firstBad.line}: <span className="sm-mono">{firstBad.raw}</span> {firstBad.problem.kind === 'length' && 'فيه '}{problemText(firstBad.problem)}{checked.invalid > 1 && <> (أول خطأ من <span className="sm-num">{count(checked.invalid)}</span>)</>}. تُستبعد الأرقام الخاطئة من المطابقة وتظهر في النتائج لتصحيحها.</span>
          </div>
        )}
        <button
          type="button"
          className="sm-btn sm-btn--primary sm-btn--lg"
          style={{ marginTop: 'auto' }}
          disabled={!ready || over || checked.unique.length === 0}
          onClick={() => p.onStep('results')}
        >
          <Search size={16} {...ic} />{checked.unique.length ? <>مطابقة {ids(checked.unique.length)}{unique(checked.unique.length)}</> : 'مطابقة'}
        </button>
        {!ready && <span className="caption" style={{ color: 'var(--ink-subtle)' }}>الفهرس المحلي غير جاهز: استورده من الرئيسية أولًا.</span>}
      </aside>
    </div>
  )
}

type Kind = 'matched' | 'missing' | 'invalid' | 'dup'
type Filter = 'all' | 'review' | 'matched'
/** person: the match, or for a repeat the match of the ID it repeats. */
type Line = { entry: Entry; kind: Kind; person: PersonRow | null }

const KIND_TEXT: Record<Kind, string> = { matched: 'مطابق', missing: 'غير موجود', invalid: 'صيغة خاطئة', dup: 'مكرر' }
const problemNote = ({ entry, kind }: Line) => kind === 'invalid' ? problemText(entry.problem!)
  : kind === 'dup' ? `مكرر مع السطر ${entry.dupOf}`
  : kind === 'missing' ? 'لا سجل بهذا الرقم · ربما بعد آخر تحديث للفهرس' : null

// The list as entered (line, number, status), then the registry's fields without a second ID column.
const [, ...registryFields] = personFields<Line>(l => l.person)
const exportFields: Field<Line>[] = [
  { key: 'id', label: 'الرقم المُدخل', required: true, columns: [{ label: 'السطر', value: l => l.entry.line }, { label: 'الرقم المُدخل', value: l => l.entry.id ?? l.entry.raw, id: true }] },
  { key: 'state', label: 'الحالة والملاحظة', required: true, columns: [{ label: 'الحالة', value: l => KIND_TEXT[l.kind] }, { label: 'ملاحظة', value: problemNote }] },
  ...registryFields,
]

const BADGE: Record<Kind, ReactNode> = {
  matched: <span className="sm-badge sm-badge--success"><CircleCheck size={12} {...ic} />مطابق</span>,
  missing: <span className="sm-badge sm-badge--danger"><CircleX size={12} {...ic} />غير موجود</span>,
  invalid: <span className="sm-badge sm-badge--warning"><TriangleAlert size={12} {...ic} />صيغة خاطئة</span>,
  dup: <span className="sm-badge sm-badge--info"><Copy size={12} {...ic} />مكرر</span>,
}

function ResultsStep({ entries, unique, ready, onCorrect }: { entries: Entry[]; unique: string[]; ready: boolean; onCorrect: (line: number) => void }) {
  const [found, setFound] = useState<{ ids: string[]; byId: Map<string, PersonRow> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { pageSize } = usePrefs()
  const tableClass = useTableClass()
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(0)
  const tableRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!ready) return
    let live = true
    db.lookupIds(unique).then(
      r => {
        if (!live) return
        setFound({ ids: unique, byId: new Map(r.people.map(x => [x.id, x])) })
        // One entry for the whole list (never one per ID): the count asked and the count found.
        audit('search', `بحث جماعي: ${ids(unique.length)} · ${count(r.people.length)} مطابق`)
      },
      (e: Error) => { if (live) setError(e.message) },
    )
    return () => { live = false }
  }, [unique, ready])

  const current = found?.ids === unique ? found : null
  const lines: Line[] = useMemo(() => current ? entries.map(entry => {
    const person = entry.id ? current.byId.get(entry.id) ?? null : null
    const kind: Kind = entry.problem ? 'invalid' : entry.dupOf !== null ? 'dup' : person ? 'matched' : 'missing'
    return { entry, kind, person }
  }) : [], [current, entries])

  const n = (k: Kind) => lines.filter(l => l.kind === k).length
  const counts = { matched: n('matched'), missing: n('missing'), invalid: n('invalid'), dup: n('dup') }
  const shown = lines.filter(l => filter === 'all' || (filter === 'matched' ? l.kind === 'matched' : l.kind !== 'matched'))
  const pageLines = shown.slice(page * pageSize, (page + 1) * pageSize)

  if (error) {
    return <div className="sm-empty" role="alert"><span className="sm-empty__icon" style={{ color: 'var(--danger)' }}><CircleAlert size={22} {...ic} /></span><div className="sm-empty__title">تعذّرت المطابقة</div><div className="sm-empty__text">{error}</div></div>
  }

  const stat = (k: Kind, label: string, icon: ReactNode, tone: string) => (
    <div className="sm-stat">
      <div className="sm-stat__head"><span className="sm-stat__icon" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone}-text)` }}>{icon}</span>{label}</div>
      <div className="sm-stat__value">{current ? count(counts[k]) : <span className="sm-skel" style={{ width: 60 }} />}</div>
    </div>
  )
  const chip = (f: Filter, label: string, value: number) => (
    <button type="button" className="sm-chip" aria-pressed={filter === f} onClick={() => { setFilter(f); setPage(0) }}>
      {label}<span className="sm-chip__count">{count(value)}</span>
    </button>
  )

  return (
    <>
      <div className="bulk-stats" aria-busy={!current}>
        {stat('matched', 'مطابق', <CircleCheck size={16} {...ic} />, 'success')}
        {stat('missing', 'غير موجود', <CircleX size={16} {...ic} />, 'danger')}
        {stat('invalid', 'صيغة خاطئة', <TriangleAlert size={16} {...ic} />, 'warning')}
        {stat('dup', 'مكرر', <Copy size={16} {...ic} />, 'info')}
      </div>

      <div ref={tableRef} className="sm-tablewrap" style={{ scrollMarginTop: 'var(--space-4)' }}>
        <div className="sm-toolbar">
          {current && (
            <div className="sm-chips" role="group" aria-label="تصفية النتائج">
              {chip('all', 'الكل', lines.length)}
              {chip('review', 'يحتاج مراجعة', lines.length - counts.matched)}
              {chip('matched', 'مطابق', counts.matched)}
            </div>
          )}
          <span style={{ flex: 1 }} />
          {current && (
            <ExportButton
              title="تصدير نتائج المطابقة"
              text="تصدير النتائج"
              label="بحث جماعي"
              about={`بحث جماعي: ${ids(entries.length)}${filter === 'review' ? ' · يحتاج مراجعة' : filter === 'matched' ? ' · مطابق' : ''}`}
              count={shown.length}
              fields={exportFields}
              load={async () => shown}
            />
          )}
        </div>
        <div className="sm-tablescroll" style={{ overflowX: 'auto' }}>
          <table className={tableClass} aria-busy={!current}>
            <thead>
              <tr>
                <th scope="col">السطر</th>
                <th scope="col">الرقم المُدخل</th>
                <th scope="col">الحالة</th>
                <th scope="col">الاسم في السجل</th>
                <th scope="col">ملاحظة</th>
                <th scope="col"><span className="sm-sr">إجراء</span></th>
              </tr>
            </thead>
            <tbody>
              {current
                ? pageLines.map((l, i) => <Row key={`${l.entry.line}-${i}-${l.entry.raw}`} line={l} onCorrect={onCorrect} />)
                : Array.from({ length: 6 }, (_, i) => (
                  <tr key={i} aria-hidden="true" style={{ cursor: 'default' }}>
                    {[30, 100, 70, 200, 160, 50].map((w, j) => <td key={j}><span className="sm-skel" style={{ width: w }} /></td>)}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {current && shown.length > 0 && (
          <Pager total={shown.length} page={page} onPage={x => {
            setPage(x)
            if ((tableRef.current?.getBoundingClientRect().top ?? 0) < 0) tableRef.current?.scrollIntoView({ block: 'start' })
          }} />
        )}
      </div>
      <p className="caption" style={{ color: 'var(--ink-subtle)', margin: 0 }}>النتائج بترتيب القائمة الأصلية. «تصحيح» يعيدك إلى السطر في القائمة.</p>
      <div className="sm-sr" aria-live="polite">
        {current ? `اكتملت المطابقة: ${count(counts.matched)} مطابق، و${count(lines.length - counts.matched)} يحتاج مراجعة.` : ''}
      </div>
    </>
  )
}

/** A wrong number stays as typed, so it can be recognised; in privacy mode it is masked like the others. */
function Id({ entry }: { entry: Entry }) {
  const { privacy } = usePrefs()
  return entry.id ? <IdText id={entry.id} /> : <span className="sm-mono">{privacy ? maskId(entry.raw) : entry.raw}</span>
}

function Row({ line, onCorrect }: { line: Line; onCorrect: (line: number) => void }) {
  const { entry, kind, person } = line
  const name = person && [person.first, person.father, person.grand, person.family].filter(Boolean).join(' ')
  const note = problemNote(line) ?? [person?.gov, person?.area].filter(Boolean).join(' · ')
  return (
    <tr style={{ cursor: 'default' }}>
      <td className="sm-num">{entry.line}</td>
      <td><Id entry={entry} /></td>
      <td>{BADGE[kind]}</td>
      <td>{name ? <b>{name}</b> : <Missing />}</td>
      <td style={{ color: 'var(--ink-muted)' }}>{note || <Missing />}</td>
      <td>
        {(kind === 'invalid' || kind === 'missing') && (
          <button type="button" className="sm-btn sm-btn--sm sm-btn--ghost" onClick={() => onCorrect(entry.line)}>
            <Pencil size={14} {...ic} />تصحيح<span className="sm-sr"> السطر {entry.line}</span>
          </button>
        )}
      </td>
    </tr>
  )
}

