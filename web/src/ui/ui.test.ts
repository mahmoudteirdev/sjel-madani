import { describe, expect, it } from 'vitest'
import { age, ago, compact, count, employeesCount, isStale, residents, results, size } from './format'
import { addRecent, clearRecent, loadRecent, MAX_RECENT, type Recent } from './recent'
import { clearEvents, loadEvents, logOpen, logSearch, summarize, type SearchEvent } from './metrics'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
const rec = (q: string, at = 1, smart = true): Recent => ({ q, smart, kind: 'name', total: 1, at })

describe('format', () => {
  it('groups and compacts counts with Latin digits', () => {
    expect(count(3559320)).toBe('3,559,320')
    expect(compact(3559320)).toBe('3.55M')
    expect(compact(13873)).toBe('13,873')
  })
  it('formats sizes', () => {
    expect(size(477233152)).toBe('455 MB')
    expect(size(1.4 * 1024 ** 3)).toBe('1.4 GB')
    expect(size(532_480)).toBe('520 KB')
  })
  it('uses the right Arabic count form', () => {
    expect([0, 1, 2, 3, 10, 11, 38, 103, 111].map(results)).toEqual([
      'لا نتائج', 'نتيجة واحدة', 'نتيجتان', '3 نتائج', '10 نتائج', '11 نتيجة', '38 نتيجة', '103 نتائج', '111 نتيجة',
    ])
  })
  it('computes age in whole years with the right Arabic form', () => {
    const now = new Date(2026, 11, 13)
    expect(age('1996-04-12', now)).toBe('30 سنة')
    expect(age('1996-12-14', now)).toBe('29 سنة')
    expect(age('1996-12-13', now)).toBe('30 سنة')
    expect(age('2019-01-01', now)).toBe('7 سنوات')
    expect(age('2024-06-01', now)).toBe('سنتان')
    expect(age('2026-01-01', now)).toBe('أقل من سنة')
    expect(age('2030-01-01', now)).toBeNull()
    expect(age('غير صالح', now)).toBeNull()
  })
  it('writes relative times in Arabic with Latin digits', () => {
    const now = Date.UTC(2026, 11, 12, 12)
    expect(ago(now - 4 * 60_000, now)).toBe('قبل 4 دقائق')
    expect(ago(now - 12 * 60_000, now)).toBe('قبل 12 دقيقة')
    expect(ago(now - 86_400_000, now)).toBe('أمس')
    expect(ago(now - 5_000, now)).toBe('الآن')
  })

  it('residents uses the right Arabic number form', () => {
    expect([1, 2, 3, 6, 10, 11, 36, 1212].map(residents)).toEqual(['شخص واحد مسجّل', 'شخصان مسجّلان', '3 مسجّلين', '6 مسجّلين', '10 مسجّلين', '11 مسجّلًا', '36 مسجّلًا', '1,212 مسجّلًا'])
  })

  it('employeesCount uses the right Arabic number form', () => {
    expect([0, 1, 2, 3, 10, 11, 212, 1003].map(employeesCount)).toEqual(['لا موظفين', 'موظف واحد', 'موظفان', '3 موظفين', '10 موظفين', '11 موظفًا', '212 موظفًا', '1,003 موظفين'])
  })

  it('isStale: an index older than 30 days is old', () => {
    const built = '2026-11-01T10:00:00.000Z'
    const at = (days: number) => Date.parse(built) + days * 86_400_000
    expect(isStale(built, 30, at(0))).toBe(false)
    expect(isStale(built, 30, at(30))).toBe(false)
    expect(isStale(built, 30, at(30) + 1)).toBe(true)
    expect(isStale(built, 30, at(400))).toBe(true)
  })
})

