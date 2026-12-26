// App shell: the session, screen state in the browser history (never the query in the URL), the registry's
// stats, recent searches and theme.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { PublicUser, Role } from './auth/accounts.ts'
import { endSession, idleFor, idleMs, loadSession, saveSession, signedIn, stopActivity, touchSession, UserContext, type Session } from './auth/session.ts'
import { AdminTabs, type AdminTab } from './screens/AdminTabs.tsx'
import { ChangePassword, Lock, Login } from './screens/Auth.tsx'
import { Empty } from './ui/Pager.tsx'
import { db, whenEnded } from './db/client.ts'
import type { FindResponse, IndexStats } from './db/protocol.ts'
import { Home } from './screens/Home.tsx'
import type { BulkInput } from './screens/Bulk.tsx'
import type { DupFilter, Pair } from './screens/Duplicates.tsx'
import type { GeoSelection } from './screens/Geo.tsx'
import { Palette } from './screens/Palette.tsx'
import { Results, type GovFilter } from './screens/Results.tsx'
import { ScreenError, ScreenLoading } from './screens/ScreenLoading.tsx'
import { isIdQuery } from './search/search.ts'
import { logOpen, logSearch } from './ui/metrics.ts'
import { addRecent, clearRecent, loadRecent, setRecentOwner } from './ui/recent.ts'
import { getPrefs, setPrefs, setPrefsOwner, usePrefs } from './ui/settings.ts'
import { useMedia } from './ui/useMedia.ts'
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
// Home and the results come with the app; every other screen is a file of its own, fetched when it is first opened.
const Admin = lazy(() => import('./screens/Admin.tsx').then(m => ({ default: m.Admin })))
const Bulk = lazy(() => import('./screens/Bulk.tsx').then(m => ({ default: m.Bulk })))
const Compare = lazy(() => import('./screens/Compare.tsx').then(m => ({ default: m.Compare })))
const Duplicates = lazy(() => import('./screens/Duplicates.tsx').then(m => ({ default: m.Duplicates })))
const Employees = lazy(() => import('./screens/Employees.tsx').then(m => ({ default: m.Employees })))
const Exports = lazy(() => import('./screens/Exports.tsx').then(m => ({ default: m.Exports })))
const FamilyScreen = lazy(() => import('./screens/Family.tsx').then(m => ({ default: m.FamilyScreen })))
const HouseholdScreen = lazy(() => import('./screens/Family.tsx').then(m => ({ default: m.HouseholdScreen })))
const Geo = lazy(() => import('./screens/Geo.tsx').then(m => ({ default: m.Geo })))
const Metrics = lazy(() => import('./screens/Metrics.tsx').then(m => ({ default: m.Metrics })))
const Settings = lazy(() => import('./screens/Settings.tsx').then(m => ({ default: m.Settings })))

const UNUSUAL = 'قُفل الحساب تلقائيًا بعد نشاط غير معتاد (اطلاع على عدد كبير من السجلات خلال ساعة). اطلب من مدير النظام فتحه.'

/** Whether the role may see this view (it can come back through the browser history after a role change). */
function permitted(v: View, role: Role) {
  if (v.screen === 'compare') return v.from === 'results' || canSee(role, 'dups')
  return canSee(role, v.screen)
}

// «مؤشرات النجاح»: the search a card opening belongs to (query and mode, in memory only).
const metricKey = (query: string, smart: boolean) => `${query}|${smart}`

