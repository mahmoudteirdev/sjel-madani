// Sign-in and user management on the server. The rules are those of src/auth/accounts.ts; the passwords and
// sessions are Better Auth's.
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { username as usernames } from 'better-auth/plugins'
import { and, asc, eq, isNull, lt, sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { LOCK_MS, MAX_FAILED, normalizeUsername, passwordProblem, type LoginResult, type PublicUser, type Role } from '../src/auth/accounts.ts'
import * as schema from './accounts.schema.ts'
import { account, loginAttempt, session, usage, user } from './accounts.schema.ts'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>
/** A problem the user can read; anything else that goes wrong is a fault of ours. */
export class UserError extends Error {}

export const USERNAME = /^[a-z0-9._-]{3,32}$/
export const MAX_PASSWORD = 128
/** A session ends after an hour without a request; the screens lock sooner (Settings: 2, 5 or 15 minutes). */
const IDLE_S = 3600
/** Wrong passwords from one address in 15 minutes, over all names. An office shares one address, so well above five. */
export const ADDRESS_MAX = 30

export const createAuth = (db: Db, { secret, url }: { secret: string; url: string }) => betterAuth({
  baseURL: url,
  secret,
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  emailAndPassword: { enabled: true, disableSignUp: true, maxPasswordLength: MAX_PASSWORD },
  plugins: [usernames({ displayUsername: false, minUsernameLength: 3, maxUsernameLength: 32, usernameValidator: u => USERNAME.test(u) })],
  user: { additionalFields: { role: { type: 'string', input: false }, mustChange: { type: 'boolean', input: false } } },
  session: { expiresIn: IDLE_S, updateAge: 300 },
  advanced: { cookiePrefix: 'sjel', defaultCookieAttributes: { sameSite: 'strict' } },
  logger: { level: 'error' },
  telemetry: { enabled: false },
})
export type Auth = ReturnType<typeof createAuth>

type Row = typeof user.$inferSelect
type Attempt = Pick<typeof loginAttempt.$inferSelect, 'failed' | 'lockedUntil'> | null

const publicUser = (u: Row, a: Attempt = null): PublicUser => {
  const over = a?.lockedUntil && a.lockedUntil.getTime() <= Date.now() // a finished lock starts a fresh count
  return {
    id: u.id, username: u.username, name: u.name, role: u.role, mustChange: u.mustChange, note: u.note,
    locked: u.lockedReason && { reason: u.lockedReason, at: u.lockedAt!.getTime() },
    failed: a && !over && !a.lockedUntil ? a.failed : 0, lockedUntil: over ? null : a?.lockedUntil?.getTime() ?? null,
    createdAt: u.createdAt.getTime(), lastLogin: u.lastLogin?.getTime() ?? null,
  }
}

export async function listUsers(db: Db): Promise<PublicUser[]> {
  const rows = await db.select().from(user).leftJoin(loginAttempt, eq(loginAttempt.username, user.username)).orderBy(asc(user.createdAt))
  return rows.map(r => publicUser(r.user, r.login_attempt))
}

export async function findUser(db: Db, id: string): Promise<PublicUser | null> {
  const [u] = await db.select().from(user).where(eq(user.id, id))
  return u ? publicUser(u) : null
}

/**
 * One entry per address; for IPv6 per network (the first half), since one visitor has the whole of it. In capitals,
 * which no typed name keeps (normalizeUsername), so nobody can use up the tries of someone else's address.
 */
function addressKey(ip: string | null) {
  if (!ip?.includes(':') || ip.includes('.')) return `IP:${ip?.replace(/^.*:/, '') ?? '?'}`
  const [head, tail] = ip.toLowerCase().split('::').map(s => (s ? s.split(':') : []))
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head
  return `IP:${groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':')}`
}

/** What is no longer needed goes, so the tables stay small whoever knocks: old counts, ended sessions, the log after 365 days. */
async function tidy(db: Db) {
  await db.delete(loginAttempt).where(lt(loginAttempt.at, sql`now() - interval '1 day'`))
  await db.delete(session).where(lt(session.expiresAt, sql`now()`))
  await db.delete(usage).where(lt(usage.hour, sql`now() - interval '2 days'`))
  await db.execute(sql`select app.prune_log()`)
}

/**
 * Checks a username and password; `cookies` holds the new session. Every try is counted before the password is
 * looked at, so many tries sent at once get no more than the five. A locked account is told so only when the
 * password is right.
 */
export async function login(db: Db, auth: Auth, { headers, ip }: { headers: Headers; ip: string | null }, name: string, password: string): Promise<{ result: LoginResult; cookies: string[] }> {
  // The address first: past its limit no name is touched, so one visitor cannot go on locking other people's accounts.
  const address = addressKey(ip)
  const over = sql`${loginAttempt.lockedUntil} <= now()`
  const end = sql`now() + ${LOCK_MS} * interval '1 millisecond'`
  const [a] = await db.insert(loginAttempt).values({ username: address, failed: 1, lockedUntil: end }).onConflictDoUpdate({
    target: loginAttempt.username,
    set: { failed: sql`case when ${over} then 1 else least(${loginAttempt.failed} + 1, 1000) end`, lockedUntil: sql`case when ${over} then ${end} else ${loginAttempt.lockedUntil} end`, at: sql`now()` },
  }).returning()
  if (a.failed > ADDRESS_MAX) return { result: { ok: false, error: 'tempLocked', until: a.lockedUntil!.getTime() }, cookies: [] }
  if (a.failed === 1) await tidy(db)

  const username = normalizeUsername(name)
  if (!USERNAME.test(username)) return { result: { ok: false, error: 'wrong', left: MAX_FAILED - 1 }, cookies: [] }
  const { failed, lockedUntil: until } = loginAttempt
  const [n] = await db.insert(loginAttempt).values({ username, failed: 1 }).onConflictDoUpdate({
    target: loginAttempt.username,
    set: {
      failed: sql`case when ${until} <= now() then 1 else least(${failed} + 1, 100) end`,
      lockedUntil: sql`case when ${until} <= now() then null when ${until} is null and ${failed} + 1 >= ${MAX_FAILED} then now() + ${LOCK_MS} * interval '1 millisecond' else ${until} end`,
      at: sql`now()`,
    },
  }).returning()
  const tempLocked = { ok: false, error: 'tempLocked', until: n.lockedUntil?.getTime() ?? 0 } as const
  if (n.failed > MAX_FAILED) return { result: tempLocked, cookies: [] }

  let signedIn
  try {
    signedIn = await auth.api.signInUsername({ body: { username, password }, headers, returnHeaders: true })
  } catch (e) {
    if ((e as { statusCode?: number }).statusCode !== 401 && password.length <= MAX_PASSWORD) throw e
    return { result: n.lockedUntil ? tempLocked : { ok: false, error: 'wrong', left: MAX_FAILED - n.failed }, cookies: [] }
  }
  // The password is right: the count of this name starts again, and this try no longer counts against the address.
  await db.delete(loginAttempt).where(eq(loginAttempt.username, username))
  await db.update(loginAttempt).set({ failed: sql`greatest(${loginAttempt.failed} - 1, 1)` }).where(eq(loginAttempt.username, address))
  const id = signedIn.response.user.id
  const [u] = await db.update(user).set({ lastLogin: new Date() }).where(and(eq(user.id, id), isNull(user.lockedReason))).returning()
  if (!u) {
    await db.delete(session).where(eq(session.userId, id))
    return { result: { ok: false, error: 'locked', reason: (await findUser(db, id))?.locked?.reason ?? 'admin' }, cookies: [] }
  }
  return { result: { ok: true, user: publicUser(u) }, cookies: signedIn.headers.getSetCookie() }
}

const passwordHash = async (auth: Auth, password: string) => {
  const problem = passwordProblem(password) ?? (password.length > MAX_PASSWORD ? `كلمة المرور ${MAX_PASSWORD} حرفًا على الأكثر.` : null)
  if (problem) throw new UserError(problem)
  return (await auth.$context).password.hash(password)
}
const fullName = (s: string) => {
  if (!s.trim()) throw new UserError('اكتب الاسم الكامل.')
  return s.trim()
}

export interface NewUser { username: string; name: string; role: Role; password: string; mustChange: boolean }

export async function createUser(db: Db, auth: Auth, input: NewUser): Promise<PublicUser> {
  const username = normalizeUsername(input.username)
  if (!USERNAME.test(username)) throw new UserError('اسم المستخدم من 3 إلى 32 حرفًا لاتينيًا صغيرًا أو رقمًا أو . _ -')
  const name = fullName(input.name)
  const password = await passwordHash(auth, input.password)
  return db.transaction(async tx => {
    const id = crypto.randomUUID()
    const [u] = await tx.insert(user).values({ id, username, name, role: input.role, mustChange: input.mustChange, email: `${id}@users.invalid` })
      .onConflictDoNothing({ target: user.username }).returning()
    if (!u) throw new UserError('اسم المستخدم مستخدم من قبل.')
    await tx.insert(account).values({ id: crypto.randomUUID(), userId: id, accountId: id, providerId: 'credential', password })
    return publicUser(u)
  })
}

/** The user's own new password, after an admin set one. Their other sessions end. */
export async function changePassword(db: Db, auth: Auth, id: string, password: string, sessionId: string): Promise<PublicUser> {
  const hash = await passwordHash(auth, password)
  return db.transaction(async tx => {
    await tx.update(account).set({ password: hash }).where(eq(account.userId, id))
    await tx.delete(session).where(and(eq(session.userId, id), sql`${session.id} <> ${sessionId}`))
    const [u] = await tx.update(user).set({ mustChange: false }).where(eq(user.id, id)).returning()
    return publicUser(u)
  })
}

export interface UserPatch { name?: string; role?: Role; note?: string; locked?: boolean; password?: string }

/** Admin changes. The last active admin cannot be demoted or locked: nobody could then manage the accounts. */
export async function adminUpdate(db: Db, auth: Auth, by: string, id: string, patch: UserPatch): Promise<PublicUser> {
  const name = patch.name === undefined ? undefined : fullName(patch.name)
  const hash = patch.password === undefined ? undefined : await passwordHash(auth, patch.password)
  return db.transaction(async tx => {
    // The active admins stay held until this change is done, so two admins cannot demote each other at once.
    const admins = await tx.select({ id: user.id }).from(user).where(and(eq(user.role, 'admin'), isNull(user.lockedReason))).orderBy(asc(user.id)).for('update')
    const [u] = await tx.select().from(user).where(eq(user.id, id)).for('update')
    if (!u) throw new UserError('المستخدم غير موجود.')
    const losesAdmin = admins.some(a => a.id === id) && ((patch.role && patch.role !== 'admin') || patch.locked === true)
    if (losesAdmin && admins.length <= 1) throw new UserError('لا يمكن إيقاف آخر مدير نشط: لن يبقى من يدير الحسابات.')
    if (patch.locked === true && id === by) throw new UserError('لا يمكنك قفل حسابك.')
    if (hash) await tx.update(account).set({ password: hash }).where(eq(account.userId, id))
    if (hash || patch.locked === false) await tx.delete(loginAttempt).where(eq(loginAttempt.username, u.username))
    if (hash || patch.locked) await tx.delete(session).where(eq(session.userId, id))
    const [after] = await tx.update(user).set({
      name, role: patch.role, note: patch.note, updatedAt: new Date(),
      ...(hash && { mustChange: true }),
      ...(patch.locked === undefined ? {} : patch.locked ? { lockedReason: 'admin' as const, lockedAt: new Date() } : { lockedReason: null, lockedAt: null }),
    }).where(eq(user.id, id)).returning()
    const [a] = await tx.select().from(loginAttempt).where(eq(loginAttempt.username, u.username))
    return publicUser(after, a)
  })
}
