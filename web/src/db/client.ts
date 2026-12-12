// سجل مدني · واجهة الخيط الرئيسي لعامل قاعدة البيانات (طلب ← وعد).
import type { FindResponse, IndexStats, Request, Response, Status } from './protocol.ts'

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: (done: number, size: number) => void }
type Body = Request extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
// عند التحديث الساخن في التطوير: أوقف العامل القديم حتى لا يبقى ممسكًا بملفات التخزين.
import.meta.hot?.dispose(() => worker.terminate())
const pending = new Map<number, Pending>()
let nextId = 1

// العامل يرسل { id: 0 } بعد تهيئة SQLite؛ لا نرسل أي طلب قبلها حتى لا يضيع.
const loaded = new Promise<void>((resolve, reject) => {
  pending.set(0, { resolve: () => resolve(), reject })
  worker.onerror = e => {
    const err = new Error(e.message || 'تعذّر تشغيل قاعدة البيانات في المتصفح')
    for (const p of pending.values()) p.reject(err)
    pending.clear()
  }
})

worker.onmessage = (e: MessageEvent<Response>) => {
  const msg = e.data
  const p = pending.get(msg.id)
  if (!p) return
  if ('progress' in msg) return p.onProgress?.(msg.progress.done, msg.progress.size)
  pending.delete(msg.id)
  if ('error' in msg) p.reject(new Error(msg.error))
  else p.resolve(msg.result)
}

async function call<T>(body: Body, onProgress?: Pending['onProgress']): Promise<T> {
  await loaded
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: v => resolve(v as T), reject, onProgress })
    worker.postMessage({ ...body, id } as Request)
  })
}

export const db = {
  status: () => call<Status>({ type: 'status' }),
  import: (source: File | string, onProgress?: Pending['onProgress']) => call<Status>({ type: 'import', source }, onProgress),
  find: (query: string, { smart = true, offset = 0 } = {}) => call<FindResponse>({ type: 'find', query, smart, offset }),
  stats: () => call<IndexStats>({ type: 'stats' }),
}
