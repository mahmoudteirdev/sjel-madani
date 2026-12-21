import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { checkIndex, findEmployees, findPeople, geo, getEmployee, getHousehold, getPeople, getStats, govCounts, householdPage, getFamily, dupPairs, loadEmployees, lookupIds, type RunSql, type SqlValue } from '../src/db/query.ts'
import sample from '../src/search/sample-data.json' with { type: 'json' }
import { normalize, search, type NameRecord, type Person } from '../src/search/search.ts'
import { buildIndex, idsClose, type Source, type SourceEmployee, type SourcePerson } from './build.ts'

function open(src: Source) {
  const db = new DatabaseSync(':memory:')
  buildIndex(db, src)
  const cache = new Map<string, ReturnType<DatabaseSync['prepare']>>()
  const run: RunSql = (sql, params = []) => {
    let st = cache.get(sql)
    if (!st) { st = db.prepare(sql); cache.set(sql, st) }
    return st.all(...params) as Record<string, SqlValue>[]
  }
  return { db, run }
}

const person = (p: Partial<SourcePerson> & { id: string }): SourcePerson => ({
  first: null, father: null, grand: null, family: null, mother: null, dob: null,
  gov: null, area: null, hoodNo: null, houseNo: null, hood: null, nahia: null, ...p,
})
const employee = (e: Partial<SourceEmployee>): SourceEmployee => ({
  eid: null, id: null, first: null, father: null, grand: null, family: null, dob: null, birthplace: null,
  gender: null, mother: null, marital: null, children: null, spouse: null, address: null, job: null,
  grade: null, start: null, workplace: null, ...e,
})

// ── بيانات اصطناعية بحالات صعبة، بمولّد ثابت البذرة ──
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(20261212)
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
const FIRST = ['سجى', 'سجي', 'محمد', 'مُحَمَّد', 'محمـــد', 'أحمد', 'احمد', 'عائشة', 'عائشه', 'عايشه', 'آمنة', 'امنه',
  'يوسف', 'فاطمة', 'مصطفى', 'مصطفي', 'مؤمن', 'مومن', 'هانئ', 'هاني', 'إبراهيم', 'ابراهيم', 'عبد الله', 'عبدالله',
  'عبد الرحمن', 'ناجي', 'سالم', 'خليل', 'محمود', 'علي', 'حسن']
const FAMILY = ['ابو طير', 'أبو طير', 'ابوطير', 'أبو سمرة', 'ابوسمره', 'الأغا', 'الاغا', 'أبو عبد الله', 'ابو عبدالله',
  'بن علي', 'ابن خلدون', 'إبن خلدون', 'نصار', 'النجار', 'ابو', 'أَبو طير', 'ام علي']
const part = (pool: readonly string[]) => {
  const r = rand()
  if (r < 0.05) return null
  if (r < 0.07) return ''
  let s = pick(pool)
  if (rand() < 0.05) s = `  ${s.replace(' ', '   ')} `
  if (rand() < 0.02) s = `${s} ـ`
  return s
}
const usedIds = new Set<string>()
const newId = () => {
  let id: string
  do {
    const len = rand() < 0.02 ? 6 + Math.floor(rand() * 3) : 9
    id = (rand() < 0.05 ? '0' : String(1 + Math.floor(rand() * 9))) + String(Math.floor(rand() * 1e9)).padStart(9, '0').slice(0, len - 1)
  } while (usedIds.has(id))
  usedIds.add(id)
  return id
}

const samplePeople = (sample as Person[]).map(p => person({ id: p.id, first: p.first, father: p.father, grand: p.grand, family: p.family }))
for (const p of samplePeople) usedIds.add(p.id)
const GOVS = [3, 1, 2, null, 9] // 9 ليست في جدول المحافظات
// Areas cycle independently of the governorates, so one area sits under several; 12 has no name; null = no area.
const AREAS = [10, 11, null, 10, 12, 11, null]
const people: SourcePerson[] = [
  ...samplePeople,
  ...Array.from({ length: 3000 }, (_, i) =>
    person({ id: newId(), first: part(FIRST), father: part(FIRST), grand: part(FIRST), family: part(FAMILY), gov: GOVS[i % GOVS.length],
      area: AREAS[i % AREAS.length], hoodNo: AREAS[i % AREAS.length] === null ? null : 1 + (i % 3) })),
]

