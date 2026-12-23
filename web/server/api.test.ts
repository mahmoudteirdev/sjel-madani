// The server's door, tried as anyone on the internet could: requests written by hand, with or without a session.
// Runs on an in-process Postgres with made-up people and accounts.
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { PGlite } from '@electric-sql/pglite'
import { asc, eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildIndex } from '../scripts/build.ts'
import { loadPostgres } from '../scripts/load-postgres.ts'
import { employee, person } from '../scripts/test-people.ts'
import type { LoginResult, PublicUser, Role } from '../src/auth/accounts.ts'
import type { Entry, LogPage } from '../src/auth/entry.ts'
import type { EmployeeRow, PersonRow } from '../src/db/query.ts'
import { age } from '../src/ui/format.ts'
import { ADDRESS_MAX, createAuth, createUser, type Db } from './accounts.ts'
import * as schema from './accounts.schema.ts'
import { log, loginAttempt, session, usage, user } from './accounts.schema.ts'
import { createApi } from './api.ts'
import { createLog, LockedOut, ROWS } from './log.ts'
import type { Run } from './query.ts'

vi.setConfig({ testTimeout: 30_000 }) // hashing passwords is slow by design
const SITE = 'https://sjel.test'
const PASSWORD = 'fictional-pass-1'
const options = { secret: 'a secret only for these tests, 32+', url: SITE }

const pglite = new PGlite()
const db = drizzle({ client: pglite, schema, casing: 'snake_case' }) as unknown as Db
const run: Run = async (sql, params) => (await pglite.query<Record<string, unknown>>(sql, params)).rows
const api = createApi({ db, registry: run, ...options, logKey: 'a key only for these tests', clientIp: req => req.headers.get('x-test-ip') })
const auth = createAuth(db, options)

type Answer<T = unknown> = { status: number; data: T; error?: string; message?: string; text: string; cookie: string }
async function post<T = unknown>(name: string, body: unknown = {}, cookie = '', headers: Record<string, string> = {}): Promise<Answer<T>> {
  const res = await api(new Request(`${SITE}/api/${name}`, {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': 'application/json', origin: SITE, cookie, ...headers },
  }))
  const raw = await res.text()
  return { status: res.status, text: raw, cookie: res.headers.getSetCookie().map(c => c.split(';')[0]).join('; '), ...JSON.parse(raw) }
}
const signIn = (username: string, password = PASSWORD, ip = '10.0.0.1') => post<LoginResult>('login', { username, password }, '', { 'x-test-ip': ip })

const home = { gov: 1, area: 10, hoodNo: 3, houseNo: 7 }
const father = person({ id: '400000001', first: 'محمد', father: 'علي', grand: 'حسن', family: 'نصار', dob: '1960-01-01', ...home })
const people = [
  father,
  person({ id: '400000002', first: 'سالم', father: 'محمد', grand: 'علي', family: 'نصار', dob: '1990-12-31', ...home }),
  ...Array.from({ length: 600 }, (_, i) => person({ id: String(500000000 + i), first: 'خليل', father: 'سعيد', grand: 'عمر', family: 'شعث' })),
]
const users: Record<string, PublicUser> = {}
const cookies: Record<string, string> = {}
const roles: Role[] = ['clerk', 'hr', 'admin']

beforeAll(async () => {
  const index = new DatabaseSync(':memory:')
  buildIndex(index, {
    govs: [[1, 'غزة']], areas: [[10, 'الرمال']], people,
    employees: people.slice(0, 2).map((p, i) => employee({ ...p, eid: String(100 + i), job: 'محاسب', workplace: 'وزارة المالية' })),
  })
  await loadPostgres(index, run, sql => pglite.exec(sql))
  await migrate(drizzle({ client: pglite }), { migrationsFolder: fileURLToPath(new URL('./migrations', import.meta.url)) })
}, 60_000)
beforeEach(async () => {
  await db.delete(user)
  await db.delete(loginAttempt)
  await db.delete(log)
  for (const role of roles) {
    users[role] = await createUser(db, auth, { username: `${role}.one`, name: `مستخدم ${role}`, role, password: PASSWORD, mustChange: false })
    cookies[role] = (await signIn(`${role}.one`)).cookie
  }
}, 30_000)
afterAll(() => pglite.close())