function App() {
  const [auth, setAuth] = useState<Session | null>(() => { const s = loadSession(); setPrefsOwner(s?.user.id ?? null); return s })
  // Set while the server had ended the session itself: after the password, the screens ask again for what it refused.
  const [ended, setEnded] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  // Marks this sign-in's history entries: Back never brings up what an earlier user had open.
  const sid = useRef(auth?.sid ?? '')
  const [view, setView] = useState<View>(HOME)
  const [stats, setStats] = useState<IndexStats | null>(null)
  const [recent, setRecent] = useState(() => { if (!auth) return []; setRecentOwner(auth.user.id); return loadRecent() })
  const prefs = usePrefs()
  const [smart, setSmart] = useState(() => getPrefs().smart)
  const systemDark = useMedia('(prefers-color-scheme: dark)')
  const theme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme
  const toggleTheme = () => setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })
  const [palette, setPalette] = useState(false)
  const [bulk, setBulk] = useState<BulkInput>(NO_BULK)
  // Set when a citizen search is asked for (not when going back to one): its results are logged for the metrics.
  const pendingMetric = useRef(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.font = prefs.font
  }, [theme, prefs.font])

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
  const change = useCallback((s: Session) => { saveSession(s); setAuth(s) }, [])
  const reset = (owner: string | null) => {
    history.replaceState({ ...HOME, sid: sid.current }, '')
    setView(HOME)
    setBulk(NO_BULK)
    setPalette(false)
    if (owner) setRecentOwner(owner)
    setRecent(owner ? loadRecent() : [])
  }
  const begin = (u: PublicUser) => {
    sid.current = crypto.randomUUID()
    touchSession(u.id)
    setPrefsOwner(u.id)
    setSmart(getPrefs().smart)
    reset(u.id)
    setNotice(null)
    change({ user: u, locked: false, sid: sid.current })
  }
  const signOut = useCallback((why: string | null = null) => {
    const user = signedIn()
    if (user) { db.logout(user); stopActivity() }
    endSession()
    sid.current = ''
    history.replaceState({ ...HOME, sid: '' }, '')
    setView(HOME)
    setBulk(NO_BULK)
    setPalette(false)
    setRecent([])
    setPrefsOwner(null)
    setStats(null)
    setNotice(why)
    setAuth(null)
  }, [])
  /** Locks the screen and ends the session on the server too: what is behind the lock cannot be asked for again. */
  const lock = useCallback((s: Session) => {
    const user = signedIn()
    if (user) { db.logout(user); stopActivity() }
    change({ ...s, locked: true })
  }, [change])

  // The server refused: whichever screen asked, the answer is the same.
  useEffect(() => whenEnded(why => {
    if (why === 'unusual') { signOut(UNUSUAL); return }
    if (!auth) return
    if (why === 'must-change') { change({ ...auth, user: { ...auth.user, mustChange: true } }); return }
    setEnded(true)
    change({ ...auth, locked: true })
  }), [auth, signOut, change])

  const uid = auth?.user.id
  const active = auth !== null && !auth.locked
  const working = active && !auth.user.mustChange
  useEffect(() => { if (working) db.stats().then(setStats, () => {}) }, [working, uid, attempt])
  // After a reload: the name and the role may have changed since, or the session ended.
  const refresh = useRef(change)
  useEffect(() => {
    const s = loadSession()
    if (s?.locked) db.logout(s.user) // it may have gone idle while the page was closed
    else if (s) db.session().then(user => { if (signedIn()?.id === user.id) refresh.current({ ...s, user }) }, () => {})
  }, [])

  // Activity moves the idle deadline; past it, the session locks.
  useEffect(() => {
    if (!active || !uid) return
    let last = 0
    const onActivity = () => { const n = Date.now(); if (n - last > 5000) { last = n; touchSession(uid) } }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of events) addEventListener(e, onActivity, { capture: true, passive: true })
    const timer = setInterval(() => { if (idleFor(uid) > idleMs()) lock(auth) }, 5000)
    return () => {
      for (const e of events) removeEventListener(e, onActivity, { capture: true })
      clearInterval(timer)
    }
  }, [active, uid, auth, lock])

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
    go(employees(query, mode))
  }

  const onResult = useCallback((r: FindResponse, query: string, mode: boolean, firstView: boolean) => {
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

  // Before the app: the sign-in, or a new password chosen by the user.
  if (!auth || (auth.user.mustChange && !auth.locked)) {
    return (
      <>
        {!auth
          ? <Login notice={notice} onSignedIn={begin} />
          : <ChangePassword user={auth.user} onDone={u => change({ ...auth, user: u })} onSignOut={() => signOut()} />}
        <Toasts />
      </>
    )
  }
  const tabs = (current: AdminTab) => <AdminTabs current={current} onTab={onAdminTab} />

  return (
    <UserContext.Provider value={auth.user}>
    {/* While locked, the app stays as it was behind the lock (results come back), but out of sight and reach. */}
    <div key={attempt} inert={auth.locked} aria-hidden={auth.locked || undefined} style={{ minHeight: 'calc(100vh / var(--zoom))', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <TopBar
        screen={view.screen === 'compare' ? (view.from === 'dups' ? 'dups' : 'results') : view.screen}
        onNavigate={onNavigate}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenPalette={() => setPalette(true)}
        onLock={() => lock(auth)}
        onSignOut={() => signOut()}
      />
      <ScreenError key={view.screen}>
      <Suspense fallback={<ScreenLoading />}>
      {!permitted(view, auth.user.role) ? (
        <main className="app-page family-page">
          <Empty title="غير مسموح" text="هذه الصفحة غير متاحة لدورك. يحدد مدير النظام الأدوار من شاشة المستخدمين.">
            <button type="button" className="sm-btn" onClick={() => go(HOME)}>الرئيسية</button>
          </Empty>
        </main>
      ) : view.screen === 'admin' ? (
        <Admin tab={view.tab} tabs={tabs(view.tab)} onSelfChange={u => change({ ...auth, user: u })} />
      ) : view.screen === 'home' ? (
        <Home
          stats={stats}
          recent={recent}
          smart={smart}
          onSmartChange={setSmart}
          onSearch={onSearch}
          onSearchEmployees={onSearchEmployees}
          onClearRecent={() => setRecent(clearRecent())}
        />
      ) : view.screen === 'bulk' ? (
        <Bulk
          step={view.step}
          input={bulk}
          onInput={setBulk}
          onStep={step => go({ screen: 'bulk', step }, step === 'input' && history.state?.screen === 'bulk')}
        />
      ) : view.screen === 'dups' ? (
        <Duplicates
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
        <Settings stats={stats} onSmart={setSmart} onNavigate={onNavigate} />
      ) : view.screen === 'geo' ? (
        <Geo
          selection={view}
          onSelect={s => go({ screen: 'geo', ...s }, true)}
          onSearchIn={filter => onSearch('', smart, filter)}
        />
      ) : view.screen === 'compare' ? (
        <Compare
          key={`${view.a}|${view.b}`}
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
        />
      ) : (
        <Results
          key={`${view.query}|${view.smart}`}
          stats={stats}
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
          onOpenEmployee={eid => onSearchEmployees(eid, smart)}
          onPersonPage={(screen, rid) => go({ screen, rid, back: { ...view, openRid: rid } })}
          onBulk={() => onNavigate('bulk')}
          onGeo={() => onNavigate('geo')}
          onCompare={(a, b) => go({ screen: 'compare', a, b, from: 'results', queue: [] })}
        />
      )}
      </Suspense>
      </ScreenError>
      {!auth.locked && <Palette
        open={palette}
        onOpen={() => setPalette(true)}
        onClose={() => setPalette(false)}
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
    {auth.locked && <Lock user={auth.user} ended={ended} onUnlocked={u => {
      touchSession(u.id)
      change({ ...auth, user: u, locked: false })
      if (ended) { setEnded(false); setAttempt(n => n + 1) }
    }} onSignOut={why => signOut(why ?? null)} />}
    <Toasts />
    </UserContext.Provider>
  )
}

export default App
