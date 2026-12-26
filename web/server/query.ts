// The registry's queries on Postgres. Results equal those of src/db/query.ts, the browser's own index
// (server/query.test.ts compares the two).
import {
  FAMILY_MAX, GOV_COUNTS_MAX, HOUSEHOLD_PAGE, PAGE_SIZE,
  type DupRow, type EmployeeDetail, type EmployeeRow, type Family, type FindOptions, type FindResult, type Gender,
  type GeoRow, type GovCount, type HouseholdPage, type IndexStats, type PersonRow, type Relation,
} from '../src/db/query.ts'
import { isIdQuery, normalize, rawTokens, suggestWith, tokens, validate } from '../src/search/search.ts'

export type Row = Record<string, unknown>
export type Run = (sql: string, params?: unknown[]) => Promise<Row[]>

/** The query's words as vocab ids; null when one of them is in no name at all (no results). */
async function wordIds(run: Run, query: string, smart: boolean): Promise<number[] | null> {
  const ts = [...new Set(tokens(query, smart))]
  if (!ts.length) return null
  const rows = await run('select id from registry.vocab where mode = $1 and tok = any($2::text[])', [smart ? 0 : 1, ts])
  return rows.length === ts.length ? rows.map(r => Number(r.id)) : null
}

/** Conditions on people, with their parameters. */
class Where {
  params: unknown[] = []
  parts: string[] = []
  add(sql: (p: string) => string, value: unknown) { this.parts.push(sql(`$${this.params.push(value)}`)); return this }
  get sql() { return this.parts.join(' and ') }
}

/** The people a query matches, anywhere; null when none can. word: the only word of a one-word query. */
async function matching(run: Run, query: string, smart: boolean): Promise<{ where: Where; word?: number } | null> {
  const where = new Where()
  if (isIdQuery(query)) {
    const from = normalize(query.replace(/\s/g, ''), true)
    const to = from.slice(0, -1) + String.fromCharCode(from.charCodeAt(from.length - 1) + 1)
    return { where: where.add(p => `id >= ${p}`, from).add(p => `id < ${p}`, to) }
  }
  const ids = await wordIds(run, query, smart)
  if (!ids) return null
  return { where: where.add(p => `toks @> ${p}::int[]`, ids), word: ids.length === 1 ? ids[0] : undefined }
}

async function suggestion(run: Run, query: string): Promise<string | null> {
  const ts = rawTokens(query).map(w => normalize(w)) // the words suggestWith looks up
  const rows = await run(`select tok, display from registry.suggest_vocab
    where length(tok) = any($1::int[]) order by ord`, [[...new Set(ts.flatMap(t => [t.length - 1, t.length, t.length + 1]))]])
  const vocab = new Map(rows.map(r => [r.tok as string, r.display as string]))
  let cand = ''
  // Whether the candidate has results is asked from the database, after suggestWith has built it.
  const found = suggestWith(query, t => vocab.get(t), () => vocab, c => { cand = c; return true })
  if (found === null) return null
  const m = await matching(run, cand, true)
  return m && (await run(`select 1 from registry.people where ${m.where.sql} limit 1`, m.where.params)).length ? found : null
}

/** A word held by more than one person in this many: reading people in order finds a page of them at once. */
const COMMON = 12

