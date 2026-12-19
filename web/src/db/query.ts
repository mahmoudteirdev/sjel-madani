// سجل مدني · الاستعلام من الفهرس (scripts/build.ts). يعمل مع أي محرك SQLite عبر RunSql:
// node:sqlite في الاختبارات، و sqlite-wasm في المتصفح.
// النتائج تطابق search() في src/search/search.ts (انظر scripts/build.test.ts).
import { isIdQuery, normalize, suggestWith, tokens, validate } from '../search/search.ts'

export type SqlValue = string | number | null
export type Row = Record<string, SqlValue>
export type RunSql = (sql: string, params?: SqlValue[]) => Row[]

export const PAGE_SIZE = 50

/** صيغة الفهرس. ترتفع عند أي تغيير يحتاج إعادة بناء الفهرس؛ المتصفح يرفض الفهرس الأقدم. */
export const SCHEMA_VERSION = 2

/** نطاق rid كامل (بلا تصفية) أو نطاق محافظة واحدة من gov_ranges. */
type Range = [lo: number, hi: number]
const ALL: Range = [0, Number.MAX_SAFE_INTEGER]

/** عدد النتائج في محافظة. gov null = غير مسجّلة؛ name null = رمز غير موجود في جدول المحافظات. */
export interface GovCount {
  gov: number | null
  name: string | null
  n: number
}

export interface FindResult {
  error: string | null
  total: number
  rids: number[]
  suggestion: string | null
}

export interface PersonRow {
  rid: number
  id: string
  first: string | null
  father: string | null
  grand: string | null
  family: string | null
  mother: string | null
  dob: string | null
  gov: string | null
  area: string | null
  hood: string | null
  hood_no: number | null
  house_no: number | null
  nahia: number | null
  eid: string | null
  job: string | null
  workplace: string | null
}

/** «401 23» ← النطاق [40123, 40124) على عمود الهوية (يطابق startsWith). */
function idRange(query: string): [string, string] {
  const p = normalize(query.replace(/\s/g, ''), true)
  return [p, p.slice(0, -1) + String.fromCharCode(p.charCodeAt(p.length - 1) + 1)]
}

/** تعبير MATCH لرموز الاستعلام، أو null إن كان أحدها غير موجود في المعجم (لا نتائج). */
function nameMatch(run: RunSql, query: string, smart: boolean): string | null {
  const ts = [...new Set(tokens(query, smart))]
  if (!ts.length) return null
  const mode = smart ? 0 : 1
  const terms: string[] = []
  for (const t of ts) {
    const r = run('SELECT id FROM vocab WHERE mode = ? AND tok = ?', [mode, t])
    if (!r.length) return null
    terms.push((smart ? 's' : 'r') + r[0].id)
  }
  return terms.join(' ')
}

/** عدد المطابقات داخل نطاق rid، دون تحقق ولا اقتراح (مثل matches() على كل السجلات). */
function count(run: RunSql, query: string, smart: boolean, [lo, hi]: Range = ALL): number {
  if (isIdQuery(query)) {
    return Number(run('SELECT count(*) AS n FROM people WHERE id >= ? AND id < ? AND rid BETWEEN ? AND ?', [...idRange(query), lo, hi])[0].n)
  }
  const m = nameMatch(run, query, smart)
  return m === null ? 0 : Number(run('SELECT count(*) AS n FROM names WHERE names MATCH ? AND rowid BETWEEN ? AND ?', [m, lo, hi])[0].n)
}

const govRange = (run: RunSql, gov: number | null): Range | null => {
  const r = run('SELECT lo, hi FROM gov_ranges WHERE gov IS ?', [gov])[0]
  return r ? [Number(r.lo), Number(r.hi)] : null
}

function suggestion(run: RunSql, query: string): string | null {
  return suggestWith(
    query,
    t => run('SELECT display FROM suggest_vocab WHERE tok = ?', [t])[0]?.display as string | undefined,
    t =>
      run('SELECT tok, display FROM suggest_vocab WHERE length(tok) BETWEEN ? AND ? ORDER BY ord', [t.length - 1, t.length + 1])
        .map(r => [r.tok as string, r.display as string] as [string, string]),
    cand => count(run, cand, true) > 0,
  )
}

