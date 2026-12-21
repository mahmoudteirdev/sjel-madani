import { describe, expect, it } from 'vitest'
import { check, digitsText, parseIds, parseSheet, problemText } from './bulk'

describe('bulk ID list', () => {
  it('reads one ID per line, with Arabic digits, inner spaces and separators', () => {
    const e = parseIds('401237958\n٤٠٣١١٨٢٦٠\n 400 981 442 \n\n405662017, 404220671؛405118734')
    expect(e.map(x => [x.line, x.id])).toEqual([
      [1, '401237958'], [2, '403118260'], [3, '400981442'], [5, '405662017'], [5, '404220671'], [5, '405118734'],
    ])
  })

  it('flags wrong lengths and letters, and repeats of an earlier valid ID', () => {
    const c = check(parseIds('401237958\n4012379\n40123795a\n401237958\n4012379\n4012379581'))
    expect(c.entries.map(x => x.problem && problemText(x.problem))).toEqual([null, '7 أرقام فقط', 'فيه حروف أو رموز', null, '7 أرقام فقط', '10 أرقام، والمطلوب 9'])
    expect(c.entries[3].dupOf).toBe(1)
    expect(c.entries[4].dupOf).toBeNull() // wrong-format entries are never «duplicates»
    expect({ valid: c.valid, invalid: c.invalid, dups: c.dups, unique: c.unique }).toEqual({ valid: 2, invalid: 4, dups: 1, unique: ['401237958'] })
  })

  it('CSV: reads only the ID column and skips its header', () => {
    const e = parseIds('الاسم,رقم الهوية,المبلغ\nسجى,401237958,100\n"علي","403118260",50\nمحمد,4031,20', true)
    expect(e.map(x => [x.line, x.raw.replace(/"/g, ''), x.id])).toEqual([[2, '401237958', '401237958'], [3, '403118260', '403118260'], [4, '4031', null]])
  })

  it('Excel: number cells keep an ID\'s lost leading zero; empty rows and dates are skipped', () => {
    const e = parseSheet([['الاسم', 'رقم الهوية', 'التاريخ'], ['سجى', 401237958, new Date(0)], ['سليم', 12345678, null], [null, null, null], ['علي', '12345678', null]])
    expect(e.map(x => [x.line, x.raw, x.id])).toEqual([[2, '401237958', '401237958'], [3, '012345678', '012345678'], [5, '12345678', null]])
  })

  it('names digit counts with the right Arabic number form', () => {
    expect([1, 2, 7, 10, 11].map(digitsText)).toEqual(['رقم واحد', 'رقمان', '7 أرقام', '10 أرقام', '11 رقمًا'])
  })
})
