// App shell: screen state in the browser history (never the query in the URL), index status,
// stats, recent searches and theme.
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from './db/client.ts'
import type { FindResponse, IndexStats, Status } from './db/protocol.ts'
import { Home, type ImportState } from './screens/Home.tsx'
import { Bulk, type BulkInput } from './screens/Bulk.tsx'
import { Compare } from './screens/Compare.tsx'
import { Duplicates, type DupFilter, type Pair } from './screens/Duplicates.tsx'
import { Employees } from './screens/Employees.tsx'
import { FamilyScreen, HouseholdScreen } from './screens/Family.tsx'
import { Geo, type GeoSelection } from './screens/Geo.tsx'
import { Metrics } from './screens/Metrics.tsx'
import { Palette } from './screens/Palette.tsx'
import { Results, type Density, type GovFilter } from './screens/Results.tsx'
import { isIdQuery } from './search/search.ts'
import { logOpen, logSearch } from './ui/metrics.ts'
import { addRecent, clearRecent, loadRecent } from './ui/recent.ts'
import { applyTheme, initialTheme } from './ui/theme.ts'
import { toast } from './ui/toast.ts'
import { Toasts } from './ui/Toasts.tsx'
import { TopBar, type Screen } from './ui/TopBar.tsx'

// openRid: the card to open when the results arrive (a person or employee picked in the palette).
type ResultsView = { screen: 'results'; query: string; smart: boolean; filter: GovFilter | null; page: number; openRid?: number }
type EmployeesView = { screen: 'employees'; query: string; smart: boolean; unlinked: boolean; page: number; openRid?: number }
// The bulk list itself stays in App state, never in the history state (it is a list of IDs).
type BulkView = { screen: 'bulk'; step: 'input' | 'results' }
// back: the results the person was opened from, to return to with their card open.
type PersonView = { screen: 'household'; rid: number; back: ResultsView } | { screen: 'family'; rid: number; back: ResultsView }
type DupsView = { screen: 'dups'; filter: DupFilter; page: number }
// queue: the pairs to compare next (from «كشف التكرار»), rids only.
type CompareView = { screen: 'compare'; a: number; b: number; from: 'dups' | 'results'; queue: Pair[] }
type GeoView = { screen: 'geo' } & GeoSelection
type View = { screen: 'home' } | ResultsView | EmployeesView | BulkView | PersonView | DupsView | CompareView | GeoView | { screen: 'metrics' }

// Slow query (spec): one warning per tab session, above 300 ms. The first query after the page
// loads is skipped: it reads the index from disk cold and is slow for that reason alone.
const SLOW_MS = 300
const SLOW_KEY = 'sjel.slowWarned'
let finds = 0
// «مؤشرات النجاح»: the search a card opening belongs to (query and mode, in memory only).
const metricKey = (query: string, smart: boolean) => `${query}|${smart}`

