// تنسيق الأرقام والأزمنة للعرض. الأرقام لاتينية دائمًا (0–9) حسب المواصفات.

/** 3559320 ← «3,559,320». */
export const count = (n: number) => n.toLocaleString('en-US')

/** 3559320 ← «3.55M» (للشارات والتنقل فقط). يقطع ولا يقرّب، فلا يُظهر أكثر من الموجود. */
export const compact = (n: number) => (n >= 1e6 ? `${(Math.floor(n / 1e4) / 100).toFixed(2)}M` : count(n))

/** حجم ملف بـ MB أو GB. */
export const size = (bytes: number) =>
  bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`

/** «نتيجة واحدة»، «نتيجتان»، «3 نتائج»، «38 نتيجة»: العدد مع تمييزه الصحيح. */
export function results(n: number): string {
  if (n === 0) return 'لا نتائج'
  if (n === 1) return 'نتيجة واحدة'
  if (n === 2) return 'نتيجتان'
  const r = n % 100
  return `${count(n)} ${r >= 3 && r <= 10 ? 'نتائج' : 'نتيجة'}`
}

const rtf = new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'auto' })

/** «قبل 4 دقائق»، «أمس»… بأرقام لاتينية. */
export function ago(at: number, now = Date.now()): string {
  const s = Math.round((at - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return rtf.format(0, 'second')
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}
