// Accounts and roles (Phase 2, tasks 1–2): the rules and texts the screens and the server share. The accounts
// themselves are on the server (server/accounts.ts), which checks every request; the screens only hide what it refuses.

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
  admin: ['admin'], // المستخدمون، سجل الاطلاع، كشف التكرار، المؤشرات، بيانات السجل
}
export const can = (role: Role | undefined, p: Permission) => role !== undefined && GRID[p].includes(role)
/** The most records a role may export in one file (0: none), and the most the server sends it at once. */
export const exportLimit = (role: Role) => (role === 'admin' ? 50_000 : role === 'hr' ? 500 : 0)

/** The permission a screen (TopBar's Screen) needs; the others are open to every role. */
const NEEDS: Partial<Record<string, Permission>> = {
  employees: 'employees', bulk: 'bulk', exports: 'export', household: 'household', family: 'household', dups: 'admin', metrics: 'admin', admin: 'admin',
}
export const canSee = (role: Role, s: string) => { const p = NEEDS[s]; return p === undefined || can(role, p) }

export interface PublicUser {
  id: string
  username: string
  name: string
  role: Role
  /** Set by an admin (new account or reset password): the user picks their own at the next login. */
  mustChange: boolean
  /** By an admin, or automatically after unusual activity; until an admin unlocks it. */
  locked: { reason: 'admin' | 'unusual'; at: number } | null
  /** Failed logins in a row, and the end of the 15-minute lock that follows the fifth. */
  failed: number
  lockedUntil: number | null
  createdAt: number
  lastLogin: number | null
  note: string
}

export const MAX_FAILED = 5
export const LOCK_MS = 15 * 60_000
export const MIN_PASSWORD = 8

export const normalizeUsername = (s: string) => s.trim().toLowerCase()

export function passwordProblem(password: string): string | null {
  return password.length < MIN_PASSWORD ? `كلمة المرور ${MIN_PASSWORD} أحرف على الأقل.` : null
}

export type LoginResult =
  | { ok: true; user: PublicUser }
  | { ok: false; error: 'wrong'; left: number }
  | { ok: false; error: 'tempLocked'; until: number }
  | { ok: false; error: 'locked'; reason: 'admin' | 'unusual' }

/** What the sign-in screen says when the server refuses. */
export function loginError(r: Exclude<LoginResult, { ok: true }>, now = Date.now()) {
  if (r.error === 'locked') return r.reason === 'unusual'
    ? 'قُفل الحساب تلقائيًا بعد نشاط غير معتاد. اطلب من مدير النظام فتحه.'
    : 'الحساب مقفل. اطلب من مدير النظام فتحه.'
  if (r.error === 'tempLocked') return `قُفل الحساب بعد محاولات خاطئة متتالية. حاول بعد ${Math.max(1, Math.ceil((r.until - now) / 60_000))} دقيقة.`
  return `اسم المستخدم أو كلمة المرور غير صحيحة. ${r.left === 1 ? 'بقيت محاولة واحدة' : r.left === 2 ? 'بقيت محاولتان' : `بقيت ${r.left} محاولات`} قبل قفل الحساب 15 دقيقة.`
}
