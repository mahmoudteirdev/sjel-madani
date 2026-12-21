// سجل مدني · عامل قاعدة البيانات. SQLite (WASM) على OPFS عبر opfs-sahpool:
// لا يحتاج ترويسات COOP/COEP، وأسرع من opfs العادي. كل الاستعلامات تعمل هنا خارج الخيط الرئيسي.
import sqlite3InitModule, { type OpfsSAHPoolDatabase, type SAHPoolUtil } from '@sqlite.org/sqlite-wasm'
import { checkIndex, dupPairs, geo, findEmployees, findPeople, getEmployee, getPeople, getStats, govCounts, householdPage, getFamily, loadEmployees, lookupIds, SCHEMA_VERSION, type EmployeeIndex, type RunSql, type SqlValue } from './query.ts'
import type { Request, Response, Status } from './protocol.ts'

// خانتان للفهرس: التحديث يُستورد في الخانة الفارغة بينما تبقى الحالية مفتوحة للبحث (المواصفات: «البحث
// متاح أثناءه»). importDb لا يعطي الملف اسمه إلا بعد كتابة آخر قطعة، فالاستيراد المقطوع لا يترك ملفًا ناقصًا.
const SLOTS = ['/sjel-index.sqlite', '/sjel-index-b.sqlite']

const sqlite3 = await sqlite3InitModule()
// التخزين لا يفتحه إلا تبويب واحد. preserveOnInitFailure ضروري: بدونه تحاول المكتبة عند فشل البدء
// (مثلًا لأن التطبيق مفتوح في تبويب آخر) حذف كل تخزينها، أي الفهرس المستورد.
let pool: SAHPoolUtil | null = null
let problem: 'locked' | 'unsupported' | null = null
try {
  pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'sjel', initialCapacity: 4, preserveOnInitFailure: true })
} catch (e) {
  problem = (e as DOMException)?.name === 'NoModificationAllowedError' ? 'locked' : 'unsupported'
}
let db: OpfsSAHPoolDatabase | null = null
// The employees directory, loaded from the open index on first use (dropped whenever the index changes).
let employees: EmployeeIndex | null = null

const run: RunSql = (sql, params = []) => {
  if (!db) throw new Error('db-missing')
  return db.exec({ sql, bind: params, returnValue: 'resultRows', rowMode: 'object' }) as Record<string, SqlValue>[]
}

let current: string | null = null

/** جدول meta لملف في التخزين، أو null إن لم يكن فهرس سجل مدني. */
function readMeta(p: SAHPoolUtil, name: string): Record<string, string> | null {
  try {
    const d = new p.OpfsSAHPoolDb(name)
    try {
      const rows = d.exec({ sql: 'SELECT key, value FROM meta', returnValue: 'resultRows', rowMode: 'array' }) as SqlValue[][]
      return Object.fromEntries(rows.map(([k, v]) => [String(k), String(v)]))
    } finally {
      d.close()
    }
  } catch {
    return null
  }
}

function open(): Status {
  db?.close()
  db = null
  employees = null
  current = null
  if (!pool) return { ready: false, problem: problem ?? 'unsupported' }
  const names = pool.getFileNames()
  let present = SLOTS.filter(n => names.includes(n))
  // توقف تحديث بين الاستيراد وحذف الملف القديم: يبقى الأحدث بناءً.
  if (present.length > 1) {
    const built = present.map(n => readMeta(pool!, n)?.built_at ?? '')
    const keep = built[0] >= built[1] ? present[0] : present[1]
    for (const n of present) if (n !== keep) pool.unlink(n)
    present = [keep]
  }
  if (!present.length) return { ready: false }
  current = present[0]
  db = new pool.OpfsSAHPoolDb(current)
  db.exec('PRAGMA query_only = 1; PRAGMA cache_size = -65536;') // 64 MB ذاكرة مؤقتة للصفحات
  const meta = Object.fromEntries(run('SELECT key, value FROM meta').map(r => [r.key, r.value])) as Record<string, string>
  if (Number(meta.schema_version) !== SCHEMA_VERSION) {
    db.close()
    db = null
    return { ready: false, problem: 'outdated' }
  }
  return { ready: true, builtAt: meta.built_at, people: Number(meta.people) }
}

/** يستورد الفهرس قطعةً قطعة من ملف أو رابط، دون تحميله كله في الذاكرة، ثم يبدّل إليه. */
async function importIndex(source: File | string, post: (r: Response) => void, reqId: number): Promise<Status> {
  if (!pool) throw new Error(problem === 'locked' ? 'locked' : 'unsupported')
  const p = pool
  const target = SLOTS.find(n => n !== current)!
  if (p.getFileNames().includes(target)) p.unlink(target)
  let stream: ReadableStream<Uint8Array>
  let size: number
  if (typeof source === 'string') {
    const res = await fetch(source)
    if (!res.ok || !res.body) throw new Error(`fetch ${res.status}`)
    stream = res.body
    size = Number(res.headers.get('content-length') ?? 0)
  } else {
    stream = source.stream()
    size = source.size
  }
  const reader = stream.getReader()
  let done = 0
  let lastPost = 0
  await p.importDb(target, async () => {
    const r = await reader.read()
    if (r.done) return undefined
    done += r.value.byteLength
    if (done - lastPost > 16 * 1024 * 1024) { lastPost = done; post({ id: reqId, progress: { done, size } }) }
    return r.value
  })
  // لا نبدّل إلى ملف لا يصلح: يبقى الفهرس الحالي كما هو.
  const meta = readMeta(p, target)
  if (Number(meta?.schema_version) !== SCHEMA_VERSION) {
    p.unlink(target)
    throw new Error(meta ? 'الملف مبني بصيغة فهرس أقدم من هذا الإصدار.' : 'الملف ليس فهرس سجل مدني.')
  }
  db?.close()
  db = null
  if (current && current !== target) p.unlink(current)
  return open()
}

const handle = async (req: Request, post: (r: Response) => void): Promise<unknown> => {
  switch (req.type) {
    case 'status': return open()
    case 'import': return importIndex(req.source, post, req.id)
    case 'find': {
      const t = performance.now()
      const r = findPeople(run, req.query, { smart: req.smart, offset: req.offset, limit: req.limit, gov: req.gov, place: req.place })
      return { ...r, people: getPeople(run, r.rids), ms: performance.now() - t }
    }
    case 'govCounts': return govCounts(run, req.query, req.smart)
    case 'household': return householdPage(run, req.rid, req.offset)
    case 'stats': return getStats(run)
    case 'check': return checkIndex(run)
    case 'findEmployees': {
      const t = performance.now()
      employees ??= loadEmployees(run)
      return { ...findEmployees(employees, req.query, { smart: req.smart, unlinked: req.unlinked, offset: req.offset, limit: req.limit }), ms: performance.now() - t }
    }
    case 'employee': return getEmployee(run, req.rid)
    case 'family': return getFamily(run, req.rid)
    case 'people': return getPeople(run, req.rids)
    case 'dupPairs': return dupPairs(run)
    case 'geo': return geo(run, req.gov, req.area)
    case 'lookupIds': {
      const t = performance.now()
      return { people: lookupIds(run, req.ids), ms: performance.now() - t }
    }
  }
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const post = (r: Response) => self.postMessage(r)
  try {
    post({ id: e.data.id, result: await handle(e.data, post) })
  } catch (err) {
    post({ id: e.data.id, error: err instanceof Error ? err.message : String(err) })
  }
}
self.postMessage({ id: 0, result: 'loaded' } satisfies Response)
