// سجل مدني · فهرس تجريبي بأسماء وهويات وهمية بالكامل: لتجربة الواجهة وفحصها دون عرض بيانات حقيقية.
// الاستخدام: npm run build-demo-index -- ../demo-index.sqlite
import { renameSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import sample from '../src/search/sample-data.json' with { type: 'json' }
import { normalize } from '../src/search/search.ts'
import { buildIndex, type SourceEmployee, type SourcePerson } from './build.ts'

const out = process.argv[2] ?? '../demo-index.sqlite'
const COUNT = 2000

let seed = 20261213
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1))

const GOVS: [number, string][] = [[1, 'شمال غزة'], [2, 'غزة'], [3, 'الوسطى'], [4, 'خان يونس'], [5, 'رفح']]
const AREAS_BY_GOV: Record<number, string[]> = {
  1: ['جباليا', 'بيت لاهيا', 'بيت حانون'],
  2: ['الرمال', 'الشجاعية', 'التفاح', 'الزيتون'],
  3: ['دير البلح', 'النصيرات', 'البريج'],
  4: ['بني سهيلا', 'عبسان الكبيرة', 'القرارة', 'خزاعة'],
  5: ['الشوكة', 'تل السلطان'],
}
const areas: [number, string][] = []
const areaGov = new Map<number, number>()
for (const [gov, names] of Object.entries(AREAS_BY_GOV)) {
  for (const name of names) {
    areas.push([areas.length + 1, name])
    areaGov.set(areas.length, Number(gov))
  }
}
const govCode = (name: string) => GOVS.find(g => g[1] === name)?.[0] ?? null
const areaCode = (name: string) => {
  let a = areas.find(x => x[1] === name)
  if (!a) { a = [areas.length + 1, name]; areas.push(a) }
  return a[0]
}

const FIRST = ['سجى', 'سجي', 'محمد', 'أحمد', 'عائشة', 'آمنة', 'يوسف', 'فاطمة', 'مصطفى', 'مؤمن', 'هاني', 'إبراهيم',
  'عبد الله', 'عبد الرحمن', 'ناجي', 'سالم', 'خليل', 'محمود', 'علي', 'حسن', 'ليلى', 'رنا', 'مريم', 'هدى', 'سعاد']
// Fathers and grandfathers are men, as in the registry: the index infers a name's gender from that.
const FEMALE = new Set(['سجى', 'سجي', 'عائشة', 'آمنة', 'فاطمة', 'ليلى', 'رنا', 'مريم', 'هدى', 'سعاد'])
const MALE = FIRST.filter(n => !FEMALE.has(n))
const FAMILY = ['ابو طير', 'أبو طير', 'ابوطير', 'أبو سمرة', 'الأغا', 'أبو عبد الله', 'نصار', 'النجار', 'الشاعر', 'حمدان',
  'ابو شمالة', 'المصري', 'الحلبي', 'عاشور', 'شعث']
const MOTHER = ['آمنة', 'نعمة', 'حليمة', 'فاطمة', 'مريم', 'سعاد', 'ختام', 'هدى', 'زينب', 'خديجة']
const JOBS: [job: string, workplace: string][] = [['محاسب', 'وزارة المالية'], ['معلم', 'وزارة التربية'], ['ممرض', 'وزارة الصحة'], ['مهندس', 'البلدية']]

const usedIds = new Set<string>()
const newId = () => {
  let id: string
  do id = String(int(400_000_000, 999_999_999)); while (usedIds.has(id))
  usedIds.add(id)
  return id
}
const maybe = <T,>(v: T, p = 0.95): T | null => (rand() < p ? v : null)

interface SamplePerson {
  id: string; first: string; father: string; grand: string; family: string; mother: string; dob: string
  gov: string; area: string; hood: string; hno: string; emp: { job: string; org: string; eid: string } | null
}
const people: SourcePerson[] = []
const employees: SourceEmployee[] = []
const employee = (p: SourcePerson, eid: string, job: string, workplace: string): SourceEmployee => ({
  eid, id: p.id, first: p.first, father: p.father, grand: p.grand, family: p.family, dob: p.dob, birthplace: null,
  gender: null, mother: p.mother, marital: null, children: null, spouse: null, address: null, job, grade: null,
  start: null, workplace,
})

