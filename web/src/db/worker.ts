// سجل مدني · عامل قاعدة البيانات. SQLite (WASM) على OPFS عبر opfs-sahpool:
// لا يحتاج ترويسات COOP/COEP، وأسرع من opfs العادي. كل الاستعلامات تعمل هنا خارج الخيط الرئيسي.
import sqlite3InitModule, { type OpfsSAHPoolDatabase } from '@sqlite.org/sqlite-wasm'
import { runBench } from './bench.ts'
import { findPeople, getPeople, type RunSql, type SqlValue } from './query.ts'
import type { Request, Response, Status } from './protocol.ts'

const DB_NAME = '/sjel-index.sqlite'

const sqlite3 = await sqlite3InitModule()
const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'sjel', initialCapacity: 4 })
let db: OpfsSAHPoolDatabase | null = null

const run: RunSql = (sql, params = []) => {
  if (!db) throw new Error('db-missing')
  return db.exec({ sql, bind: params, returnValue: 'resultRows', rowMode: 'object' }) as Record<string, SqlValue>[]
}

function open(): Status {
  db?.close()
  db = null
  if (!pool.getFileNames().includes(DB_NAME)) return { ready: false }
  db = new pool.OpfsSAHPoolDb(DB_NAME)
  db.exec('PRAGMA query_only = 1; PRAGMA cache_size = -65536;') // 64 MB ذاكرة مؤقتة للصفحات
  const meta = Object.fromEntries(run('SELECT key, value FROM meta').map(r => [r.key, r.value])) as Record<string, string>
  return { ready: true, builtAt: meta.built_at, people: Number(meta.people) }
}

/** يستورد الفهرس قطعةً قطعة من ملف أو رابط، دون تحميله كله في الذاكرة. */
async function importIndex(source: File | string, post: (r: Response) => void, reqId: number): Promise<Status> {
  db?.close()
  db = null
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
  await pool.importDb(DB_NAME, async () => {
    const r = await reader.read()
    if (r.done) return undefined
    done += r.value.byteLength
    if (done - lastPost > 16 * 1024 * 1024) { lastPost = done; post({ id: reqId, progress: { done, size } }) }
    return r.value
  })
  return open()
}

const handle = async (req: Request, post: (r: Response) => void): Promise<unknown> => {
  switch (req.type) {
    case 'status': return open()
    case 'import': return importIndex(req.source, post, req.id)
    case 'find': {
      const t = performance.now()
      const r = findPeople(run, req.query, { smart: req.smart, offset: req.offset })
      return { ...r, people: getPeople(run, r.rids), ms: performance.now() - t }
    }
    case 'bench': return runBench(run, () => performance.now(), req.n)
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
