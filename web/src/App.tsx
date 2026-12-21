// App shell: screen state in the browser history (never the query in the URL), index status,
// stats, recent searches and theme.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { loadUsers, type PublicUser, type Role } from './auth/accounts.ts'
import { audit, setAuditUser } from './auth/audit.ts'
import { maskId, pruneLog } from './auth/log.ts'
import { endSession, idleFor, idleMs, loadSession, startSession, touchSession, UserContext, type Session } from './auth/session.ts'
import { Admin, AdminTabs, type AdminTab } from './screens/Admin.tsx'
import { ChangePassword, Lock, Login, Setup } from './screens/Auth.tsx'
import { Empty } from './ui/Pager.tsx'
import { db } from './db/client.ts'
import type { FindResponse, IndexStats, Status } from './db/protocol.ts'
import { Home, type ImportState } from './screens/Home.tsx'
import { Bulk, type BulkInput } from './screens/Bulk.tsx'
import { Compare } from './screens/Compare.tsx'
import { Duplicates, type DupFilter, type Pair } from './screens/Duplicates.tsx'
import { Employees } from './screens/Employees.tsx'
import { Exports } from './screens/Exports.tsx'
import { FamilyScreen, HouseholdScreen } from './screens/Family.tsx'
import { Geo, type GeoSelection } from './screens/Geo.tsx'
import { Metrics } from './screens/Metrics.tsx'
import { Palette } from './screens/Palette.tsx'
import { Results, type GovFilter } from './screens/Results.tsx'
import { Settings } from './screens/Settings.tsx'
import { isIdQuery } from './search/search.ts'
import { results as resultsText } from './ui/format.ts'
import { logOpen, logSearch } from './ui/metrics.ts'
import { addRecent, clearRecent, loadRecent, setRecentOwner } from './ui/recent.ts'
import { getPrefs, setPrefs, setPrefsOwner, usePrefs } from './ui/settings.ts'
import { useMedia } from './ui/useMedia.ts'
import { toast } from './ui/toast.ts'
import { Toasts } from './ui/Toasts.tsx'
import { TopBar, type Screen } from './ui/TopBar.tsx'
import { canSee } from './auth/accounts.ts'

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
type AdminView = { screen: 'admin'; tab: 'users' | 'roles' | 'log' }
type View = { screen: 'home' } | ResultsView | EmployeesView | BulkView | PersonView | DupsView | CompareView | GeoView | { screen: 'metrics' } | { screen: 'exports' } | { screen: 'settings' } | AdminView

const HOME: View = { screen: 'home' }
const NO_BULK: BulkInput = { text: '', source: null, focusLine: null }
const UNUSUAL = 'قُفل الحساب تلقائيًا بعد نشاط غير معتاد (اطلاع على عدد كبير من السجلات خلال ساعة). اطلب من مدير النظام فتحه.'

/** Whether the role may see this view (it can come back through the browser history after a role change). */
function permitted(v: View, role: Role) {
  if (v.screen === 'compare') return v.from === 'results' || canSee(role, 'dups')
  return canSee(role, v.screen)
}

// Slow query (spec): one warning per tab session, above 300 ms. The first query after the page
// loads is skipped: it reads the index from disk cold and is slow for that reason alone.
const SLOW_MS = 300
const SLOW_KEY = 'sjel.slowWarned'
let finds = 0
// «مؤشرات النجاح»: the search a card opening belongs to (query and mode, in memory only).
const metricKey = (query: string, smart: boolean) => `${query}|${smart}`