export interface FindOptions {
  smart?: boolean
  limit?: number
  offset?: number
  /** تصفية بمحافظة واحدة؛ null = غير مسجّلة، undefined = كل المحافظات. */
  gov?: number | null
}

/**
 * البحث: العدد الكلي وأرقام صفحة واحدة (rid) بترتيب الفهرس (المحافظة ثم الاسم)،
 * والاقتراح عند صفر نتائج دون تصفية.
 */
export function findPeople(
  run: RunSql,
  query: string,
  { smart = true, limit = PAGE_SIZE, offset = 0, gov }: FindOptions = {},
): FindResult {
  const error = validate(query)
  if (error) return { error, total: 0, rids: [], suggestion: null }
  const range = gov === undefined ? ALL : govRange(run, gov)
  const total = range ? count(run, query, smart, range) : 0
  if (!total) return { error: null, total, rids: [], suggestion: gov === undefined ? suggestion(run, query) : null }
  const [lo, hi] = range!
  let rows: Row[]
  if (isIdQuery(query)) {
    rows = run('SELECT rid FROM people WHERE id >= ? AND id < ? AND rid BETWEEN ? AND ? ORDER BY rid LIMIT ? OFFSET ?',
      [...idRange(query), lo, hi, limit, offset])
  } else {
    rows = run('SELECT rowid AS rid FROM names WHERE names MATCH ? AND rowid BETWEEN ? AND ? ORDER BY rowid LIMIT ? OFFSET ?',
      [nameMatch(run, query, smart), lo, hi, limit, offset])
  }
  return { error: null, total, rids: rows.map(r => Number(r.rid)), suggestion: null }
}

/** فوق هذا العدد لا يُحسب توزيع المحافظات: كلفته تكبر مع عدد النتائج (مليون نتيجة ≈ ثانية في المتصفح). */
export const GOV_COUNTS_MAX = 200_000

/**
 * توزيع النتائج على المحافظات (الأكثر أولًا، غير المسجّلة أخيرًا)، أو null إن زادت النتائج عن max.
 * مرور واحد على المطابقات: sum(rid <= hi) لكل نطاق تعطي أعدادًا تراكمية، والفرق بينها عدد كل محافظة.
 * (عدّ كل نطاق وحده أبطأ بكثير: FTS5 يقرأ قائمة الرمز كاملة في كل مرة.)
 */
export function govCounts(run: RunSql, query: string, smart = true, max = GOV_COUNTS_MAX): GovCount[] | null {
  if (validate(query)) return []
  const total = count(run, query, smart)
  if (!total) return []
  if (total > max) return null
  const ranges = run('SELECT r.gov, g.name, r.hi FROM gov_ranges r LEFT JOIN govs g ON g.code = r.gov ORDER BY r.lo')
  const sums = ranges.map((_, i) => `sum(rid <= ?) AS c${i}`).join(', ')
  const his = ranges.map(r => Number(r.hi))
  const row = isIdQuery(query)
    ? run(`SELECT ${sums} FROM people WHERE id >= ? AND id < ?`, [...his, ...idRange(query)])[0]
    : run(`SELECT ${sums} FROM (SELECT rowid AS rid FROM names WHERE names MATCH ?)`, [...his, nameMatch(run, query, smart)])[0]
  const cum = ranges.map((_, i) => Number(row[`c${i}`] ?? 0))
  return ranges
    .map((r, i) => ({ gov: r.gov === null ? null : Number(r.gov), name: r.name as string | null, n: cum[i] - (i ? cum[i - 1] : 0) }))
    .filter(c => c.n > 0)
    .sort((a, b) => Number(a.gov === null) - Number(b.gov === null) || b.n - a.n)
}

export interface IndexStats {
  people: number
  employees: number
  linkedEmployees: number
  govs: number
  areas: number
  builtAt: string
  sizeBytes: number
}

