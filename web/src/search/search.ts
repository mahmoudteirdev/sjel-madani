// سجل مدني · منطق البحث
// منقول من 04-search-logic/search.js (النموذج التفاعلي في الخطوة 9). دوال خالصة بلا اعتماديات.
// القاعدة الأهم: استخدم normalize() نفسها عند بناء الفهرس وعند البحث.
//
// فرقان مقصودان عن المرجع (لكلٍّ اختبار في search.test.ts):
// 1. المسافات تُضبط بعد حذف التشكيل، فلا ينتج رمز فارغ من تطويل منفرد («محمد ـ علي»).
// 2. البادئات المتتالية تُدمج كلها («ابو عبد الله» = «ابو عبدالله» = «ابوعبدالله»).

export interface NameRecord {
  id: string
  first: string | null
  father: string | null
  grand: string | null
  family: string | null
}

export interface Employment {
  job: string
  org: string
  eid: string
}

export interface Person extends NameRecord {
  mother: string | null
  dob: string | null
  gov: string | null
  area: string | null
  hood: string | null
  house: string | null
  hno: string | null
  emp: Employment | null
}

export interface SearchResult<T> {
  error: string | null
  results: T[]
  suggestion: string | null
}

export const ERR_EMPTY = 'اكتب الاسم (جزء واحد على الأقل) أو رقم الهوية.'
export const ERR_ID_LENGTH = 'رقم الهوية يتكون من 9 أرقام.'

// lookbehind لا يستهلك المسافة السابقة، فتُدمج البادئات المتتالية أيضًا.
const PREFIXES = /(?<=^|\s)(ابو|ام|عبد|بن|ابن) /g
const RAW_PREFIXES = /(?<=^|\s)([اأإآٱ]بو|[اأإآٱ]م|عبد|بن|[اأإآٱ]بن) /g
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

const collapse = (s: string) => s.trim().replace(/\s+/g, ' ')

/** تطبيع نص عربي للمطابقة الذكية. smart=false يعيد النص كما هو (مع ضبط المسافات). */
export function normalize(s: string | null | undefined, smart = true): string {
  const t = String(s ?? '')
  if (!smart) return collapse(t)
  const n = t
    .replace(/[ً-ٰٟـ]/g, '') // التشكيل والتطويل (لا يشمل الأرقام ٠–٩: U+0660–0669)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => String(ARABIC_DIGITS.indexOf(d)))
  return collapse(n).replace(PREFIXES, '$1') // «ابو طير» ← «ابوطير»
}

export const tokens = (s: string | null | undefined, smart = true): string[] => {
  const n = normalize(s, smart)
  return n ? n.split(' ') : []
}

/** أجزاء الاسم الأربعة لشخص، كل جزء مقسّم إلى رموز. */
export const partTokens = (p: NameRecord, smart = true): string[][] =>
  [p.first, p.father, p.grand, p.family].map(x => tokens(x, smart))

const stripSpaces = (q: string) => String(q).replace(/\s/g, '')

/** 5–10 أرقام (لاتينية أو عربية) = بحث برقم الهوية من بدايته. */
export const isIdQuery = (q: string): boolean => /^[0-9٠-٩]{5,10}$/.test(stripSpaces(q))

/** يطابق إذا كان كل جزء في الاستعلام يساوي جزءًا كاملًا من اسم الشخص، بأي ترتيب. */
export function matches(person: NameRecord, query: string, smart = true): boolean {
  if (isIdQuery(query)) return person.id.startsWith(normalize(stripSpaces(query), true))
  const q = tokens(query, smart)
  if (!q.length) return false
  const all = partTokens(person, smart).flat()
  return q.every(t => all.includes(t))
}

/** أجزاء الاسم التي تُلوَّن بـ .sm-hl في النتائج: [الاسم، الأب، الجد، العائلة]. */
export function highlightParts(person: NameRecord, query: string, smart = true): boolean[] {
  if (isIdQuery(query)) return [false, false, false, false]
  const q = tokens(query, smart)
  return partTokens(person, smart).map(ts => ts.length > 0 && ts.every(x => q.includes(x)))
}

/** التحقق قبل البحث. يعيد نص الخطأ أو null. */
export function validate(query: string | null | undefined): string | null {
  const q = String(query ?? '').trim()
  if (!q) return ERR_EMPTY
  const d = stripSpaces(q)
  if (/^[0-9٠-٩]+$/.test(d) && (d.length < 5 || d.length > 10)) return ERR_ID_LENGTH
  return null
}

export function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i])
  for (let j = 1; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[m][n]
}

/** رموز بالكتابة الأصلية (للعرض في «هل تقصد»)، مع دمج البادئات كما في normalize(). */
const rawTokens = (s: string | null | undefined): string[] =>
  collapse(String(s ?? '')).replace(RAW_PREFIXES, '$1').split(' ').filter(Boolean)

/** «هل تقصد»: يصحح كل جزء غير معروف بفرق حرف واحد، ويُرجع الاقتراح فقط إن كان يُعطي نتائج. */
export function suggest(query: string, people: readonly NameRecord[]): string | null {
  const vocab = new Map<string, string>()
  for (const p of people)
    for (const x of [p.first, p.father, p.grand, p.family])
      for (const w of rawTokens(x)) vocab.set(normalize(w), w)
  let changed = false
  const out = rawTokens(query).map(w => {
    const t = normalize(w)
    if (vocab.has(t)) return w
    let best: string | null = null
    let bd = 2
    for (const k of vocab.keys()) {
      const dd = levenshtein(t, k)
      if (dd < bd) { bd = dd; best = k }
    }
    if (best !== null) { changed = true; return vocab.get(best)! }
    return w
  })
  if (!changed) return null
  const cand = out.join(' ').replace(/(^|\s)(ابو|أبو)(?=\S)/g, '$1$2 ')
  return people.some(p => matches(p, cand, true)) ? cand : null
}

/** 401237958 ← 401 237 958 للعرض. يُنسخ دائمًا دون مسافات. */
export const formatId = (id: string): string => String(id).replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

export function search<T extends NameRecord>(
  people: readonly T[],
  query: string,
  { smart = true }: { smart?: boolean } = {},
): SearchResult<T> {
  const error = validate(query)
  if (error) return { error, results: [], suggestion: null }
  const results = people.filter(p => matches(p, query, smart))
  return { error: null, results, suggestion: results.length ? null : suggest(query, people) }
}