/** Every request, with a body it accepts, and the roles that may send it. */
const all = roles, REQUESTS: [name: string, body: object, roles: Role[]][] = [
  ['find', { query: 'نصار', smart: true, offset: 0 }, all],
  ['govCounts', { query: 'نصار', smart: true }, all],
  ['people', { rids: [1, 2] }, all],
  ['stats', {}, all],
  ['geo', { gov: 1, area: 10 }, all],
  ['household', { rid: 1, offset: 0 }, ['clerk', 'admin']],
  ['family', { rid: 1 }, ['clerk', 'admin']],
  ['findEmployees', { query: '', smart: true, unlinked: false, offset: 0 }, ['hr', 'admin']],
  ['employee', { rid: 1 }, ['hr', 'admin']],
  ['lookupIds', { ids: ['400000001'] }, ['hr', 'admin']],
  ['dupPairs', {}, ['admin']],
  ['users', {}, ['admin']],
  ['createUser', { username: 'new.one', name: 'جديد', role: 'clerk', password: PASSWORD }, ['admin']],
  ['updateUser', { id: 'nobody' }, ['admin']],
  ['view', { rid: 1 }, all],
  ['log', { action: 'copy', text: 'رقم الهوية', id: '400000001' }, all],
  ['readLog', { from: 0, to: 1, offset: 0, limit: 50 }, ['admin']],
  ['alerts', {}, ['admin']],
  ['files', { since: 0, offset: 0, limit: 50 }, ['hr', 'admin']],
]

describe('who may ask', () => {
  it('answers each role only what it may see', async () => {
    for (const [name, body, allowed] of REQUESTS) for (const role of roles) {
      const r = await post(name, body, cookies[role])
      if (allowed.includes(role)) expect([name, role, name === 'updateUser' ? r.message : r.status]).toEqual([name, role, name === 'updateUser' ? 'المستخدم غير موجود.' : 200])
      else expect([name, role, r.status, r.error]).toEqual([name, role, 403, 'role'])
    }
  })

  it('refuses a tab that shows another user than the browser is signed in as, and lets it end nothing', async () => {
    const as = (role: Role) => ({ 'x-sjel-user': users[role].id })
    expect((await post('stats', {}, cookies.clerk, as('clerk'))).status).toBe(200)
    expect(await post('stats', {}, cookies.clerk, as('admin'))).toMatchObject({ status: 401, error: 'signed-out' })
    await post('logout', {}, cookies.clerk, as('admin'))
    expect((await post('session', {}, cookies.clerk)).status).toBe(200)
    await post('logout', {}, cookies.clerk, as('clerk'))
    expect((await post('session', {}, cookies.clerk)).status).toBe(401)
  })

  it('answers nobody without a session, or with a made-up or altered one', async () => {
    const altered = cookies.admin.replace(/=./, m => (m === '=A' ? '=B' : '=A'))
    for (const cookie of ['', 'sjel.session_token=made-up', altered]) for (const [name, body] of [...REQUESTS, ['session', {}], ['password', { password: PASSWORD }]] as const) {
      const r = await post(name, body, cookie)
      expect([name, r.status, r.error, 'data' in r]).toEqual([name, 401, 'signed-out', false])
    }
  })

  it('refuses other sites, plain forms, addresses with a query and Better Auth’s own paths', async () => {
    const [name, body] = REQUESTS[0]
    expect((await post(name, body, cookies.admin, { origin: 'https://evil.test' })).status).toBe(403)
    expect((await post(name, body, cookies.admin, { origin: 'null' })).status).toBe(403)
    expect((await post(name, body, cookies.admin, { 'content-type': 'text/plain' })).status).toBe(403)
    expect((await api(new Request(`${SITE}/api/find?query=x`, { headers: { cookie: cookies.admin } }))).status).toBe(405)
    for (const path of ['auth/sign-up/email', 'sign-up/email', 'auth/sign-in/email', 'auth/update-user', 'auth/is-username-available', 'auth/get-session', 'toString', '__proto__', '']) {
      expect([path, (await post(path, {}, cookies.admin)).status]).toEqual([path, 404])
    }
  })

  it('leaves work details out for a role without the employees directory', async () => {
    const asks = [['find', { query: 'سالم نصار', smart: true, offset: 0 }], ['people', { rids: [1, 2] }], ['household', { rid: 1, offset: 0 }], ['family', { rid: 1 }]] as const
    for (const [name, body] of asks) {
      expect((await post(name, body, cookies.admin)).text).toContain('محاسب')
      const r = await post(name, body, cookies.clerk)
      expect(r.text).toContain('نصار')
      expect(r.text).not.toMatch(/محاسب|وزارة المالية|"10[01]"/)
    }
  })
})

