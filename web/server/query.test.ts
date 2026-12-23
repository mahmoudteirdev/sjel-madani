// The server's queries give the same results as the browser's index, request by request. Runs on an in-process
// Postgres; SJEL_TEST_DB_URL runs it on a real one instead (an empty database: the «registry» schema is replaced).
import { DatabaseSync } from 'node:sqlite'
import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildIndex, type SourcePerson } from '../scripts/build.ts'
import { loadPostgres } from '../scripts/load-postgres.ts'
import { employee, people as names, person, queries, rng } from '../scripts/test-people.ts'
import * as web from '../src/db/query.ts'
import * as server from './query.ts'

// ── The names of the index tests, plus homes, mothers, birth dates, children, twins in the records and employees ──
const rand = rng(20261222)
const int = (n: number) => Math.floor(rand() * n)
const pick = <T,>(a: readonly T[]): T => a[int(a.length)]
const date = (from: number, years: number) => `${from + int(years)}-0${1 + int(9)}-1${int(10)}`
const MOTHERS = ['آمنة', 'امنه', 'فاطمة', 'هدى', 'عائشة', null]
let next = 910000000
const people: SourcePerson[] = names.map(p => ({ ...p, mother: pick(MOTHERS), dob: rand() < 0.1 ? null : date(1940, 60), houseNo: p.area === null ? null : int(40), nahia: int(3) }))
for (const p of people.slice(0, 1200)) {
  const child = (o: Partial<SourcePerson>): SourcePerson => ({ ...p, id: String(next++), first: pick(names).first, father: p.first, grand: p.father, mother: pick(MOTHERS), dob: date(1965, 50), ...o })
  const r = rand()
  if (r < 0.05) people.push({ ...p, id: String(next++) }) // a second possible father at home
  if (r < 0.4) people.push(child({}), child({}))
  else if (r < 0.6) people.push(child({}), child({ houseNo: 90 + int(9), gov: 2 }))
  else if (r < 0.7) people.push({ ...p, id: String(next++), mother: rand() < 0.5 ? null : p.mother })
}
const employees = people.filter((_, i) => i % 9 === 0).map((p, i) => employee({
  ...p, eid: i % 20 ? String(100 + i) : null, id: i % 11 ? p.id : i % 2 ? null : '999999999',
  first: i % 7 ? p.first : 'زياد', job: pick(['محاسب', 'معلم', null]), workplace: pick(['وزارة المالية', null]), grade: 'B', start: '2010-01-01',
}))
const source = { govs: [[1, 'غزة'], [2, 'رفح'], [3, 'خان يونس']] as [number, string][], areas: [[10, 'بني سهيلا'], [11, 'الرمال']] as [number, string][], people, employees }

const db = new DatabaseSync(':memory:')
const statements = new Map<string, ReturnType<DatabaseSync['prepare']>>()
const lite: web.RunSql = (sql, params = []) => {
  let st = statements.get(sql)
  if (!st) { st = db.prepare(sql); statements.set(sql, st) }
  return st.all(...params) as Record<string, web.SqlValue>[]
}
const sent: string[] = []
let run: server.Run
let close: () => Promise<unknown>

beforeAll(async () => {
  buildIndex(db, source)
  const url = process.env.SJEL_TEST_DB_URL
  let exec: (sql: string) => Promise<unknown>
  let query: server.Run
  if (url) {
    const client = new pg.Client({ connectionString: url })
    await client.connect()
    await client.query('drop schema if exists registry cascade')
    query = async (sql, params) => (await client.query(sql, params)).rows
    exec = sql => client.query(sql)
    close = () => client.end()
  } else {
    const lite = new PGlite()
    query = async (sql, params) => (await lite.query<server.Row>(sql, params)).rows
    exec = sql => lite.exec(sql)
    close = () => lite.close()
  }
  await loadPostgres(db, query, exec)
  run = (sql, params) => { sent.push(sql); return query(sql, params) }
}, 60_000)
afterAll(() => close())

const all = [...queries]
const rids = Array.from({ length: people.length }, (_, i) => i + 1)

