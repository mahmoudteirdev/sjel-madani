// سجل مدني · واجهة الخيط الرئيسي لعامل قاعدة البيانات (طلب ← وعد).
import type { EmployeeDetail, EmployeesResponse, FindResponse, GovCount, HouseholdPage, DupRow, Family, GeoResponse, Place, IndexStats, PersonRow, Request, Response, Status } from './protocol.ts'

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

// القراءات المتطابقة الجارية تتشارك الطلب نفسه: العامل ينفّذ الطلبات واحدًا تلو الآخر ولا يمكن إلغاؤها،
// فتكرارها (مثل تشغيل React للتأثيرات مرتين في وضع التطوير) يؤخّر كل ما بعدها.
const inflight = new Map<string, Promise<unknown>>()
function read<T>(body: Body): Promise<T> {
  const k = JSON.stringify(body)
  let p = inflight.get(k)
  if (!p) {
    p = call<T>(body).finally(() => inflight.delete(k))
    inflight.set(k, p)
  }
  return p as Promise<T>
}

export const db = {
  status: () => call<Status>({ type: 'status' }),
  import: (source: File | string, onProgress?: Pending['onProgress']) => call<Status>({ type: 'import', source }, onProgress),
  /** limit: a page by default; an export asks for all its rows at once.
   *  gov: null = غير مسجّلة، undefined = كل المحافظات. */
  find: (query: string, { smart = true, offset = 0, limit, gov, place }: { smart?: boolean; offset?: number; limit?: number; gov?: number | null; place?: Place } = {}) =>
    read<FindResponse>({ type: 'find', query, smart, offset, limit, gov, place }),
  /** null: النتائج أكثر من أن تُوزَّع على المحافظات (GOV_COUNTS_MAX). */
  govCounts: (query: string, smart: boolean) => read<GovCount[] | null>({ type: 'govCounts', query, smart }),
  household: (rid: number, offset = 0) => read<HouseholdPage>({ type: 'household', rid, offset }),
  stats: () => call<IndexStats>({ type: 'stats' }),
  /** Reads the whole index: whether SQLite finds no damage in it. */
  check: () => read<boolean>({ type: 'check' }),
  findEmployees: (query: string, { smart = true, unlinked = false, offset = 0, limit }: { smart?: boolean; unlinked?: boolean; offset?: number; limit?: number } = {}) =>
    read<EmployeesResponse>({ type: 'findEmployees', query, smart, unlinked, offset, limit }),
  employee: (rid: number) => read<EmployeeDetail | null>({ type: 'employee', rid }),
  /** Family links and the household of one person (Phase 2, task 8). */
  family: (rid: number) => read<Family | null>({ type: 'family', rid }),
  /** Full rows of these people, in the same order (missing ones left out). */
  people: (rids: number[]) => read<PersonRow[]>({ type: 'people', rids }),
  /** Every suspected duplicate pair (Phase 2, task 11). */
  dupPairs: () => read<DupRow[]>({ type: 'dupPairs' }),
  /** Geo explorer counts (Phase 2, task 12): governorates, then the areas of gov, then the hoods of area. */
  geo: (gov?: number | null, area?: number) => read<GeoResponse>({ type: 'geo', gov, area }),
  /** Bulk search: the people for a list of valid, unique IDs. */
  lookupIds: (ids: string[]) => read<{ people: PersonRow[]; ms: number }>({ type: 'lookupIds', ids }),
}
