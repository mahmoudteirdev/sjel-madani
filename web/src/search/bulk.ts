// Bulk ID search (Phase 2, task 10): turns a pasted list or a CSV file into entries, each with its
// source line, and checks them before matching: 9 digits, no letters, not repeated in the list.

export const BULK_MAX = 5000

export type Problem = { kind: 'chars' } | { kind: 'length'; digits: number }

export interface Entry {
  /** Source line, from 1. */
  line: number
  /** As written (trimmed), for showing and correcting. */
  raw: string
  /** Normalized digits when the entry is a valid 9-digit ID. */
  id: string | null
  problem: Problem | null
  /** Line of the first entry with the same ID, when this one repeats it. */
  dupOf: number | null
}

export interface Checked {
  entries: Entry[]
  valid: number
  invalid: number
  dups: number
  /** Valid IDs without repeats, in list order: what gets matched. */
  unique: string[]
}

const DIGITS: Record<string, string> = {}
for (let i = 0; i < 10; i++) {
  DIGITS[String.fromCharCode(0x660 + i)] = String(i) // ٠–٩
  DIGITS[String.fromCharCode(0x6f0 + i)] = String(i) // ۰–۹
}
const clean = (s: string) => s.replace(/[٠-٩۰-۹]/g, c => DIGITS[c]).replace(/[\s\u200e\u200f"']/g, '')

/** Separators inside one line of a pasted list. Spaces are not: «401 237 958» is one ID. */
const SEP = /[,،;؛\t]+/

/**
 * Pasted text: every line may hold one or more entries, separated by commas, semicolons or tabs.
 * CSV (file): only the column with the most valid IDs is read, and a header row without digits is skipped.
 */
export function parseIds(text: string, csv = false): Entry[] {
  const lines = text.split(/\r\n|\r|\n/)
  return parseCells(lines.map(l => l.split(SEP).map(c => c.trim())), csv)
}

/**
 * An Excel sheet's cells as text. Excel drops the leading zero of an ID typed as a number (some real IDs start
 * with 0), so a number cell of 8 digits gets it back.
 */
export function parseSheet(rows: readonly (readonly unknown[])[]): Entry[] {
  const text = (v: unknown) => {
    if (typeof v === 'number') { const s = String(v); return /^\d{8}$/.test(s) ? `0${s}` : s }
    return typeof v === 'string' ? v.trim() : ''
  }
  return parseCells(rows.map(r => r.map(text)), true)
}

function parseCells(cells: string[][], csv: boolean): Entry[] {
  const out: Omit<Entry, 'dupOf'>[] = []
  const entry = (line: number, raw: string) => {
    const d = clean(raw)
    const problem: Problem | null = !/^\d+$/.test(d) ? { kind: 'chars' } : d.length !== 9 ? { kind: 'length', digits: d.length } : null
    out.push({ line, raw, id: problem ? null : d, problem })
  }
  if (csv) {
    const width = cells.reduce((n, r) => Math.max(n, r.length), 0)
    let col = 0
    let best = -1
    for (let c = 0; c < width; c++) {
      const n = cells.filter(r => /^\d{9}$/.test(clean(r[c] ?? ''))).length
      if (n > best) { best = n; col = c }
    }
    cells.forEach((r, i) => {
      const raw = r[col] ?? ''
      if (raw && !(i === 0 && !/[0-9٠-٩۰-۹]/.test(raw))) entry(i + 1, raw)
    })
  } else {
    cells.forEach((r, i) => { for (const raw of r) if (raw) entry(i + 1, raw) })
  }
  return markDups(out)
}

function markDups(list: Omit<Entry, 'dupOf'>[]): Entry[] {
  const first = new Map<string, number>()
  return list.map(e => {
    if (!e.id) return { ...e, dupOf: null }
    const at = first.get(e.id)
    if (at === undefined) first.set(e.id, e.line)
    return { ...e, dupOf: at ?? null }
  })
}

export function check(entries: Entry[]): Checked {
  const unique = entries.filter(e => e.id && e.dupOf === null).map(e => e.id!)
  const invalid = entries.filter(e => e.problem).length
  return { entries, valid: entries.length - invalid, invalid, dups: entries.length - invalid - unique.length, unique }
}

/** «رقم واحد»، «رقمان»، «7 أرقام»، «12 رقمًا». */
export function digitsText(n: number): string {
  if (n === 1) return 'رقم واحد'
  if (n === 2) return 'رقمان'
  return n >= 3 && n <= 10 ? `${n} أرقام` : `${n} رقمًا`
}

/** What is wrong with an entry, for the list check and the results note. */
export function problemText(p: Problem): string {
  if (p.kind === 'chars') return 'فيه حروف أو رموز'
  return p.digits < 9 ? `${digitsText(p.digits)} فقط` : `${digitsText(p.digits)}، والمطلوب 9`
}
