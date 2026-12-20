// Reviews of suspected duplicates (Phase 2, task 11), kept on this device only. A pair is keyed by a SHA-256 hash
// of its two IDs, so the stored list holds no ID. Users and names come with step 6g.
import type { DupRow, PersonRow } from '../db/protocol.ts'
import { normalize } from '../search/search.ts'
import { count } from './format.ts'

export type Decision = 'same' | 'different'
/** by: who decided (step 6g); reviews from before accounts have none. */
export interface Review { d: Decision; at: number; by?: string }
export type Reviews = Record<string, Review>

const KEY = 'sjel.dupReviews'

export function loadReviews(): Reviews {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Reviews) : {}
  } catch {
    return {}
  }
}

export function saveReview(hash: string, d: Decision, by: string): Reviews {
  const all = { ...loadReviews(), [hash]: { d, at: Date.now(), by } }
  localStorage.setItem(KEY, JSON.stringify(all))
  return all
}

/** The pair's key: SHA-256 of the two IDs in order, as hex. The same whichever record comes first. */
export async function pairHash(idA: string, idB: string): Promise<string> {
  const text = [idA, idB].sort().join('|')
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
}

export const decisionText = (d: Decision) => (d === 'same' ? 'نفس الشخص' : 'ليسا نفس الشخص')
export const levelText = (level: 1 | 2) => (level === 1 ? 'عالٍ' : 'متوسط')

/** «بيوم»، «بيومين»، «بـ 5 أيام»، «بـ 40 يومًا». */
export function byDays(n: number): string {
  if (n === 1) return 'بيوم'
  if (n === 2) return 'بيومين'
  return `بـ ${count(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'أيام' : 'يومًا'}`
}

const nameParts = (p: PersonRow) => [p.first, p.father, p.grand, p.family]

/** Why the pair is suspected, as the design words it: «الاسم بعد التطبيع + الأم + الميلاد · الرقمان متقاربان». */
export function dupReason(r: DupRow, a?: PersonRow, b?: PersonRow): string {
  const sameRaw = a && b && nameParts(a).every((x, i) => x === nameParts(b)[i])
  let s = sameRaw === false ? 'الاسم بعد التطبيع' : 'الاسم'
  if (r.mother) s += ' + الأم'
  s += r.dob_days === 0 ? ' + الميلاد' : ` · الميلاد يختلف ${byDays(r.dob_days)}`
  if (r.ids_close) s += ' · الرقمان متقاربان'
  if (!r.mother) s += ' · اسم الأم غير مسجّل'
  return s
}

/** How two values of one field compare: the same, the same after normalize(), or different. */
export function fieldMatch(a: string | null, b: string | null, names: boolean): 'same' | 'normalized' | 'different' {
  if ((a ?? '') === (b ?? '')) return 'same'
  if (names && a && b && normalize(a) === normalize(b)) return 'normalized'
  return 'different'
}
