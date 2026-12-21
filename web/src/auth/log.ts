// «سجل الاطلاع» (Phase 2, task 2): who searched for, opened or copied what, kept on this device for 365 days. It
// holds the name or the search text and the last 3 digits of an ID; the full ID only as a SHA-256 hash, to find a
// person's entries. The app can add entries but never edit or delete them (old ones expire).
import { formatId } from '../search/search.ts'
import { lockForUnusual, type PublicUser } from './accounts.ts'

export type Action = 'search' | 'view' | 'copy' | 'print' | 'export' | 'alert'
export const ACTION_TEXT: Record<Action, string> = {
  search: 'بحث', view: 'اطلاع', copy: 'نسخ', print: 'طباعة', export: 'تصدير', alert: 'نشاط غير معتاد',
}

/** A file or a printed page that left the app: its description only, never its content. */
export type FileFormat = 'xlsx' | 'csv' | 'print'
export interface FileInfo { name: string; count: number; format: FileFormat; masked: boolean }

export interface Entry {
  seq?: number
  t: number
  user: string
  /** The user's name at the time, so the log still reads right after a rename. */
  userName: string
  action: Action
  /** The person's name, or the search text and its result count. */
  text: string
  /** «••• ••• 958», or null when the entry is about no single ID. */
  idMask: string | null
  idHash: string | null
  /** For «تصدير» and «طباعة». */
  file?: FileInfo
}

export const KEEP_DAYS = 365
/** Unusual activity: more than this many different records opened within an hour. */
export const UNUSUAL_VIEWS = 40
const HOUR = 3_600_000
const DAY = 86_400_000

export const maskId = (id: string) => {
  const f = formatId(id.replace(/\s/g, ''))
  return f.replace(/\d(?=.{3})/g, '•').replace(/•+/g, '•••')
}

export async function idHash(id: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sjel.log|${id.replace(/\s/g, '')}`))
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('')
}

// ── IndexedDB: one store, keyed by an increasing number, with an index on the time ──
let opened: Promise<IDBDatabase> | null = null
function db() {
  opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('sjel-app', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('log', { keyPath: 'seq', autoIncrement: true }).createIndex('t', 't')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  return opened
}
const done = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })

async function entriesSince(from: number, to = Infinity): Promise<Entry[]> {
  const store = (await db()).transaction('log').objectStore('log').index('t')
  return done(store.getAll(IDBKeyRange.bound(from, to === Infinity ? Number.MAX_SAFE_INTEGER : to, false, true)) as IDBRequest<Entry[]>)
}

/** Drops entries older than 365 days (on start). */
export async function pruneLog(now = Date.now()) {
  const store = (await db()).transaction('log', 'readwrite').objectStore('log').index('t')
  const keys = await done(store.getAllKeys(IDBKeyRange.upperBound(now - KEEP_DAYS * DAY, true)))
  if (!keys.length) return
  const s = (await db()).transaction('log', 'readwrite').objectStore('log')
  for (const k of keys) s.delete(k)
}

async function add(e: Entry) {
  await done((await db()).transaction('log', 'readwrite').objectStore('log').add(e))
}

/**
 * Logs one action. For «اطلاع» it then checks the last hour: a user who opened more than 40 different records is
 * locked until an admin unlocks them, and an alert is logged. Admins only get the alert: locking the last admin
 * would leave nobody to manage the accounts. Returns true when the user was just locked.
 */
export async function logAction(user: PublicUser, action: Exclude<Action, 'alert'>, text: string, id: string | null = null, now = Date.now(), file?: FileInfo) {
  await add({ t: now, user: user.id, userName: user.name, action, text, idMask: id && maskId(id), idHash: id && (await idHash(id)), ...(file && { file }) })
  if (action !== 'view') return false
  const recent = (await entriesSince(now - HOUR)).filter(e => e.user === user.id)
  const views = new Set(recent.filter(e => e.action === 'view').map(e => e.idHash ?? e.text)).size
  if (views <= UNUSUAL_VIEWS || recent.some(e => e.action === 'alert')) return false
  const lock = user.role !== 'admin'
  await add({
    t: now, user: user.id, userName: user.name, action: 'alert', idMask: null, idHash: null,
    text: `اطّلع على ${views} سجلًا خلال ساعة واحدة${lock ? '، فقُفل الحساب تلقائيًا' : ''}. الحد المعتاد أقل من ${UNUSUAL_VIEWS}.`,
  })
  if (lock) lockForUnusual(user.id, now)
  return lock
}

export interface LogFilter { day: number; user?: string; action?: Action; idHash?: string }

/** The entries of one day (midnight, local time), newest first, filtered. */
export async function readLog({ day, user, action, idHash: h }: LogFilter): Promise<Entry[]> {
  const next = new Date(day)
  next.setDate(next.getDate() + 1)
  return (await entriesSince(day, next.getTime()))
    .filter(e => (!user || e.user === user) && (!action || e.action === action) && (!h || e.idHash === h))
    .sort((a, b) => b.t - a.t || (b.seq ?? 0) - (a.seq ?? 0))
}

/** «سجل التصدير»: files and prints since a time, newest first; of one user, or everyone's. */
export const readFiles = async (since: number, user?: string) =>
  (await entriesSince(since)).filter((e): e is Entry & { file: FileInfo } => !!e.file && (!user || e.user === user)).sort((a, b) => b.t - a.t || (b.seq ?? 0) - (a.seq ?? 0))

/** Alerts of the last 30 days, newest first. */
export const recentAlerts = async (now = Date.now()) =>
  (await entriesSince(now - 30 * DAY)).filter(e => e.action === 'alert').sort((a, b) => b.t - a.t)
