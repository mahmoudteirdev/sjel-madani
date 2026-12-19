import { describe, expect, it } from 'vitest'
import { age, ago, compact, count, employeesCount, isStale, residents, results, size } from './format'
import { addRecent, clearRecent, loadRecent, MAX_RECENT, type Recent } from './recent'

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
    expect(isStale(built, at(0))).toBe(false)
    expect(isStale(built, at(30))).toBe(false)
    expect(isStale(built, at(30) + 1)).toBe(true)
    expect(isStale(built, at(400))).toBe(true)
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
