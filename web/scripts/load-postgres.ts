// Fills Postgres (server/schema.sql) from a SQLite index built by build.ts.
// npm run load-postgres -- ../demo-index.sqlite     (the database: DIRECT_URL in .env.local)
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import type { Run } from '../server/query.ts'
import { tokens } from '../src/search/search.ts'

const sql = (name: string) => readFileSync(new URL(`../server/${name}`, import.meta.url), 'utf8')
const BATCH = 5000
type Cell = string | number | null

/** exec runs a file of several statements; run, one statement with parameters. */
export async function loadPostgres(index: DatabaseSync, run: Run, exec: (sql: string) => Promise<unknown>, log: (msg: string) => void = () => {}) {
  await exec(sql('schema.sql'))

  const insert = async (table: string, cols: Record<string, 'int' | 'text' | 'int[]'>, rows: Iterable<Cell[]>) => {
    const names = Object.keys(cols)
    // An int[] travels as its text form, '{1,2}': unnest cannot take lists of different lengths.
    const query = `insert into registry.${table}(${names}) select ${names.map(c => (cols[c] === 'int[]' ? `${c}::int[]` : c))}
      from unnest(${names.map((c, i) => `$${i + 1}::${cols[c] === 'int[]' ? 'text' : cols[c]}[]`)}) as t(${names})`
    let batch: Cell[][] = names.map(() => [])
    let n = 0
    const flush = async () => { await run(query, batch); batch = names.map(() => []) }
    for (const row of rows) {
      // A few damaged names in the registry hold a NUL character, which Postgres cannot store.
      row.forEach((v, i) => batch[i].push(typeof v === 'string' ? v.replaceAll('\0', '\uFFFD') : v))
      if (++n % BATCH === 0) await flush()
    }
    if (batch[0].length) await flush()
    log(`${table}: ${n}`)
  }
  function* read(query: string): Generator<Cell[]> {
    for (const r of index.prepare(query).iterate()) yield Object.values(r) as Cell[]
  }
  const copy = (table: string, cols: Record<string, 'int' | 'text'>) => insert(table, cols, read(`select ${Object.keys(cols)} from ${table}`))

  await copy('meta', { key: 'text', value: 'text' })
  await copy('govs', { code: 'int', name: 'text' })
  await copy('areas', { code: 'int', name: 'text' })
  await copy('gov_ranges', { gov: 'int', lo: 'int', hi: 'int' })
  await copy('suggest_vocab', { tok: 'text', display: 'text', ord: 'int' })
  await copy('dup_pairs', { a: 'int', b: 'int', level: 'int', ids_close: 'int', mother: 'int', dob_days: 'int' })
  await copy('geo_counts', { gov: 'int', area: 'int', hood_no: 'int', n: 'int', emps: 'int' })
  await copy('name_gender', { name: 'text', g: 'text' })
  await copy('employees', {
    rid: 'int', eid: 'text', id: 'text', first: 'text', father: 'text', grand: 'text', family: 'text', dob: 'text',
    job: 'text', grade: 'text', start: 'text', workplace: 'text', person: 'int', link: 'text',
  })

  const vocab = [new Map<string, number>(), new Map<string, number>()] // [smart, exact]
  for (const [mode, tok, id] of read('select mode, tok, id from vocab')) vocab[mode as number].set(tok as string, Number(id) * 2 + Number(mode))
  await insert('vocab', { mode: 'int', tok: 'text', id: 'int' }, vocab.flatMap((m, mode) => [...m].map(([tok, id]) => [mode, tok, id])))

  const counts = new Map<string, number>()
  const people = {
    rid: 'int', id: 'text', first: 'text', father: 'text', grand: 'text', family: 'text', mother: 'text', dob: 'text',
    gov: 'int', area: 'int', hood_no: 'int', house_no: 'int', hood: 'text', nahia: 'int', emp: 'int',
  } as const
  function* withTokens(): Generator<Cell[]> {
    for (const row of read(`select ${Object.keys(people)} from people order by rid`)) {
      const parts = row.slice(2, 6) as (string | null)[]
      const toks = new Set([0, 1].flatMap(mode => parts.flatMap(x => tokens(x, mode === 0)).map(t => vocab[mode].get(t)!)))
      for (const t of toks) { const k = `${t}|${row[8]}`; counts.set(k, (counts.get(k) ?? 0) + 1) }
      yield [...row, `{${[...toks]}}`]
    }
  }
  await insert('people', { ...people, toks: 'int[]' }, withTokens())
  await insert('tok_counts', { tok: 'int', gov: 'int', n: 'int' }, [...counts].map(([k, n]) => {
    const [tok, gov] = k.split('|')
    return [Number(tok), gov === 'null' ? null : Number(gov), n]
  }))
  log('indexes')
  await exec(sql('indexes.sql'))
  await exec(sql('grants.sql'))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file] = process.argv.slice(2)
  const url = process.env.DIRECT_URL
  if (!file || !url) throw new Error('usage: DIRECT_URL=postgres://… npm run load-postgres -- <index.sqlite>')
  const index = new DatabaseSync(file, { readOnly: true })
  // Real records leave this computer only once the registry's authority has agreed in writing.
  const people = Number(index.prepare("select value from meta where key = 'people'").get()!.value)
  if (people > 10_000 && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    throw new Error(`${people} people: this is the real registry, and it is not sent to another computer.`)
  }
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    await client.query('begin')
    await loadPostgres(index, async (q, params) => (await client.query(q, params)).rows, q => client.query(q), m => console.log(m))
    await client.query('commit')
  } finally {
    await client.end()
  }
}