function App() {
  const [auth, setAuth] = useState<Session | null>(() => { const s = loadSession(); setPrefsOwner(s?.user.id ?? null); return s })
  const [hasUsers, setHasUsers] = useState(() => loadUsers().length > 0)
  const [notice, setNotice] = useState<string | null>(null)
  // Marks this sign-in's history entries: Back never brings up what an earlier user had open.
  const sid = useRef(auth?.sid ?? '')
  const [view, setView] = useState<View>(HOME)
  const [status, setStatus] = useState<Status | null>(null)
  const [stats, setStats] = useState<IndexStats | null>(null)
  const [recent, setRecent] = useState(() => { if (!auth) return []; setRecentOwner(auth.user.id); return loadRecent() })
  const [lastMs, setLastMs] = useState<number | null>(null)
  const prefs = usePrefs()
  const [smart, setSmart] = useState(() => getPrefs().smart)
  const systemDark = useMedia('(prefers-color-scheme: dark)')
  const theme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme
  const toggleTheme = () => setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })
  const [importing, setImporting] = useState<ImportState | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [imported, setImported] = useState(false)
  const [palette, setPalette] = useState(false)
  const [bulk, setBulk] = useState<BulkInput>(NO_BULK)
  // Set when a citizen search is asked for (not when going back to one): its results are logged for the metrics.
  const pendingMetric = useRef(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.font = prefs.font
  }, [theme, prefs.font])
  // «سجل الاطلاع» keeps 365 days.
  useEffect(() => { pruneLog().catch(() => {}) }, [])

  const refresh = useCallback(async (s: Status) => {
    setStatus(s)
    setStats(s.ready ? await db.stats() : null)
  }, [])

  useEffect(() => {
    db.status().then(refresh, () => setStatus({ ready: false }))
  }, [refresh])

  // الرجوع والتقدم في المتصفح يبدّلان الشاشة. الاستعلام في history.state فقط، لا في الرابط.
  useEffect(() => {
    history.replaceState({ ...HOME, sid: sid.current }, '')
    const onPop = (e: PopStateEvent) => {
      const s = e.state as (View & { sid?: string }) | null
      if (s && s.sid === sid.current) { setView(s); return }
      history.replaceState({ ...HOME, sid: sid.current }, '')
      setView(HOME)
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  // ── Accounts (step 6g): sign in, sign out, the idle lock ──
  const reset = (owner: string | null) => {
    history.replaceState({ ...HOME, sid: sid.current }, '')
    setView(HOME)
    setBulk(NO_BULK)
    setPalette(false)
    if (owner) setRecentOwner(owner)
    setRecent(owner ? loadRecent() : [])
  }
  const begin = (u: PublicUser) => {
    sid.current = startSession(u.id)
    setPrefsOwner(u.id)
    setSmart(getPrefs().smart)
    reset(u.id)
    setNotice(null)
    setHasUsers(true)
    setAuth({ user: u, locked: false, sid: sid.current })
  }
  const signOut = useCallback((why: string | null = null) => {
    endSession()
    sid.current = ''
    history.replaceState({ ...HOME, sid: '' }, '')
    setView(HOME)
    setBulk(NO_BULK)
    setPalette(false)
    setRecent([])
    setPrefsOwner(null)
    setNotice(why)
    setAuth(null)
  }, [])

  useEffect(() => {
    setAuditUser(auth && !auth.locked ? auth.user : null, () => signOut(UNUSUAL))
  }, [auth, signOut])

  // Activity moves the idle deadline; past it, the session locks.
  const active = auth !== null && !auth.locked
  useEffect(() => {
    if (!active) return
    let last = 0
    const onActivity = () => { const n = Date.now(); if (n - last > 5000) { last = n; touchSession(n) } }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of events) addEventListener(e, onActivity, { capture: true, passive: true })
    const timer = setInterval(() => { if (idleFor() > idleMs()) setAuth(a => a && { ...a, locked: true }) }, 5000)
    return () => {
      for (const e of events) removeEventListener(e, onActivity, { capture: true })
      clearInterval(timer)
    }
  }, [active])

  // An open dialog is drawn above everything, the lock included: close it when the session locks.
  const locked = auth?.locked === true
  useEffect(() => { if (locked) for (const d of document.querySelectorAll('dialog')) d.close() }, [locked])

  // بحث جديد يُضاف إلى سجل المتصفح؛ تغيير الوضع أو المحافظة أو الصفحة يستبدل الحالة الحالية.
  const go = (v: View, replace = false) => {
    if (replace) history.replaceState({ ...v, sid: sid.current }, '')
    else history.pushState({ ...v, sid: sid.current }, '')
    setView(v)
  }
  const results = (query: string, mode: boolean): ResultsView => ({ screen: 'results', query, smart: mode, filter: null, page: 0 })
  const employees = (query: string, mode: boolean): EmployeesView => ({ screen: 'employees', query, smart: mode, unlinked: false, page: 0 })

  const onNavigate = (s: Screen) => {
    if (s === view.screen || !auth || !canSee(auth.user.role, s)) return
    go(s === 'home' ? { screen: 'home' } : s === 'employees' ? employees('', smart) : s === 'bulk' ? { screen: 'bulk', step: 'input' } : s === 'dups' ? { screen: 'dups', filter: 'high', page: 0 } : s === 'geo' ? { screen: 'geo' } : s === 'metrics' ? { screen: 'metrics' } : s === 'exports' ? { screen: 'exports' } : s === 'settings' ? { screen: 'settings' } : s === 'admin' ? { screen: 'admin', tab: 'users' } : results('', smart))
  }
  const onAdminTab = (t: AdminTab) => {
    if (t === 'dups' || t === 'metrics') onNavigate(t)
    else if (view.screen !== 'admin' || view.tab !== t) go({ screen: 'admin', tab: t }, view.screen === 'admin')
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
    if (query.trim()) {
      const id = isIdQuery(query) ? query.replace(/\s/g, '') : null
      audit('search', `الموظفون: ${id ? maskId(id) : `«${query.trim()}»`}`, id)
    }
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
      if (!r.error) {
        logSearch(metricKey(query, mode), query, mode, r.total, r.suggestion)
        // «سجل الاطلاع»: the search text, but an ID only masked (and hashed, to find it again).
        const id = isIdQuery(query) ? query.replace(/\s/g, '') : null
        audit('search', `${id ? maskId(id) : `«${query}»`} · ${resultsText(r.total)}`, id)
      }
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

  // Before the app: the first run, the sign-in, or a new password chosen by the user.
  if (!hasUsers || !auth || auth.user.mustChange) {
    return (
      <>
        {!hasUsers
          ? <Setup index={{ status, stats, lastMs, onImport, importing, importError, imported }} onCreated={begin} />
          : !auth
            ? <Login notice={notice} onSignedIn={begin} />
            : <ChangePassword user={auth.user} onDone={u => setAuth({ ...auth, user: u })} onSignOut={() => signOut()} />}
        <Toasts />
      </>
    )
  }
  const tabs = (current: AdminTab) => <AdminTabs current={current} onTab={onAdminTab} />

  return (
    <UserContext.Provider value={auth.user}>
    {/* While locked, the app stays as it was behind the lock (results come back), but out of sight and reach. */}
    <div inert={auth.locked} aria-hidden={auth.locked || undefined} style={{ minHeight: 'calc(100vh / var(--zoom))', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <TopBar
        screen={view.screen === 'compare' ? (view.from === 'dups' ? 'dups' : 'results') : view.screen}
        onNavigate={onNavigate}
        status={status}
        lastMs={lastMs}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenPalette={() => setPalette(true)}
        onLock={() => setAuth({ ...auth, locked: true })}
        onSignOut={() => signOut()}
      />
      {!permitted(view, auth.user.role) ? (
        <main className="app-page family-page">
          <Empty icon={<ShieldAlert size={28} strokeWidth={1.75} aria-hidden />} title="غير مسموح" text="هذه الصفحة غير متاحة لدورك. يحدد مدير النظام الأدوار من شاشة المستخدمين.">
            <button type="button" className="sm-btn" onClick={() => go(HOME)}>الرئيسية</button>
          </Empty>
        </main>
      ) : view.screen === 'admin' ? (
        <Admin tab={view.tab} tabs={tabs(view.tab)} onSelfChange={u => setAuth({ ...auth, user: u })} />
      ) : view.screen === 'home' ? (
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
          tabs={tabs('dups')}
          filter={view.filter}
          page={view.page}
          onChange={patch => go({ ...view, ...patch }, true)}
          onCompare={(pair, queue) => go({ screen: 'compare', ...pair, from: 'dups', queue })}
        />
      ) : view.screen === 'metrics' ? (
        <Metrics tabs={tabs('metrics')} />
      ) : view.screen === 'exports' ? (
        <Exports />
      ) : view.screen === 'settings' ? (
        <Settings index={{ status, stats, lastMs, onImport, importing, importError, imported }} onSmart={setSmart} onNavigate={onNavigate} />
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
      {!auth.locked && <Palette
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
        onToggleTheme={toggleTheme}
      />}
    </div>
    {auth.locked && <Lock user={auth.user} onUnlocked={u => { touchSession(); setAuth({ ...auth, user: u, locked: false }) }} onSignOut={why => signOut(why ?? null)} />}
    <Toasts />
    </UserContext.Provider>
  )
}

export default App
