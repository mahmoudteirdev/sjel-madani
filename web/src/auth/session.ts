// The signed-in user of this tab (sessionStorage: gone when the tab closes) and the idle lock (its minutes are set by the admin).
import { createContext, useCallback, useContext } from 'react'
import { can, findUser, type Permission, type PublicUser } from './accounts.ts'
import { getDevice } from '../ui/settings.ts'

export const idleMs = () => getDevice().idleMinutes * 60_000
const KEY = 'sjel.session'

/** sid: marks this sign-in's browser history entries, so Back never shows what the previous user had open. */
interface Stored { id: string; sid: string; last: number }

/** The user of this tab, and whether the session is locked by inactivity. Null when nobody is signed in. */
export interface Session { user: PublicUser; locked: boolean; sid: string }
export function loadSession(now = Date.now()): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Stored | null
    const user = s && findUser(s.id)
    if (!s || !user || user.locked) { endSession(); return null }
    return { user, locked: now - s.last > idleMs(), sid: s.sid }
  } catch {
    return null
  }
}

export function startSession(id: string, now = Date.now()) {
  const sid = crypto.randomUUID()
  sessionStorage.setItem(KEY, JSON.stringify({ id, sid, last: now } satisfies Stored))
  return sid
}
export const endSession = () => sessionStorage.removeItem(KEY)

/** Activity: moves the idle deadline. */
export function touchSession(now = Date.now()) {
  const raw = sessionStorage.getItem(KEY)
  if (!raw) return
  const s = JSON.parse(raw) as Stored
  sessionStorage.setItem(KEY, JSON.stringify({ ...s, last: now }))
}

export const idleFor = (now = Date.now()) => {
  const raw = sessionStorage.getItem(KEY)
  return raw ? now - (JSON.parse(raw) as Stored).last : Infinity
}

/** The signed-in user, for the screens. Rendered only inside a session, so always set there. */
export const UserContext = createContext<PublicUser | null>(null)
export const useUser = () => useContext(UserContext)!
export const useCan = () => {
  const role = useContext(UserContext)?.role
  return useCallback((p: Permission) => can(role, p), [role])
}
