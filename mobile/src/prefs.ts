// The settings of this phone, and what the search keeps on it. Encrypted, since recent searches hold names and IDs.
// (The web's own settings file works with the browser's storage only.)
import * as SecureStore from 'expo-secure-store'
import { useSyncExternalStore } from 'react'
import { Appearance } from 'react-native'

export interface Prefs { smart: boolean; privacy: boolean; theme: 'system' | 'light' | 'dark' }

const KEY = 'prefs'
let prefs: Prefs = { smart: true, privacy: false, theme: 'system' }
try { prefs = { ...prefs, ...JSON.parse(SecureStore.getItem(KEY) ?? '{}') } } catch { /* the usual ones */ }
const listeners = new Set<() => void>()
const applyTheme = () => Appearance.setColorScheme(prefs.theme === 'system' ? 'unspecified' : prefs.theme)
applyTheme()

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch }
  SecureStore.setItem(KEY, JSON.stringify(prefs))
  if (patch.theme) applyTheme()
  for (const l of listeners) l()
}
export const usePrefs = () => useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => prefs)

/** Where the web's recent.ts keeps its list here. */
export const store = {
  getItem: (k: string) => SecureStore.getItem(k),
  setItem: (k: string, v: string) => SecureStore.setItem(k, v),
  removeItem: (k: string) => { SecureStore.deleteItemAsync(k).catch(() => {}) },
}
