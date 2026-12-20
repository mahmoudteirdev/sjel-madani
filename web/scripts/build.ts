// سجل مدني · بناء الفهرس: سجلات المصدر ← ملف SQLite يقرؤه المتصفح.
// المطابقة تستخدم normalize() نفسها التي يستخدمها البحث (src/search/search.ts).
//
// البحث بالاسم: كل رمز (مطبّع للذكية، خام للحرفية) يأخذ رقمًا في جدول vocab، ويُفهرس في FTS5
// كرمز ASCII («s12» أو «r40»). هكذا تساوي المطابقةُ مقارنةَ الرموز في JS حرفيًا، دون أن يغيّر
// مقسّم FTS5 أي رمز عربي.
import type { DatabaseSync } from 'node:sqlite'
import { SCHEMA_VERSION, type LinkStatus } from '../src/db/query.ts'
import { normalize, rawTokens, tokens } from '../src/search/search.ts'

export interface SourcePerson {
  id: string
  first: string | null
  father: string | null
  grand: string | null
  family: string | null
  mother: string | null
  dob: string | null // YYYY-MM-DD
  gov: number | null
  area: number | null
  hoodNo: number | null
  houseNo: number | null
  hood: string | null
  nahia: number | null
}

export interface SourceEmployee {
  eid: string | null
  id: string | null
  first: string | null
  father: string | null
  grand: string | null
  family: string | null
  dob: string | null
  birthplace: string | null
  gender: string | null
  mother: string | null
  marital: string | null
  children: number | null
  spouse: string | null
  address: string | null
  job: string | null
  grade: string | null
  start: string | null
  workplace: string | null
}

export interface Source {
  govs: [code: number, name: string][]
  areas: [code: number, name: string][]
  people: Iterable<SourcePerson>
  employees: SourceEmployee[]
}


const SCHEMA = `
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
CREATE TABLE govs(code INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE areas(code INTEGER PRIMARY KEY, name TEXT NOT NULL);
-- أرقام rid مرتبة حسب المحافظة، فكل محافظة نطاق متصل [lo, hi]: العدّ والتصفية حسب المحافظة
-- يصبحان مسحًا لنطاق في FTS بدل قراءة كل سجل. gov NULL = غير مسجّلة.
CREATE TABLE gov_ranges(gov INTEGER UNIQUE, lo INTEGER NOT NULL, hi INTEGER NOT NULL);
CREATE TABLE people(
  rid INTEGER PRIMARY KEY,   -- رقم داخلي يُستخدم في الواجهة بدل الهوية
  id TEXT NOT NULL,          -- رقم الهوية (نص: بعضها يبدأ بصفر)
  first TEXT, father TEXT, grand TEXT, family TEXT, mother TEXT,
  dob TEXT, gov INTEGER, area INTEGER, hood_no INTEGER, house_no INTEGER, hood TEXT, nahia INTEGER,
  emp INTEGER                -- employees.rid عند الربط
);
CREATE TABLE employees(
  rid INTEGER PRIMARY KEY, eid TEXT, id TEXT,
  first TEXT, father TEXT, grand TEXT, family TEXT, dob TEXT, birthplace TEXT, gender TEXT, mother TEXT,
  marital TEXT, children INTEGER, spouse TEXT, address TEXT, job TEXT, grade TEXT, start TEXT, workplace TEXT,
  person INTEGER,            -- people.rid عند الربط
  link TEXT NOT NULL         -- LinkStatus
);
CREATE TABLE vocab(mode INTEGER NOT NULL, tok TEXT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY(mode, tok)) WITHOUT ROWID;
CREATE TABLE suggest_vocab(tok TEXT PRIMARY KEY, display TEXT NOT NULL, ord INTEGER NOT NULL) WITHOUT ROWID;
-- Gender of a first name, from how the registry uses it: as a mother's name (f) or as a father's or
-- grandfather's name (m), when one use outnumbers the other 9 to 1. Names not listed are unclear.
-- Suspected duplicates (Phase 2, task 11), a < b. level: 1 = high, 2 = medium. ids_close: the IDs differ in one digit
-- or one adjacent swap. mother: 1 = same mother's name, 0 = missing on one side. dob_days: birth-date difference.
CREATE TABLE dup_pairs(a INTEGER NOT NULL, b INTEGER NOT NULL, level INTEGER NOT NULL, ids_close INTEGER NOT NULL,
  mother INTEGER NOT NULL, dob_days INTEGER NOT NULL, PRIMARY KEY(a, b)) WITHOUT ROWID;
-- Geo explorer (Phase 2, task 12): people and linked employees per governorate, area and hood, by each person's
-- own governorate. area NULL = no area (then hood_no is NULL too); hood_no NULL with an area = no hood number.
CREATE TABLE geo_counts(gov INTEGER, area INTEGER, hood_no INTEGER, n INTEGER NOT NULL, emps INTEGER NOT NULL);
CREATE TABLE name_gender(name TEXT PRIMARY KEY, g TEXT NOT NULL) WITHOUT ROWID;
CREATE VIRTUAL TABLE names USING fts5(t, content='', columnsize=0, detail=none, tokenize='ascii');
`

