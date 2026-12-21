// رسائل الخيط الرئيسي ↔ عامل قاعدة البيانات.
import type { EmployeeDetail, EmployeeRow, EmployeesResult, FindResult, GovCount, HouseholdPage, IndexStats, LinkStatus, PersonRow, Family, FamilyLink, Gender, Relation, DupRow, GeoRow, Place } from './query.ts'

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
  | { id: number; type: 'find'; query: string; smart: boolean; offset: number; limit?: number; gov?: number | null; place?: Place }
  | { id: number; type: 'govCounts'; query: string; smart: boolean }
  | { id: number; type: 'household'; rid: number; offset: number }
  | { id: number; type: 'stats' }
  | { id: number; type: 'check' }
  | { id: number; type: 'findEmployees'; query: string; smart: boolean; unlinked: boolean; offset: number; limit?: number }
  | { id: number; type: 'employee'; rid: number }
  | { id: number; type: 'lookupIds'; ids: string[] }
  | { id: number; type: 'family'; rid: number }
  | { id: number; type: 'people'; rids: number[] }
  | { id: number; type: 'dupPairs' }
  | { id: number; type: 'geo'; gov?: number | null; area?: number }

export type Response =
  | { id: number; result: unknown }
  | { id: number; error: string }
  | { id: number; progress: { done: number; size: number } }

export type FindResponse = FindResult & { people: PersonRow[]; ms: number }
export type EmployeesResponse = EmployeesResult & { ms: number }
export type GeoResponse = { govs: GeoRow[]; areas: GeoRow[] | null; hoods: GeoRow[] | null }
export type { DupRow, GeoRow, Place, EmployeeDetail, EmployeeRow, Family, FamilyLink, Gender, GovCount, HouseholdPage, IndexStats, LinkStatus, PersonRow, Relation }
