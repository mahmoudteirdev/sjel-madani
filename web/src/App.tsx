// Step 3 benchmark page: import the index into OPFS and measure search speed in the browser.
// Shows counts and timings only, never names or IDs. Replaced by the real home screen in step 4.
import { useEffect, useState } from 'react'
import { db } from './db/client.ts'
import type { BenchResult, Status } from './db/protocol.ts'

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(0)} MB`

function App() {
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [bench, setBench] = useState<BenchResult | null>(null)
  const [single, setSingle] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => { db.status().then(setStatus, e => setError(String(e.message))) }, [])

  async function doImport(source: File | string) {
    setError(''); setBench(null)
    const persisted = await navigator.storage?.persist?.()
    const t = performance.now()
    try {
      const s = await db.import(source, (done, size) => setBusy(`استيراد ${mb(done)} من ${mb(size)}`))
      setStatus(s)
      setBusy(`اكتمل الاستيراد في ${((performance.now() - t) / 1000).toFixed(1)} ث · تخزين دائم: ${persisted ? 'نعم' : 'لا'}`)
    } catch (e) { setError((e as Error).message); setBusy('') }
  }

  async function doBench() {
    setError(''); setBusy('جارٍ القياس…')
    try {
      const cold = performance.now()
      await db.find('محمد')
      const coldMs = performance.now() - cold
      const r = await db.bench(200)
      setBench(r)
      setBusy(`أول استعلام (بارد): ${coldMs.toFixed(0)} ms`)
    } catch (e) { setError((e as Error).message); setBusy('') }
  }

  async function doSingle(e: React.FormEvent) {
    e.preventDefault()
    const t = performance.now()
    const r = await db.find(query)
    setSingle(r.error ?? `${r.total.toLocaleString('en')} نتيجة · ${r.ms.toFixed(1)} ms في العامل · ${(performance.now() - t).toFixed(1)} ms ذهابًا وإيابًا`)
  }

  return (
    <main style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)', justifyItems: 'start', maxWidth: 720 }}>
      <h1 className="title-lg" style={{ margin: 0 }}>قياس الفهرس في المتصفح</h1>
      <p className="body" style={{ margin: 0 }} data-testid="status">
        {status === null ? 'جارٍ التحميل…' : status.ready
          ? <>الفهرس جاهز: <span className="sm-num">{status.people.toLocaleString('en')}</span> سجل · بُني <span className="sm-mono">{status.builtAt.slice(0, 10)}</span></>
          : 'لا يوجد فهرس في المتصفح بعد.'}
      </p>
      <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <label className="sm-btn">
          استيراد من ملف
          <input type="file" accept=".sqlite" hidden onChange={e => e.target.files?.[0] && doImport(e.target.files[0])} />
        </label>
        {import.meta.env.DEV && <button type="button" className="sm-btn" onClick={() => doImport('/__dev/index.sqlite')}>استيراد من خادم التطوير</button>}
        <button type="button" className="sm-btn sm-btn--primary" disabled={!status?.ready} onClick={doBench}>قياس السرعة</button>
      </div>
      {busy && <p className="body" style={{ margin: 0 }} data-testid="busy">{busy}</p>}
      {error && <p className="body" role="alert" style={{ margin: 0, color: 'var(--danger-text)' }}>{error}</p>}
      {bench && <pre className="sm-mono" data-testid="bench" style={{ margin: 0 }}>{JSON.stringify(bench, null, 2)}</pre>}
      {status?.ready && (
        <form onSubmit={doSingle} style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <input className="sm-input" value={query} onChange={e => setQuery(e.target.value)} aria-label="استعلام" />
          <button type="submit" className="sm-btn">بحث</button>
          {single && <span className="body" data-testid="single">{single}</span>}
        </form>
      )}
    </main>
  )
}

export default App
