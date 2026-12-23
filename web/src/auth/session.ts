// Who is signed in, in this tab (sessionStorage: gone when the tab closes), and the idle lock (its minutes are set by
// the admin). This only says what to show: the server has the real session, and ends it when the screen locks.
import { createContext, useCallback, useContext } from 'react'
import { can, type Permission, type PublicUser } from './accounts.ts'
import { getDevice } from '../ui/settings.ts'

export const idleMs = () => getDevice().idleMinutes * 60_000
const KEY = 'sjel.session'
/** The last activity in any tab, so a tab left in the background does not end the session of the one in use. */
const ACTIVE = 'sjel.active'

/** sid: marks this sign-in's browser history entries, so Back never shows what the previous user had open. */
export interface Session { user: PublicUser; locked: boolean; sid: string }

let me: PublicUser | null = null
/** The user signed in and not locked, or null. */
export const signedIn = () => me

/** The user of this tab after a reload, and whether the session is locked. Null when nobody is signed in. */
export function loadSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null
    if (!s) return null
    const locked = s.locked || idleFor(s.user.id) > idleMs()
    me = locked ? null : s.user
    return { ...s, locked }
  } catch {
    return null
  }
}

export function saveSession(s: Session) {
  me = s.locked ? null : s.user
  sessionStorage.setItem(KEY, JSON.stringify(s))
}

export function endSession() {
  me = null
  sessionStorage.removeItem(KEY)
}

/** Activity: moves the idle deadline. */
export const touchSession = (id: string) => localStorage.setItem(ACTIVE, JSON.stringify({ id, at: Date.now() }))
/** Locked or signed out here: the user's other tabs lock too. */
export const stopActivity = () => localStorage.removeItem(ACTIVE)

/** How long the user has done nothing. Forever, once someone else is active on this computer. */
export function idleFor(id: string) {
  try {
    const a = JSON.parse(localStorage.getItem(ACTIVE) ?? 'null') as { id: string; at: number } | null
    return a?.id === id ? Date.now() - a.at : Infinity
  } catch {
    return Infinity
  }
}

/** The signed-in user, for the screens. Rendered only inside a session, so always set there. */
export const UserContext = createContext<PublicUser | null>(null)
export const useUser = () => useContext(UserContext)!
export const useCan = () => {
  const role = useContext(UserContext)?.role
  return useCallback((p: Permission) => can(role, p), [role])
}
