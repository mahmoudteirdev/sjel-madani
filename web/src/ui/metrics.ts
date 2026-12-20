// «مؤشرات النجاح» (Phase 2, task 12): a log of citizen searches kept on this device for 30 days. Each event holds
// only when it ran, its kind (ID, or how many name parts), how many results, why it found nothing, and how long until
// a card was opened. Never the query, a name or an ID.
import { isIdQuery, queryParts } from '../search/search.ts'

export type Reason = 'typo' | 'id' | 'strict' | 'none'
export type Kind = 'id' | 1 | 2 | 3 | 4
/** t: when the results came; k: kind; n: results; z: why none; o: ms until the first card was opened. */
export interface SearchEvent { t: number; k: Kind; n: number; z?: Reason; o?: number }

const KEY = 'sjel.metrics'
const DAY = 86_400_000
export const KEEP_DAYS = 30
export const PERIOD_DAYS = 14

/** Targets from the design. */
export const TARGET = { completion: 0.95, openMs: 10_000, noResults: 0.05 }

export function loadEvents(now = Date.now()): SearchEvent[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? (v as SearchEvent[]).filter(e => now - e.t < KEEP_DAYS * DAY) : []
  } catch {
    return []
  }
}

const save = (events: SearchEvent[]) => localStorage.setItem(KEY, JSON.stringify(events))

// The search the next card opening belongs to, in memory only: its key holds the query and is never stored.
let current: { key: string; t: number } | null = null

/** Logs a search as its results arrive. key identifies the search on screen (query, mode and filter). */
export function logSearch(key: string, query: string, smart: boolean, total: number, suggestion: string | null, now = Date.now()) {
  const id = isIdQuery(query)
  const e: SearchEvent = { t: now, k: id ? 'id' : (Math.min(4, Math.max(1, queryParts(query).length)) as Kind), n: total }
  if (!total) e.z = suggestion ? 'typo' : id ? 'id' : !smart ? 'strict' : 'none'
  save([...loadEvents(now), e])
  current = { key, t: now }
}

/** A card was opened on the search with this key: the first opening sets the time to the record. */
export function logOpen(key: string, now = Date.now()) {
  if (current?.key !== key) return
  const events = loadEvents(now)
  const e = events.find(x => x.t === current!.t)
  current = null
  if (!e || e.o !== undefined) return
  e.o = now - e.t
  save(events)
}

export function clearEvents() {
  localStorage.removeItem(KEY)
  current = null
}

const KIND_TEXT: Record<Kind, string> = { id: 'رقم الهوية', 1: 'الاسم المفرد', 2: 'الاسم الثنائي', 3: 'الاسم الثلاثي', 4: 'الاسم الرباعي' }
export const kindText = (k: Kind) => KIND_TEXT[k]
export const REASONS: [Reason, string][] = [
  ['typo', 'خطأ إملائي محتمل («هل تقصد» وجد بديلًا)'],
  ['id', 'رقم هوية غير موجود في الفهرس'],
  ['strict', 'المطابقة الحرفية كانت مفعّلة'],
  ['none', 'لا سجل بالاسم'],
]

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const share = (part: number, all: number) => (all ? part / all : null)

/** Midnight of a day, local time. */
const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
/** Midnight n days after the midnight `day` (days are not always 24 hours where clocks change). */
const addDays = (day: number, n: number) => dayStart(day + n * DAY + DAY / 2)

export interface Summary {
  searches: number
  /** Searches with results that ended with a card opened; null without such searches. */
  completion: number | null
  /** The kind of search with the lowest completion (at least 5 searches with results). */
  weakest: Kind | null
  /** Median ms from the results to the first card opened. */
  openMs: number | null
  noResults: number | null
  /** The no-results share in the 14 days before, if there were searches then. */
  noResultsBefore: number | null
  /** Oldest first: date (MM/DD) and searches. */
  daily: { day: string; n: number }[]
  /** Share of each reason among the searches without results, in REASONS order. */
  reasons: { reason: Reason; share: number }[]
}

export function summarize(events: SearchEvent[], now = Date.now()): Summary {
  const from = addDays(dayStart(now), 1 - PERIOD_DAYS)
  const inPeriod = events.filter(e => e.t >= from && e.t <= now)
  const before = events.filter(e => e.t >= addDays(from, -PERIOD_DAYS) && e.t < from)
  const found = inPeriod.filter(e => e.n > 0)
  const none = inPeriod.filter(e => e.n === 0)
  const completionOf = (es: SearchEvent[]) => share(es.filter(e => e.o !== undefined).length, es.length)

  let weakest: Kind | null = null
  let low = Infinity
  for (const k of ['id', 1, 2, 3, 4] as Kind[]) {
    const es = found.filter(e => e.k === k)
    const c = completionOf(es)
    if (es.length >= 5 && c !== null && c < low) { low = c; weakest = k }
  }
  const daily = Array.from({ length: PERIOD_DAYS }, (_, i) => {
    const start = addDays(from, i)
    const end = addDays(start, 1)
    const d = new Date(start)
    const n = inPeriod.filter(e => e.t >= start && e.t < end).length
    return { day: `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`, n }
  })
  return {
    searches: inPeriod.length,
    completion: completionOf(found),
    weakest,
    openMs: median(found.flatMap(e => (e.o === undefined ? [] : [e.o]))),
    noResults: share(none.length, inPeriod.length),
    noResultsBefore: share(before.filter(e => e.n === 0).length, before.length),
    daily,
    reasons: REASONS.map(([reason]) => ({ reason, share: none.length ? none.filter(e => e.z === reason).length / none.length : 0 })),
  }
}
