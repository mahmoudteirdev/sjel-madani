// Export (Phase 2, task 6): lists to Excel or CSV. The rules (spec): the count is shown before exporting; the ID and
// the name are always included; the ID is masked by default; clerks cannot export, HR up to 500 records, the admin up
// to 50,000 per file. exportFile() is the only way a file leaves the app: it checks the role's limit and writes the
// access log first (a description of the file, never the file itself).
import type { Role } from '../auth/accounts.ts'
import { auditFile, signedIn } from '../auth/audit.ts'
import { maskId, type FileFormat } from '../auth/log.ts'
import type { EmployeeRow, LinkStatus, PersonRow } from '../db/protocol.ts'
import { count, records } from '../ui/format.ts'

export type Format = Exclude<FileFormat, 'print'>

/** The most records a role may export in one file (0: none). */
export const exportLimit = (role: Role) => (role === 'admin' ? 50_000 : role === 'hr' ? 500 : 0)

/** Why this many records cannot be exported, or null when they can. */
export function limitProblem(role: Role, n: number): string | null {
  const max = exportLimit(role)
  if (n <= max) return null
  if (!max) return 'التصدير غير متاح لدورك.'
  return role === 'admin'
    ? `الحد ${count(max)} سجل في الملف الواحد. ضيّق القائمة ثم صدّرها.`
    : `التصدير فوق ${count(max)} سجل يحتاج صلاحية المدير. ضيّق القائمة أو اطلب التصدير من المدير.`
}

type Value = string | number | null
/** id: the column holds a national ID (masked when asked). */
export interface Column<T> { label: string; value: (r: T) => Value; id?: boolean }
/** A group of columns the user ticks on or off; required ones (ID and name) are always in. off: not ticked at first. */
export interface Field<T> { key: string; label: string; required?: boolean; off?: boolean; columns: Column<T>[] }

export interface Table { header: string[]; rows: Value[][] }

export function buildTable<T>(fields: Field<T>[], chosen: ReadonlySet<string>, rows: readonly T[], masked: boolean): Table {
  const cols = fields.filter(f => f.required || chosen.has(f.key)).flatMap(f => f.columns)
  return {
    header: cols.map(c => c.label),
    rows: rows.map(r => cols.map(c => {
      const v = c.value(r)
      return c.id && masked && typeof v === 'string' ? maskId(v) : v
    })),
  }
}

/** A cell that Excel would run as a formula (=, +, -, @ first) gets a leading apostrophe. */
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)

