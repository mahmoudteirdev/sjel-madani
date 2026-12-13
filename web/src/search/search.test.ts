import { describe, expect, it } from 'vitest'
import sample from './sample-data.json'
import {
  ERR_EMPTY,
  ERR_ID_LENGTH,
  formatId,
  queryParts,
  highlightParts,
  normalize,
  search,
  validate,
  type NameRecord,
  type Person,
} from './search'

const people = sample as Person[]
const n = (q: string, o?: { smart?: boolean }) => search(people, q, o).results.length
const ids = (q: string, o?: { smart?: boolean }) => search(people, q, o).results.map(p => p.id)
const byId = (id: string) => people.find(p => p.id === id)!

// الاختبارات التسعة من 04-search-logic/test.mjs كما هي.
describe('reference tests (test.mjs)', () => {
  it('normalizes compound family names', () => expect(normalize('أبو طيرٍ')).toBe('ابوطير'))
  it('smart matching', () => expect(n('سجى ناجي ابو طير')).toBe(4))
  it('strict matching', () => expect(n('سجى ناجي ابو طير', { smart: false })).toBe(2))
  it('spelling variants', () => expect(n('عايشه ابو سمره')).toBe(2))
  it('did you mean', () => expect(search(people, 'سجى نادي ابو طير').suggestion).toBe('سجى ناجي ابو طير'))
  it('national ID', () => expect(n('401237958')).toBe(1))
  it('empty query error', () => expect(search(people, '').error).toBe(ERR_EMPTY))
  it('short ID error', () => expect(search(people, '4012').error).toBe(ERR_ID_LENGTH))
  it('formats ID', () => expect(formatId('401237958')).toBe('401 237 958'))
})

describe('normalize', () => {
  it('maps hamza forms, alef maqsura, ta marbuta', () => {
    expect(normalize('أإآٱ')).toBe('اااا')
    expect(normalize('مصطفى')).toBe('مصطفي')
    expect(normalize('فاطمة')).toBe('فاطمه')
    expect(normalize('مؤمن')).toBe('مومن')
    expect(normalize('هانئ')).toBe('هاني')
  })
  it('removes tashkeel and tatweel', () => {
    expect(normalize('مُحَمَّد')).toBe('محمد')
    expect(normalize('محمـــد')).toBe('محمد')
  })
  it('converts Arabic-Indic digits instead of deleting them', () => {
    expect(normalize('٤٠١٢٣٧٩٥٨')).toBe('401237958')
  })
  it('joins each prefix with the next word', () => {
    for (const p of ['ابو', 'ام', 'عبد', 'بن', 'ابن']) expect(normalize(`${p} علي`)).toBe(`${p}علي`)
    expect(normalize('إبن خلدون')).toBe('ابنخلدون')
  })
  it('does not join a prefix inside another word', () => {
    expect(normalize('سلام علي')).toBe('سلام علي')
    expect(normalize('ابو')).toBe('ابو')
  })
  it('strict mode only collapses spaces', () => {
    expect(normalize('  أبو   طيرٍ ', false)).toBe('أبو طيرٍ')
  })
  it('handles null and undefined', () => {
    expect(normalize(null)).toBe('')
    expect(normalize(undefined)).toBe('')
  })

  // فرق مقصود عن المرجع: كان «محمد ـ علي» ينتج رمزًا فارغًا فيفشل البحث.
  it('leaves no empty token when a lone tatweel is removed', () => {
    expect(normalize('محمد ـ علي')).toBe('محمد علي')
    expect(n('سجى ـ ناجي')).toBe(n('سجى ناجي'))
  })
  // فرق مقصود عن المرجع: كانت «ابو عبد الله» ← «ابوعبد الله» بينما «ابو عبدالله» ← «ابوعبدالله».
  it('joins chained prefixes the same way however they are spaced', () => {
    expect(normalize('ابو عبد الله')).toBe('ابوعبدالله')
    expect(normalize('ابو عبدالله')).toBe('ابوعبدالله')
    expect(normalize('أبو عبد  الله')).toBe('ابوعبدالله')
  })
})

