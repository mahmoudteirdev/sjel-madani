// The access log as the screens use it: audit() adds an entry for the signed-in user. If the entry makes the
// account lock for unusual activity, the app is told at once and signs the user out.
import type { PublicUser } from './accounts.ts'
import { logAction, type Action } from './log.ts'

let current: PublicUser | null = null
let lockedOut: (() => void) | null = null

export function setAuditUser(user: PublicUser | null, onLockedOut: (() => void) | null = null) {
  current = user
  lockedOut = onLockedOut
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