function App() {
  const [view, setView] = useState<View>({ screen: 'home' })
  const [status, setStatus] = useState<Status | null>(null)
  const [stats, setStats] = useState<IndexStats | null>(null)
  const [recent, setRecent] = useState(loadRecent)
  const [lastMs, setLastMs] = useState<number | null>(null)
  const [smart, setSmart] = useState(true)
  const [density, setDensity] = useState<Density>('compact')
  const [theme, setTheme] = useState(initialTheme)
  const [importing, setImporting] = useState<ImportState | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [imported, setImported] = useState(false)
  const [palette, setPalette] = useState(false)
  const [bulk, setBulk] = useState<BulkInput>({ text: '', source: null, focusLine: null })
  // Set when a citizen search is asked for (not when going back to one): its results are logged for the metrics.
  const pendingMetric = useRef(false)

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

  // بحث جديد يُضاف إلى سجل المتصفح؛ تغيير الوضع أو المحافظة أو الصفحة يستبدل الحالة الحالية.
  const go = (v: View, replace = false) => {
    if (replace) history.replaceState(v, '')
    else history.pushState(v, '')
    setView(v)
  }
  const results = (query: string, mode: boolean): ResultsView => ({ screen: 'results', query, smart: mode, filter: null, page: 0 })
  const employees = (query: string, mode: boolean): EmployeesView => ({ screen: 'employees', query, smart: mode, unlinked: false, page: 0 })

  const onNavigate = (s: Screen) => {
    if (s === view.screen) return
    go(s === 'home' ? { screen: 'home' } : s === 'employees' ? employees('', smart) : s === 'bulk' ? { screen: 'bulk', step: 'input' } : s === 'dups' ? { screen: 'dups', filter: 'high', page: 0 } : s === 'geo' ? { screen: 'geo' } : s === 'metrics' ? { screen: 'metrics' } : results('', smart))
  }
  const openPerson = (id: string, rid: number) => {
    pendingMetric.current = true
    go({ ...results(id, smart), openRid: rid })
  }

  const onSearch = (query: string, mode: boolean, filter: GovFilter | null = null) => {
    setSmart(mode)
    pendingMetric.current = query !== ''
    go({ ...results(query, mode), filter })
  }
  const onSearchEmployees = (query: string, mode: boolean) => {
    setSmart(mode)
    go(employees(query, mode))
  }

  const onResult = useCallback((r: FindResponse, query: string, mode: boolean, firstView: boolean) => {
    setLastMs(r.ms)
    if (++finds > 1 && r.ms > SLOW_MS && !sessionStorage.getItem(SLOW_KEY)) {
      sessionStorage.setItem(SLOW_KEY, '1')
      toast({
        kind: 'warning', title: 'البحث أبطأ من المعتاد',
        text: <>استغرق الاستعلام <span className="sm-num">{Math.round(r.ms)} ms</span>. إعادة استيراد الفهرس من لوحة «الفهرس المحلي» قد تعيد السرعة.</>,
      })
    }
    if (pendingMetric.current) {
      pendingMetric.current = false
      if (!r.error) logSearch(metricKey(query, mode), query, mode, r.total, r.suggestion)
    }
    if (r.error || !firstView) return
    setRecent(addRecent({ q: query, smart: mode, kind: isIdQuery(query) ? 'id' : 'name', total: r.total, at: Date.now() }))
  }, [])

  const onOpened = useCallback(() => {
    const v = history.state as View | null
    if (v?.screen === 'results') logOpen(metricKey(v.query, v.smart))
  }, [])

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
        screen={view.screen === 'compare' ? (view.from === 'dups' ? 'dups' : 'results') : view.screen}
        onNavigate={onNavigate}
        status={status}
        lastMs={lastMs}
        theme={theme}
        onToggleTheme={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
        onOpenPalette={() => setPalette(true)}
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
          onSearchEmployees={onSearchEmployees}
          onClearRecent={() => setRecent(clearRecent())}
          onImport={onImport}
          importing={importing}
          importError={importError}
          imported={imported}
        />
      ) : view.screen === 'bulk' ? (
        <Bulk
          status={status}
          step={view.step}
          input={bulk}
          onInput={setBulk}
          onStep={step => go({ screen: 'bulk', step }, step === 'input' && history.state?.screen === 'bulk')}
        />
      ) : view.screen === 'dups' ? (
        <Duplicates
          status={status}
          onMetrics={() => onNavigate('metrics')}
          filter={view.filter}
          page={view.page}
          onChange={patch => go({ ...view, ...patch }, true)}
          onCompare={(pair, queue) => go({ screen: 'compare', ...pair, from: 'dups', queue })}
        />
      ) : view.screen === 'metrics' ? (
        <Metrics onDups={() => onNavigate('dups')} />
      ) : view.screen === 'geo' ? (
        <Geo
          status={status}
          selection={view}
          onSelect={s => go({ screen: 'geo', ...s }, true)}
          onSearchIn={filter => onSearch('', smart, filter)}
        />
      ) : view.screen === 'compare' ? (
        <Compare
          key={`${view.a}|${view.b}`}
          status={status}
          a={view.a}
          b={view.b}
          from={view.from}
          // The compare screen is always opened on top of the list or the results: going back returns there.
          onBack={() => history.back()}
          onDone={() => {
            const [next, ...rest] = view.queue
            if (next) go({ ...view, ...next, queue: rest }, true)
            else history.back()
          }}
        />
      ) : view.screen === 'household' || view.screen === 'family' ? (
        (() => {
          const Screen = view.screen === 'household' ? HouseholdScreen : FamilyScreen
          return (
            <Screen
              key={`${view.screen}|${view.rid}`}
              status={status}
              rid={view.rid}
              onResults={() => go(view.back)}
              onOpenPerson={openPerson}
              onHousehold={() => go({ ...view, screen: 'household' })}
              onFamily={() => go({ ...view, screen: 'family' })}
            />
          )
        })()
      ) : view.screen === 'employees' ? (
        <Employees
          key={`${view.query}|${view.smart}`}
          status={status}
          stats={stats}
          query={view.query}
          smart={view.smart}
          unlinked={view.unlinked}
          page={view.page}
          onSearch={onSearchEmployees}
          onChange={patch => {
            if (patch.smart !== undefined) setSmart(patch.smart)
            go({ ...view, ...patch, openRid: undefined }, true)
          }}
          openRid={view.openRid}
          onOpenPerson={id => onSearch(id, smart)}
          onHome={() => go({ screen: 'home' })}
        />
      ) : (
        <Results
          key={`${view.query}|${view.smart}`}
          status={status}
          query={view.query}
          smart={view.smart}
          filter={view.filter}
          page={view.page}
          density={density}
          onDensity={setDensity}
          onSearch={onSearch}
          onChange={patch => {
            if (patch.smart !== undefined) {
              setSmart(patch.smart)
              pendingMetric.current = true // switching the matching mode runs the search again
            }
            go({ ...view, ...patch, openRid: undefined }, true)
          }}
          openRid={view.openRid}
          onResult={onResult}
          onOpened={onOpened}
          onHome={() => go({ screen: 'home' })}
          onOpenEmployee={eid => onSearchEmployees(eid, smart)}
          onPersonPage={(screen, rid) => go({ screen, rid, back: { ...view, openRid: rid } })}
          onBulk={() => onNavigate('bulk')}
          onGeo={() => onNavigate('geo')}
          onCompare={(a, b) => go({ screen: 'compare', a, b, from: 'results', queue: [] })}
        />
      )}
      <Palette
        open={palette}
        onOpen={() => setPalette(true)}
        onClose={() => setPalette(false)}
        ready={status?.ready === true}
        smart={smart}
        recent={recent}
        onSearch={onSearch}
        onSearchEmployees={onSearchEmployees}
        onOpenPerson={openPerson}
        onOpenEmployee={(query, rid) => go({ ...employees(query, smart), openRid: rid })}
        onNavigate={onNavigate}
        onToggleTheme={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
      />
      <Toasts />
    </div>
  )
}

export default App
