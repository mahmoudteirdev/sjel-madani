// The one door to the server: every request is POST /api/<name> with a JSON body (an ID never travels in an address)
// and passes the same checks before anything is read: where it comes from, the session, the lock, then the role.
// What it finds is written to the access log and counted (log.ts) before it is sent.
// Better Auth's own addresses (sign-up, rename, «is this username taken») are not served.
import { can, exportLimit, ROLES, type Permission, type PublicUser, type Role } from '../src/auth/accounts.ts'
import { maskId, type Action, type FileFormat } from '../src/auth/entry.ts'
import { findEmployees, loadEmployees, type EmployeeIndex, type PersonRow } from '../src/db/query.ts'
import { BULK_MAX } from '../src/search/bulk.ts'
import { isIdQuery, normalize } from '../src/search/search.ts'
import { count, records, results } from '../src/ui/format.ts'
import { adminUpdate, changePassword, createAuth, createUser, findUser, listUsers, login, UserError, type Db } from './accounts.ts'
import { createLog, LockedOut, TooMany } from './log.ts'
import { dupPairs, employeeRows, findPeople, geo, getEmployee, getFamily, getPeople, getStats, govCounts, householdPage, lookupIds, type Run } from './query.ts'

/** The largest page of the settings; more rows at once is an export. */
const PAGE_MAX = 100
/**
 * The quick search asks again at every pause in typing, so half a name is not logged. In return it sends only what its
 * list shows: a few people by name, place and age, without the rest of the record. Opening one (`view`) is logged.
 */
const PREVIEW = 10
const glance = (p: PersonRow): PersonRow => ({ ...p, id: maskId(p.id), dob: p.dob && sameAge(p.dob), mother: null, hood: null, hood_no: null, house_no: null, nahia: null })
/** 1 January of the year that gives the same age today, in place of the birthday. */
function sameAge(dob: string) {
  const today = new Date().toISOString()
  return dob.slice(0, 10) > today ? null : `${Number(dob.slice(0, 4)) + (dob.slice(5, 10) > today.slice(5, 10) ? 1 : 0)}-01-01`
}
/** Entries of the log, or of «سجل التصدير», at once. */
const LOG_MAX = 5_000
const YEAR_MS = 366 * 86_400_000
const BODY_MAX = 1024 * 1024
const KEEP_MS = 10 * 60_000
const KEEP_MAX = 1000
/** A request that takes longer is written down: its name and time only, never what was asked. */
const SLOW_MS = 500
/** However busy, a session asks for the password again after a working day. */
const SESSION_MAX_MS = 12 * 3600_000

class Refused extends Error {
  status: number
  constructor(status: number, code: string) { super(code); this.status = status }
}

// ── Reading a body: anything not of the expected kind is refused, never repaired ──
type Body = Record<string, unknown>
const bad = () => new Refused(400, 'bad-request')
const text = (v: unknown, max = 200) => {
  if (typeof v !== 'string' || v.length > max || v.includes('\0')) throw bad()
  return v
}
const int = (v: unknown, max = 2 ** 31 - 1) => {
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > max) throw bad()
  return v as number
}
const flag = (v: unknown) => {
  if (typeof v !== 'boolean') throw bad()
  return v
}
const list = <T,>(v: unknown, max: number, item: (x: unknown) => T) => {
  if (!Array.isArray(v) || v.length > max) throw bad()
  return v.map(item)
}
const object = (v: unknown) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw bad()
  return v as Body
}
const role = (v: unknown) => {
  if (!ROLES.includes(v as Role)) throw bad()
  return v as Role
}
const maybe = <T,>(v: unknown, read: (x: unknown) => T) => (v === undefined ? undefined : read(v))
const orNull = <T,>(read: (x: unknown) => T) => (v: unknown) => (v === null ? null : read(v))
const id = (v: unknown) => text(v, 64)
const oneOf = <T extends string>(...values: T[]) => (v: unknown) => {
  if (!values.includes(v as T)) throw bad()
  return v as T
}
const instant = (v: unknown) => int(v, 8.64e15)
const nationalId = (v: unknown) => {
  if (!/^\d{9}$/.test(text(v))) throw bad()
  return v as string
}

