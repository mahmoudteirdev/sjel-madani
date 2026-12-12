// قياس سرعة البحث على الفهرس الحقيقي. يعمل في المتصفح (worker) وفي Node بالاستعلامات نفسها
// (بذرة ثابتة)، ويعيد أزمنة وبصمة للنتائج فقط: لا أسماء ولا هويات.
import { findPeople, getHousehold, type RunSql } from './query.ts'

export interface Stats { n: number; median: number; p95: number; max: number }
export interface BenchResult {
  name: Stats
  typo: Stats
  id: Stats
  household: Stats
  largestTotal: number
  /** بصمة العدد وأول صفحة لكل استعلام، لمقارنة محركين دون كشف البيانات. */
  fingerprint: string
}

const stats = (ms: number[]): Stats => {
  const s = [...ms].sort((a, b) => a - b)
  const at = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10
  return { n: s.length, median: at(0.5), p95: at(0.95), max: at(1) }
}

export function runBench(run: RunSql, now: () => number, n = 200): BenchResult {
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const total = Number(run('SELECT count(*) AS n FROM people')[0].n)
  const timed = <T,>(bucket: number[], fn: () => T): T => {
    const t = now()
    const r = fn()
    bucket.push(now() - t)
    return r
  }
  const name: number[] = [], typo: number[] = [], id: number[] = [], household: number[] = []
  let largestTotal = 0
  let hash = 2166136261
  const mix = (s: string) => { for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619) >>> 0 }

  for (let i = 0; i < n; i++) {
    const rid = 1 + Math.floor(rand() * total)
    const p = run('SELECT id, first, father, grand, family FROM people WHERE rid = ?', [rid])[0]
    const parts = [p.first, p.father, p.grand, p.family].filter((x): x is string => typeof x === 'string')
    if (parts.length) {
      const q = parts.filter(() => rand() < 0.6).join(' ') || parts[0]
      const r = timed(name, () => findPeople(run, q))
      largestTotal = Math.max(largestTotal, r.total)
      mix(`${r.total}:${r.rids.join(',')};`)
      const w = parts[0]
      const t = timed(typo, () => findPeople(run, [w.slice(0, 1) + 'ك' + w.slice(2), ...parts.slice(1)].join(' ')))
      mix(`${t.total}:${t.suggestion === null ? 0 : t.suggestion.length};`)
    }
    const pid = String(p.id)
    if (/^\d{9}$/.test(pid)) {
      const r = timed(id, () => findPeople(run, pid.slice(0, 5 + Math.floor(rand() * 5))))
      mix(`${r.total}:${r.rids.join(',')};`)
    }
    const h = timed(household, () => getHousehold(run, rid))
    mix(h.complete ? `${h.rids.length};` : '-;')
  }
  return {
    name: stats(name), typo: stats(typo), id: stats(id), household: stats(household),
    largestTotal, fingerprint: hash.toString(16),
  }
}