describe('validate', () => {
  it('rejects empty and whitespace-only queries', () => {
    expect(validate('')).toBe(ERR_EMPTY)
    expect(validate('   ')).toBe(ERR_EMPTY)
    expect(validate(null)).toBe(ERR_EMPTY)
  })
  it('accepts 5 to 10 digits and rejects other lengths', () => {
    expect(validate('1234')).toBe(ERR_ID_LENGTH)
    expect(validate('12345')).toBeNull()
    expect(validate('1234567890')).toBeNull()
    expect(validate('12345678901')).toBe(ERR_ID_LENGTH)
    expect(validate('٤٠١٢')).toBe(ERR_ID_LENGTH)
  })
  it('treats mixed text as a name query', () => expect(validate('سجى 12')).toBeNull())
})

describe('search by national ID', () => {
  it('accepts Arabic-Indic digits', () => expect(ids('٤٠١٢٣٧٩٥٨')).toEqual(['401237958']))
  it('accepts a pasted grouped ID', () => expect(ids('401 237 958')).toEqual(['401237958']))
  it('matches from the start of the ID', () => {
    expect(ids('40123')).toEqual(['401237958'])
    expect(ids('37958')).toEqual([])
  })
  it('never offers a suggestion for an ID', () => expect(search(people, '999999999').suggestion).toBeNull())
})

describe('search by name', () => {
  it('matches name parts in any order', () => expect(n('ابو طير سجى ناجي')).toBe(n('سجى ناجي ابو طير')))
  it('requires whole name parts, not substrings', () => expect(n('سج')).toBe(0))
  it('ignores tashkeel in the query', () => expect(n('سَجَى ناجي')).toBe(n('سجى ناجي')))
  it('matches every query part, not just one', () => expect(ids('آمنة حسن')).toEqual(['400455109']))
  it('tolerates missing name fields', () => {
    const rec: NameRecord = { id: '123456789', first: 'سجى', father: null, grand: null, family: 'ابو طير' }
    expect(search([rec], 'سجى ابو طير').results).toHaveLength(1)
    expect(search([rec], 'سجى ناجي').results).toHaveLength(0)
  })
  it('returns no suggestion when there are results', () => expect(search(people, 'سجى').suggestion).toBeNull())
  it('returns no suggestion when the correction finds nothing', () =>
    expect(search(people, 'زززز').suggestion).toBeNull())
})

describe('highlightParts', () => {
  const sajy = byId('403118260') // سجي ناجي عبد الله أبو طير
  it('highlights normalized matches in smart mode', () =>
    expect(highlightParts(sajy, 'سجى')).toEqual([true, false, false, false]))
  it('does not highlight them in strict mode', () =>
    expect(highlightParts(sajy, 'سجى', false)).toEqual([false, false, false, false]))
  it('highlights a compound family name as one part', () =>
    expect(highlightParts(sajy, 'ابو طير')).toEqual([false, false, false, true]))
  it('highlights nothing for an ID query', () =>
    expect(highlightParts(sajy, '403118260')).toEqual([false, false, false, false]))
})

describe('formatId', () => {
  it('leaves non-9-digit values unchanged', () => {
    expect(formatId('12345')).toBe('12345')
    expect(formatId('1234567890')).toBe('1234567890')
  })
})

describe('queryParts', () => {
  const show = (q: string) => queryParts(q).map(p => `${p.label}:${p.text}`)
  it('labels parts by position like parseQuery()', () => {
    expect(show('سجى')).toEqual(['الاسم:سجى'])
    expect(show('سجى  ابو طير ')).toEqual(['الاسم:سجى', 'العائلة:ابو طير'])
    expect(show('سجى ناجي ابو طير')).toEqual(['الاسم:سجى', 'الأب:ناجي', 'العائلة:ابو طير'])
    expect(show('سجى ناجي محمد أبو طير')).toEqual(['الاسم:سجى', 'الأب:ناجي', 'الجد:محمد', 'العائلة:أبو طير'])
  })
  it('joins chained prefixes and keeps a trailing prefix as its own part', () => {
    expect(show('محمد ابو عبد الله')).toEqual(['الاسم:محمد', 'العائلة:ابو عبد الله'])
    expect(show('عبد الرحمن ابو')).toEqual(['الاسم:عبد الرحمن', 'العائلة:ابو'])
  })
  it('does not label more than four parts', () =>
    expect(show('ا ب ت ث ج')).toEqual(['جزء:ا', 'جزء:ب', 'جزء:ت', 'جزء:ث', 'جزء:ج']))
})
