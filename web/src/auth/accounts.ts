// Accounts and roles (Phase 2, tasks 1–2), kept on this device only. This is a login gate: the index itself is not
// encrypted, so someone with access to this computer and the browser's developer tools can still read it.
// Passwords are stored as PBKDF2-SHA-256 hashes with a random salt, never in plain text.

export type Role = 'clerk' | 'hr' | 'admin'
export const ROLES: Role[] = ['clerk', 'hr', 'admin']
export const ROLE_TEXT: Record<Role, string> = { clerk: 'موظف شباك', hr: 'شؤون موظفين', admin: 'مدير النظام' }

/** What a role may do beyond searching citizens, opening a card, copying an ID and printing a card (everyone). */
export type Permission = 'household' | 'employees' | 'bulk' | 'export' | 'admin'
const GRID: Record<Permission, Role[]> = {
  household: ['clerk', 'admin'], // سكان المنزل وروابط العائلة
  employees: ['hr', 'admin'], // دليل الموظفين وبيانات العمل
  bulk: ['hr', 'admin'], // البحث الجماعي
  export: ['hr', 'admin'], // تصدير القوائم (الحدود في export.ts) وطباعة كشف المنزل
  admin: ['admin'], // المستخدمون، سجل الاطلاع، كشف التكرار، المؤشرات، تحديث الفهرس
}
export const can = (role: Role | undefined, p: Permission) => role !== undefined && GRID[p].includes(role)

/** The permission a screen (TopBar's Screen) needs; the others are open to every role. */
const NEEDS: Partial<Record<string, Permission>> = {
  employees: 'employees', bulk: 'bulk', exports: 'export', household: 'household', family: 'household', dups: 'admin', metrics: 'admin', admin: 'admin',
}
export const canSee = (role: Role, s: string) => { const p = NEEDS[s]; return p === undefined || can(role, p) }

/** locked: by an admin, or automatically after unusual activity; until an admin unlocks it. */
export interface User {
  id: string
  username: string
  name: string
  role: Role
  salt: string
  hash: string
  /** Set by an admin (new account or reset password): the user picks their own at the next login. */
  mustChange: boolean
  locked: { reason: 'admin' | 'unusual'; at: number } | null
  /** Failed logins in a row, and the end of the 15-minute lock that follows the fifth. */
  failed: number
  lockedUntil: number | null
  createdAt: number
  lastLogin: number | null
  note: string
}
/** What the screens get: never the hash or the salt. */
export type PublicUser = Omit<User, 'salt' | 'hash'>

export const MAX_FAILED = 5
export const LOCK_MS = 15 * 60_000
export const MIN_PASSWORD = 8
const ITERATIONS = 210_000
const KEY = 'sjel.users'

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

export async function hashPassword(password: string, salt = b64(crypto.getRandomValues(new Uint8Array(16)))) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: ITERATIONS }, key, 256)
  return { salt, hash: b64(bits) }
}

/** Compares in constant time, so the time taken says nothing about how much of the hash matched. */
const sameHash = (a: string, b: string) => {
  let d = a.length ^ b.length
  for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

export function loadUsers(): User[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? (v as User[]) : []
  } catch {
    return []
  }
}
const saveUsers = (users: User[]) => localStorage.setItem(KEY, JSON.stringify(users))
export const publicUser = ({ salt: _s, hash: _h, ...u }: User): PublicUser => u
export const listUsers = () => loadUsers().map(publicUser)

const update = (id: string, f: (u: User) => User) => {
  const users = loadUsers()
  const i = users.findIndex(u => u.id === id)
  if (i < 0) throw new Error('المستخدم غير موجود.')
  users[i] = f(users[i])
  saveUsers(users)
  return publicUser(users[i])
}

export const normalizeUsername = (s: string) => s.trim().toLowerCase()

export function passwordProblem(password: string): string | null {
  return password.length < MIN_PASSWORD ? `كلمة المرور ${MIN_PASSWORD} أحرف على الأقل.` : null
}

/** signedIn: the account is created by the person who will use it now (the first admin), so this is their first sign-in. */
export async function createUser(input: { username: string; name: string; role: Role; password: string; mustChange: boolean; signedIn?: boolean }, now = Date.now()) {
  const username = normalizeUsername(input.username)
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error('اسم المستخدم من 3 إلى 32 حرفًا لاتينيًا صغيرًا أو رقمًا أو . _ -')
  if (!input.name.trim()) throw new Error('اكتب الاسم الكامل.')
  const problem = passwordProblem(input.password)
  if (problem) throw new Error(problem)
  const users = loadUsers()
  if (users.some(u => u.username === username)) throw new Error('اسم المستخدم مستخدم من قبل.')
  const user: User = {
    id: crypto.randomUUID(), username, name: input.name.trim(), role: input.role, ...(await hashPassword(input.password)),
    mustChange: input.mustChange, locked: null, failed: 0, lockedUntil: null, createdAt: now, lastLogin: input.signedIn ? now : null, note: '',
  }
  saveUsers([...users, user])
  return publicUser(user)
}