// ── How things read in the log ──
const nameOf = (p: Pick<PersonRow, 'first' | 'father' | 'grand' | 'family'>) => [p.first, p.father, p.grand, p.family].filter(Boolean).join(' ') || 'سجل بلا اسم'
/** The text searched for; an ID, or the start of one, only masked. */
function asked(query: string) {
  if (!isIdQuery(query)) return { what: query.trim() ? `«${query.trim()}»` : 'الكل', id: null }
  const digits = normalize(query.replace(/\s/g, ''), true)
  return { what: maskId(digits), id: digits.length === 9 ? digits : null }
}
/** More than a page at once is what an export takes: said in the log, whatever the screens report. */
const sent = (n: number) => (n > PAGE_MAX ? ` · أُرسل ${records(n)}` : '')

export interface ApiOptions {
  db: Db
  registry: Run
  secret: string
  /** For the ID hashes of the log (LOG_KEY). */
  logKey: string
  /** The site's own address, e.g. https://example.com */
  url: string
  /** The visitor's address as the host reports it, never from a header the visitor can write. */
  clientIp: (req: Request) => string | null
}

export function createApi({ db, registry: run, secret, logKey, url, clientIp }: ApiOptions) {
  const auth = createAuth(db, { secret, url })
  const log = createLog(db, logKey)
  const origin = new URL(url).origin

  // What changes only when the registry is loaded again is kept in memory: for ten minutes, so a new load shows by itself.
  const kept = new Map<string, { at: number; value: Promise<unknown> }>()
  const keep = <T,>(key: string, get: () => Promise<T>): Promise<T> => {
    const k = kept.get(key)
    if (k && Date.now() - k.at < KEEP_MS) return k.value as Promise<T>
    if (kept.size >= KEEP_MAX) kept.clear()
    const value = get().catch(e => { kept.delete(key); throw e })
    kept.set(key, { at: Date.now(), value })
    return value
  }
  // The employees directory is searched in memory, as in the browser.
  const directory = () => keep<EmployeeIndex>('employees', () => employeeRows(run).then(rows => loadEmployees(() => rows as never)))

  const rows = (r: Role) => Math.max(PAGE_MAX, exportLimit(r))
  const timed = async <T extends object>(f: () => Promise<T>) => {
    const t = performance.now()
    return { ...await f(), ms: performance.now() - t }
  }

  /** Logs that a person's record was opened, and gives it; null when there is no such person. */
  const opened = async (me: PublicUser, rid: number) => {
    const [p] = await getPeople(run, [rid])
    if (p) await log.record(me, { action: 'view', text: nameOf(p), id: p.id, seen: true })
    return p ?? null
  }

  /** What each request needs (none: every role) and does. */
  const requests: Record<string, { needs?: Permission; answer: (b: Body, me: PublicUser) => Promise<unknown> }> = {
    find: { answer: (b, me) => timed(async () => {
      const place = maybe(b.place, object)
      const query = text(b.query), preview = maybe(b.preview, flag)
      const r = await findPeople(run, query, {
        smart: flag(b.smart), offset: preview ? 0 : int(b.offset), limit: preview ? PREVIEW : maybe(b.limit, v => int(v, rows(me.role))), gov: maybe(b.gov, orNull(int)),
        place: place && { area: int(place.area), hood: maybe(place.hood, v => int(v)) },
      })
      const people = await getPeople(run, r.rids)
      await log.spend(me, people.length)
      // A search with one result has shown that person, whether or not the card is opened.
      const { what, id } = asked(query), only = r.total === 1 ? people[0] : undefined
      if (!r.error && (!preview || isIdQuery(query))) await log.record(me, { action: 'search', text: `${what} · ${results(r.total)}${sent(people.length)}`, id: only?.id ?? id, seen: !!only })
      return { ...r, people: preview ? people.map(glance) : people }
    }) },
    govCounts: { answer: b => govCounts(run, text(b.query), flag(b.smart)) },
    /** Comparing two records; whole lists only for the duplicates screen. */
    people: { answer: async (b, me) => {
      const found = await getPeople(run, list(b.rids, can(me.role, 'admin') ? rows(me.role) : 2, v => int(v)))
      await log.spend(me, found.length)
      if (found.length > 2) await log.record(me, { action: 'search', text: `كشف التكرار${sent(found.length)}` })
      else for (const p of found) await log.record(me, { action: 'view', text: `${nameOf(p)} · مقارنة`, id: p.id, seen: true })
      return found
    } },
    stats: { answer: () => keep('stats', () => getStats(run)) },
    geo: { answer: b => {
      const gov = maybe(b.gov, orNull(int)), area = maybe(b.area, v => int(v))
      return keep(`geo ${gov} ${area}`, () => geo(run, gov, area))
    } },
    household: { needs: 'household', answer: async (b, me) => {
      const page = await householdPage(run, int(b.rid), int(b.offset))
      if (page.complete) await log.spend(me, page.people.length)
      await opened(me, int(b.rid))
      return page
    } },
    family: { needs: 'household', answer: async (b, me) => {
      const f = await getFamily(run, int(b.rid))
      if (!f) return null
      await log.spend(me, new Set([f.person, ...f.household ?? [], ...f.links.map(l => l.person)].map(p => p.rid)).size)
      await log.record(me, { action: 'view', text: `${nameOf(f.person)} · العائلة والمنزل`, id: f.person.id, seen: true })
      return f
    } },
    findEmployees: { needs: 'employees', answer: (b, me) => timed(async () => {
      const query = text(b.query), preview = maybe(b.preview, flag)
      const r = findEmployees(await directory(), query, {
        smart: flag(b.smart), unlinked: flag(b.unlinked), offset: preview ? 0 : int(b.offset), limit: preview ? PREVIEW : maybe(b.limit, v => int(v, rows(me.role))),
      })
      await log.spend(me, r.rows.length)
      const { what, id } = asked(query), only = r.total === 1 ? r.rows[0] : undefined
      if (!preview || isIdQuery(query)) await log.record(me, { action: 'search', text: `الموظفون: ${what}${sent(r.rows.length)}`, id: only?.id ?? id, seen: !!only })
      return preview ? { ...r, rows: r.rows.map(e => ({ ...e, id: null, grade: null, start: null })) } : r
    }) },
    employee: { needs: 'employees', answer: async (b, me) => {
      const e = await getEmployee(run, int(b.rid))
      if (!e) return null
      await log.spend(me, 1)
      await log.record(me, { action: 'view', text: `${nameOf(e.employee)} · موظف${e.employee.eid ? ` ${e.employee.eid}` : ''}`, id: e.employee.id, seen: true })
      return e
    } },
    lookupIds: { needs: 'bulk', answer: (b, me) => timed(async () => {
      const ids = list(b.ids, BULK_MAX, v => text(v, 20))
      const people = await lookupIds(run, ids)
      await log.spend(me, people.length)
      // A list is one entry; a list of one is a search for that person.
      const only = ids.length === 1 ? people[0] : undefined
      await log.record(me, { action: 'search', text: `بحث جماعي: ${records(ids.length)} · ${count(people.length)} مطابق`, id: only?.id, seen: !!only })
      return { people }
    }) },
    dupPairs: { needs: 'admin', answer: () => dupPairs(run) },

    // What only the screen knows. Everything else in the log is written by the requests above, whoever sends them.
    /** A card opened: the person's record, for the quick search, which has only a part of it. */
    view: { answer: async (b, me) => {
      await log.spend(me, 1)
      return opened(me, int(b.rid))
    } },
    /** Something copied, printed or saved as a file. Awaited before the file leaves the app. */
    log: { answer: async (b, me) => {
      const action = oneOf('copy', 'print', 'export')(b.action)
      const f = action === 'copy' ? undefined : object(b.file)
      const file = f && { name: text(f.name), count: int(f.count), format: oneOf<FileFormat>('xlsx', 'csv', 'print')(f.format), masked: flag(f.masked) }
      // A list on paper or in a file is an export; one card on paper is open to everyone.
      if (file && (action === 'export' || file.count > 1) && file.count > exportLimit(me.role)) throw new Refused(403, 'role')
      await log.record(me, { action, text: text(b.text, 300), id: maybe(b.id, nationalId), file })
    } },

    readLog: { needs: 'admin', answer: b => {
      const from = instant(b.from), to = instant(b.to)
      if (to - from > YEAR_MS) throw bad()
      return log.read({
        from, to, user: maybe(b.user, id), action: maybe(b.action, oneOf<Action>('search', 'view', 'copy', 'print', 'export', 'alert')),
        id: maybe(b.id, nationalId), offset: int(b.offset), limit: int(b.limit, LOG_MAX),
      })
    } },
    alerts: { needs: 'admin', answer: () => log.alerts() },
    files: { needs: 'export', answer: (b, me) => log.files(me, instant(b.since), int(b.offset), int(b.limit, LOG_MAX)) },

    users: { needs: 'admin', answer: () => listUsers(db) },
    createUser: { needs: 'admin', answer: b => createUser(db, auth, { username: text(b.username), name: text(b.name), role: role(b.role), password: text(b.password), mustChange: true }) },
    updateUser: { needs: 'admin', answer: (b, me) => adminUpdate(db, auth, me.id, id(b.id), {
      name: maybe(b.name, v => text(v)), role: maybe(b.role, role), note: maybe(b.note, v => text(v, 2000)),
      locked: maybe(b.locked, flag), password: maybe(b.password, v => text(v)),
    }) },
  }

  async function handle(req: Request, cookies: string[]): Promise<{ data: unknown; me?: PublicUser }> {
    const name = new URL(req.url).pathname.replace(/^\/api\//, '')
    if (req.method !== 'POST') throw new Refused(405, 'post-only')
    // Another site's page cannot use the visitor's session: its address gives it away, and so does a plain form.
    const from = req.headers.get('origin')
    if ((from && from !== origin) || !req.headers.get('content-type')?.startsWith('application/json')) throw new Refused(403, 'origin')
    if (Number(req.headers.get('content-length')) > BODY_MAX) throw new Refused(413, 'too-large')
    const raw = await req.text()
    if (raw.length > BODY_MAX) throw new Refused(413, 'too-large')
    let b: Body
    try { b = object(JSON.parse(raw)) } catch { throw bad() }

    if (name === 'login') {
      const r = await login(db, auth, { headers: req.headers, ip: clientIp(req) }, text(b.username), text(b.password))
      cookies.push(...r.cookies)
      return { data: r.result }
    }
    // The user the tab shows. Its session is shared with the browser's other tabs, where someone else may have signed in.
    const shown = req.headers.get('x-sjel-user')
    if (name === 'logout') {
      if (shown && (await auth.api.getSession({ headers: req.headers }))?.user.id !== shown) return { data: null }
      const r = await auth.api.signOut({ headers: req.headers, returnHeaders: true })
      cookies.push(...r.headers.getSetCookie())
      return { data: null }
    }

    const s = await auth.api.getSession({ headers: req.headers, returnHeaders: true })
    const me = s.response && await findUser(db, s.response.user.id)
    if (!s.response || !me || me.locked || (shown && shown !== me.id) || Date.now() - s.response.session.createdAt.getTime() > SESSION_MAX_MS) throw new Refused(401, 'signed-out')
    cookies.push(...s.headers.getSetCookie())
    if (name === 'session') return { data: me }
    if (name === 'password' && me.mustChange) return { data: await changePassword(db, auth, me.id, text(b.password), s.response.session.id) }
    if (me.mustChange) throw new Refused(403, 'must-change')

    const r = Object.hasOwn(requests, name) ? requests[name] : null
    if (!r) throw new Refused(404, 'unknown')
    if (r.needs && !can(me.role, r.needs)) throw new Refused(403, 'role')
    return { data: await r.answer(b, me), me }
  }

  return async (req: Request): Promise<Response> => {
    const cookies: string[] = [], started = performance.now()
    let status = 200
    let body: string
    try {
      const { data, me } = await handle(req, cookies)
      // Work details belong to the employees directory: a role without it gets every person without them.
      const hide = me && !can(me.role, 'employees')
      body = JSON.stringify({ data: data ?? null }, hide ? (k, v) => (k === 'eid' || k === 'job' || k === 'workplace' ? null : v) : undefined)
    } catch (e) {
      const told = e instanceof UserError || e instanceof TooMany // with words for the user
      const known = told || e instanceof Refused || e instanceof LockedOut
      status = e instanceof Refused ? e.status : e instanceof LockedOut ? 401 : e instanceof TooMany ? 429 : known ? 400 : 500
      // The message of a failed query repeats what was searched for, so only the kind of failure is written down.
      if (!known) console.error('api', (e as Error)?.name, (e as { code?: string })?.code ?? (e as { cause?: { code?: string } })?.cause?.code ?? '')
      body = JSON.stringify(told ? { error: e instanceof TooMany ? 'too-many' : 'user', message: e.message } : { error: e instanceof Refused ? e.message : e instanceof LockedOut ? 'unusual' : 'failed' })
    }
    const ms = Math.round(performance.now() - started), name = new URL(req.url).pathname.replace(/^\/api\//, '')
    if (ms > SLOW_MS && (name === 'login' || Object.hasOwn(requests, name))) console.warn('slow', name, ms)
    const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    for (const c of cookies) headers.append('set-cookie', c)
    return new Response(body, { status, headers })
  }
}
