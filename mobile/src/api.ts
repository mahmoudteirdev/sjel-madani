// The server, as the app uses it: the same requests as the website (web/src/db/client.ts). A phone has no browser to
// keep the session, so the app reads it from the answer, stores it encrypted, and sends it with each request.
import * as SecureStore from 'expo-secure-store'
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import type { LoginResult, PublicUser } from '@web/auth/accounts.ts'
import { TEXT, type EmployeeDetail, type EmployeesResponse, type Ended, type Family, type FindResponse, type GovCount, type IndexStats, type PersonRow } from '@web/db/protocol.ts'

// While developing, EXPO_PUBLIC_SERVER points the app at the demo server; a release only knows the site.
const SERVER = (__DEV__ && process.env.EXPO_PUBLIC_SERVER) || 'https://sjel-madani.vercel.app'
const TIMEOUT_MS = 60_000
const KEY = 'session'
/** As on the website: the session ends after five minutes without a touch, in the app or away from it. */
const IDLE_MS = 5 * 60_000
const ACTIVE = 'active'

interface Session { user: PublicUser; cookie: string }
interface State { session: Session | null; notice: string | null }

const read = (): Session | null => {
  try { return JSON.parse(SecureStore.getItem(KEY) ?? 'null') } catch { return null }
}
let state: State = { session: read(), notice: null }
const listeners = new Set<() => void>()
function set(session: Session | null, notice: string | null = null) {
  state = { session, notice }
  if (session) SecureStore.setItem(KEY, JSON.stringify(session))
  else SecureStore.deleteItemAsync(KEY).catch(() => {})
  for (const l of listeners) l()
}
/** Who is signed in, and why the last session ended. */
export const useSession = () => useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => state)

const ENDED: Record<Ended, string> = {
  'signed-out': 'انتهت الجلسة. سجّل الدخول من جديد.',
  unusual: 'قُفل الحساب تلقائيًا بعد نشاط غير معتاد. اطلب من مدير النظام فتحه.',
  'must-change': '',
}

// ── The end of an unused session ──
let active = Number(SecureStore.getItem(ACTIVE) ?? 0)
export const touched = () => { active = Date.now() }
const keepActive = () => SecureStore.setItem(ACTIVE, String(active))
/** The phone forgets the session at once; without a connection the server ends it by itself within the hour. */
function leave(notice: string | null = null) {
  const as = state.session
  set(null, notice)
  if (as) send('logout', {}, as).catch(() => {})
}
const leaveIfIdle = () => { if (state.session && Date.now() - active > IDLE_MS) leave('انتهت الجلسة بعد 5 دقائق دون استخدام. سجّل الدخول من جديد.') }
leaveIfIdle() // closing the app and opening it again is no way around it
setInterval(leaveIfIdle, 10_000)
AppState.addEventListener('change', s => { if (s === 'active') leaveIfIdle(); else keepActive() })

/** The session cookie of an answer: undefined when it sets none. */
function cookieOf(res: Response): string | undefined {
  return /(?:^|[,\s])((?:__Secure-)?sjel\.session_token=[^;,\s]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1]
}

async function send<T>(name: string, body: object, as: Session | null): Promise<{ data: T; cookie?: string }> {
  let res: Response
  let answer: { data?: unknown; error?: string; message?: string }
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS)
  try {
    res = await fetch(`${SERVER}/api/${name}`, {
      method: 'POST', body: JSON.stringify(body), signal: stop.signal, credentials: 'omit',
      headers: { 'content-type': 'application/json', ...(as && { cookie: as.cookie, 'x-sjel-user': as.user.id }) },
    })
    answer = await res.json()
  } catch {
    throw new Error(TEXT.offline)
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 200) return { data: answer.data as T, cookie: cookieOf(res) }
  const why = answer.error ?? 'failed'
  // An answer to an earlier session says nothing about the one that is open now.
  if (as && as.user.id === state.session?.user.id && as.cookie === state.session.cookie) {
    if (why === 'must-change') set({ ...as, user: { ...as.user, mustChange: true } })
    else if (res.status === 401) set(null, ENDED[why as Ended] ?? ENDED['signed-out'])
  }
  throw new Error(answer.message ?? TEXT[why] ?? TEXT.failed)
}

async function call<T>(name: string, body: object = {}): Promise<T> {
  const as = state.session
  if (!as) throw new Error(TEXT['signed-out'])
  const { data, cookie } = await send<T>(name, body, as)
  if (cookie && cookie !== as.cookie && state.session?.cookie === as.cookie) set({ ...state.session, cookie })
  return data
}

export const api = {
  login: async (username: string, password: string): Promise<LoginResult> => {
    const { data, cookie } = await send<LoginResult>('login', { username, password }, null)
    if (data.ok) {
      if (!cookie) throw new Error(TEXT.failed)
      touched()
      keepActive()
      set({ user: data.user, cookie })
    }
    return data
  },
  logout: () => leave(),
  password: async (password: string) => {
    const user = await call<PublicUser>('password', { password })
    if (state.session) set({ ...state.session, user })
  },
  stats: () => call<IndexStats>('stats'),
  /** gov: null = غير مسجّلة، undefined = كل المحافظات. */
  find: (query: string, smart: boolean, offset: number, gov?: number | null) => call<FindResponse>('find', { query, smart, offset, gov }),
  govCounts: (query: string, smart: boolean) => call<GovCount[] | null>('govCounts', { query, smart }),
  /** Opening a card: the server writes it in the access log, or gives no record. */
  view: (rid: number) => call<PersonRow | null>('view', { rid }),
  family: (rid: number) => call<Family | null>('family', { rid }),
  findEmployees: (query: string, smart: boolean, unlinked: boolean, offset: number) => call<EmployeesResponse>('findEmployees', { query, smart, unlinked, offset }),
  employee: (rid: number) => call<EmployeeDetail | null>('employee', { rid }),
  logCopy: (text: string, id?: string) => { call('log', { action: 'copy', text, id }).catch(() => {}) },
}