export async function findPeople(run: Run, query: string, { smart = true, limit = PAGE_SIZE, offset = 0, gov, place }: FindOptions = {}): Promise<FindResult> {
  const error = validate(query)
  if (error) return { error, total: 0, rids: [], suggestion: null }
  const none = async (): Promise<FindResult> => ({ error: null, total: 0, rids: [], suggestion: gov === undefined ? await suggestion(run, query) : null })
  const m = await matching(run, query, smart)
  if (!m) return none()
  const { where, word } = m

  let people: number | null = null // in the governorate, or everywhere
  if (gov !== undefined) {
    const [r] = await run('select lo, hi from registry.gov_ranges where gov is not distinct from $1::int', [gov])
    if (!r) return none()
    where.add(p => `rid >= ${p}`, r.lo).add(p => `rid <= ${p}`, r.hi)
    people = Number(r.hi) - Number(r.lo) + 1
    if (place) where.add(p => `area = ${p}`, place.area)
    if (place?.hood !== undefined) where.add(p => `hood_no = ${p}`, place.hood)
  }

  if (word !== undefined && !(gov !== undefined && place)) {
    const [c] = await run(`select coalesce(sum(n), 0)::int as n, (select max(hi) from registry.gov_ranges) as people
      from registry.tok_counts where tok = $1 ${gov === undefined ? '' : 'and gov is not distinct from $2::int'}`, gov === undefined ? [word] : [word, gov])
    const total = Number(c.n)
    if (!total) return none()
    if (total * COMMON > (people ?? Number(c.people))) {
      const rows = await run(`select rid from registry.people where ${where.sql} order by rid limit ${Number(limit)} offset ${Number(offset)}`, where.params)
      return { error: null, total, rids: rows.map(r => Number(r.rid)), suggestion: null }
    }
  }
  const [r] = await run(`with m as materialized (select rid from registry.people where ${where.sql})
    select (select count(*)::int from m) as total, array(select rid from m order by rid limit ${Number(limit)} offset ${Number(offset)}) as rids`, where.params)
  return r.total ? { error: null, total: Number(r.total), rids: r.rids as number[], suggestion: null } : none()
}

/** Results per governorate, largest first and the unregistered last; null above max. */
export async function govCounts(run: Run, query: string, smart = true, max = GOV_COUNTS_MAX): Promise<GovCount[] | null> {
  if (validate(query)) return []
  const m = await matching(run, query, smart)
  if (!m) return []
  const rows = m.word !== undefined
    ? await run('select c.gov, g.name, c.n from registry.tok_counts c left join registry.govs g on g.code = c.gov where c.tok = $1', [m.word])
    : await run(`select c.gov, g.name, c.n from (select gov, count(*)::int as n from registry.people where ${m.where.sql} group by gov) c
        left join registry.govs g on g.code = c.gov`, m.where.params)
  if (rows.reduce((s, r) => s + Number(r.n), 0) > max) return null
  return rows
    .map(r => ({ gov: r.gov as number | null, name: r.name as string | null, n: Number(r.n) }))
    .sort((a, b) => Number(a.gov === null) - Number(b.gov === null) || b.n - a.n || (a.gov ?? 0) - (b.gov ?? 0))
}

export async function getStats(run: Run): Promise<IndexStats> {
  const [r] = await run(`select
    (select value from registry.meta where key = 'people')::int as people,
    (select value from registry.meta where key = 'employees')::int as employees,
    (select count(*)::int from registry.employees where link = 'linked') as "linkedEmployees",
    (select count(*)::int from registry.govs) as govs,
    (select count(*)::int from registry.areas) as areas,
    (select value from registry.meta where key = 'built_at') as "builtAt",
    (select sum(pg_total_relation_size(c.oid))::float8 from pg_class c join pg_namespace s on s.oid = c.relnamespace
      where s.nspname = 'registry' and c.relkind = 'r') as "sizeBytes"`)
  return r as unknown as IndexStats
}

/** Full rows of these people, in the same order (missing ones left out). */
export async function getPeople(run: Run, rids: readonly number[]): Promise<PersonRow[]> {
  if (!rids.length) return []
  return await run(`select p.rid, p.id, p.first, p.father, p.grand, p.family, p.mother, p.dob, g.name as gov, a.name as area,
      p.hood, p.hood_no, p.house_no, p.nahia, e.eid, e.job, e.workplace
    from unnest($1::int[]) with ordinality as x(rid, i)
    join registry.people p on p.rid = x.rid
    left join registry.govs g on g.code = p.gov
    left join registry.areas a on a.code = p.area
    left join registry.employees e on e.rid = p.emp
    order by x.i`, [rids]) as unknown as PersonRow[]
}

/** Bulk search: the people whose ID is in the list. */
export async function lookupIds(run: Run, ids: readonly string[]): Promise<PersonRow[]> {
  const rows = await run('select rid from registry.people where id = any($1::text[]) order by id', [ids])
  return getPeople(run, rows.map(r => Number(r.rid)))
}

