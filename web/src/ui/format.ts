// تنسيق الأرقام والأزمنة للعرض. الأرقام لاتينية دائمًا (0–9) حسب المواصفات.

/** 3559320 ← «3,559,320». */
export const count = (n: number) => n.toLocaleString('en-US')

/** 3559320 ← «3.55M» (للشارات والتنقل فقط). يقطع ولا يقرّب، فلا يُظهر أكثر من الموجود. */
export const compact = (n: number) => (n >= 1e6 ? `${(Math.floor(n / 1e4) / 100).toFixed(2)}M` : count(n))

/** حجم ملف بـ KB أو MB أو GB. */
export const size = (bytes: number) =>
  bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : bytes >= 1024 ** 2 ? `${Math.round(bytes / 1024 ** 2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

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

const rtf = new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'auto' })

/** «قبل 4 دقائق»، «أمس»… بأرقام لاتينية. */
/** The index counts as old (issue #3, step 10) once it was built more than this many days ago. */
export const STALE_DAYS = 30
export const isStale = (builtAt: string, now = Date.now()): boolean => now - Date.parse(builtAt) > STALE_DAYS * 86_400_000

export function ago(at: number, now = Date.now()): string {
  const s = Math.round((at - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return rtf.format(0, 'second')
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}