/** أرقام بطاقات الشاشة الرئيسية ولوحة الفهرس. */
export function getStats(run: RunSql): IndexStats {
  const n = (sql: string) => Number(run(sql)[0].n)
  // أعداد المواطنين والموظفين من meta: count(*) على 3.5 مليون سجل يقرأ فهرسًا كاملًا من القرص.
  const meta = Object.fromEntries(run('SELECT key, value FROM meta').map(r => [r.key, r.value]))
  return {
    people: Number(meta.people),
    employees: Number(meta.employees),
    linkedEmployees: n("SELECT count(*) AS n FROM employees WHERE link = 'linked'"),
    govs: n('SELECT count(*) AS n FROM govs'),
    areas: n('SELECT count(*) AS n FROM areas'),
    builtAt: String(meta.built_at),
    sizeBytes: n('SELECT page_count * page_size AS n FROM pragma_page_count(), pragma_page_size()'),
  }
}

/** السجلات الكاملة لأرقام rid، بالترتيب نفسه. */
export function getPeople(run: RunSql, rids: readonly number[]): PersonRow[] {
  if (!rids.length) return []
  const rows = run(
    `SELECT p.rid, p.id, p.first, p.father, p.grand, p.family, p.mother, p.dob, g.name AS gov, a.name AS area,
            p.hood, p.hood_no, p.house_no, p.nahia, e.eid, e.job, e.workplace
       FROM people p
       LEFT JOIN govs g ON g.code = p.gov
       LEFT JOIN areas a ON a.code = p.area
       LEFT JOIN employees e ON e.rid = p.emp
      WHERE p.rid IN (${rids.map(() => '?').join(',')})`,
    [...rids],
  ) as unknown as PersonRow[]
  const byRid = new Map(rows.map(r => [Number(r.rid), r]))
  return rids.map(r => byRid.get(r)).filter((r): r is PersonRow => r !== undefined)
}