describe('the server answers as the browser index does', () => {
  it('search: smart and exact, by governorate, area and hood, and any page', async () => {
    let suggested = 0, narrowed = 0
    sent.length = 0
    for (const [i, q] of all.entries()) {
      const smart = i % 3 > 0
      const options: web.FindOptions[] = [
        { smart, limit: 1e6 }, { smart: !smart }, { smart, offset: 50 }, { smart, limit: 7, offset: 3, place: { area: 10 } },
        { smart, gov: 3, limit: 1e6 }, { smart, gov: null, offset: 5, limit: 5 }, { smart, gov: 77 },
        { smart, gov: 3, limit: 1e6, place: { area: 10 } }, { smart, gov: null, limit: 4, offset: 2, place: { area: 11, hood: 2 } },
      ]
      for (const o of options) {
        const want = web.findPeople(lite, q, o)
        expect({ q, o, ...await server.findPeople(run, q, o) }).toEqual({ q, o, ...want })
        if (want.suggestion) suggested++
        if (o.place && o.gov !== undefined && want.total) narrowed++
      }
    }
    expect(suggested).toBeGreaterThan(50)
    expect(narrowed).toBeGreaterThan(100)
    // Both ways of reading a page: in order, for common words, and from the list of matches.
    expect(sent.filter(s => s.startsWith('select rid from registry.people where toks')).length).toBeGreaterThan(100)
    expect(sent.filter(s => s.startsWith('with m as materialized')).length).toBeGreaterThan(100)
  }, 120_000)

  it('results per governorate, with and without the limit', async () => {
    for (const q of all) for (const [smart, max] of [[true, undefined], [false, undefined], [true, 40]] as const) {
      expect([q, await server.govCounts(run, q, smart, max)]).toEqual([q, web.govCounts(lite, q, smart, max)])
    }
  }, 60_000)

  it('people, homes and families', async () => {
    const some = rids.filter(r => r % 5 === 0)
    expect(await server.getPeople(run, [...some].reverse())).toEqual(web.getPeople(lite, [...some].reverse()))
    expect(await server.getPeople(run, [3, 1e6, 1])).toEqual(web.getPeople(lite, [3, 1e6, 1]))
    const kinds = new Set<string>()
    for (const r of some) {
      expect([r, await server.householdPage(run, r)]).toEqual([r, web.householdPage(lite, r)])
      expect([r, await server.householdPage(run, r, 2, 3)]).toEqual([r, web.householdPage(lite, r, 2, 3)])
      const want = web.getFamily(lite, r)
      expect([r, await server.getFamily(run, r)]).toEqual([r, want])
      for (const l of want!.links) kinds.add(`${l.rel} ${l.sure ? 'sure' : 'maybe'} ${l.sameHouse ? 'home' : 'away'}`)
    }
    expect([...kinds].sort()).toEqual([
      'child maybe away', 'child maybe home', 'child sure home', 'father maybe away', 'father maybe home', 'father sure home',
      'grandfather maybe away', 'grandfather maybe home', 'mother maybe home', 'mother sure home',
      'sibling maybe away', 'sibling maybe home', 'sibling sure home',
    ])
    expect(await server.getFamily(run, 1e6)).toBeNull()
  }, 120_000)

  it('bulk IDs, employees, duplicates, the geo explorer and the figures', async () => {
    const byId = (rows: web.PersonRow[]) => new Map(rows.map(r => [r.id, r]))
    const ids = [...people.filter((_, i) => i % 2).map(p => p.id), '999999998']
    expect(byId(await server.lookupIds(run, ids))).toEqual(byId(web.lookupIds(lite, ids)))
    expect(await server.lookupIds(run, [])).toEqual([])

    const ix = web.loadEmployees(lite)
    const rows = await server.employeeRows(run)
    expect([...rows].sort((a, b) => a.rid - b.rid)).toEqual([...ix.rows].sort((a, b) => a.rid - b.rid))
    expect(new Set(rows.map(r => r.link)).size).toBe(4)
    for (let r = 0; r <= employees.length + 1; r++) expect(await server.getEmployee(run, r)).toEqual(web.getEmployee(lite, r))

    const pairs = web.dupPairs(lite)
    expect(new Set(pairs.map(p => p.level)).size).toBe(2)
    expect(await server.dupPairs(run)).toEqual(pairs)

    expect(await server.geo(run)).toEqual(web.geo(lite))
    for (const gov of [1, 2, 3, 9, null, 77]) {
      expect(await server.geo(run, gov)).toEqual(web.geo(lite, gov))
      for (const area of [10, 11, 12, 99]) expect(await server.geo(run, gov, area)).toEqual(web.geo(lite, gov, area))
    }
    const { sizeBytes, ...stats } = await server.getStats(run)
    const { sizeBytes: _, ...want } = web.getStats(lite)
    expect(stats).toEqual(want)
    expect(sizeBytes).toBeGreaterThan(0)
  }, 60_000)
})

it('loads a damaged name, showing a mark for the character Postgres cannot store', async () => {
  const index = new DatabaseSync(':memory:')
  buildIndex(index, { govs: [], areas: [], people: [person({ id: '400000001', first: 'سج\0ى', family: 'نصار' })], employees: [] })
  const pglite = new PGlite()
  const one: server.Run = async (sql, params) => (await pglite.query<server.Row>(sql, params)).rows
  await loadPostgres(index, one, sql => pglite.exec(sql))
  const { rids } = await server.findPeople(one, 'نصار')
  expect((await server.getPeople(one, rids)).map(p => [p.id, p.first])).toEqual([['400000001', 'سج\uFFFDى']])
  await pglite.close()
}, 30_000)
