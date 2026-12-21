// سجل مدني · الاستعلام من الفهرس (scripts/build.ts). يعمل مع أي محرك SQLite عبر RunSql:
// node:sqlite في الاختبارات، و sqlite-wasm في المتصفح.
// النتائج تطابق search() في src/search/search.ts (انظر scripts/build.test.ts).
import { isIdQuery, normalize, suggestWith, tokens, validate } from '../search/search.ts'

export type SqlValue = string | number | null
export type Row = Record<string, SqlValue>
export type RunSql = (sql: string, params?: SqlValue[]) => Row[]

export const PAGE_SIZE = 50

/** صيغة الفهرس. ترتفع عند أي تغيير يحتاج إعادة بناء الفهرس؛ المتصفح يرفض الفهرس الأقدم. */
export const SCHEMA_VERSION = 5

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

/** An area, and optionally one hood in it (the geo explorer's «البحث في المنطقة»). */
export interface Place { area: number; hood?: number }

// The place filter as SQL on people (alias p): an empty string and no parameters without a place.
const placeSql = (place?: Place): [string, SqlValue[]] =>
  !place ? ['', []] : place.hood === undefined ? [' AND p.area = ?', [place.area]] : [' AND p.area = ? AND p.hood_no = ?', [place.area, place.hood]]

/** عدد المطابقات داخل نطاق rid، دون تحقق ولا اقتراح (مثل matches() على كل السجلات). */
function count(run: RunSql, query: string, smart: boolean, [lo, hi]: Range = ALL, place?: Place): number {
  const [where, params] = placeSql(place)
  if (isIdQuery(query)) {
    return Number(run(`SELECT count(*) AS n FROM people p WHERE id >= ? AND id < ? AND rid BETWEEN ? AND ?${where}`, [...idRange(query), lo, hi, ...params])[0].n)
  }
  const m = nameMatch(run, query, smart)
  if (m === null) return 0
  return Number(run(place
    ? `SELECT count(*) AS n FROM names JOIN people p ON p.rid = names.rowid WHERE names MATCH ? AND names.rowid BETWEEN ? AND ?${where}`
    : 'SELECT count(*) AS n FROM names WHERE names MATCH ? AND rowid BETWEEN ? AND ?', [m, lo, hi, ...params])[0].n)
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
  /** Narrows further to an area (and hood) inside that governorate. Ignored without gov. */
  place?: Place
}

/**
 * البحث: العدد الكلي وأرقام صفحة واحدة (rid) بترتيب الفهرس (المحافظة ثم الاسم)،
 * والاقتراح عند صفر نتائج دون تصفية.
 */
