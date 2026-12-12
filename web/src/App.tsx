// App shell: screen state in the browser history (never the query in the URL), index status,
// stats, recent searches and theme.
import { useCallback, useEffect, useState } from 'react'
import { db } from './db/client.ts'
import type { FindResponse, IndexStats, Status } from './db/protocol.ts'
import { Home, type ImportState } from './screens/Home.tsx'
import { ResultsStub } from './screens/ResultsStub.tsx'
import { isIdQuery } from './search/search.ts'
import { addRecent, clearRecent, loadRecent } from './ui/recent.ts'
import { applyTheme, initialTheme } from './ui/theme.ts'
import { TopBar, type Screen } from './ui/TopBar.tsx'

type View = { screen: 'home' } | { screen: 'results'; query: string; smart: boolean }

function App() {
  const [view, setView] = useState<View>({ screen: 'home' })
  const [status, setStatus] = useState<Status | null>(null)
  const [stats, setStats] = useState<IndexStats | null>(null)
  const [recent, setRecent] = useState(loadRecent)
  const [lastMs, setLastMs] = useState<number | null>(null)
  const [smart, setSmart] = useState(true)
  const [theme, setTheme] = useState(initialTheme)
  const [importing, setImporting] = useState<ImportState | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [imported, setImported] = useState(false)

  useEffect(() => applyTheme(theme), [theme])

  const refresh = useCallback(async (s: Status) => {
    setStatus(s)
    setStats(s.ready ? await db.stats() : null)
  }, [])

  useEffect(() => {
    db.status().then(refresh, () => setStatus({ ready: false }))
  }, [refresh])

  // الرجوع والتقدم في المتصفح يبدّلان الشاشة. الاستعلام في history.state فقط، لا في الرابط.
  useEffect(() => {
    history.replaceState({ screen: 'home' } satisfies View, '')
    const onPop = (e: PopStateEvent) => setView((e.state as View | null) ?? { screen: 'home' })
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  const go = (v: View) => {
    history.pushState(v, '')
    setView(v)
  }

  const onNavigate = (s: Screen) => {
    if (s === view.screen) return
    go(s === 'home' ? { screen: 'home' } : { screen: 'results', query: '', smart })
  }

  const onSearch = (query: string, mode: boolean) => go({ screen: 'results', query, smart: mode })

  const onResult = useCallback((r: FindResponse) => {
    setLastMs(r.ms)
    if (r.error || view.screen !== 'results') return
    setRecent(addRecent({ q: view.query, smart: view.smart, kind: isIdQuery(view.query) ? 'id' : 'name', total: r.total, at: Date.now() }))
  }, [view])

  async function onImport(source: File | string) {
    setImportError(null)
    setImported(false)
    setImporting({ done: 0, size: source instanceof File ? source.size : 0 })
    try {
      await navigator.storage?.persist?.()
      await refresh(await db.import(source, (done, size) => setImporting({ done, size })))
      setImported(true)
    } catch (e) {
      setImportError((e as Error).message)
      await db.status().then(refresh, () => setStatus({ ready: false }))
    } finally {
      setImporting(null)
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <TopBar
        screen={view.screen}
        onNavigate={onNavigate}
        status={status}
        lastMs={lastMs}
        theme={theme}
        onToggleTheme={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
      />
      {view.screen === 'home' ? (
        <Home
          status={status}
          stats={stats}
          recent={recent}
          lastMs={lastMs}
          smart={smart}
          onSmartChange={setSmart}
          onSearch={onSearch}
          onClearRecent={() => setRecent(clearRecent())}
          onImport={onImport}
          importing={importing}
          importError={importError}
          imported={imported}
        />
      ) : (
        <ResultsStub key={`${view.query}|${view.smart}`} query={view.query} smart={view.smart} onResult={onResult} onBack={() => history.back()} />
      )}
    </div>
  )
}

export default App
