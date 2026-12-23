// What the server answers (server/api.ts), as the screens use it.
import type { EmployeeDetail, EmployeeRow, EmployeesResult, FindResult, GovCount, HouseholdPage, IndexStats, LinkStatus, PersonRow, Family, FamilyLink, Gender, Relation, DupRow, GeoRow, Place } from './query.ts'

export type FindResponse = FindResult & { people: PersonRow[]; ms: number }
export type EmployeesResponse = EmployeesResult & { ms: number }
export type GeoResponse = { govs: GeoRow[]; areas: GeoRow[] | null; hoods: GeoRow[] | null }
export type { DupRow, GeoRow, Place, EmployeeDetail, EmployeeRow, Family, FamilyLink, Gender, GovCount, HouseholdPage, IndexStats, LinkStatus, PersonRow, Relation }

/** What the screens say for each refusal that comes without its own message. */
export const TEXT: Record<string, string> = {
  offline: 'تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.',
  'signed-out': 'انتهت الجلسة.',
  role: 'هذا غير متاح لدورك.',
  failed: 'حدث خطأ في الخادم. أعد المحاولة بعد قليل.',
}

/** Why the server no longer accepts the session: ended, locked for unusual activity, or a new password is due. */
export type Ended = 'signed-out' | 'unusual' | 'must-change'