/** The others in the same house (area, hood and house number); incomplete without a house number. */
export async function householdPage(run: Run, rid: number, offset = 0, limit = HOUSEHOLD_PAGE): Promise<HouseholdPage> {
  const [p] = await run('select area, hood_no, house_no from registry.people where rid = $1', [rid])
  if (!p || p.area === null || p.hood_no === null || p.house_no === null || Number(p.house_no) <= 0) return { complete: false }
  const rows = await run(`select rid from registry.people
    where area = $1 and hood_no = $2 and house_no = $3 and house_no > 0 and rid <> $4 order by rid`, [p.area, p.hood_no, p.house_no, rid])
  return { complete: true, total: rows.length, people: await getPeople(run, rows.slice(offset, offset + limit).map(r => Number(r.rid))) }
}

/** Every employee, for loadEmployees() and findEmployees() of src/db/query.ts: 13,873 rows, filtered in memory. */
export const employeeRows = (run: Run) =>
  run('select rid, eid, id, first, father, grand, family, job, grade, workplace, start, link from registry.employees') as unknown as Promise<EmployeeRow[]>

export async function getEmployee(run: Run, rid: number): Promise<EmployeeDetail | null> {
  const [e] = await run('select rid, eid, id, first, father, grand, family, job, grade, workplace, start, link, dob, person from registry.employees where rid = $1', [rid])
  if (!e) return null
  const { person, ...employee } = e
  const personRid = person ?? (e.link === 'name-mismatch' ? (await run('select rid from registry.people where id = $1 limit 1', [e.id]))[0]?.rid : null)
  return { employee: employee as unknown as EmployeeDetail['employee'], person: personRid ? (await getPeople(run, [Number(personRid)]))[0] ?? null : null }
}

// ── Family links: the rules and their reasons are in src/db/query.ts (getFamily) ──
const ANYWHERE_MAX = 5000
const YEAR_MS = 365.25 * 24 * 3600 * 1000

interface Raw {
  rid: number; first: string | null; father: string | null; grand: string | null; family: string | null
  mother: string | null; dob: string | null; area: number | null; hood_no: number | null; house_no: number | null; g: Gender
}
const raws = (run: Run, from: string, tail: string, params: unknown[]) =>
  run(`${from} select p.rid, p.first, p.father, p.grand, p.family, p.mother, p.dob, p.area, p.hood_no, p.house_no, ng.g
    from registry.people p left join registry.name_gender ng on ng.name = p.first ${tail}`, params) as unknown as Promise<Raw[]>

const older = (a: Raw, b: Raw, years: number) => !a.dob || !b.dob || (Date.parse(b.dob) - Date.parse(a.dob)) / YEAR_MS >= years

/** People anywhere whose name holds these three parts, filtered exactly by `test`; none when the names are too common. */
async function anywhere(run: Run, parts: (string | null)[], test: (r: Raw) => boolean): Promise<Raw[]> {
  const ids = await wordIds(run, parts.join(' '), false)
  if (!ids) return []
  const rows = await raws(run, `with m as materialized (select rid from registry.people where toks @> $1::int[] limit ${ANYWHERE_MAX + 1})`,
    `where p.rid in (select rid from m) and (select count(*) from m) <= ${ANYWHERE_MAX} order by p.rid`, [ids])
  return rows.filter(test)
}

