// سجل مدني · الاستعلام من الفهرس (scripts/build.ts). يعمل مع أي محرك SQLite عبر RunSql:
// node:sqlite في الاختبارات، و sqlite-wasm في المتصفح.
// النتائج تطابق search() في src/search/search.ts (انظر scripts/build.test.ts).
import { isIdQuery, normalize, suggestWith, tokens, validate } from '../search/search.ts'

export type SqlValue = string | number | null
export type Row = Record<string, SqlValue>
export type RunSql = (sql: string, params?: SqlValue[]) => Row[]

export const PAGE_SIZE = 50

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

/** عدد المطابقات دون تحقق ولا اقتراح (مثل matches() على كل السجلات). */
function count(run: RunSql, query: string, smart: boolean): number {
  if (isIdQuery(query)) return Number(run('SELECT count(*) AS n FROM people WHERE id >= ? AND id < ?', idRange(query))[0].n)
  const m = nameMatch(run, query, smart)
  return m === null ? 0 : Number(run('SELECT count(*) AS n FROM names WHERE names MATCH ?', [m])[0].n)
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

/** البحث: العدد الكلي وأرقام صفحة واحدة (rid) بترتيب المصدر، والاقتراح عند صفر نتائج. */
export function findPeople(
  run: RunSql,
  query: string,
  { smart = true, limit = PAGE_SIZE, offset = 0 }: { smart?: boolean; limit?: number; offset?: number } = {},
): FindResult {
  const error = validate(query)
  if (error) return { error, total: 0, rids: [], suggestion: null }
  const total = count(run, query, smart)
  if (!total) return { error: null, total, rids: [], suggestion: suggestion(run, query) }
  let rows: Row[]
  if (isIdQuery(query)) {
    rows = run('SELECT rid FROM people WHERE id >= ? AND id < ? ORDER BY rid LIMIT ? OFFSET ?', [...idRange(query), limit, offset])
  } else {
    rows = run('SELECT rowid AS rid FROM names WHERE names MATCH ? ORDER BY rowid LIMIT ? OFFSET ?', [nameMatch(run, query, smart), limit, offset])
  }
  return { error: null, total, rids: rows.map(r => Number(r.rid)), suggestion: null }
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
