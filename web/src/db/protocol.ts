// رسائل الخيط الرئيسي ↔ عامل قاعدة البيانات.
import type { FindResult, GovCount, HouseholdPage, IndexStats, PersonRow } from './query.ts'

/**
 * problem: «locked» = التطبيق مفتوح في تبويب آخر، «unsupported» = المتصفح لا يدعم OPFS،
 * «outdated» = الفهرس المستورد بصيغة أقدم ويحتاج استيراد فهرس جديد.
 */
export type Problem = 'locked' | 'unsupported' | 'outdated'
export type Status =
  | { ready: false; problem?: Problem }
  | { ready: true; builtAt: string; people: number }

export type Request =
  | { id: number; type: 'status' }
  | { id: number; type: 'import'; source: File | string }
  | { id: number; type: 'find'; query: string; smart: boolean; offset: number; gov?: number | null }
  | { id: number; type: 'govCounts'; query: string; smart: boolean }
  | { id: number; type: 'household'; rid: number; offset: number }
  | { id: number; type: 'stats' }

export type Response =
  | { id: number; result: unknown }
  | { id: number; error: string }
  | { id: number; progress: { done: number; size: number } }

export type FindResponse = FindResult & { people: PersonRow[]; ms: number }
export type { GovCount, HouseholdPage, IndexStats, PersonRow }
