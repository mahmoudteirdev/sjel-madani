// قياس سرعة البحث على فهرس مبني. تشغيل: node scripts/bench-index.ts <index.sqlite>
// يطبع الأزمنة وبصمة النتائج فقط، دون أسماء أو هويات.
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import type { RunSql, SqlValue } from '../src/db/query.ts'
import { runBench } from './bench.ts'

const file = process.argv[2]
if (!file) {
  console.error('usage: node scripts/bench-index.ts <index.sqlite>')
  process.exit(1)
}
const db = new DatabaseSync(file, { readOnly: true })
const cache = new Map<string, StatementSync>()
const run: RunSql = (sql, params = []) => {
  let st = cache.get(sql)
  if (!st) { st = db.prepare(sql); cache.set(sql, st) }
  return st.all(...params) as Record<string, SqlValue>[]
}
console.log(JSON.stringify(runBench(run, () => performance.now()), null, 2))
