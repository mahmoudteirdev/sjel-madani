// What an entry of «سجل الاطلاع» looks like, for the screens and the server alike.
import { formatId } from '../search/search.ts'

export type Action = 'search' | 'view' | 'copy' | 'print' | 'export' | 'alert'
export const ACTION_TEXT: Record<Action, string> = {
  search: 'بحث', view: 'اطلاع', copy: 'نسخ', print: 'طباعة', export: 'تصدير', alert: 'نشاط غير معتاد',
}

/** A file or a printed page that left the app: its description only, never its content. */
export type FileFormat = 'xlsx' | 'csv' | 'print'
export interface FileInfo { name: string; count: number; format: FileFormat; masked: boolean }

export interface Entry {
  seq?: number
  t: number
  user: string
  /** The user's name at the time, so the log still reads right after a rename. */
  userName: string
  action: Action
  /** The person's name, or the search text and its result count. */
  text: string
  /** «••• ••• 958», or null when the entry is about no single ID. */
  idMask: string | null
  idHash: string | null
  /** For «تصدير» and «طباعة». */
  file?: FileInfo
}

/** from, to: times in ms. id: a full national ID. */
export interface LogFilter { from: number; to: number; user?: string; action?: Action; id?: string; offset: number; limit: number }
export interface LogPage { total: number; entries: Entry[] }

export const KEEP_DAYS = 365
/** Unusual activity: more than this many different records opened within an hour. */
export const UNUSUAL_VIEWS = 40

export const maskId = (id: string) => {
  const f = formatId(id.replace(/\s/g, ''))
  return f.replace(/\d(?=.{3})/g, '•').replace(/•+/g, '•••')
}