const unknownFailures = new Map<string, number>()

export type LoginResult =
  | { ok: true; user: PublicUser }
  | { ok: false; error: 'wrong'; left: number }
  | { ok: false; error: 'tempLocked'; until: number }
  | { ok: false; error: 'locked'; reason: 'admin' | 'unusual' }

/**
 * Checks a username and password. An unknown username gives the same answer as a wrong password. The fifth wrong
 * password in a row locks the account for 15 minutes; a lock by an admin or after unusual activity lasts until an
 * admin unlocks it.
 */
export async function login(username: string, password: string, now = Date.now()): Promise<LoginResult> {
  const name = normalizeUsername(username)
  const user = loadUsers().find(u => u.username === name)
  if (!user) {
    // The same work and the same countdown as for a real account, so the answer does not tell which names exist.
    await hashPassword(password)
    const n = (unknownFailures.get(name) ?? 0) + 1
    unknownFailures.set(name, n >= MAX_FAILED ? 0 : n)
    return n >= MAX_FAILED ? { ok: false, error: 'tempLocked', until: now + LOCK_MS } : { ok: false, error: 'wrong', left: MAX_FAILED - n }
  }
  if (user.locked) return { ok: false, error: 'locked', reason: user.locked.reason }
  if (user.lockedUntil && user.lockedUntil > now) return { ok: false, error: 'tempLocked', until: user.lockedUntil }
  const { hash } = await hashPassword(password, user.salt)
  if (!sameHash(hash, user.hash)) {
    const failed = (user.lockedUntil ? 0 : user.failed) + 1
    const lockNow = failed >= MAX_FAILED
    update(user.id, u => ({ ...u, failed: lockNow ? 0 : failed, lockedUntil: lockNow ? now + LOCK_MS : null }))
    return lockNow ? { ok: false, error: 'tempLocked', until: now + LOCK_MS } : { ok: false, error: 'wrong', left: MAX_FAILED - failed }
  }
  return { ok: true, user: update(user.id, u => ({ ...u, failed: 0, lockedUntil: null, lastLogin: now })) }
}

/** The user's own new password (after an admin set one, or from the account menu). */
export async function changePassword(id: string, password: string) {
  const problem = passwordProblem(password)
  if (problem) throw new Error(problem)
  const h = await hashPassword(password)
  return update(id, u => ({ ...u, ...h, mustChange: false }))
}

const activeAdmins = (users: User[]) => users.filter(u => u.role === 'admin' && !u.locked)

/** Admin changes. The last active admin cannot be demoted or locked: nobody could then manage the accounts. */
export async function adminUpdate(by: string, id: string, patch: { name?: string; role?: Role; note?: string; locked?: boolean; password?: string }, now = Date.now()) {
  const users = loadUsers()
  const user = users.find(u => u.id === id)
  if (!user) throw new Error('المستخدم غير موجود.')
  const losesAdmin = user.role === 'admin' && !user.locked && ((patch.role && patch.role !== 'admin') || patch.locked === true)
  if (losesAdmin && activeAdmins(users).length <= 1) throw new Error('لا يمكن إيقاف آخر مدير نشط: لن يبقى من يدير الحسابات.')
  if (patch.locked === true && id === by) throw new Error('لا يمكنك قفل حسابك.')
  if (patch.name !== undefined && !patch.name.trim()) throw new Error('اكتب الاسم الكامل.')
  if (patch.password !== undefined) {
    const problem = passwordProblem(patch.password)
    if (problem) throw new Error(problem)
  }
  const h = patch.password === undefined ? null : await hashPassword(patch.password)
  return update(id, u => ({
    ...u,
    ...(patch.name === undefined ? {} : { name: patch.name.trim() }),
    ...(patch.role === undefined ? {} : { role: patch.role }),
    ...(patch.note === undefined ? {} : { note: patch.note }),
    ...(patch.locked === undefined ? {} : patch.locked ? { locked: { reason: 'admin' as const, at: now } } : { locked: null, failed: 0, lockedUntil: null }),
    ...(h ? { ...h, mustChange: true, failed: 0, lockedUntil: null } : {}),
  }))
}

/** After unusual activity: locked until an admin unlocks it. Admins are never locked this way (see log.ts). */
export const lockForUnusual = (id: string, now = Date.now()) => update(id, u => ({ ...u, locked: { reason: 'unusual', at: now } }))

export const findUser = (id: string) => {
  const u = loadUsers().find(x => x.id === id)
  return u ? publicUser(u) : null
}