const INDEXES = `
CREATE INDEX people_id ON people(id);
CREATE INDEX people_house ON people(area, hood_no, house_no)
  WHERE house_no > 0 AND area IS NOT NULL AND hood_no IS NOT NULL;
CREATE INDEX suggest_vocab_len ON suggest_vocab(length(tok), ord);
CREATE INDEX employees_eid ON employees(eid);
CREATE INDEX employees_id ON employees(id);
`

// ── Suspected duplicates (decided 2026-12-19). Names are compared after normalize(), all four parts.
//   high:   same name + mother + birth date; or same name + birth date, mother missing, IDs close.
//   medium: same name + birth date, mother missing, IDs far apart; or same name + mother, birth dates < a year apart.
// Two different mothers' names never make a pair. Groups larger than DUP_GROUP_MAX are skipped (a name too common
// to say anything; the real registry has none above 4).
export interface DupPair { a: number; b: number; level: 1 | 2; idsClose: boolean; mother: boolean; dobDays: number }
type DupPerson = Pick<SourcePerson, 'id' | 'first' | 'father' | 'grand' | 'family' | 'mother' | 'dob'>
const DUP_GROUP_MAX = 50
const DAY_MS = 86_400_000

/** The IDs differ in exactly one digit, or in one swap of two neighbouring digits. */
export function idsClose(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false
  const d: number[] = []
  for (let i = 0; i < a.length && d.length < 3; i++) if (a[i] !== b[i]) d.push(i)
  return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]])
}

/** Pairs of people[i] (by index), reported with rid(i). */
export function duplicatePairs(people: readonly DupPerson[], rid: (i: number) => number): DupPair[] {
  const byNameDob = new Map<string, number[]>()
  const byNameMother = new Map<string, number[]>()
  const push = (m: Map<string, number[]>, k: string, i: number) => { const a = m.get(k); if (a) a.push(i); else m.set(k, [i]) }
  people.forEach((p, i) => {
    if (!p.first || !p.father || !p.grand || !p.family || !p.dob) return
    const n = [p.first, p.father, p.grand, p.family].map(x => normalize(x)).join('|')
    push(byNameDob, `${n}#${p.dob}`, i)
    const m = normalize(p.mother)
    if (m) push(byNameMother, `${n}#${m}`, i)
  })
  const out = new Map<string, DupPair>()
  const add = (i: number, j: number, level: 1 | 2, mother: boolean) => {
    const [x, y] = rid(i) < rid(j) ? [i, j] : [j, i]
    const key = `${rid(x)}|${rid(y)}`
    if (out.has(key)) return
    const a = people[x], b = people[y]
    out.set(key, { a: rid(x), b: rid(y), level, idsClose: idsClose(a.id, b.id), mother, dobDays: Math.round(Math.abs(Date.parse(a.dob!) - Date.parse(b.dob!)) / DAY_MS) })
  }
  const pairs = (m: Map<string, number[]>, fn: (i: number, j: number) => void) => {
    for (const g of m.values()) {
      if (g.length < 2 || g.length > DUP_GROUP_MAX) continue
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) fn(g[i], g[j])
    }
  }
  pairs(byNameDob, (i, j) => {
    const mi = normalize(people[i].mother), mj = normalize(people[j].mother)
    if (mi && mj) { if (mi === mj) add(i, j, 1, true) }
    else add(i, j, idsClose(people[i].id, people[j].id) ? 1 : 2, false)
  })
  pairs(byNameMother, (i, j) => {
    const a = people[i].dob!, b = people[j].dob!
    if (a !== b && Math.abs(Date.parse(a) - Date.parse(b)) <= 366 * DAY_MS) add(i, j, 2, true)
  })
  return [...out.values()].sort((p, q) => p.level - q.level || p.a - q.a || p.b - q.b)
}

