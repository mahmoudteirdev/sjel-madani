// The server, as the screens use it: one request per function, POST /api/<name> (server/api.ts). It checks who asks,
// writes the access log and applies the limits; here is only what to do when it refuses or cannot be reached.
import { useSyncExternalStore } from 'react'
import type { LoginResult, PublicUser, Role } from '../auth/accounts.ts'
import type { Entry, FileInfo, LogFilter, LogPage } from '../auth/entry.ts'
import { signedIn } from '../auth/session.ts'
import { TEXT, type Ended } from './protocol.ts'
import type { DupRow, EmployeeDetail, EmployeesResponse, Family, FindResponse, GeoResponse, GovCount, HouseholdPage, IndexStats, PersonRow, Place } from './protocol.ts'

let onEnded: (why: Ended) => void = () => {}
/** One place hears it, whichever screen asked, even one that is already gone. */
export const whenEnded = (f: typeof onEnded) => { onEnded = f }

// ── Whether the last request reached the server ──
let online = true
const listeners = new Set<() => void>()
function setOnline(now: boolean) {
  if (now === online) return
  online = now
  for (const l of listeners) l()
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => setOnline(true))
  window.addEventListener('offline', () => setOnline(false))
}
export const useOnline = () => useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => online)

/** Long enough for the largest export; past it the request counts as lost. */
const TIMEOUT_MS = 60_000

async function send<T>(name: string, body: object, as: PublicUser | null): Promise<T> {
  let status: number
  let answer: { data?: unknown; error?: string; message?: string }
  try {
    const res = await fetch(`/api/${name}`, {
      method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
      // The session is the browser's, shared by its tabs: the server refuses when another user has signed in since.
      headers: { 'content-type': 'application/json', ...(as && { 'x-sjel-user': as.id }) },
    })
    status = res.status
    answer = await res.json()
  } catch {
    setOnline(false)
    throw new Error(TEXT.offline)
  }
  setOnline(true)
  if (status === 200) return answer.data as T
  const why = answer.error ?? 'failed'
  if ((status === 401 || why === 'must-change') && as && as.id === signedIn()?.id) onEnded(why as Ended)
  throw new Error(answer.message ?? TEXT[why] ?? TEXT.failed)
}

/** A request of the signed-in user. */
async function call<T>(name: string, body: object = {}): Promise<T> {
  const me = signedIn()
  if (!me) throw new Error('الجلسة مقفلة.')
  return send<T>(name, body, me)
}

// The same read asked again while it is under way shares one request: each one counts towards the user's limits.
const inflight = new Map<string, Promise<unknown>>()
function read<T>(name: string, body: object = {}): Promise<T> {
  const k = `${signedIn()?.id}|${name}|${JSON.stringify(body)}`
  let p = inflight.get(k)
  if (!p) {
    p = call<T>(name, body).finally(() => inflight.delete(k))
    inflight.set(k, p)
  }
  return p as Promise<T>
}

/** The server gives the log in parts. New entries push the older ones along, so one can come twice. */
const PART = 5000
async function whole(get: (offset: number, limit: number) => Promise<LogPage>): Promise<Entry[]> {
  const all = new Map<number, Entry>()
  for (let offset = 0; ; offset += PART) {
    const { entries, total } = await get(offset, PART)
    for (const e of entries) all.set(e.seq!, e)
    if (offset + PART >= total) return [...all.values()]
  }
}

// Signing in waits for a sign-out still on its way: its answer would take the new session away.
let leaving: Promise<unknown> = Promise.resolve()

