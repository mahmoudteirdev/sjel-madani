// رسائل الخيط الرئيسي ↔ عامل قاعدة البيانات.
import type { BenchResult } from './bench.ts'
import type { FindResult, PersonRow } from './query.ts'

export type Status = { ready: false } | { ready: true; builtAt: string; people: number }

export type Request =
  | { id: number; type: 'status' }
  | { id: number; type: 'import'; source: File | string }
  | { id: number; type: 'find'; query: string; smart: boolean; offset: number }
  | { id: number; type: 'bench'; n: number }

export type Response =
  | { id: number; result: unknown }
  | { id: number; error: string }
  | { id: number; progress: { done: number; size: number } }

export type FindResponse = FindResult & { people: PersonRow[]; ms: number }
export type { BenchResult }
