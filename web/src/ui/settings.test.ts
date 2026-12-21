import { beforeEach, describe, expect, it } from 'vitest'
import { minutes } from './format'
import { getPrefs, setPrefs, setPrefsOwner, shownId } from './settings'

let store: Map<string, string>
beforeEach(() => {
  store = new Map()
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as unknown as Storage
  setPrefsOwner(null)
})

describe('personal settings', () => {
  it('belong to one user; nobody signed in has the defaults and saves nothing', () => {
    setPrefsOwner('a')
    setPrefs({ privacy: true, pageSize: 100 })
    setPrefsOwner('b')
    expect(getPrefs()).toMatchObject({ privacy: false, pageSize: 50 })
    setPrefsOwner('a')
    expect(getPrefs()).toMatchObject({ privacy: true, pageSize: 100 })
    setPrefsOwner(null)
    expect(getPrefs()).toMatchObject({ privacy: false, theme: 'system' })
    setPrefs({ theme: 'dark' })
    expect([...store.keys()]).toEqual(['sjel.prefs.a'])
  })

  it('a bad stored value falls back to its default, and keeps the good ones', () => {
    store.set('sjel.prefs.a', '{"pageSize":7,"smart":"no","theme":"pink","font":"larger","density":3}')
    setPrefsOwner('a')
    expect(getPrefs()).toEqual({ pageSize: 50, smart: true, theme: 'system', font: 'larger', density: 'compact', badge: true, suggest: true, privacy: false })
    for (const bad of ['not json', 'null', '[]', '5']) {
      store.set('sjel.prefs.a', bad)
      setPrefsOwner('a')
      expect(getPrefs()).toMatchObject({ pageSize: 50, font: 'normal' })
    }
  })

  it('shownId masks only in privacy mode', () => {
    expect(shownId('401237958')).toBe('401 237 958')
    setPrefs({ privacy: true })
    expect(shownId('401237958')).toBe('••• ••• 958')
  })
})

it('minutes reads correctly after «بعد»', () => {
  expect([2, 5, 15].map(minutes)).toEqual(['دقيقتين', '5 دقائق', '15 دقيقة'])
})
