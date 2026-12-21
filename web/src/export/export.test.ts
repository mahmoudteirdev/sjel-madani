import { beforeEach, describe, expect, it } from 'vitest'
import type { PersonRow } from '../db/protocol'
import { buildTable, exportFile, exportLimit, fileName, limitProblem, nextRef, personFields, toCsv } from './export'

const person = (over: Partial<PersonRow> = {}): PersonRow => ({
  rid: 1, id: '401237958', first: 'سجى', father: 'ناجي', grand: 'محمد', family: 'ابو طير', mother: 'آمنة', dob: '1996-04-12',
  gov: 'خان يونس', area: 'بني سهيلا', hood: null, hood_no: 4, house_no: 112, nahia: null, eid: null, job: null, workplace: null, ...over,
})
const fields = personFields<PersonRow>(p => p)

describe('export limits', () => {
  it('clerks none, HR up to 500, the admin up to 50,000', () => {
    expect((['clerk', 'hr', 'admin'] as const).map(exportLimit)).toEqual([0, 500, 50_000])
    expect(limitProblem('clerk', 1)).toContain('غير متاح')
    expect(limitProblem('hr', 500)).toBeNull()
    expect(limitProblem('hr', 501)).toContain('صلاحية المدير')
    expect(limitProblem('admin', 50_000)).toBeNull()
    expect(limitProblem('admin', 50_001)).toContain('50,000')
  })

  it('nothing is exported without a signed-in user', async () => {
    await expect(exportFile({ label: 'x', about: 'x', table: { header: [], rows: [] }, format: 'csv', masked: true })).rejects.toThrow('مقفلة')
  })
})

describe('export table', () => {
  it('always has the ID and the name, and masks only the ID', () => {
    expect(buildTable(fields, new Set(), [person()], true)).toEqual({ header: ['رقم الهوية', 'الاسم الرباعي'], rows: [['••• ••• 958', 'سجى ناجي محمد ابو طير']] })
    expect(buildTable(fields, new Set(['house']), [person()], false).rows).toEqual([['401237958', 'سجى ناجي محمد ابو طير', 'حي 4', 112]])
  })

  it('CSV: BOM, quotes, empty cells, and no cell that runs as a formula', () => {
    const csv = toCsv({ header: ['أ', 'ب', 'ج'], rows: [['قال "نعم"', null, 7], ['=1+1', '012345678', null]] })
    expect(csv).toBe('\uFEFF"أ","ب","ج"\r\n"قال ""نعم""",,7\r\n"\'=1+1","012345678",\r\n')
  })

  it('names the file after a fixed label and the time', () => {
    expect(fileName('نتائج المواطنين', 'xlsx', new Date(2026, 11, 9, 8, 5))).toBe('2026-12-09_0805_نتائج_المواطنين.xlsx')
  })
})

describe('print reference', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage
  })
  it('counts within a day and starts again the next', () => {
    const [d1, d2] = [new Date(2026, 11, 9), new Date(2026, 11, 10)]
    expect([nextRef(d1), nextRef(d1), nextRef(d2)]).toEqual(['PR-2026-12-09-0001', 'PR-2026-12-09-0002', 'PR-2026-12-10-0001'])
  })
})