describe('what may be asked', () => {
  it('sends no more rows at once than the role may export', async () => {
    const find = (role: Role, limit: number) => post<{ people: unknown[] }>('find', { query: 'شعث', smart: true, offset: 0, limit }, cookies[role])
    for (const [role, max] of [['clerk', 100], ['hr', 500]] as const) {
      expect((await find(role, max)).data.people.length).toBe(max)
      expect((await find(role, max + 1)).status).toBe(400)
      expect((await post('people', { rids: [1, 2, 3] }, cookies[role])).status).toBe(400) // two, to compare them
    }
    expect((await find('admin', 50_000)).data.people.length).toBe(600)
    expect((await find('admin', 50_001)).status).toBe(400)
  })

  it('refuses a body that is not what the request takes', async () => {
    const ok = { query: 'نصار', smart: true, offset: 0 }
    for (const b of ['', 'null', '[]', '{', {}, { ...ok, query: 5 }, { ...ok, query: 'س'.repeat(201) }, { ...ok, query: 'س\0' }, { ...ok, smart: 1 }, { ...ok, offset: -1 }, { ...ok, offset: 1.5 },
      { ...ok, offset: '0; drop schema registry' }, { ...ok, limit: null }, { ...ok, gov: '1' }, { ...ok, place: { area: 'x' } }, { ...ok, place: null }]) {
      expect([b, (await post('find', b, cookies.admin)).status]).toEqual([b, 400])
    }
    expect((await post('lookupIds', { ids: Array(5001).fill('1') }, cookies.admin)).status).toBe(400)
    expect((await post('find', { ...ok, pad: 'x'.repeat(1024 * 1024) }, cookies.admin)).status).toBe(413)
    expect((await post<{ total: number }>('find', { ...ok, query: "نصار' or '1'='1" }, cookies.admin)).data.total).toBe(0)
  })
})