export const db = {
  // ── The session ──
  login: async (username: string, password: string) => { await leaving; return send<LoginResult>('login', { username, password }, null) },
  /** Ends the session of this user on the server. Without a connection it ends by itself within the hour. */
  logout: (user: PublicUser) => { leaving = send('logout', {}, user).catch(() => {}) },
  session: () => read<PublicUser>('session'),
  password: (password: string) => call<PublicUser>('password', { password }),

  // ── The registry ──
  stats: () => read<IndexStats>('stats'),
  /** limit: a page by default; an export asks for all its rows at once.
   *  gov: null = غير مسجّلة، undefined = كل المحافظات. */
  find: (query: string, { smart = true, offset = 0, limit, gov, place }: { smart?: boolean; offset?: number; limit?: number; gov?: number | null; place?: Place } = {}) =>
    read<FindResponse>('find', { query, smart, offset, limit, gov, place }),
  /** The first few, as the quick search lists them: IDs masked and no more than what tells people apart. */
  glance: (query: string, smart: boolean) => read<FindResponse>('find', { query, smart, offset: 0, preview: true }),
  /** One person's record, as its card is opened: this is what the access log counts. */
  view: (rid: number) => read<PersonRow | null>('view', { rid }),
  /** null: النتائج أكثر من أن تُوزَّع على المحافظات (GOV_COUNTS_MAX). */
  govCounts: (query: string, smart: boolean) => read<GovCount[] | null>('govCounts', { query, smart }),
  household: (rid: number, offset = 0) => read<HouseholdPage>('household', { rid, offset }),
  findEmployees: (query: string, { smart = true, unlinked = false, offset = 0, limit }: { smart?: boolean; unlinked?: boolean; offset?: number; limit?: number } = {}) =>
    read<EmployeesResponse>('findEmployees', { query, smart, unlinked, offset, limit }),
  glanceEmployees: (query: string, smart: boolean) => read<EmployeesResponse>('findEmployees', { query, smart, unlinked: false, offset: 0, preview: true }),
  employee: (rid: number) => read<EmployeeDetail | null>('employee', { rid }),
  /** Family links and the household of one person (Phase 2, task 8). */
  family: (rid: number) => read<Family | null>('family', { rid }),
  /** Full rows of these people, in the same order (missing ones left out). */
  people: (rids: number[]) => read<PersonRow[]>('people', { rids }),
  /** Every suspected duplicate pair (Phase 2, task 11). */
  dupPairs: () => read<DupRow[]>('dupPairs'),
  /** Geo explorer counts (Phase 2, task 12): governorates, then the areas of gov, then the hoods of area. */
  geo: (gov?: number | null, area?: number) => read<GeoResponse>('geo', { gov, area }),
  /** Bulk search: the people for a list of valid, unique IDs. */
  lookupIds: (ids: string[]) => read<{ people: PersonRow[]; ms: number }>('lookupIds', { ids }),

  // ── The access log. The server writes what it answers by itself; the screens add what only they see. ──
  /** A file or a print is awaited and never skipped: if it cannot be logged, it must not go out. */
  log: (action: 'export' | 'print', text: string, file: FileInfo, id?: string) => call<null>('log', { action, text, file, id }),
  logCopy: (text: string, id?: string) => { call('log', { action: 'copy', text, id }).catch(() => {}) },
  readLog: (f: LogFilter) => read<LogPage>('readLog', f),
  wholeLog: (f: Omit<LogFilter, 'offset' | 'limit'>) => whole((offset, limit) => read('readLog', { ...f, offset, limit })),
  alerts: () => read<Entry[]>('alerts'),
  /** «سجل التصدير»: files and prints since a time, newest first; everyone's for the admin, else the user's own. */
  files: async (since: number) => (await whole((offset, limit) => read('files', { since, offset, limit }))) as (Entry & { file: FileInfo })[],

  // ── Accounts, for the admin ──
  users: () => read<PublicUser[]>('users'),
  createUser: (u: { username: string; name: string; role: Role; password: string }) => call<PublicUser>('createUser', u),
  updateUser: (id: string, patch: { name?: string; role?: Role; note?: string; locked?: boolean; password?: string }) => call<PublicUser>('updateUser', { id, ...patch }),
}
