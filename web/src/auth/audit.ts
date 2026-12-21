// The access log as the screens use it: audit() adds an entry for the signed-in user. If the entry makes the
// account lock for unusual activity, the app is told at once and signs the user out.
import type { PublicUser } from './accounts.ts'
import { logAction, type Action, type FileInfo } from './log.ts'

let current: PublicUser | null = null
let lockedOut: (() => void) | null = null

export function setAuditUser(user: PublicUser | null, onLockedOut: (() => void) | null = null) {
  current = user
  lockedOut = onLockedOut
}

/** The user signed in and not locked, or null. */
export const signedIn = () => current

/** A file or a print about to leave the app. Awaited and never skipped: if it cannot be logged, it must not go out. */
export async function auditFile(action: 'export' | 'print', text: string, file: FileInfo, id: string | null = null) {
  if (!current) throw new Error('الجلسة مقفلة.')
  await logAction(current, action, text, id, Date.now(), file)
}

/** id: the full national ID the entry is about (stored masked and hashed), if any. */
let last = { key: '', t: 0 }

export function audit(action: Exclude<Action, 'alert'>, text: string, id: string | null = null) {
  const user = current
  if (!user) return
  // The same entry again within a moment is one action seen twice (a screen drawn again), not a new one.
  const key = `${user.id}|${action}|${text}|${id}`
  const now = Date.now()
  if (key === last.key && now - last.t < 2000) return
  last = { key, t: now }
  logAction(user, action, text, id).then(
    locked => { if (locked && current?.id === user.id) lockedOut?.() },
    e => console.error('access log', e),
  )
}