const clean = (s: string | null | undefined): string | null => {
  const t = String(s ?? '').trim().replace(/\s+/g, ' ')
  return t || null
}

export function buildIndex(db: DatabaseSync, src: Source, log: (msg: string) => void = () => {}): void {
  db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;')
  db.exec(SCHEMA)
  db.exec('BEGIN')

  const insGov = db.prepare('INSERT INTO govs VALUES (?, ?)')
  for (const [code, name] of src.govs) insGov.run(code, clean(name))
  const insArea = db.prepare('INSERT INTO areas VALUES (?, ?)')
  for (const [code, name] of src.areas) insArea.run(code, clean(name))

  // الموظفون حسب الهوية، لربطهم أثناء المرور على المواطنين.
  const empByIdx = src.employees.map(() => ({ found: false, person: null as number | null }))
  const empsById = new Map<string, number[]>()
  src.employees.forEach((e, i) => {
    const id = clean(e.id)
    if (id) empsById.set(id, [...(empsById.get(id) ?? []), i])
  })

  const vocabIds = [new Map<string, number>(), new Map<string, number>()] // [ذكية، حرفية]
  const tokId = (mode: 0 | 1, t: string) => {
    const m = vocabIds[mode]
    let v = m.get(t)
    if (v === undefined) { v = m.size + 1; m.set(t, v) }
    return (mode === 0 ? 's' : 'r') + v
  }
  // معجم «هل تقصد» بالترتيب نفسه الذي يبنيه buildVocab() في search.ts: أول ظهور يحدد الترتيب، وآخر كتابة تفوز.
  const suggest = new Map<string, { display: string; ord: number }>()

  // ترتيب rid: المحافظة (غير المسجّلة أخيرًا)، ثم الاسم الكامل أبجديًا بعد التطبيع، ثم ترتيب المصدر.
  // هذا هو ترتيب النتائج الافتراضي أيضًا.
  log('sorting')
  const all = [...src.people]
  const govKey = (g: number | null) => (g === null ? Number.MAX_SAFE_INTEGER : g)
  const keys = all.map(p => [p.first, p.father, p.grand, p.family].map(x => normalize(x)).join('\u0001'))
  const order = all.map((_, i) => i).sort((a, b) =>
    govKey(all[a].gov) - govKey(all[b].gov) || (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b))
  const ranges = new Map<number | null, [lo: number, hi: number]>()

  const insPerson = db.prepare('INSERT INTO people VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  const insName = db.prepare('INSERT INTO names(rowid, t) VALUES (?, ?)')
  const geo = new Map<string, { gov: number | null; area: number | null; hood: number | null; n: number; emps: number }>()
  const asMother = new Map<string, number>()
  const asFather = new Map<string, number>()
  const bump = (m: Map<string, number>, k: string | null) => { if (k) m.set(k, (m.get(k) ?? 0) + 1) }
  const ridOf = new Int32Array(all.length)
  let rid = 0
  for (const i of order) {
    const p = all[i]
    rid++
    ridOf[i] = rid
    const range = ranges.get(p.gov)
    if (range) range[1] = rid
    else ranges.set(p.gov, [rid, rid])
    const parts = [p.first, p.father, p.grand, p.family]
    const terms = new Set<string>()
    for (const x of parts) {
      for (const t of tokens(x, true)) terms.add(tokId(0, t))
      for (const t of tokens(x, false)) terms.add(tokId(1, t))
      for (const w of rawTokens(x)) {
        const k = normalize(w)
        const prev = suggest.get(k)
        suggest.set(k, { display: w, ord: prev?.ord ?? suggest.size })
      }
    }
    if (terms.size) insName.run(rid, [...terms].join(' '))

    let emp: number | null = null
    const id = String(p.id).trim()
    for (const i of empsById.get(id) ?? []) {
      empByIdx[i].found = true
      if (normalize(src.employees[i].first) === normalize(p.first) && empByIdx[i].person === null) {
        empByIdx[i].person = rid
        emp ??= i + 1
      }
    }
    const gk = `${p.gov}|${p.area}|${p.area === null ? null : p.hoodNo}`
    let g = geo.get(gk)
    if (!g) geo.set(gk, g = { gov: p.gov, area: p.area, hood: p.area === null ? null : p.hoodNo, n: 0, emps: 0 })
    g.n++
    if (emp !== null) g.emps++
    bump(asMother, clean(p.mother))
    bump(asFather, clean(p.father))
    bump(asFather, clean(p.grand))
    insPerson.run(rid, id, clean(p.first), clean(p.father), clean(p.grand), clean(p.family), clean(p.mother),
      p.dob, p.gov, p.area, p.hoodNo, p.houseNo, clean(p.hood), p.nahia, emp)
    if (rid % 250_000 === 0) log(`people: ${rid}`)
  }
  log(`people: ${rid}`)
  const insRange = db.prepare('INSERT INTO gov_ranges VALUES (?, ?, ?)')
  for (const [gov, [lo, hi]] of ranges) insRange.run(gov, lo, hi)

  const insEmp = db.prepare('INSERT INTO employees VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  src.employees.forEach((e, i) => {
    const s = empByIdx[i]
    const link: LinkStatus = !clean(e.id) ? 'no-id' : s.person !== null ? 'linked' : s.found ? 'name-mismatch' : 'not-found'
    insEmp.run(i + 1, clean(e.eid), clean(e.id), clean(e.first), clean(e.father), clean(e.grand), clean(e.family),
      e.dob, clean(e.birthplace), clean(e.gender), clean(e.mother), clean(e.marital), e.children, clean(e.spouse),
      clean(e.address), clean(e.job), clean(e.grade), e.start, clean(e.workplace), s.person, link)
  })

  const insGeo = db.prepare('INSERT INTO geo_counts VALUES (?, ?, ?, ?, ?)')
  for (const g of geo.values()) insGeo.run(g.gov, g.area, g.hood, g.n, g.emps)

  log('duplicates')
  const insDup = db.prepare('INSERT INTO dup_pairs VALUES (?, ?, ?, ?, ?, ?)')
  for (const d of duplicatePairs(all, i => ridOf[i])) insDup.run(d.a, d.b, d.level, d.idsClose ? 1 : 0, d.mother ? 1 : 0, d.dobDays)

  const insGender = db.prepare('INSERT INTO name_gender VALUES (?, ?)')
  for (const name of new Set([...asMother.keys(), ...asFather.keys()])) {
    const f = asMother.get(name) ?? 0
    const m = asFather.get(name) ?? 0
    if (m > 9 * f) insGender.run(name, 'm')
    else if (f > 9 * m) insGender.run(name, 'f')
  }

  const insVocab = db.prepare('INSERT INTO vocab VALUES (?, ?, ?)')
  vocabIds.forEach((m, mode) => { for (const [t, v] of m) insVocab.run(mode, t, v) })
  const insSuggest = db.prepare('INSERT INTO suggest_vocab VALUES (?, ?, ?)')
  for (const [t, { display, ord }] of suggest) insSuggest.run(t, display, ord)

  const insMeta = db.prepare('INSERT INTO meta VALUES (?, ?)')
  insMeta.run('schema_version', String(SCHEMA_VERSION))
  insMeta.run('built_at', new Date().toISOString())
  insMeta.run('people', String(rid))
  insMeta.run('employees', String(src.employees.length))
  db.exec('COMMIT')

  log('indexes')
  db.exec(INDEXES)
  db.exec("INSERT INTO names(names) VALUES ('optimize'); ANALYZE;")
}