describe('signing in', () => {
  const wrong = (left: number) => ({ ok: false, error: 'wrong', left })
  const tempLocked = { ok: false, error: 'tempLocked', until: expect.any(Number) }

  it('counts down alike for a real and an unknown name, and locks both on the fifth', async () => {
    for (const name of ['clerk.one', 'nobody.here']) {
      for (const left of [4, 3, 2, 1]) expect((await signIn(name, 'nope')).data).toEqual(wrong(left))
      const fifth = await signIn(` ${name.toUpperCase()} `, 'nope')
      expect(fifth.data).toEqual(tempLocked)
      expect((fifth.data as { until: number }).until - Date.now()).toBeGreaterThan(14 * 60_000)
      const right = await signIn(name)
      expect([right.data, right.cookie]).toEqual([tempLocked, ''])
    }
    expect((await post<PublicUser[]>('users', {}, cookies.admin)).data.find(u => u.username === 'clerk.one')?.lockedUntil).toBeGreaterThan(Date.now())
    await db.update(loginAttempt).set({ lockedUntil: new Date(Date.now() - 1000) })
    expect((await signIn('clerk.one', 'nope')).data).toEqual(wrong(4)) // a fresh count after the lock
    expect((await signIn('clerk.one')).data).toMatchObject({ ok: true, user: { username: 'clerk.one', failed: 0 } })
    expect((await signIn('clerk.one', 'nope')).data).toEqual(wrong(4)) // and after a right password
  })

  it('gives many tries sent at once no more than five', async () => {
    const answers = await Promise.all([...Array(12).fill('nope'), PASSWORD].map(p => signIn('clerk.one', p)))
    expect(answers.filter(a => a.cookie)).toEqual([])
    expect(answers.filter(a => (a.data as { error: string }).error === 'wrong').length).toBe(4)
  })

  it('tells of an admin’s lock only to whoever knows the password', async () => {
    await post('updateUser', { id: users.clerk.id, locked: true }, cookies.admin)
    expect((await signIn('clerk.one', 'nope')).data).toEqual(wrong(4))
    const r = await signIn('clerk.one')
    expect([r.data, r.cookie]).toEqual([{ ok: false, error: 'locked', reason: 'admin' }, ''])
    expect((await db.select().from(session).where(eq(session.userId, users.clerk.id))).length).toBe(0)
  })

  it('never sends a password, its hash or the internal address', async () => {
    const answers = [await signIn('admin.one'), await post('users', {}, cookies.admin), await post('session', {}, cookies.admin)]
    expect(answers.map(r => r.status)).toEqual([200, 200, 200])
    const seen = answers.map(r => r.text).join()
    expect(seen).not.toMatch(/password|email|users\.invalid|token/i)
    const { rows } = await pglite.query<{ password: string }>('select password from app.account')
    expect(new Set(rows.map(r => r.password)).size).toBe(3) // one password, three salts
    expect(rows.some(r => r.password.includes(PASSWORD))).toBe(false)
  })

  it('keeps the cookie from scripts, other sites and plain http', async () => {
    const res = await api(new Request(`${SITE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin.one', password: PASSWORD }) }))
    const [c] = res.headers.getSetCookie()
    expect(c).toMatch(/^__Secure-sjel\.session_token=/)
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(c.toLowerCase()).toContain(part.toLowerCase())
  })

  it('ends a session on sign-out, after an idle hour and after twelve hours', async () => {
    const status = async () => (await post('session', {}, cookies.clerk)).status
    const again = async () => { cookies.clerk = (await signIn('clerk.one')).cookie; expect(await status()).toBe(200) }
    await post('logout', {}, cookies.clerk)
    expect(await status()).toBe(401)
    await again()
    await db.update(session).set({ expiresAt: new Date(Date.now() - 1000) })
    expect(await status()).toBe(401)
    await again()
    await db.update(session).set({ createdAt: new Date(Date.now() - 12.1 * 3600_000) })
    expect(await status()).toBe(401)
  })
})

describe('managing accounts', () => {
  const update = (id: string, patch: object, by = cookies.admin) => post<PublicUser>('updateUser', { id, ...patch }, by)

  it('makes an account that must choose its own password before anything else', async () => {
    const made = await post<PublicUser>('createUser', { username: ' Samar.K ', name: ' سمر ', role: 'clerk', password: 'temp-pass-9' }, cookies.admin)
    expect(made.data).toMatchObject({ username: 'samar.k', name: 'سمر', role: 'clerk', mustChange: true, locked: null, lastLogin: null })
    const first = await signIn('samar.k', 'temp-pass-9'), other = await signIn('samar.k', 'temp-pass-9')
    expect(await post('find', REQUESTS[0][1], first.cookie)).toMatchObject({ status: 403, error: 'must-change' })
    expect(await post('password', { password: 'short' }, first.cookie)).toMatchObject({ status: 400, message: 'كلمة المرور 8 أحرف على الأقل.' })
    expect((await post<PublicUser>('password', { password: 'her-own-pass' }, first.cookie)).data.mustChange).toBe(false)
    expect((await post('find', REQUESTS[0][1], first.cookie)).status).toBe(200)
    expect((await post('session', {}, other.cookie)).status).toBe(401)
    expect((await signIn('samar.k', 'temp-pass-9')).data).toMatchObject({ error: 'wrong' })
    expect((await signIn('samar.k', 'her-own-pass')).data).toMatchObject({ ok: true })
    expect((await post('password', { password: 'another-pass' }, first.cookie)).status).toBe(404) // only when an admin asked for it
  })

  it('refuses bad input and a taken name', async () => {
    const make = (o: object) => post('createUser', { username: 'ab.c', name: 'x', role: 'clerk', password: PASSWORD, ...o }, cookies.admin)
    for (const [o, message] of [[{ username: 'CLERK.ONE' }, 'مستخدم من قبل'], [{ username: 'سمر' }, 'لاتينيًا'], [{ password: 'short' }, '8 أحرف'], [{ name: '  ' }, 'الاسم الكامل']] as const) {
      expect(await make(o)).toMatchObject({ status: 400, message: expect.stringContaining(message) })
    }
    expect((await make({ role: 'owner' })).status).toBe(400)
  })

  it('takes effect at once: a new role, a lock and a reset password', async () => {
    const ask = () => post('dupPairs', {}, cookies.hr)
    await update(users.hr.id, { role: 'admin' })
    expect((await ask()).status).toBe(200)
    await update(users.hr.id, { role: 'hr' })
    expect((await ask()).status).toBe(403)
    expect((await update(users.hr.id, { locked: true })).data.locked).toMatchObject({ reason: 'admin' })
    expect((await ask()).status).toBe(401)
    expect((await update(users.hr.id, { locked: false, note: 'عاد من الإجازة' })).data).toMatchObject({ locked: null, note: 'عاد من الإجازة' })
    cookies.hr = (await signIn('hr.one')).cookie
    await update(users.hr.id, { password: 'temp-pass-9' })
    expect((await post('session', {}, cookies.hr)).status).toBe(401)
    expect((await signIn('hr.one', 'temp-pass-9')).data).toMatchObject({ ok: true, user: { mustChange: true } })
  })

  it('unlocks an account locked by wrong passwords', async () => {
    for (let i = 0; i < 5; i++) await signIn('clerk.one', 'nope')
    expect((await update(users.clerk.id, { locked: false })).data.lockedUntil).toBeNull()
    expect((await signIn('clerk.one')).data).toMatchObject({ ok: true })
  })

  it('never leaves the accounts without an active admin', async () => {
    const last = 'لا يمكن إيقاف آخر مدير نشط: لن يبقى من يدير الحسابات.'
    expect((await update(users.admin.id, { role: 'clerk' })).message).toBe(last)
    expect((await update(users.admin.id, { locked: true })).message).toBe(last)
    await update(users.hr.id, { role: 'admin' })
    expect((await update(users.admin.id, { locked: true })).message).toBe('لا يمكنك قفل حسابك.')
    expect((await update(users.admin.id, { role: 'hr' }, cookies.hr)).data.role).toBe('hr')
  })
})

describe('the access log', () => {
  const entries = async () => (await db.select().from(log).orderBy(asc(log.seq))).map(e => [e.action, e.text, e.idMask])
  const ask = (name: string, body: object, role: Role = 'admin') => post(name, body, cookies[role])
  const find = (query: string, more: object = {}, role: Role = 'admin') => ask('find', { query, smart: true, offset: 0, ...more }, role)
  const ridOf = async (id: string) => ((await find(id)).data as { rids: number[] }).rids[0]

  it('is written by the server from what it sends, whatever the screen reports', async () => {
    const rid = await ridOf('400000001')
    await db.delete(log)
    await find('خليل شعث')
    await find('خليل شعث', { offset: 50 }) // the next page: the same search
    await find('خليل شعث', { limit: 600 })
    await find('خل', { preview: true })
    await find('٤٠٠٠٠٠٠٠١')
    await find('محمد 400000001')
    await ask('view', { rid })
    await ask('household', { rid, offset: 0 }) // the card's own household: the same opening
    await ask('family', { rid })
    await ask('people', { rids: [rid] })
    await ask('employee', { rid: 1 })
    await ask('findEmployees', { query: '', smart: true, unlinked: false, offset: 0 })
    await ask('lookupIds', { ids: ['400000001', '999999999'] })
    const name = 'محمد علي حسن نصار', mask = '••• ••• 001'
    expect(await entries()).toEqual([
      ['search', '«خليل شعث» · 600 نتيجة', null],
      ['search', '«خليل شعث» · 600 نتيجة · أُرسل 600 سجلًا', null],
      ['search', `${mask} · نتيجة واحدة`, mask],
      ['search', `«محمد ${mask}» · لا نتائج`, null],
      ['view', name, mask],
      ['view', `${name} · العائلة والمنزل`, mask],
      ['view', `${name} · مقارنة`, mask],
      ['view', expect.stringMatching(/ · موظف 10[01]$/), expect.stringMatching(/^••• ••• 00[12]$/)],
      ['search', 'الموظفون: الكل', null],
      ['search', 'بحث جماعي: سجلان · 1 مطابق', null],
    ])
    const { rows } = await pglite.query('select * from app.log')
    expect(JSON.stringify(rows)).not.toMatch(/400000001|٤٠٠٠٠٠٠٠١/)
  })

  it('gives the quick search only a glance, from the first row, and still logs an ID', async () => {
    const look = async (query: string, name = 'find') => (await ask(name, { ...REQUESTS[0][1], unlinked: false, query, offset: 200, limit: 500, preview: true })).data as { total: number; people: PersonRow[]; rows: EmployeeRow[] }
    const names = await look('شعث')
    const first = ((await find('شعث', { limit: 100 })).data as { rids: number[] }).rids.slice(0, 10)
    await db.delete(log)
    expect(names.people.map(p => p.rid)).toEqual(first)
    // The age, not the birthday.
    const born = ((await find('محمد نصار')).data as { people: PersonRow[] }).people.find(p => p.dob && !p.dob.endsWith('-01-01'))!
    const seen = (await look('محمد نصار')).people.find(p => p.rid === born.rid)!
    expect(seen.dob).toMatch(/^\d{4}-01-01$/)
    expect(age(seen.dob!)).toBe(age(born.dob!))
    await db.delete(log)
    for (const p of [...names.people, ...(await look('محمد نصار')).people]) expect(p).toMatchObject({ id: expect.stringMatching(/^••• ••• \d{3}$/), mother: null, hood: null, house_no: null })
    for (const e of (await look('محمد', 'findEmployees')).rows) expect(e).toMatchObject({ id: null, grade: null, start: null })
    expect(await entries()).toEqual([])
    const byId = await look('400000001')
    expect(JSON.stringify(byId.people)).not.toContain('400000001')
    await look('40000')
    expect(await entries()).toEqual([['search', '••• ••• 001 · نتيجة واحدة', '••• ••• 001'], ['search', expect.stringMatching(/^•••000 · /), null]])
  })

  it('counts whoever is looked up by ID, or alone in the results, as opened', async () => {
    const all = await db.execute(sql`select id::text from registry.people order by rid limit 45`) as unknown as { rows: { id: string }[] }
    const ids = all.rows.map(r => r.id.padStart(9, '0'))
    for (const id of ids.slice(0, 20)) expect((await find(id, {}, 'clerk')).status).toBe(200)
    for (const id of ids.slice(20, 40)) expect((await find(id, { preview: true }, 'clerk')).status).toBe(200)
    await ask('view', { rid: await ridOf(ids[0]) }, 'clerk') // found, then opened: once
    await find('999999999', {}, 'clerk') // nobody
    expect((await find(ids[40], {}, 'clerk')).error).toBe('unusual')
    await db.delete(log)
    for (const id of ids.slice(0, 40)) await ask('lookupIds', { ids: [id] }, 'hr')
    expect((await ask('lookupIds', { ids: [ids[40]] }, 'hr')).error).toBe('unusual')
  })

  it('gives no answer that it cannot log', async () => {
    const rid = await ridOf('400000001')
    await pglite.exec('alter table app.log rename to log_away')
    try {
      for (const [name, body] of [['find', REQUESTS[0][1]], ['household', { rid, offset: 0 }], ['family', { rid }], ['lookupIds', { ids: ['400000001'] }]] as const) {
        const r = await ask(name, body)
        expect([name, r.status, r.text]).toEqual([name, 500, '{"error":"failed"}'])
      }
    } finally {
      await pglite.exec('alter table app.log_away rename to log')
    }
  })

  it('locks whoever opens more than 40 people in an hour, even all at once; an admin only alerts', async () => {
    const rids = ((await find('شعث', { limit: 100 })).data as { rids: number[] }).rids
    for (let i = 0; i < 3; i++) await ask('household', { rid: rids[0], offset: 0 }, 'clerk') // the same person counts once
    const many = await Promise.all(rids.slice(0, 45).map(rid => ask('household', { rid, offset: 0 }, 'clerk')))
    expect(many.filter(r => r.status === 200).length).toBe(40)
    expect(many.filter(r => r.error === 'unusual').length).toBe(1)
    expect(many.every(r => r.status === 200 || r.status === 401)).toBe(true)
    expect((await signIn('clerk.one')).data).toEqual({ ok: false, error: 'locked', reason: 'unusual' })
    await Promise.all(rids.slice(0, 45).map(rid => ask('view', { rid })))
    expect((await ask('session', {})).status).toBe(200)
    const alerts = (await post<Entry[]>('alerts', {}, cookies.admin)).data
    expect(alerts.map(a => [a.userName, a.text])).toEqual([
      ['مستخدم admin', 'اطّلع على 41 سجلًا خلال ساعة واحدة. الحد المعتاد أقل من 40.'],
      ['مستخدم clerk', 'اطّلع على 41 سجلًا خلال ساعة واحدة، فقُفل الحساب تلقائيًا. الحد المعتاد أقل من 40.'],
    ])
    // Unlocked by the admin: the hour that locked the account does not lock it again.
    await ask('updateUser', { id: users.clerk.id, locked: false })
    cookies.clerk = (await signIn('clerk.one')).cookie
    expect((await ask('view', { rid: rids[50] }, 'clerk')).status).toBe(200)
  })

  it('opens nothing for a request that was already on its way when the account was locked', async () => {
    const me = users.clerk
    await db.update(user).set({ lockedReason: 'unusual' }).where(eq(user.id, me.id))
    await expect(createLog(db, 'key').record(me, { action: 'view', text: 'x', seen: true })).rejects.toThrow(LockedOut)
    expect(await entries()).toEqual([])
  })

  it('stops sending at the hour’s and the day’s limit, whichever request is used, with one alert', async () => {
    const { hour, day } = ROWS.clerk
    const spent = (rows: number, hoursAgo = 0) => db.insert(usage).values({ userId: users.clerk.id, hour: sql`date_trunc('hour', now()) - ${hoursAgo} * interval '1 hour'`, rows })
      .onConflictDoUpdate({ target: [usage.userId, usage.hour], set: { rows } })
    await spent(hour - 100)
    expect((await find('شعث', { limit: 100 }, 'clerk')).status).toBe(200)
    for (const [name, body] of [['find', { ...REQUESTS[0][1], preview: true }], ['find', REQUESTS[0][1]], ['people', { rids: [1] }], ['family', { rid: 1 }]] as const) {
      expect([name, await ask(name, body, 'clerk')]).toMatchObject([name, { status: 429, error: 'too-many', message: expect.stringContaining('5,000 سجل في الساعة') }])
    }
    // What was refused is not counted.
    expect((await db.select({ rows: usage.rows }).from(usage).where(eq(usage.userId, users.clerk.id)))).toEqual([{ rows: hour }])
    expect((await ask('find', REQUESTS[0][1], 'hr')).status).toBe(200) // others go on
    await spent(0)
    await spent(day, 5)
    expect((await find('شعث', {}, 'clerk')).message).toContain('20,000 سجل في 24 ساعة')
    await spent(0, 5)
    await spent(day, 30)
    expect((await find('شعث', {}, 'clerk')).status).toBe(200)
    expect((await post<Entry[]>('alerts', {}, cookies.admin)).data.map(a => a.text)).toEqual(['بلغ حد السجلات المرسلة إليه (5,000 سجل في الساعة)، فأُوقف الإرسال مؤقتًا.'])
  })

  it('takes from the screen only copies, prints and files, within the role', async () => {
    const file = { name: 'x.xlsx', count: 500, format: 'xlsx', masked: true }
    const put = (role: Role, body: object) => ask('log', { text: 'نتائج', ...body }, role)
    expect((await put('hr', { action: 'export', file })).status).toBe(200)
    expect((await put('hr', { action: 'export', file: { ...file, count: 501 } })).status).toBe(403)
    expect((await put('clerk', { action: 'export', file: { ...file, count: 1 } })).status).toBe(403)
    expect((await put('clerk', { action: 'print', id: '400000001', file: { ...file, count: 1, format: 'print' } })).status).toBe(200)
    expect((await put('clerk', { action: 'print', file: { ...file, count: 6, format: 'print' } })).status).toBe(403)
    for (const bad of [{ action: 'alert' }, { action: 'view' }, { action: 'export' }, { action: 'copy', id: '12' }, { action: 'copy', text: 'س'.repeat(301) }]) expect([bad, (await put('admin', bad)).status]).toEqual([bad, 400])
    // «سجل التصدير»: one's own, or everyone's for the admin.
    const files = async (role: Role) => (await post<LogPage>('files', { since: 0, offset: 0, limit: 50, user: users.clerk.id }, cookies[role])).data
    expect((await files('hr')).entries.map(e => [e.user, e.file])).toEqual([[users.hr.id, file]])
    expect((await files('admin')).total).toBe(2)
  })

  it('is read by day, user, action and person, newest first, without the hash', async () => {
    await find('نصار', {}, 'clerk')
    await find('400000001', {}, 'hr')
    await find('400000002', {}, 'hr')
    const now = Date.now()
    const read = async (more: object = {}) => (await post<LogPage>('readLog', { from: now - 3600_000, to: now + 60_000, offset: 0, limit: 50, ...more }, cookies.admin)).data
    const all = await read()
    expect(all.entries.map(e => e.userName)).toEqual(['مستخدم hr', 'مستخدم hr', 'مستخدم clerk'])
    expect(all.entries.every(e => e.idHash === null)).toBe(true)
    expect((await read({ user: users.clerk.id })).total).toBe(1)
    expect((await read({ action: 'view' })).total).toBe(0)
    expect((await read({ id: '400000002' })).entries.map(e => e.idMask)).toEqual(['••• ••• 002'])
    expect(await read({ offset: 1, limit: 1 })).toMatchObject({ total: 3, entries: [{ idMask: '••• ••• 001' }] })
    expect((await read({ to: now - 1800_000 })).total).toBe(0)
  })

  it('is kept for 365 days', async () => {
    const old = (days: number) => db.insert(log).values({ userId: 'gone', userName: 'سابق', action: 'copy', text: `${days}`, t: new Date(Date.now() - days * 86_400_000) })
    await old(364)
    await old(366)
    await signIn('clerk.one', PASSWORD, '10.9.9.9') // the first try from an address tidies up
    expect((await db.select().from(log)).map(e => e.text)).toEqual(['364'])
  })
})

describe('tries from one address', () => {
  it('end at thirty wrong passwords over all names, without touching more names', async () => {
    const ips = ['2001:db8:1:2::5', '2001:0db8:0001:0002:ffff::1'] // one network
    for (let i = 0; i < ADDRESS_MAX; i++) await signIn(`name.${i}`, 'nope', ips[i % 2])
    const r = await signIn('admin.one', PASSWORD, ips[0])
    expect([r.data, r.cookie]).toEqual([{ ok: false, error: 'tempLocked', until: expect.any(Number) }, ''])
    await signIn('clerk.one', 'nope', ips[1])
    expect((await db.select().from(loginAttempt).where(eq(loginAttempt.username, 'clerk.one'))).length).toBe(0)
    expect((await signIn('admin.one', PASSWORD, '2001:db8:1:3::5')).data).toMatchObject({ ok: true })
    await db.update(loginAttempt).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(loginAttempt.username, 'IP:2001:db8:1:2'))
    expect((await signIn('admin.one', PASSWORD, ips[0])).data).toMatchObject({ ok: true })
  })

  it('cannot be used up by typing an address as the name', async () => {
    for (let i = 0; i < 3; i++) await signIn('IP:10.0.0.7', 'nope', '10.0.0.8')
    await signIn('clerk.one', PASSWORD, '10.0.0.7')
    const tries = await db.select({ failed: loginAttempt.failed }).from(loginAttempt).where(eq(loginAttempt.username, 'IP:10.0.0.7'))
    expect(tries).toEqual([{ failed: 1 }])
  })

  it('do not count when the password is right', async () => {
    for (let i = 0; i < ADDRESS_MAX + 3; i++) expect((await signIn('clerk.one')).data).toMatchObject({ ok: true })
  })
})
