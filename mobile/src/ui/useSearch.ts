import { useRef, useState } from 'react'

/** A search and its pages. ask: one page of the answer, from offset on. */
export function useSearch<F, R extends { total: number; rows: unknown[] }>(ask: (query: string, filter: F, offset: number) => Promise<R>) {
  const [found, setFound] = useState<(R & { query: string; filter: F }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const asked = useRef(0) // only the answer to the latest request counts
  const more = useRef(false)

  /** The answer, or null when it failed or a newer search took its place. */
  const search = async (query: string, filter: F): Promise<R | null> => {
    const turn = ++asked.current
    setBusy(true)
    setError(null)
    try {
      const r = await ask(query, filter, 0)
      if (turn !== asked.current) return null
      setFound({ ...r, query, filter })
      return r
    } catch (x) {
      if (turn === asked.current) { setFound(null); setError((x as Error).message) }
      return null
    } finally {
      if (turn === asked.current) setBusy(false)
    }
  }
  const loadMore = async () => {
    if (!found || busy || more.current || found.rows.length >= found.total) return
    more.current = true
    const turn = asked.current
    try {
      const r = await ask(found.query, found.filter, found.rows.length)
      if (turn === asked.current) setFound({ ...found, rows: [...found.rows, ...r.rows] })
    } catch (x) {
      if (turn === asked.current) setError((x as Error).message)
    } finally {
      more.current = false
    }
  }
  return { found, busy, error, setError, search, loadMore }
}
