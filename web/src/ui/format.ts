// تنسيق الأرقام والأزمنة للعرض. الأرقام لاتينية دائمًا (0–9) حسب المواصفات.
import type { Gender, Relation } from '../db/protocol.ts'

/** 3559320 ← «3,559,320». */
export const count = (n: number) => n.toLocaleString('en-US')

/** 3559320 ← «3.55M» (للشارات والتنقل فقط). يقطع ولا يقرّب، فلا يُظهر أكثر من الموجود. */
export const compact = (n: number) => (n >= 1e6 ? `${(Math.floor(n / 1e4) / 100).toFixed(2)}M` : count(n))

/** تمييز العدد من 3 فما فوق: «3 نتائج»، «38 نتيجة»، «103 نتائج». */
export const resultNoun = (n: number) => (n % 100 >= 3 && n % 100 <= 10 ? 'نتائج' : 'نتيجة')

/** «نتيجة واحدة»، «نتيجتان»، «3 نتائج»، «38 نتيجة»: العدد مع تمييزه الصحيح. */
export function results(n: number): string {
  if (n === 0) return 'لا نتائج'
  if (n === 1) return 'نتيجة واحدة'
  if (n === 2) return 'نتيجتان'
  return `${count(n)} ${resultNoun(n)}`
}

/** «موظف واحد»، «موظفان»، «3 موظفين»، «212 موظفًا». */
export function employeesCount(n: number): string {
  if (n === 0) return 'لا موظفين'
  if (n === 1) return 'موظف واحد'
  if (n === 2) return 'موظفان'
  return `${count(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'موظفين' : 'موظفًا'}`
}

/** «سجل واحد»، «سجلان»، «3 سجلات»، «38 سجلًا». */
export function records(n: number): string {
  if (n === 0) return 'لا سجلات'
  if (n === 1) return 'سجل واحد'
  if (n === 2) return 'سجلان'
  return `${count(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'سجلات' : 'سجلًا'}`
}

/** «ملف واحد»، «ملفان»، «4 ملفات»، «12 ملفًا». */
export function files(n: number): string {
  if (n === 0) return 'لا ملفات'
  if (n === 1) return 'ملف واحد'
  if (n === 2) return 'ملفان'
  return `${count(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'ملفات' : 'ملفًا'}`
}

/** «اليوم 10:52»، «أمس 14:03»، «2026-12-09 10:55». */
export function dayTime(t: number, now = Date.now()): string {
  const d = new Date(t)
  const two = (n: number) => String(n).padStart(2, '0')
  const clock = `${two(d.getHours())}:${two(d.getMinutes())}`
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === new Date(now).toDateString()) return `اليوم ${clock}`
  if (d.toDateString() === yesterday.toDateString()) return `أمس ${clock}`
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${clock}`
}

/** «شخص واحد مسجّل»، «شخصان مسجّلان»، «6 مسجّلين»، «36 مسجّلًا» (سكان منزل). */
export function residents(n: number): string {
  if (n === 1) return 'شخص واحد مسجّل'
  if (n === 2) return 'شخصان مسجّلان'
  return `${count(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'مسجّلين' : 'مسجّلًا'}`
}

/** العمر من تاريخ ميلاد YYYY-MM-DD: «30 سنة»، «سنتان»، «3 سنوات». null إن كان التاريخ غير صالح أو في المستقبل. */
export function age(dob: string, now = new Date()): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const n = now.getFullYear() - y - (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d) ? 1 : 0)
  if (n < 0) return null
  if (n === 0) return 'أقل من سنة'
  if (n === 1) return 'سنة واحدة'
  if (n === 2) return 'سنتان'
  return `${n} ${n % 100 >= 3 && n % 100 <= 10 ? 'سنوات' : 'سنة'}`
}

/** The index counts as old (issue #3, step 10) once it was built more than this many days ago. */
export const isStale = (builtAt: string, days: number, now = Date.now()): boolean => now - Date.parse(builtAt) > days * 86_400_000

/** After «بعد»: «دقيقتين»، «5 دقائق»، «15 دقيقة». */
export const minutes = (n: number) => (n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : `${n} ${n >= 3 && n <= 10 ? 'دقائق' : 'دقيقة'}`)

/** «قبل 4 دقائق»، «أمس»… بأرقام لاتينية. */
export function ago(at: number, now = Date.now()): string {
  // Made here, not when the file loads: the mobile app uses this file too, and its engine has no RelativeTimeFormat.
  const rtf = new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'auto' })
  const s = Math.round((at - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return rtf.format(0, 'second')
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}

/** «الأب»، «أخت»، «ابن/ابنة» (gender unknown): the relation of a link to the selected person. */
export function relationLabel(rel: Relation, gender: Gender): string {
  switch (rel) {
    case 'grandfather': return 'الجد لأب'
    case 'father': return 'الأب'
    case 'mother': return 'الأم'
    case 'sibling': return gender === 'm' ? 'أخ' : gender === 'f' ? 'أخت' : 'أخ/أخت'
    case 'child': return gender === 'm' ? 'ابن' : gender === 'f' ? 'ابنة' : 'ابن/ابنة'
  }
}