export function findPeople(
  run: RunSql,
  query: string,
  { smart = true, limit = PAGE_SIZE, offset = 0, gov, place }: FindOptions = {},
): FindResult {
  const error = validate(query)
  if (error) return { error, total: 0, rids: [], suggestion: null }
  if (gov === undefined) place = undefined
  const range = gov === undefined ? ALL : govRange(run, gov)
  const total = range ? count(run, query, smart, range, place) : 0
  if (!total) return { error: null, total, rids: [], suggestion: gov === undefined ? suggestion(run, query) : null }
  const [lo, hi] = range!
  const [where, params] = placeSql(place)
  let rows: Row[]
  if (isIdQuery(query)) {
    rows = run(`SELECT rid FROM people p WHERE id >= ? AND id < ? AND rid BETWEEN ? AND ?${where} ORDER BY rid LIMIT ? OFFSET ?`,
      [...idRange(query), lo, hi, ...params, limit, offset])
  } else if (place) {
    rows = run(`SELECT names.rowid AS rid FROM names JOIN people p ON p.rid = names.rowid WHERE names MATCH ? AND names.rowid BETWEEN ? AND ?${where} ORDER BY names.rowid LIMIT ? OFFSET ?`,
      [nameMatch(run, query, smart), lo, hi, ...params, limit, offset])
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
  // SQLite takes at most 32,766 values in one query; an export asks for up to 50,000 people.
  if (rids.length > 10_000) {
    const out: PersonRow[] = []
    for (let i = 0; i < rids.length; i += 10_000) for (const r of getPeople(run, rids.slice(i, i + 10_000))) out.push(r)
    return out
  }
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

// ── Family links (Phase 2, task 8): inferred from names, never a field of the registry ──
// Rules (decided 2026-12-19): «مؤكد» needs the same house; matches elsewhere are «محتمل».
//   father: his first = my father, his father = my grandfather, same family, 15+ years older.
//           Same house → sure (if he is the only one); elsewhere → maybe, only with 1–5 candidates.
//   mother: same house only (only her first name is known): first = my mother's name, 15+ years
//           older. Sure when my father is found in the house too.
//   siblings: same father, grandfather, family and mother. Same house → sure; elsewhere → maybe.
//   grandfather (father's side): always maybe. Children: the reverse of the parent rules.

export type Gender = 'm' | 'f' | null
export type Relation = 'grandfather' | 'father' | 'mother' | 'sibling' | 'child'
export interface FamilyLink { rel: Relation; sure: boolean; sameHouse: boolean; gender: Gender; person: PersonRow }
export interface Family {
  person: PersonRow
  gender: Gender
  /** Everyone in the house, the person included; null when the house number is missing. */
  household: PersonRow[] | null
  links: FamilyLink[]
}

/** Candidates elsewhere: shown only when there are at most this many. */
export const FAMILY_MAX = 5
/** Name-index matches read for one lookup elsewhere; above this the names are too common to say anything. */
const ANYWHERE_MAX = 5000
const YEAR_MS = 365.25 * 24 * 3600 * 1000

interface Raw {
  rid: number; first: string | null; father: string | null; grand: string | null; family: string | null
  mother: string | null; dob: string | null; area: number | null; hood_no: number | null; house_no: number | null; g: Gender
}
const RAW = `SELECT p.rid, p.first, p.father, p.grand, p.family, p.mother, p.dob, p.area, p.hood_no, p.house_no, ng.g
  FROM people p LEFT JOIN name_gender ng ON ng.name = p.first`
const raws = (run: RunSql, where: string, params: SqlValue[]) => run(`${RAW} WHERE ${where}`, params) as unknown as Raw[]

/** a is at least `years` older than b (unknown birth dates do not rule anyone out). */
const older = (a: Raw, b: Raw, years: number) => !a.dob || !b.dob || (Date.parse(b.dob) - Date.parse(a.dob)) / YEAR_MS >= years

/** People anywhere whose name holds these three parts (through the name index), filtered exactly by `test`. */
function anywhere(run: RunSql, parts: (string | null)[], test: (r: Raw) => boolean): Raw[] {
  const m = nameMatch(run, parts.join(' '), false)
  if (m === null) return []
  const rids = run('SELECT rowid AS rid FROM names WHERE names MATCH ? LIMIT ?', [m, ANYWHERE_MAX + 1]).map(r => Number(r.rid))
  if (rids.length > ANYWHERE_MAX) return []
  const out: Raw[] = []
  for (let i = 0; i < rids.length; i += 500) {
    const chunk = rids.slice(i, i + 500)
    out.push(...raws(run, `p.rid IN (${chunk.map(() => '?').join(',')})`, chunk).filter(test))
  }
  return out
}

export function getFamily(run: RunSql, rid: number): Family | null {
  const [p] = raws(run, 'p.rid = ?', [rid])
  if (!p) return null
  const house = (p.house_no ?? 0) > 0 && p.area !== null && p.hood_no !== null
  const mates = house
    ? raws(run, 'p.area = ? AND p.hood_no = ? AND p.house_no = ? AND p.house_no > 0 AND p.rid <> ? ORDER BY p.dob, p.rid', [p.area, p.hood_no, p.house_no, rid])
    : []
  const found: { rel: Relation; sure: boolean; sameHouse: boolean; r: Raw }[] = []
  const seen = new Set<number>([rid])
  const add = (rel: Relation, sure: boolean, sameHouse: boolean, list: Raw[]) => {
    for (const r of list) if (!seen.has(r.rid)) { seen.add(r.rid); found.push({ rel, sure, sameHouse, r }) }
  }
  const inHouse = new Set(mates.map(r => r.rid))

  // Father, then grandfather (needs the father's own father's name, so only with one father found).
  let father: Raw | null = null
  if (p.father && p.grand && p.family) {
    const isFather = (r: Raw) => r.rid !== rid && r.first === p.father && r.father === p.grand && r.family === p.family && r.g !== 'f' && older(r, p, 15)
    const here = mates.filter(isFather)
    if (here.length === 1) { father = here[0]; add('father', true, true, here) }
    else if (here.length > 1) add('father', false, true, here.slice(0, FAMILY_MAX))
    else {
      const away = anywhere(run, [p.father, p.grand, p.family], isFather)
      if (away.length === 1) father = away[0]
      if (away.length <= FAMILY_MAX) add('father', false, false, away)
    }
  }
  if (p.grand && p.family) {
    const f = father
    const isGrand = (r: Raw) => r.rid !== rid && r.first === p.grand && r.family === p.family && r.g !== 'f' && older(r, p, 30)
      && (!f || (r.rid !== f.rid && (!f.grand || r.father === f.grand) && older(r, f, 15)))
    const here = mates.filter(isGrand)
    if (here.length) add('grandfather', false, true, here.slice(0, FAMILY_MAX))
    else if (f?.grand) {
      const away = anywhere(run, [p.grand, f.grand, p.family], isGrand)
      if (away.length <= FAMILY_MAX) add('grandfather', false, false, away)
    }
  }

  // Mother: in the house only.
  if (p.mother) {
    const here = mates.filter(r => r.first === p.mother && r.g !== 'm' && r.rid !== father?.rid && older(r, p, 15))
    if (here.length === 1) add('mother', father !== null && inHouse.has(father.rid), true, here)
    else add('mother', false, true, here.slice(0, FAMILY_MAX))
  }

  // Siblings: same father, grandfather, family; the mother's name decides sure / maybe.
  if (p.father && p.grand && p.family) {
    const isSib = (r: Raw) => r.rid !== rid && r.father === p.father && r.grand === p.grand && r.family === p.family
    const here = mates.filter(isSib)
    add('sibling', true, true, here.filter(r => p.mother && r.mother === p.mother))
    add('sibling', false, true, here.filter(r => !p.mother || !r.mother)) // a missing mother's name: cannot be sure
    if (p.mother) add('sibling', false, false, anywhere(run, [p.father, p.grand, p.family], r => isSib(r) && r.mother === p.mother && !inHouse.has(r.rid)))
  }

  // Children, as the father (their father = me, their grandfather = my father, same family) …
  if (p.first && p.father && p.family && p.g !== 'f') {
    const isChild = (r: Raw) => r.rid !== rid && r.father === p.first && r.grand === p.father && r.family === p.family && older(p, r, 15)
    add('child', true, true, mates.filter(isChild))
    const away = anywhere(run, [p.first, p.father, p.family], r => isChild(r) && !inHouse.has(r.rid))
    if (away.length <= FAMILY_MAX) add('child', false, false, away)
  }
  // … and as the mother (house only): sure when the child's father is found in the house too.
  if (p.first && p.g !== 'm' && house) {
    const everyone = [p, ...mates]
    const hasFather = (c: Raw) => everyone.some(r => r.first === c.father && r.father === c.grand && r.family === c.family && older(r, c, 15))
    const kids = mates.filter(r => r.mother === p.first && older(p, r, 15))
    add('child', true, true, kids.filter(hasFather))
    add('child', false, true, kids.filter(r => !hasFather(r)))
  }

  const rows = new Map(getPeople(run, [rid, ...mates.map(r => r.rid), ...found.map(x => x.r.rid)].filter((x, i, a) => a.indexOf(x) === i)).map(r => [r.rid, r]))
  return {
    person: rows.get(rid)!,
    gender: p.g,
    household: house ? [rid, ...mates.map(r => r.rid)].map(x => rows.get(x)!) : null,
    links: found.map(x => ({ rel: x.rel, sure: x.sure, sameHouse: x.sameHouse, gender: x.r.g, person: rows.get(x.r.rid)! })),
  }
}

// ── Integrity check (Phase 2, task 4) ──

/** Whether SQLite finds no damage in the index. A page it cannot read at all throws, which is damage too. */
export function checkIndex(run: RunSql): boolean {
  try {
    const rows = run('PRAGMA quick_check(1)')
    return rows.length === 1 && Object.values(rows[0])[0] === 'ok'
  } catch (e) {
    if (/malformed|not a database|corrupt/i.test((e as Error).message)) return false
    throw e
  }
}

// ── Suspected duplicates (Phase 2, task 11): computed when the index is built (scripts/build.ts, duplicatePairs) ──

/** One pair, a < b. level: 1 = high, 2 = medium; mother: 1 = same mother's name, 0 = missing on one side. */
export interface DupRow { a: number; b: number; level: 1 | 2; ids_close: number; mother: number; dob_days: number; id_a: string; id_b: string }

/** Every pair, highest level first (a few thousand rows: the list is filtered and paged in the page). */
export function dupPairs(run: RunSql): DupRow[] {
  return run(`SELECT d.a, d.b, d.level, d.ids_close, d.mother, d.dob_days, pa.id AS id_a, pb.id AS id_b
    FROM dup_pairs d JOIN people pa ON pa.rid = d.a JOIN people pb ON pb.rid = d.b ORDER BY d.level, d.a, d.b`) as unknown as DupRow[]
}

// ── Geo explorer (Phase 2, task 12): precomputed counts from geo_counts ──

/** One row of the explorer. code null = not registered; name null = a code missing from its names table. */
export interface GeoRow { code: number | null; name: string | null; n: number; emps: number }

/**
 * The governorates; the areas of gov when one is picked (gov null = no governorate); the hoods of area in that
 * governorate when one is picked. Largest first, the unregistered last; hoods by number.
 */
export function geo(run: RunSql, gov?: number | null, area?: number): { govs: GeoRow[]; areas: GeoRow[] | null; hoods: GeoRow[] | null } {
  const rows = (sql: string, params: SqlValue[] = []): GeoRow[] => run(sql, params).map(r => ({
    code: r.code === null ? null : Number(r.code), name: r.name as string | null, n: Number(r.n), emps: Number(r.emps),
  }))
  return {
    govs: rows(`SELECT c.gov AS code, g.name, sum(c.n) AS n, sum(c.emps) AS emps FROM geo_counts c LEFT JOIN govs g ON g.code = c.gov
      GROUP BY c.gov ORDER BY c.gov IS NULL, n DESC, c.gov`),
    areas: gov === undefined ? null : rows(`SELECT c.area AS code, a.name, sum(c.n) AS n, sum(c.emps) AS emps FROM geo_counts c
      LEFT JOIN areas a ON a.code = c.area WHERE c.gov IS ? GROUP BY c.area ORDER BY c.area IS NULL, n DESC, c.area`, [gov]),
    hoods: gov === undefined || area === undefined ? null : rows(`SELECT hood_no AS code, NULL AS name, n, emps FROM geo_counts
      WHERE gov IS ? AND area = ? ORDER BY hood_no IS NULL, hood_no`, [gov, area]),
  }
}
