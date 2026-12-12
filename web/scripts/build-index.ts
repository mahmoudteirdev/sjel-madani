// سجل مدني · بناء الفهرس من قاعدة Access الأصلية.
// تشغيل: node scripts/build-index.ts <source.mdb> <out.sqlite>
// يكتب إلى ملف مؤقت ثم يستبدل الناتج عند النجاح فقط، فلا يبقى فهرس نصف مبني.
import { readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import MDBReader from 'mdb-reader'
import { buildIndex, type SourceEmployee, type SourcePerson } from './build.ts'

const [src, out] = process.argv.slice(2)
if (!src || !out) {
  console.error('usage: node scripts/build-index.ts <source.mdb> <out.sqlite>')
  process.exit(1)
}

type Value = string | number | boolean | Date | null | undefined
type Rec = Record<string, Value>
const str = (v: Value) => (v === null || v === undefined ? null : String(v))
const int = (v: Value) => (typeof v === 'number' ? v : null)
// mdb-reader يعيد تواريخ Access منتصف الليل UTC، فنأخذ التاريخ بتوقيت UTC.
const isoDate = (v: Value) => (v instanceof Date ? v.toISOString().slice(0, 10) : null)

const started = Date.now()
const log = (msg: string) => console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] ${msg}`)

const reader = new MDBReader(readFileSync(src))
const rowsOf = (table: string) => reader.getTable(table).getData() as Rec[]

function* people(): Generator<SourcePerson> {
  const t = reader.getTable('Sgaza')
  const chunk = 250_000
  for (let off = 0; off < t.rowCount; off += chunk)
    for (const r of t.getData({ rowOffset: off, rowLimit: chunk }) as Rec[])
      yield {
        id: str(r['الهوية']) ?? '',
        first: str(r['الاسم']),
        father: str(r['الاب']),
        grand: str(r['الجد']),
        family: str(r['العائلة']),
        mother: str(r['اسم الام']),
        dob: isoDate(r['تاريخ الميلاد']),
        gov: int(r['رمز المحافظة']),
        area: int(r['رمز المنطقة']),
        hoodNo: int(r['رقم الحي']),
        houseNo: int(r['رقم المنزل']),
        hood: str(r['الحي']),
        nahia: int(r['الناحية']),
      }
}

const employees: SourceEmployee[] = rowsOf('قائمة الموظفين').map(r => ({
  eid: str(r['الرقم الوظيفي']),
  id: str(r['الهوية']),
  first: str(r['الاسم']),
  father: str(r['الاب']),
  grand: str(r['الجد']),
  family: str(r['العائلة']),
  dob: isoDate(r['تاريخ الميلاد']),
  birthplace: str(r['مكان الميلاد']),
  gender: str(r['الجنس']),
  mother: str(r['اسم الام']),
  marital: str(r['الحالة الجتماعية']),
  children: int(r['عدد الاولاد']),
  spouse: str(r['اسم الزوجة']),
  address: str(r['العنوان']),
  job: str(r['العمل']),
  grade: str(r['الدرجة']),
  start: isoDate(r['تاريخ بداية العمل']),
  workplace: str(r['مكان العمل']),
}))

const tmp = `${out}.tmp`
rmSync(tmp, { force: true })
const db = new DatabaseSync(tmp)
buildIndex(db, {
  govs: rowsOf('المحافظات').map(r => [Number(r['رقم المحافظة']), String(r['اسم المحافظة'])]),
  areas: rowsOf('المناطق').map(r => [Number(r['رمز المنطقة']), String(r['اسم النطقة'])]),
  people: people(),
  employees,
}, log)
log('vacuum')
db.exec('VACUUM')
db.close()
renameSync(tmp, out)
log(`done: ${out} (${(statSync(out).size / 1024 / 1024).toFixed(0)} MB)`)