for (const s of sample as SamplePerson[]) {
  usedIds.add(s.id)
  const p: SourcePerson = {
    id: s.id, first: s.first, father: s.father, grand: s.grand, family: s.family, mother: s.mother, dob: s.dob,
    gov: govCode(s.gov), area: areaCode(s.area), hoodNo: Number(s.hood.replace(/\D/g, '')) || null,
    houseNo: Number(s.hno) || 0, hood: s.hood, nahia: null,
  }
  people.push(p)
  if (s.emp) employees.push(employee(p, s.emp.eid.replace(/^E-/, ''), s.emp.job, s.emp.org))
}
// منزل كبير عند أول شخص في النموذج، لتجربة صفحات «سكان المنزل».
const home = people[0]
for (let i = 0; i < 30; i++) {
  people.push({ ...home, id: newId(), first: pick(FIRST), father: pick(MALE), grand: home.father, mother: maybe(pick(MOTHER), 0.6),
    dob: `${int(1950, 2020)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}` })
}
for (let i = 0; i < COUNT; i++) {
  const area = rand() < 0.02 ? null : int(1, 16)
  const gov = area === null ? null : areaGov.get(area)!
  const p: SourcePerson = {
    id: newId(), first: pick(FIRST), father: maybe(pick(MALE)), grand: maybe(pick(MALE)), family: maybe(pick(FAMILY), 0.97),
    mother: maybe(pick(MOTHER), 0.6), dob: maybe(`${int(1950, 2010)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`),
    gov, area, hoodNo: area === null ? null : int(1, 6), houseNo: area === null ? null : rand() < 0.3 ? 0 : int(1, 40),
    hood: null, nahia: null,
  }
  people.push(p)
  if (rand() < 0.05) { const [job, workplace] = pick(JOBS); employees.push(employee(p, String(int(10000, 99999)), job, workplace)) }
}

// What the real employee list also has: grades, start dates, and the three kinds of unlinked employees
// (no ID, ID not in the registry, same ID but another first name). Added after all the people so the
// fictional citizens above do not change.
const date = () => `${int(1995, 2024)}-${String(int(1, 12)).padStart(2, '0')}-01`
for (const e of employees) {
  e.grade = maybe(`الدرجة ${int(1, 10)}`, 0.9)
  e.start = maybe(date(), 0.65)
}
const unlinked = (id: string | null, first: string) => {
  const [job, workplace] = pick(JOBS)
  const p = { id: id ?? '', first, father: pick(FIRST), grand: maybe(pick(FIRST)), family: pick(FAMILY), mother: null, dob: maybe(date()) } as SourcePerson
  employees.push({ ...employee(p, String(int(100, 99999)), job, workplace), id, grade: maybe(`الدرجة ${int(1, 10)}`, 0.9), start: maybe(date(), 0.65) })
}
for (let i = 0; i < 10; i++) unlinked(null, pick(FIRST))
for (let i = 0; i < 10; i++) unlinked(newId(), pick(FIRST))
for (let i = 0; i < 10; i++) {
  const holder = people[int(41, people.length - 1)]
  let first = pick(FIRST)
  while (normalize(first) === normalize(holder.first)) first = pick(FIRST)
  unlinked(holder.id, first)
}

// Saja's family (Phase 2, task 8), all fictional. The sample already has her mother and a brother in her house;
// this adds her father and a sister there, and the grandfather and an older sister in other houses of the same
// area, so they show as «محتمل».
const relative = (first: string, father: string, grand: string, family: string, mother: string | null, dob: string, houseNo: number) =>
  people.push({ ...home, id: newId(), first, father, grand, family, mother, dob, houseNo })
relative('ناجي', 'محمد', 'يوسف', 'ابو طير', 'حليمة', '1966-09-03', 112)
relative('مريم', 'ناجي', 'محمد', 'ابو طير', 'آمنة', '2004-06-09', 112)
relative('محمد', 'يوسف', 'علي', 'ابو طير', null, '1939-05-01', 7)
relative('هدى', 'ناجي', 'محمد', 'ابو طير', 'آمنة', '1993-01-14', 31)

// Suspected duplicates (Phase 2, task 11), all fictional, after the design's examples: the second record of three
// sample people, and one pair with no mother's name.
const record = (id: string, first: string, father: string, grand: string, family: string, mother: string | null, dob: string, area: string, houseNo: number) => {
  if (usedIds.has(id)) throw new Error(`demo ID ${id} is already used`)
  usedIds.add(id)
  const code = areaCode(area)
  people.push({ id, first, father, grand, family, mother, dob, gov: areaGov.get(code) ?? null, area: code, hoodNo: 2, houseNo, hood: null, nahia: null })
}
record('407551203', 'سجى', 'ناجي', 'محمد', 'ابوطير', 'امنه', '1996-04-12', 'عبسان الكبيرة', 0) // high: name + mother + birth date
record('402667051', 'محمد', 'سالم', 'احمد', 'الاغا', null, '1979-08-19', 'الرمال', 15) // high: IDs one swap apart, no mother
record('404229016', 'عائشه', 'محمود', 'خليل', 'ابوسمره', 'رقيه', '1991-10-03', 'الشوكة', 58) // medium: birth date one day apart
record('403311208', 'علي', 'حسن', 'محمود', 'نصار', null, '1975-05-05', 'جباليا', 3) // medium: no mother, IDs far apart
record('408876541', 'علي', 'حسن', 'محمود', 'نصار', null, '1975-05-05', 'النصيرات', 11)

const tmp = `${out}.tmp`
rmSync(tmp, { force: true })
const db = new DatabaseSync(tmp)
buildIndex(db, { govs: GOVS, areas, people, employees })
db.exec('VACUUM')
db.close()
renameSync(tmp, out)
console.log(`done: ${out} (${people.length} fictional people, ${employees.length} employees)`)
