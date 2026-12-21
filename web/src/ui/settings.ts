// Settings (Phase 2, task 4), kept on this device. Personal ones belong to the signed-in user; the device's own
// (index age, idle lock, export masking, name) are changed by the admin only. A bad stored value means the default.
import { useSyncExternalStore } from 'react'
import { maskId } from '../auth/log.ts'
import { formatId } from '../search/search.ts'

export type Theme = 'light' | 'dark'
export const PAGE_SIZES = [25, 50, 100] as const
export const IDLE_MINUTES = [2, 5, 15] as const
export const MAX_STALE_DAYS = 365
export const MAX_DEVICE_NAME = 40

export interface Prefs {
  /** The matching mode a session starts with. */
  smart: boolean
  pageSize: (typeof PAGE_SIZES)[number]
  /** «موظف» on citizen results. */
  badge: boolean
  /** «هل تقصد». */
  suggest: boolean
  theme: 'system' | Theme
  density: 'compact' | 'comfortable'
  font: 'normal' | 'large' | 'larger'
  /** National IDs hidden on screen until «إظهار». */
  privacy: boolean
}
export interface DeviceSettings {
  staleDays: number
  idleMinutes: (typeof IDLE_MINUTES)[number]
  /** Whether «إخفاء جزء من الهوية» starts on in the export dialog. */
  maskExports: boolean
  /** «حاسوب الشباك 2», on printed sheets; empty when not set. */
  name: string
  /** The last integrity check, and the index (its build time) it was made on. */
  check: { at: number; ok: boolean; builtAt: string } | null
}

const oneOf = <T,>(v: unknown, all: readonly T[], or: T): T => (all.includes(v as T) ? (v as T) : or)
const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or)
export const validStaleDays = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_STALE_DAYS

function toPrefs(v: Partial<Record<keyof Prefs, unknown>>): Prefs {
  return {
    smart: flag(v.smart, true),
    pageSize: oneOf(v.pageSize, PAGE_SIZES, 50),
    badge: flag(v.badge, true),
    suggest: flag(v.suggest, true),
    theme: oneOf(v.theme, ['system', 'light', 'dark'], 'system'),
    density: oneOf(v.density, ['compact', 'comfortable'], 'compact'),
    font: oneOf(v.font, ['normal', 'large', 'larger'], 'normal'),
    privacy: flag(v.privacy, false),
  }
}
function toDevice(v: Partial<Record<keyof DeviceSettings, unknown>>): DeviceSettings {
  const c = v.check as DeviceSettings['check'] | undefined
  return {
    staleDays: validStaleDays(v.staleDays) ? v.staleDays : 30,
    idleMinutes: oneOf(v.idleMinutes, IDLE_MINUTES, 5),
    maskExports: flag(v.maskExports, true),
    name: typeof v.name === 'string' ? v.name.slice(0, MAX_DEVICE_NAME) : '',
    check: c && typeof c.at === 'number' && typeof c.ok === 'boolean' && typeof c.builtAt === 'string' ? c : null,
  }
}

const DEVICE_KEY = 'sjel.device'
const prefsKey = (user: string) => `sjel.prefs.${user}`
function read(key: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    return v && typeof v === 'object' ? v as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

let owner: string | null = null
let prefs: Prefs = toPrefs({})
let device: DeviceSettings | null = null
const listeners = new Set<() => void>()
const changed = () => { for (const l of listeners) l() }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Whose settings are read and written from now on; nobody (the sign-in screen) has the defaults. */
export function setPrefsOwner(user: string | null) {
  owner = user
  prefs = toPrefs(user ? read(prefsKey(user)) : {})
  changed()
}
export const getPrefs = () => prefs
export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch }
  if (owner) localStorage.setItem(prefsKey(owner), JSON.stringify(prefs))
  changed()
}

export const getDevice = () => (device ??= toDevice(read(DEVICE_KEY)))
export function setDevice(patch: Partial<DeviceSettings>) {
  device = { ...getDevice(), ...patch }
  localStorage.setItem(DEVICE_KEY, JSON.stringify(device))
  changed()
}

// Another tab of the app changed them: take its values, so that a change here never writes old ones back.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key === DEVICE_KEY) device = null
    else if (owner && e.key === prefsKey(owner)) prefs = toPrefs(read(e.key))
    else return
    changed()
  })
}

export const usePrefs = () => useSyncExternalStore(subscribe, getPrefs)
export const useDevice = () => useSyncExternalStore(subscribe, getDevice)
/** The class of the data tables, by «كثافة الجداول». */
export const useTableClass = () => (usePrefs().density === 'compact' ? 'sm-table sm-table--compact' : 'sm-table')

/** How an ID is written where it cannot be revealed in place (inside a button, a toast): masked in privacy mode. */
export const shownId = (id: string) => (prefs.privacy ? maskId(id) : formatId(id))