// ── استعلامات: أجزاء أسماء بأي ترتيب واختلافات كتابة، أخطاء حرف واحد، هويات، ومدخلات خاطئة ──
const variant = (s: string) => {
  const r = rand()
  if (r < 0.2) return s.replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  if (r < 0.3) return s.replace(/أ/g, 'ا')
  if (r < 0.4) return s.replace(/ /g, '')
  if (r < 0.45) return s.replace(/(.)/, '$1َ')
  return s
}
const typo = (s: string) => {
  const i = Math.floor(rand() * s.length)
  const r = rand()
  return r < 0.4 ? s.slice(0, i) + 'ك' + s.slice(i + 1) : r < 0.7 ? s.slice(0, i) + s.slice(i + 1) : s.slice(0, i) + 'ل' + s.slice(i)
}
const queries = new Set<string>(['', '   ', '123', '1234', '12345678901', 'زززز', 'ابو', 'عبد', 'سجى نادي ابو طير'])
for (let i = 0; i < 400; i++) {
  const p = pick(people)
  const parts = [p.first, p.father, p.grand, p.family].filter((x): x is string => !!x && !!x.trim())
  if (!parts.length) continue
  const chosen = parts.filter(() => rand() < 0.6)
  const q = (chosen.length ? chosen : [parts[0]]).sort(() => rand() - 0.5).map(variant)
  queries.add(q.join(' '))
  if (rand() < 0.5) { q[0] = typo(q[0]); queries.add(q.join(' ')) }
}
for (const p of [...FIRST, ...FAMILY]) { queries.add(p); queries.add(typo(p)) }
for (let i = 0; i < 100; i++) {
  const id = pick(people).id
  const pre = id.slice(0, 5 + Math.floor(rand() * 5))
  queries.add(pre)
  queries.add(pre.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]))
  if (id.length === 9) queries.add(`${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}`)
}
queries.add('999999999')