describe('recent searches', () => {
  it('keeps the newest first and at most 10', () => {
    const s = memory()
    for (let i = 0; i < 12; i++) addRecent(rec(`q${i}`, i), s)
    const list = loadRecent(s)
    expect(list).toHaveLength(MAX_RECENT)
    expect(list[0].q).toBe('q11')
  })
  it('moves a repeated search to the top instead of duplicating it', () => {
    const s = memory()
    addRecent(rec('a'), s); addRecent(rec('b'), s); addRecent(rec('a', 9), s)
    expect(loadRecent(s).map(r => [r.q, r.at])).toEqual([['a', 9], ['b', 1]])
  })
  it('keeps smart and strict searches for the same text apart', () => {
    const s = memory()
    addRecent(rec('a', 1, true), s); addRecent(rec('a', 2, false), s)
    expect(loadRecent(s)).toHaveLength(2)
  })
  it('ignores corrupt or foreign storage', () => {
    const s = memory()
    s.setItem('sjel.recent', '{not json')
    expect(loadRecent(s)).toEqual([])
    s.setItem('sjel.recent', JSON.stringify([{ q: 1 }, rec('ok')]))
    expect(loadRecent(s).map(r => r.q)).toEqual(['ok'])
  })
  it('clears everything', () => {
    const s = memory()
    addRecent(rec('a'), s)
    expect(clearRecent(s)).toEqual([])
    expect(loadRecent(s)).toEqual([])
  })
})

describe('metrics', () => {
  const now = new Date(2026, 11, 20, 15, 0).getTime()
  const day = 86_400_000
  const ev = (daysAgo: number, k: SearchEvent['k'], n: number, extra: Partial<SearchEvent> = {}): SearchEvent => ({ t: now - daysAgo * day, k, n, ...extra })

  it('logs no query text, sets the reason, and times only the first card of the search on screen', () => {
    globalThis.localStorage = memory() as unknown as Storage
    logSearch('سجى ناجي|true|', 'سجى ناجي', true, 3, null, 1000)
    logOpen('other search', 1500)
    logOpen('سجى ناجي|true|', 4000)
    logOpen('سجى ناجي|true|', 9000)
    logSearch('401237958|true|', '401237958', true, 0, null, 10_000)
    logSearch('زززز|false|', 'زززز', false, 0, null, 11_000)
    logSearch('سجا|true|', 'سجا', true, 0, 'سجى', 12_000)
    logSearch('ابو طير|true|', 'محمد ابو طير', true, 0, null, 13_000)
    const stored = localStorage.getItem('sjel.metrics')!
    expect(stored).not.toMatch(/سجى|ناجي|4012|زززز|طير/)
    expect(loadEvents(13_000)).toEqual([
      { t: 1000, k: 2, n: 3, o: 3000 },
      { t: 10_000, k: 'id', n: 0, z: 'id' },
      { t: 11_000, k: 1, n: 0, z: 'strict' },
      { t: 12_000, k: 1, n: 0, z: 'typo' },
      { t: 13_000, k: 2, n: 0, z: 'none' },
    ])
    expect(loadEvents(1000 + 30 * day)).toHaveLength(4) // older than 30 days are dropped
    clearEvents()
    expect(loadEvents()).toEqual([])
  })

  it('summarizes the last 14 days against the 14 before', () => {
    const events = [
      ...Array.from({ length: 6 }, (_, i) => ev(1, 2, 10, i < 2 ? {} : { o: 4000 + i * 1000 })), // 2-part: 4 of 6 opened
      ...Array.from({ length: 5 }, () => ev(0, 4, 1, { o: 2000 })), // 4-part: all opened
      ev(13.6, 'id', 0, { z: 'id' }), // the first of the 14 days (00:36 that day)
      ev(14, 1, 0, { z: 'none' }), ev(20, 1, 5), // the 14 days before
      ev(0, 1, 0, { z: 'typo' }),
    ]
    const s = summarize(events, now)
    expect(s.searches).toBe(13)
    expect(s.completion).toBeCloseTo(9 / 11)
    expect(s.weakest).toBe(2)
    expect(s.openMs).toBe(2000) // the median of 2000 ×5, 6000, 7000, 8000 and 9000
    expect(s.noResults).toBeCloseTo(2 / 13)
    expect(s.noResultsBefore).toBe(0.5)
    expect(s.daily.map(d => d.n)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6, 6])
    expect(s.daily.at(-1)!.day).toBe('12/20')
    expect(s.daily[0].day).toBe('12/07')
    expect(s.reasons).toEqual([
      { reason: 'typo', share: 0.5 }, { reason: 'id', share: 0.5 }, { reason: 'strict', share: 0 }, { reason: 'none', share: 0 },
    ])
    expect(summarize([], now)).toMatchObject({ searches: 0, completion: null, weakest: null, openMs: null, noResults: null, noResultsBefore: null })
  })
})