export async function getFamily(run: Run, rid: number): Promise<Family | null> {
  const [p] = await raws(run, '', 'where p.rid = $1', [rid])
  if (!p) return null
  const house = (p.house_no ?? 0) > 0 && p.area !== null && p.hood_no !== null
  const mates = house
    ? await raws(run, '', `where p.area = $1 and p.hood_no = $2 and p.house_no = $3 and p.house_no > 0 and p.rid <> $4
        order by p.dob collate "C" nulls first, p.rid`, [p.area, p.hood_no, p.house_no, rid])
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
      const away = await anywhere(run, [p.father, p.grand, p.family], isFather)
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
      const away = await anywhere(run, [p.grand, f.grand, p.family], isGrand)
      if (away.length <= FAMILY_MAX) add('grandfather', false, false, away)
    }
  }

  // Mother: in the house only.
  if (p.mother) {
    const here = mates.filter(r => r.first === p.mother && r.g !== 'm' && r.rid !== father?.rid && older(r, p, 15))
    if (here.length === 1) add('mother', father !== null && inHouse.has(father.rid), true, here)
    else add('mother', false, true, here.slice(0, FAMILY_MAX))
  }

  const isSib = (r: Raw) => r.rid !== rid && r.father === p.father && r.grand === p.grand && r.family === p.family
  const isChild = (r: Raw) => r.rid !== rid && r.father === p.first && r.grand === p.father && r.family === p.family && older(p, r, 15)
  // Neither of these two searches outside the house needs the other's answer.
  const [sibsAway, kidsAway] = await Promise.all([
    p.father && p.grand && p.family && p.mother ? anywhere(run, [p.father, p.grand, p.family], r => isSib(r) && r.mother === p.mother && !inHouse.has(r.rid)) : [],
    p.first && p.father && p.family && p.g !== 'f' ? anywhere(run, [p.first, p.father, p.family], r => isChild(r) && !inHouse.has(r.rid)) : [],
  ])

  // Siblings: same father, grandfather, family; the mother's name decides sure / maybe.
  if (p.father && p.grand && p.family) {
    const here = mates.filter(isSib)
    add('sibling', true, true, here.filter(r => p.mother && r.mother === p.mother))
    add('sibling', false, true, here.filter(r => !p.mother || !r.mother))
    add('sibling', false, false, sibsAway)
  }

  // Children, as the father …
  if (p.first && p.father && p.family && p.g !== 'f') {
    add('child', true, true, mates.filter(isChild))
    if (kidsAway.length <= FAMILY_MAX) add('child', false, false, kidsAway)
  }
  // … and as the mother (house only).
  if (p.first && p.g !== 'm' && house) {
    const everyone = [p, ...mates]
    const hasFather = (c: Raw) => everyone.some(r => r.first === c.father && r.father === c.grand && r.family === c.family && older(r, c, 15))
    const kids = mates.filter(r => r.mother === p.first && older(p, r, 15))
    add('child', true, true, kids.filter(hasFather))
    add('child', false, true, kids.filter(r => !hasFather(r)))
  }

  const rows = new Map((await getPeople(run, [...new Set([rid, ...mates.map(r => r.rid), ...found.map(x => x.r.rid)])])).map(r => [r.rid, r]))
  return {
    person: rows.get(rid)!,
    gender: p.g,
    household: house ? [rid, ...mates.map(r => r.rid)].map(x => rows.get(x)!) : null,
    links: found.map(x => ({ rel: x.rel, sure: x.sure, sameHouse: x.sameHouse, gender: x.r.g, person: rows.get(x.r.rid)! })),
  }
}

/** Every suspected duplicate pair, highest level first. */
export async function dupPairs(run: Run): Promise<DupRow[]> {
  return await run(`select d.a, d.b, d.level, d.ids_close, d.mother, d.dob_days, pa.id as id_a, pb.id as id_b
    from registry.dup_pairs d join registry.people pa on pa.rid = d.a join registry.people pb on pb.rid = d.b order by d.level, d.a, d.b`) as unknown as DupRow[]
}

/** The governorates; the areas of gov when one is picked; the hoods of area when one is picked too. */
export async function geo(run: Run, gov?: number | null, area?: number): Promise<{ govs: GeoRow[]; areas: GeoRow[] | null; hoods: GeoRow[] | null }> {
  const rows = (sql: string, params?: unknown[]) => run(sql, params) as unknown as Promise<GeoRow[]>
  const [govs, areas, hoods] = await Promise.all([
    rows(`select c.gov as code, g.name, sum(c.n)::int as n, sum(c.emps)::int as emps from registry.geo_counts c
      left join registry.govs g on g.code = c.gov group by c.gov, g.name order by c.gov is null, n desc, c.gov`),
    gov === undefined ? null : rows(`select c.area as code, a.name, sum(c.n)::int as n, sum(c.emps)::int as emps from registry.geo_counts c
      left join registry.areas a on a.code = c.area where c.gov is not distinct from $1::int group by c.area, a.name order by c.area is null, n desc, c.area`, [gov]),
    gov === undefined || area === undefined ? null : rows(`select hood_no as code, null as name, n, emps from registry.geo_counts
      where gov is not distinct from $1::int and area = $2 order by hood_no is null, hood_no`, [gov, area]),
  ])
  return { govs, areas, hoods }
}
