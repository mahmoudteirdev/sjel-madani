// Made-up people and queries with the hard cases, from a fixed seed: for the index tests here and the server's.
import sample from '../src/search/sample-data.json' with { type: 'json' }
import type { Person } from '../src/search/search.ts'
import type { SourceEmployee, SourcePerson } from './build.ts'

export const person = (p: Partial<SourcePerson> & { id: string }): SourcePerson => ({
  first: null, father: null, grand: null, family: null, mother: null, dob: null,
  gov: null, area: null, hoodNo: null, houseNo: null, hood: null, nahia: null, ...p,
})
export const employee = (e: Partial<SourceEmployee>): SourceEmployee => ({
  eid: null, id: null, first: null, father: null, grand: null, family: null, dob: null, birthplace: null,
  gender: null, mother: null, marital: null, children: null, spouse: null, address: null, job: null,
  grade: null, start: null, workplace: null, ...e,
})

// ── بيانات اصطناعية بحالات صعبة، بمولّد ثابت البذرة ──
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(20261212)
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
const FIRST = ['سجى', 'سجي', 'محمد', 'مُحَمَّد', 'محمـــد', 'أحمد', 'احمد', 'عائشة', 'عائشه', 'عايشه', 'آمنة', 'امنه',
  'يوسف', 'فاطمة', 'مصطفى', 'مصطفي', 'مؤمن', 'مومن', 'هانئ', 'هاني', 'إبراهيم', 'ابراهيم', 'عبد الله', 'عبدالله',
  'عبد الرحمن', 'ناجي', 'سالم', 'خليل', 'محمود', 'علي', 'حسن']
const FAMILY = ['ابو طير', 'أبو طير', 'ابوطير', 'أبو سمرة', 'ابوسمره', 'الأغا', 'الاغا', 'أبو عبد الله', 'ابو عبدالله',
  'بن علي', 'ابن خلدون', 'إبن خلدون', 'نصار', 'النجار', 'ابو', 'أَبو طير', 'ام علي']
const part = (pool: readonly string[]) => {
  const r = rand()
  if (r < 0.05) return null
  if (r < 0.07) return ''
  let s = pick(pool)
  if (rand() < 0.05) s = `  ${s.replace(' ', '   ')} `
  if (rand() < 0.02) s = `${s} ـ`
  return s
}
const usedIds = new Set<string>()
const newId = () => {
  let id: string
  do {
    const len = rand() < 0.02 ? 6 + Math.floor(rand() * 3) : 9
    id = (rand() < 0.05 ? '0' : String(1 + Math.floor(rand() * 9))) + String(Math.floor(rand() * 1e9)).padStart(9, '0').slice(0, len - 1)
  } while (usedIds.has(id))
  usedIds.add(id)
  return id
}

const samplePeople = (sample as Person[]).map(p => person({ id: p.id, first: p.first, father: p.father, grand: p.grand, family: p.family }))
for (const p of samplePeople) usedIds.add(p.id)
const GOVS = [3, 1, 2, null, 9] // 9 ليست في جدول المحافظات
// Areas cycle independently of the governorates, so one area sits under several; 12 has no name; null = no area.
const AREAS = [10, 11, null, 10, 12, 11, null]
export const people: SourcePerson[] = [
  ...samplePeople,
  ...Array.from({ length: 3000 }, (_, i) =>
    person({ id: newId(), first: part(FIRST), father: part(FIRST), grand: part(FIRST), family: part(FAMILY), gov: GOVS[i % GOVS.length],
      area: AREAS[i % AREAS.length], hoodNo: AREAS[i % AREAS.length] === null ? null : 1 + (i % 3) })),
]

// ── استعلامات: أجزاء أسماء بأي ترتيب واختلافات كتابة، أخطاء حرف واحد، هويات، ومدخلات خاطئة ──
const variant = (s: string) => {
  const r = rand()
  if (r < 0.2) return s.replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  if (r < 0.3) return s.replace(/أ/g, 'ا')
  if (r < 0.4) return s.replace(/ /g, '')
  if (r < 0.45) return s.replace(/(.)/, '$1َ')
  return s
}
const typo = (s: string) => {
  const i = Math.floor(rand() * s.length)
  const r = rand()
  return r < 0.4 ? s.slice(0, i) + 'ك' + s.slice(i + 1) : r < 0.7 ? s.slice(0, i) + s.slice(i + 1) : s.slice(0, i) + 'ل' + s.slice(i)
}
export const queries = new Set<string>(['', '   ', '123', '1234', '12345678901', 'زززز', 'ابو', 'عبد', 'سجى نادي ابو طير'])
for (let i = 0; i < 400; i++) {
  const p = pick(people)
  const parts = [p.first, p.father, p.grand, p.family].filter((x): x is string => !!x && !!x.trim())
  if (!parts.length) continue
  const chosen = parts.filter(() => rand() < 0.6)
  const q = (chosen.length ? chosen : [parts[0]]).sort(() => rand() - 0.5).map(variant)
  queries.add(q.join(' '))
  if (rand() < 0.5) { q[0] = typo(q[0]); queries.add(q.join(' ')) }
}
for (const p of [...FIRST, ...FAMILY]) { queries.add(p); queries.add(typo(p)) }
for (let i = 0; i < 100; i++) {
  const id = pick(people).id
  const pre = id.slice(0, 5 + Math.floor(rand() * 5))
  queries.add(pre)
  queries.add(pre.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]))
  if (id.length === 9) queries.add(`${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}`)
}
queries.add('999999999')