/** Bulk search: the people whose ID is in the list (IDs are unique in the registry), in chunks of 500. */
export function lookupIds(run: RunSql, ids: readonly string[]): PersonRow[] {
  const rids: number[] = []
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500)
    for (const r of run(`SELECT rid FROM people WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk)) rids.push(Number(r.rid))
  }
  const out: PersonRow[] = []
  for (let i = 0; i < rids.length; i += 500) out.push(...getPeople(run, rids.slice(i, i + 500)))
  return out
}

/**
 * سكان المنزل نفسه (المنطقة + رقم الحي + رقم المنزل) دون الشخص نفسه.
 * complete=false عندما يكون رقم المنزل 0 أو غير مسجّل، فلا يمكن معرفة السكان.
 */
export function getHousehold(run: RunSql, rid: number): { complete: false } | { complete: true; rids: number[] } {
  const p = run('SELECT area, hood_no, house_no FROM people WHERE rid = ?', [rid])[0]
  if (!p || p.area === null || p.hood_no === null || p.house_no === null || Number(p.house_no) <= 0) return { complete: false }
  const rows = run(
    'SELECT rid FROM people WHERE area = ? AND hood_no = ? AND house_no = ? AND house_no > 0 AND rid <> ? ORDER BY rid',
    [p.area, p.hood_no, p.house_no, rid],
  )
  return { complete: true, rids: rows.map(r => Number(r.rid)) }
}

export const HOUSEHOLD_PAGE = 20

export type HouseholdPage = { complete: false } | { complete: true; total: number; people: PersonRow[] }

/** صفحة من سكان المنزل للدرج: العدد الكلي وسجلات الصفحة (أكبر منزل في السجل فيه 1,212 شخصًا). */
export function householdPage(run: RunSql, rid: number, offset = 0, limit = HOUSEHOLD_PAGE): HouseholdPage {
  const h = getHousehold(run, rid)
  if (!h.complete) return h
  return { complete: true, total: h.rids.length, people: getPeople(run, h.rids.slice(offset, offset + limit)) }
}

// ── Employees directory (Phase 2, task 3) ─────────────────────────────────────
// 13,873 rows: the worker loads them once with their name tokens normalized, then filters in memory
// with the same matching rules as citizens.

/** How an employee is linked to the civil registry. Only «linked» when the ID and normalized first name match. */
export type LinkStatus = 'linked' | 'no-id' | 'not-found' | 'name-mismatch'

export interface EmployeeRow {
  rid: number
  eid: string | null
  id: string | null
  first: string | null; father: string | null; grand: string | null; family: string | null
  job: string | null; grade: string | null; workplace: string | null; start: string | null
  link: LinkStatus
}

export interface EmployeeIndex {
  rows: EmployeeRow[]
  /** All name tokens of each row, for [strict, smart] matching. */
  toks: [Set<string>[], Set<string>[]]
}

export function loadEmployees(run: RunSql): EmployeeIndex {
  const rows = run(`SELECT rid, eid, id, first, father, grand, family, job, grade, workplace, start, link FROM employees`) as unknown as EmployeeRow[]
  const key = (r: EmployeeRow) => [r.first, r.father, r.grand, r.family].map(x => normalize(x)).join('\u0001')
  const keys = new Map(rows.map(r => [r, key(r)]))
  rows.sort((a, b) => (keys.get(a)! < keys.get(b)! ? -1 : keys.get(a)! > keys.get(b)! ? 1 : a.rid - b.rid))
  const toksOf = (smart: boolean) => rows.map(r => new Set([r.first, r.father, r.grand, r.family].flatMap(x => tokens(x, smart))))
  return { rows, toks: [toksOf(false), toksOf(true)] }
}

export interface FindEmployeesOptions { smart: boolean; unlinked: boolean; offset: number; limit?: number }
export interface EmployeesResult {
  /** Matches after the «غير مرتبط» filter. */
  total: number
  /** Unlinked matches, whatever the filter: the count on the «غير مرتبط» chip. */
  unlinked: number
  rows: EmployeeRow[]
}

/**
 * Empty query: everyone. Digits (optionally written «E-123»): the employee number exactly, or, from
 * 5 digits, a national ID by its start. Anything else: every query word is a whole part of the name.
 */
export function findEmployees(ix: EmployeeIndex, query: string, { smart, unlinked, offset, limit = PAGE_SIZE }: FindEmployeesOptions): EmployeesResult {
  const q = query.trim()
  const digits = q.replace(/^e-?/i, '').replace(/\s/g, '')
  let match: (r: EmployeeRow, i: number) => boolean
  if (!q) match = () => true
  else if (/^[0-9٠-٩]+$/.test(digits)) {
    const d = normalize(digits)
    match = r => r.eid === d || (isIdQuery(d) && !!r.id?.startsWith(d))
  } else {
    const qt = tokens(q, smart)
    const toks = ix.toks[smart ? 1 : 0]
    match = (_r, i) => qt.length > 0 && qt.every(t => toks[i].has(t))
  }
  const found: EmployeeRow[] = []
  let nUnlinked = 0
  ix.rows.forEach((r, i) => {
    if (!match(r, i)) return
    if (r.link !== 'linked') nUnlinked++
    if (!unlinked || r.link !== 'linked') found.push(r)
  })
  return { total: found.length, unlinked: nUnlinked, rows: found.slice(offset, offset + limit) }
}

export interface EmployeeDetail {
  employee: EmployeeRow & { dob: string | null }
  /** The linked citizen; for «name-mismatch», the citizen holding the same ID (for the check). */
  person: PersonRow | null
}

export function getEmployee(run: RunSql, rid: number): EmployeeDetail | null {
  const [e] = run(`SELECT rid, eid, id, first, father, grand, family, job, grade, workplace, start, link, dob, person FROM employees WHERE rid = ?`, [rid])
  if (!e) return null
  const personRid = e.person ?? (e.link === 'name-mismatch' ? run('SELECT rid FROM people WHERE id = ? LIMIT 1', [e.id])[0]?.rid : null)
  const { person: _, ...employee } = e
  return { employee: employee as unknown as EmployeeDetail['employee'], person: personRid ? getPeople(run, [Number(personRid)])[0] ?? null : null }
}