/** CSV for Excel: UTF-8 with a BOM (Arabic stays readable), CRLF, every text field quoted. */
export function toCsv({ header, rows }: Table): string {
  const cell = (v: Value) => (v === null ? '' : typeof v === 'number' ? String(v) : `"${safe(v).replace(/"/g, '""')}"`)
  return '\uFEFF' + [header, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** IDs are written as text, so a leading zero stays. The library is loaded on the first export only. */
export async function toXlsx({ header, rows }: Table): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const cell = (v: Value) => (v === null ? null : typeof v === 'number' ? { value: v, type: Number } : { value: v, type: String })
  return writeXlsxFile(
    [header.map(h => ({ value: h, type: String, fontWeight: 'bold' as const })), ...rows.map(r => r.map(cell))],
    { sheet: 'سجل مدني', rightToLeft: true, stickyRowsCount: 1, columns: header.map(h => ({ width: Math.max(16, h.length + 4) })) },
  ).toBlob()
}

const two = (n: number) => String(n).padStart(2, '0')

/**
 * «2026-12-21_1052_نتائج_المواطنين.xlsx». Only ever a fixed label: a file name never holds a query or an ID.
 * The date comes first: after Arabic letters its parts would be shown in reverse order.
 */
export function fileName(label: string, format: Format, now = new Date()) {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}${two(now.getMinutes())}_${label.replace(/\s+/g, '_')}.${format}`
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export interface ExportJob {
  /** The fixed label the file is named after. */
  label: string
  /** What is in it, for the logs (IDs already masked). */
  about: string
  table: Table
  format: Format
  masked: boolean
}

/** Checks the limit against the rows actually in the file, builds it, logs it, then downloads it. Throws otherwise. */
export async function exportFile({ label, about, table, format, masked }: ExportJob): Promise<string> {
  const user = signedIn()
  if (!user) throw new Error('الجلسة مقفلة.')
  const n = table.rows.length
  const problem = limitProblem(user.role, n)
  if (problem) throw new Error(problem)
  const blob = format === 'csv' ? new Blob([toCsv(table)], { type: 'text/csv;charset=utf-8' }) : await toXlsx(table)
  const name = fileName(label, format)
  await auditFile('export', `${about} · ${records(n)}`, { name, count: n, format, masked })
  download(blob, name)
  return name
}

// ── The reference of a printed sheet ──

const REF_KEY = 'sjel.printRef'

/** «PR-2026-12-21-0042»: counts from 1 each day, on this device. */
export function nextRef(now = new Date()): string {
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  let n = 1
  try {
    const last = JSON.parse(localStorage.getItem(REF_KEY) ?? 'null') as { day: string; n: number } | null
    if (last?.day === day) n = last.n + 1
  } catch { /* a damaged counter starts again */ }
  localStorage.setItem(REF_KEY, JSON.stringify({ day, n }))
  return `PR-${day}-${String(n).padStart(4, '0')}`
}

// ── Fields of the lists that can be exported ──

export const fullName = (p: { first: string | null; father: string | null; grand: string | null; family: string | null }) =>
  [p.first, p.father, p.grand, p.family].filter(Boolean).join(' ') || null

/** Citizens, as designed. get: the person of a row (null: no person, so empty cells). */
export function personFields<T>(get: (r: T) => PersonRow | null): Field<T>[] {
  const col = (label: string, f: (p: PersonRow) => Value): Column<T> => ({ label, value: r => { const p = get(r); return p && f(p) } })
  return [
    { key: 'id', label: 'رقم الهوية', required: true, columns: [{ ...col('رقم الهوية', p => p.id), id: true }] },
    { key: 'name', label: 'الاسم الرباعي', required: true, columns: [col('الاسم الرباعي', fullName)] },
    { key: 'mother', label: 'اسم الأم', columns: [col('اسم الأم', p => p.mother)] },
    { key: 'dob', label: 'تاريخ الميلاد', columns: [col('تاريخ الميلاد', p => p.dob)] },
    { key: 'place', label: 'المحافظة والمنطقة', columns: [col('المحافظة', p => p.gov), col('المنطقة', p => p.area)] },
    {
      key: 'house', label: 'الحي ورقم المنزل', off: true, columns: [
        col('الحي', p => p.hood ?? (p.hood_no !== null ? `حي ${p.hood_no}` : null)),
        col('رقم المنزل', p => (p.house_no !== null && p.house_no > 0 ? p.house_no : null)),
      ],
    },
    { key: 'work', label: 'بيانات العمل (للمرتبطين)', off: true, columns: [col('الرقم الوظيفي', p => p.eid), col('العمل', p => p.job), col('مكان العمل', p => p.workplace)] },
  ]
}

const LINK_TEXT: Record<LinkStatus, string> = {
  linked: 'مرتبط', 'no-id': 'غير مرتبط: لا رقم هوية', 'not-found': 'غير مرتبط: الهوية غير موجودة', 'name-mismatch': 'غير مرتبط: الاسم الأول مختلف',
}

export const employeeFields: Field<EmployeeRow>[] = [
  { key: 'id', label: 'رقم الهوية', required: true, columns: [{ label: 'رقم الهوية', value: e => e.id, id: true }] },
  { key: 'name', label: 'الاسم الرباعي', required: true, columns: [{ label: 'الاسم الرباعي', value: fullName }] },
  { key: 'eid', label: 'الرقم الوظيفي', columns: [{ label: 'الرقم الوظيفي', value: e => e.eid }] },
  { key: 'job', label: 'العمل والدرجة', columns: [{ label: 'العمل', value: e => e.job }, { label: 'الدرجة', value: e => e.grade }] },
  { key: 'workplace', label: 'مكان العمل', columns: [{ label: 'مكان العمل', value: e => e.workplace }] },
  { key: 'start', label: 'بداية العمل', columns: [{ label: 'بداية العمل', value: e => e.start }] },
  { key: 'link', label: 'الربط بالسجل المدني', columns: [{ label: 'السجل المدني', value: e => LINK_TEXT[e.link] }] },
]