describe('index search matches search.ts exactly', () => {
  const { run } = open({ govs: [[1, 'غزة'], [2, 'رفح'], [3, 'خان يونس']], areas: [[10, 'بني سهيلا'], [11, 'الرمال']], people, employees: [] })
  // المرجع يمر على السجلات بترتيب الفهرس، فيُقارن الترتيب و«هل تقصد» حرفيًا.
  const byId = new Map(people.map(p => [p.id, p]))
  const idOf = new Map(run('SELECT rid, id FROM people').map(r => [Number(r.rid), String(r.id)]))
  const govOf = (rid: number) => byId.get(idOf.get(rid)!)!.gov
  const js: NameRecord[] = run('SELECT id FROM people ORDER BY rid').map(r => byId.get(String(r.id))!)
  for (const smart of [true, false]) {
    it(`${queries.size} queries, ${smart ? 'smart' : 'strict'} mode`, () => {
      let withResults = 0
      let withSuggestion = 0
      for (const q of queries) {
        const want = search(js, q, { smart })
        const got = findPeople(run, q, { smart, limit: 1e9 })
        expect({ q, error: got.error, ids: got.rids.map(r => idOf.get(r)), suggestion: got.suggestion })
          .toEqual({ q, error: want.error, ids: want.results.map(p => p.id), suggestion: want.suggestion })
        expect(got.total).toBe(want.results.length)
        if (want.results.length) withResults++
        if (want.suggestion) withSuggestion++
      }
      // تأكد أن العينة تغطي الحالات فعلًا، لا نتائج فارغة فقط.
      expect(withResults).toBeGreaterThan(queries.size / 2)
      expect(withSuggestion).toBeGreaterThan(10)
    }, 120_000) // المرجع search() يعيد بناء معجم «هل تقصد» في كل استعلام بلا نتائج، فهو البطيء هنا.
  }

  it('orders rids by governorate (unregistered last), then by normalized full name', () => {
    const govs = [...idOf.keys()].sort((a, b) => a - b).map(govOf)
    const rank = (g: number | null) => (g === null ? Infinity : g)
    expect(govs.every((g, i) => i === 0 || rank(govs[i - 1]) <= rank(g))).toBe(true)
    const names = getPeople(run, [...idOf.keys()].filter(r => govOf(r) === 2).sort((a, b) => a - b))
      .map(p => [p.first, p.father, p.grand, p.family].map(x => normalize(x)).join('\u0001'))
    expect(names).toEqual([...names].sort())
  })

  it('counts and filters by governorate consistently with the unfiltered results', () => {
    let checked = 0
    for (const q of [...queries].slice(0, 300)) {
      const all = findPeople(run, q, { limit: 1e9 })
      const counts = govCounts(run, q)!
      expect(counts.reduce((s, c) => s + c.n, 0)).toBe(all.total)
      for (const c of counts) {
        const want = all.rids.filter(r => govOf(r) === c.gov)
        const got = findPeople(run, q, { limit: 1e9, gov: c.gov })
        expect([got.total, got.rids]).toEqual([c.n, want])
        expect(got.suggestion).toBeNull()
      }
      if (counts.length > 1) checked++
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('narrows to an area and a hood consistently with the governorate results', () => {
    const placeOf = (rid: number) => byId.get(idOf.get(rid)!)!
    let checked = 0
    for (const q of [...queries].slice(0, 200)) {
      for (const gov of [3, null]) {
        const inGov = findPeople(run, q, { limit: 1e9, gov })
        for (const place of [{ area: 10 }, { area: 11, hood: 2 }, { area: 12, hood: 3 }]) {
          const want = inGov.rids.filter(r => placeOf(r).area === place.area && (!('hood' in place) || placeOf(r).hoodNo === place.hood))
          const got = findPeople(run, q, { limit: 1e9, gov, place })
          expect([q, got.total, got.rids]).toEqual([q, want.length, want])
          expect(findPeople(run, q, { limit: 5, offset: 5, gov, place }).rids).toEqual(want.slice(5, 10))
          if (want.length) checked++
        }
      }
      // Without a governorate the place is ignored: it only ever narrows one governorate.
      expect(findPeople(run, q, { limit: 1e9, place: { area: 10 } }).rids).toEqual(findPeople(run, q, { limit: 1e9 }).rids)
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('geo counts: governorates, their areas and hoods add up to the people', () => {
    const all = [...idOf.keys()].map(placeOfRid)
    function placeOfRid(rid: number) { return byId.get(idOf.get(rid)!)! }
    const { govs, areas, hoods } = geo(run)
    expect([areas, hoods]).toEqual([null, null])
    expect(govs.reduce((s, g) => s + g.n, 0)).toBe(people.length)
    expect(govs.at(-1)).toMatchObject({ code: null, name: null })
    expect(govs.find(g => g.code === 9)).toMatchObject({ name: null })
    expect(govs.find(g => g.code === 3)).toMatchObject({ name: 'خان يونس', n: all.filter(p => p.gov === 3).length, emps: 0 })
    const known = govs.filter(g => g.code !== null).map(g => g.n)
    expect(known).toEqual([...known].sort((a, b) => b - a))

    const inKhan = geo(run, 3)
    expect(inKhan.hoods).toBeNull()
    expect(inKhan.areas!.at(-1)).toMatchObject({ code: null, n: all.filter(p => p.gov === 3 && p.area === null).length })
    expect(inKhan.areas!.find(a => a.code === 10)).toMatchObject({ name: 'بني سهيلا', n: all.filter(p => p.gov === 3 && p.area === 10).length })
    expect(inKhan.areas!.find(a => a.code === 12)).toMatchObject({ name: null })
    expect(inKhan.areas!.reduce((s, a) => s + a.n, 0)).toBe(govs.find(g => g.code === 3)!.n)

    const hoodsOf10 = geo(run, null, 10).hoods!
    expect(hoodsOf10.map(h => h.code)).toEqual([1, 2, 3])
    expect(hoodsOf10.map(h => h.n)).toEqual([1, 2, 3].map(h => all.filter(p => p.gov === null && p.area === 10 && p.hoodNo === h).length))
  })

  it('names governorates, puts the largest first and the unregistered last', () => {
    const counts = govCounts(run, 'محمد')!
    expect(counts.at(-1)).toMatchObject({ gov: null, name: null })
    const known = counts.filter(c => c.gov !== null)
    expect(known.map(c => c.n)).toEqual(known.map(c => c.n).sort((a, b) => b - a))
    expect(Object.fromEntries(known.map(c => [c.gov, c.name]))).toEqual({ 1: 'غزة', 2: 'رفح', 3: 'خان يونس', 9: null })
  })

  it('skips the distribution above the limit', () => {
    const total = findPeople(run, 'محمد').total
    expect(govCounts(run, 'محمد', true, total - 1)).toBeNull()
    expect(govCounts(run, 'محمد', true, total)).toHaveLength(5)
  })

  it('returns nothing for a governorate without matches or an invalid query', () => {
    expect(findPeople(run, 'محمد', { gov: 77 })).toEqual({ error: null, total: 0, rids: [], suggestion: null })
    expect(govCounts(run, '')).toEqual([])
    expect(govCounts(run, 'زززز')).toEqual([])
  })

  it('pages with limit and offset', () => {
    const all = findPeople(run, 'محمد', { limit: 1e9 })
    expect(all.total).toBeGreaterThan(100)
    expect(findPeople(run, 'محمد', { limit: 50, offset: 50 }).rids).toEqual(all.rids.slice(50, 100))
    expect(findPeople(run, 'محمد').rids).toHaveLength(50)
    const inGaza = findPeople(run, 'محمد', { gov: 1, limit: 1e9 })
    expect(findPeople(run, 'محمد', { gov: 1, limit: 10, offset: 10 }).rids).toEqual(inGaza.rids.slice(10, 20))
  })
})

describe('employee link', () => {
  const { run } = open({
    govs: [], areas: [],
    people: [
      person({ id: '400000001', first: 'أحمد', family: 'نصار' }),
      person({ id: '400000002', first: 'سالم', family: 'نصار' }),
    ],
    employees: [
      employee({ eid: 'E-1', id: '400000001', first: 'احمد', job: 'محاسب', workplace: 'وزارة المالية' }),
      employee({ eid: 'E-2', id: '400000002', first: 'خليل' }),
      employee({ eid: 'E-3', id: '499999999', first: 'علي' }),
      employee({ eid: 'E-4', id: '  ', first: 'علي' }),
    ],
  })
  it('links only when ID and normalized first name both match', () => {
    expect(run('SELECT eid, person, link FROM employees ORDER BY rid')).toEqual([
      { eid: 'E-1', person: 1, link: 'linked' },
      { eid: 'E-2', person: null, link: 'name-mismatch' },
      { eid: 'E-3', person: null, link: 'not-found' },
      { eid: 'E-4', person: null, link: 'no-id' },
    ])
  })
  it('counts linked employees in the stats', () => {
    expect(getStats(run)).toMatchObject({ people: 2, employees: 4, linkedEmployees: 1, govs: 0, areas: 0 })
    expect(geo(run).govs.reduce((n, g) => n + g.emps, 0)).toBe(1) // the geo explorer counts linked employees only
    expect(getStats(run).sizeBytes).toBeGreaterThan(0)
  })
  it('shows employment on the linked citizen only', () => {
    const [a, b] = getPeople(run, [1, 2])
    expect([a.eid, a.job, a.workplace]).toEqual(['E-1', 'محاسب', 'وزارة المالية'])
    expect([b.eid, b.job]).toEqual([null, null])
  })
})

describe('getPeople', () => {
  const { run } = open({
    govs: [[1, 'خان يونس']], areas: [[7, 'بني سهيلا']],
    people: [
      person({ id: '400000001', first: '  سجى ', family: 'ابو  طير', dob: '1996-04-12', gov: 1, area: 7, hoodNo: 4, houseNo: 112 }),
      person({ id: '400000002', first: 'محمد' }),
    ],
    employees: [],
  })
  it('returns rows in the requested order with lookup names and cleaned text', () => {
    const rows = getPeople(run, [2, 1])
    expect(rows.map(r => r.rid)).toEqual([2, 1])
    expect(rows[1]).toMatchObject({ id: '400000001', first: 'سجى', family: 'ابو طير', dob: '1996-04-12', gov: 'خان يونس', area: 'بني سهيلا', hood_no: 4, house_no: 112 })
    expect(rows[0]).toMatchObject({ gov: null, area: null, mother: null })
  })
})

describe('household', () => {
  const { run } = open({
    govs: [], areas: [],
    people: [
      person({ id: '400000001', area: 7, hoodNo: 4, houseNo: 112 }),
      person({ id: '400000002', area: 7, hoodNo: 4, houseNo: 112 }),
      person({ id: '400000003', area: 7, hoodNo: 4, houseNo: 113 }),
      person({ id: '400000004', area: 8, hoodNo: 4, houseNo: 112 }),
      person({ id: '400000005', area: 7, hoodNo: 4, houseNo: 0 }),
      person({ id: '400000006', area: 7, hoodNo: 4, houseNo: 0 }),
      person({ id: '400000007', area: null, hoodNo: null, houseNo: null }),
      person({ id: '400000008', area: 9, hoodNo: 1, houseNo: 5 }),
    ],
    employees: [],
  })
  it('lists the other residents of the same area, hood and house number', () =>
    expect(getHousehold(run, 1)).toEqual({ complete: true, rids: [2] }))
  it('is complete with no residents when living alone', () =>
    expect(getHousehold(run, 8)).toEqual({ complete: true, rids: [] }))
  it('is incomplete when the house number is 0 or missing', () => {
    expect(getHousehold(run, 5)).toEqual({ complete: false })
    expect(getHousehold(run, 7)).toEqual({ complete: false })
  })
  it('pages the household with full records', () => {
    expect(householdPage(run, 1)).toMatchObject({ complete: true, total: 1, people: [{ rid: 2, id: '400000002' }] })
    expect(householdPage(run, 1, 1)).toEqual({ complete: true, total: 1, people: [] })
    expect(householdPage(run, 5)).toEqual({ complete: false })
  })
  it('uses the partial household index', () => {
    const plan = run('EXPLAIN QUERY PLAN SELECT rid FROM people WHERE area = ? AND hood_no = ? AND house_no = ? AND house_no > 0 AND rid <> ?', [7, 4, 112, 1])
    expect(plan.map(r => r.detail).join(' ')).toContain('people_house')
  })
})

describe('employees directory', () => {
  const { run } = open({
    govs: [[1, 'غزة']], areas: [],
    people: [
      person({ id: '400000001', first: 'أحمد', family: 'نصار', gov: 1 }),
      person({ id: '400000002', first: 'سالم', family: 'نصار' }),
    ],
    employees: [
      employee({ eid: '1203', id: '400000001', first: 'احمد', family: 'نصار', job: 'محاسب', dob: '1980-01-01' }),
      employee({ eid: '77', id: '400000002', first: 'خليل', family: 'نصار' }),
      employee({ eid: '12030', id: '499999999', first: 'علي', family: 'حسن' }),
      employee({ eid: null, id: null, first: 'علي', family: 'نصار' }),
    ],
  })
  const ix = loadEmployees(run)
  const find = (q: string, o: Partial<{ smart: boolean; unlinked: boolean; offset: number; limit: number }> = {}) =>
    findEmployees(ix, q, { smart: true, unlinked: false, offset: 0, ...o })
  const eids = (q: string, o = {}) => find(q, o).rows.map(r => r.eid)

  it('sorts by normalized name', () => {
    expect(ix.rows.map(r => r.eid)).toEqual(['1203', '77', '12030', null])
  })
  it('an empty query lists everyone and counts the unlinked', () => {
    expect(find('')).toMatchObject({ total: 4, unlinked: 3 })
  })
  it('matches name parts with smart or strict matching', () => {
    expect(eids('نصار')).toEqual(['1203', '77', null])
    expect(eids('أحمد نصار')).toEqual(['1203'])
    expect(eids('أحمد', { smart: false })).toEqual([])
    expect(eids('زززز')).toEqual([])
  })
  it('digits match the employee number exactly, and a national ID by its start from 5 digits', () => {
    expect(eids('1203')).toEqual(['1203'])
    expect(eids('E-1203')).toEqual(['1203'])
    expect(eids('12030')).toEqual(['12030'])
    expect(eids('4000000')).toEqual(['1203', '77'])
    expect(eids('١٢٠٣')).toEqual(['1203'])
  })
  it('the «غير مرتبط» filter keeps only unlinked employees, and its count ignores the filter', () => {
    expect(find('نصار', { unlinked: true })).toMatchObject({ total: 2, unlinked: 2 })
    expect(eids('نصار', { unlinked: true })).toEqual(['77', null])
  })
  it('pages the results', () => {
    expect(eids('', { offset: 1, limit: 2 })).toEqual(['77', '12030'])
  })
  it('returns the linked citizen, or the citizen with the same ID when the name differs', () => {
    const linked = getEmployee(run, 1)!
    expect([linked.employee.link, linked.employee.dob, linked.person?.first, linked.person?.gov]).toEqual(['linked', '1980-01-01', 'أحمد', 'غزة'])
    const mismatch = getEmployee(run, 2)!
    expect([mismatch.employee.link, mismatch.person?.first]).toEqual(['name-mismatch', 'سالم'])
    expect(getEmployee(run, 3)!.person).toBeNull()
    expect(getEmployee(run, 4)!.person).toBeNull()
    expect(getEmployee(run, 99)).toBeNull()
  })
})

describe('bulk ID lookup', () => {
  const people = Array.from({ length: 1200 }, (_, i) => person({ id: String(400000000 + i), first: 'اسم' }))
  const { run } = open({ govs: [], areas: [], people, employees: [] })
  it('finds every listed ID across chunks and ignores unknown ones', () => {
    const ids = [...Array.from({ length: 1100 }, (_, i) => String(400000000 + i)), '499999999']
    const rows = lookupIds(run, ids)
    expect(rows).toHaveLength(1100)
    expect(new Set(rows.map(r => r.id)).size).toBe(1100)
    expect(lookupIds(run, [])).toEqual([])
  })
})

describe('family links', () => {
  const house = { gov: 1, area: 1, hoodNo: 2, houseNo: 5 }
  const elsewhere = { gov: 1, area: 1, hoodNo: 2, houseNo: 9 }
  const people = [
    /* 1 X   */ person({ id: '410000001', first: 'سجى', father: 'خليل', grand: 'سالم', family: 'نصار', mother: 'هدى', dob: '1996-04-12', ...house }),
    /* 2 F   */ person({ id: '410000002', first: 'خليل', father: 'سالم', grand: 'يوسف', family: 'نصار', mother: 'ليلى', dob: '1968-07-30', ...house }),
    /* 3 M   */ person({ id: '410000003', first: 'هدى', father: 'علي', grand: 'حسن', family: 'الشاعر', dob: '1972-03-15', ...house }),
    /* 4 B   */ person({ id: '410000004', first: 'يوسف', father: 'خليل', grand: 'سالم', family: 'نصار', mother: 'هدى', dob: '2003-05-21', ...house }),
    /* 5 S   */ person({ id: '410000005', first: 'ليلى', father: 'خليل', grand: 'سالم', family: 'نصار', mother: 'هدى', dob: '2011-02-08', ...house }),
    /* 6 G   */ person({ id: '410000006', first: 'سالم', father: 'يوسف', grand: 'علي', family: 'نصار', dob: '1941-01-01', ...house }),
    /* 7 --  */ person({ id: '410000007', first: 'علي', father: 'حسن', grand: 'محمود', family: 'نصار', dob: '1990-01-01', ...house }),
    /* 8 S'  */ person({ id: '410000008', first: 'رنا', father: 'خليل', grand: 'سالم', family: 'نصار', mother: 'هدى', dob: '1999-01-01', ...elsewhere }),
    /* 9 Y   */ person({ id: '410000009', first: 'عمر', father: 'خليل', grand: 'سالم', family: 'نصار', mother: 'سعاد', dob: '2000-01-01', gov: 1, houseNo: 0 }),
    // Six men named «محمود حسن الحلبي»: too many candidates for a father elsewhere.
    ...Array.from({ length: 6 }, (_, i) => person({ id: String(420000000 + i), first: 'محمود', father: 'حسن', grand: 'علي', family: 'الحلبي', dob: '1950-01-01', gov: 1, houseNo: i + 20, area: 1, hoodNo: 3 })),
    /* Z */ person({ id: '430000000', first: 'نور', father: 'محمود', grand: 'حسن', family: 'الحلبي', mother: 'هدى', dob: '1985-01-01', gov: 1 }),
  ]
  const { run } = open({ govs: [[1, 'غزة']], areas: [[1, 'الرمال']], people, employees: [] })
  const ridOf = (id: string) => Number(run('SELECT rid FROM people WHERE id = ?', [id])[0].rid)
  const links = (id: string) => getFamily(run, ridOf(id))!.links.map(l => `${l.rel}:${l.person.first}:${l.sure ? 'sure' : 'maybe'}${l.sameHouse ? '' : ':away'}:${l.gender ?? '-'}`).sort()

  it('the selected person: parents, siblings and grandfather, sure only in the same house', () => {
    expect(links('410000001')).toEqual([
      'father:خليل:sure:m',
      'grandfather:سالم:maybe:m',
      'mother:هدى:sure:f',
      'sibling:رنا:maybe:away:-',
      'sibling:ليلى:sure:f',
      'sibling:يوسف:sure:m',
    ])
    const f = getFamily(run, ridOf('410000001'))!
    expect(f.household!.map(r => r.first)).toEqual(['سجى', 'سالم', 'خليل', 'هدى', 'علي', 'يوسف', 'ليلى'])
  })

  it('no house number: no household, a father elsewhere is only «محتمل»', () => {
    const f = getFamily(run, ridOf('410000009'))!
    expect(f.household).toBeNull()
    // The single father candidate elsewhere also leads to his father: the grandfather, «محتمل» too.
    expect(links('410000009')).toEqual(['father:خليل:maybe:away:m', 'grandfather:سالم:maybe:away:m'])
  })

  it('more than five candidates elsewhere: no father is shown', () => {
    expect(links('430000000').filter(l => l.startsWith('father'))).toEqual([])
  })

  it('children: the father sees them sure in the house and «محتمل» elsewhere; the mother needs the father in the house', () => {
    expect(links('410000002')).toEqual([
      'child:رنا:maybe:away:-', 'child:سجى:sure:-', 'child:عمر:maybe:away:-', 'child:ليلى:sure:f', 'child:يوسف:sure:m',
      'father:سالم:sure:m',
    ])
    expect(links('410000003')).toEqual(['child:سجى:sure:-', 'child:ليلى:sure:f', 'child:يوسف:sure:m'])
  })
})

describe('suspected duplicates', () => {
  it('idsClose: one digit, or one swap of neighbouring digits', () => {
    expect(idsClose('402667015', '402667051')).toBe(true) // swap
    expect(idsClose('402667015', '402667019')).toBe(true) // one digit
    expect(idsClose('402667015', '402677016')).toBe(false) // two digits apart, not a swap
    expect(idsClose('402667015', '402667150')).toBe(false) // three digits
    expect(idsClose('402667015', '402667015')).toBe(false)
    expect(idsClose('402667015', '40266701')).toBe(false)
  })

  const base = { first: 'سجى', father: 'ناجي', grand: 'محمد', gov: 1 }
  const people = [
    // high: same name (after normalize) + mother + birth date, IDs far apart.
    person({ id: '401237958', ...base, family: 'ابو طير', mother: 'آمنة', dob: '1996-04-12' }),
    person({ id: '407551203', ...base, family: 'ابوطير', mother: 'امنه', dob: '1996-04-12' }),
    // Same name and birth date, but another mother: not a pair with the two above.
    person({ id: '409000001', ...base, family: 'ابو طير', mother: 'زينب', dob: '1996-04-12' }),
    // high: same name + birth date, mother missing on one side, IDs one swap apart.
    person({ id: '402667015', first: 'محمد', father: 'سالم', grand: 'أحمد', family: 'الأغا', mother: 'نعمة', dob: '1980-01-01', gov: 1 }),
    person({ id: '402667051', first: 'محمد', father: 'سالم', grand: 'احمد', family: 'الاغا', mother: null, dob: '1980-01-01', gov: 1 }),
    // medium: same name + birth date, mother missing on both, IDs far apart.
    person({ id: '403000001', first: 'علي', father: 'حسن', grand: 'محمود', family: 'نصار', dob: '1975-05-05', gov: 1 }),
    person({ id: '408123456', first: 'علي', father: 'حسن', grand: 'محمود', family: 'نصار', dob: '1975-05-05', gov: 1 }),
    // medium: same name + mother, birth dates one day apart.
    person({ id: '404220671', first: 'عائشة', father: 'محمود', grand: 'خليل', family: 'أبو سمرة', mother: 'حليمة', dob: '1990-03-02', gov: 1 }),
    person({ id: '404229016', first: 'عائشه', father: 'محمود', grand: 'خليل', family: 'ابوسمره', mother: 'حليمه', dob: '1990-03-03', gov: 1 }),
    // Same name + mother, birth dates years apart (a child named after a sibling): not a pair.
    person({ id: '405000001', first: 'يوسف', father: 'ناجي', grand: 'محمد', family: 'ابو طير', mother: 'آمنة', dob: '1990-01-01', gov: 1 }),
    person({ id: '405000002', first: 'يوسف', father: 'ناجي', grand: 'محمد', family: 'ابو طير', mother: 'آمنة', dob: '2003-05-21', gov: 1 }),
    // No grandfather: not compared.
    person({ id: '406000001', first: 'هدى', father: 'علي', grand: null, family: 'حمدان', dob: '1999-09-09', gov: 1 }),
    person({ id: '406000002', first: 'هدى', father: 'علي', grand: null, family: 'حمدان', dob: '1999-09-09', gov: 1 }),
  ]
  const { run } = open({ govs: [[1, 'غزة']], areas: [], people, employees: [] })

  it('the index holds exactly the decided pairs, highest level first', () => {
    const rows = dupPairs(run).map(r => `${r.level}:${[r.id_a, r.id_b].sort().join('/')}:close=${r.ids_close}:mother=${r.mother}:days=${r.dob_days}`)
    expect(rows).toEqual([
      '1:401237958/407551203:close=0:mother=1:days=0',
      '1:402667015/402667051:close=1:mother=0:days=0',
      // Within a level, by rid (the index orders people by governorate, then name).
      '2:404220671/404229016:close=0:mother=1:days=1',
      '2:403000001/408123456:close=0:mother=0:days=0',
    ])
  })
})

it('checkIndex: a sound index passes, a damaged one does not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sjel-'))
  const file = join(dir, 'x.sqlite')
  const check = () => {
    const db = new DatabaseSync(file, { readOnly: true })
    try { return checkIndex(((sql, p = []) => db.prepare(sql).all(...p)) as RunSql) } finally { db.close() }
  }
  try {
    const db = new DatabaseSync(file)
    db.exec("CREATE TABLE t(a TEXT); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000) INSERT INTO t SELECT 'row ' || i FROM n")
    db.close()
    expect(check()).toBe(true)
    const bytes = readFileSync(file)
    bytes.fill(0xff, 3 * 4096, 5 * 4096)
    writeFileSync(file, bytes)
    expect(check()).toBe(false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
