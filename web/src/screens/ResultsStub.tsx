// Temporary results screen for step 4a: runs the search and shows the count and time only.
// Replaced by the real results table in step 4b.
import { useEffect, useState } from 'react'
import { db } from '../db/client.ts'
import type { FindResponse } from '../db/protocol.ts'
import { results } from '../ui/format.ts'

interface Props {
  query: string
  smart: boolean
  onResult: (r: FindResponse) => void
  onBack: () => void
}

export function ResultsStub({ query, smart, onResult, onBack }: Props) {
  const [r, setR] = useState<FindResponse | null>(null)
  useEffect(() => {
    let live = true
    if (query) db.find(query, { smart }).then(res => { if (live) { setR(res); onResult(res) } })
    return () => { live = false }
  }, [query, smart, onResult])

  return (
    <main style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)', justifyItems: 'start' }}>
      <h1 className="title-lg" style={{ margin: 0 }}>النتائج</h1>
      <p className="body" aria-live="polite" style={{ margin: 0 }}>
        {!query ? 'اكتب استعلامًا في الشاشة الرئيسية.' : r === null ? 'جارٍ البحث…' : r.error ?? <>{results(r.total)} لـ «{query}» · <span className="sm-num">{r.ms.toFixed(0)} ms</span></>}
      </p>
      <button type="button" className="sm-btn" onClick={onBack}>العودة إلى الرئيسية</button>
    </main>
  )
}
