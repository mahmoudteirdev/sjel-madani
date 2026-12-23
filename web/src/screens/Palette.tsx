// Command palette (Phase 2, task 7): Ctrl K (⌘K) from any screen. Finds citizens and employees as
// you type, jumps between screens, runs commands. Empty: recent searches (already stored on the
// device; the palette stores nothing new), navigation and commands. «G C» / «G E» jump directly.
import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { db } from '../db/client.ts'
import type { EmployeesResponse, FindResponse } from '../db/protocol.ts'
import { highlightParts, normalize, validate } from '../search/search.ts'
import { setPrefs, shownId, usePrefs } from '../ui/settings.ts'
import { age, ago, count, employeesCount, results } from '../ui/format.ts'
import { toast } from '../ui/toast.ts'
import type { NameParts } from '../ui/OpenName.tsx'
import type { Recent } from '../ui/recent.ts'
import type { Screen } from '../ui/TopBar.tsx'
import { canSee } from '../auth/accounts.ts'
import { useUser } from '../auth/session.ts'

const ic = { 'aria-hidden': true } as const
const ALL_SHOWN = 5 // rows per group when the scope is «الكل»

interface Props {
  open: boolean
  onOpen: () => void
  onClose: () => void
  smart: boolean
  recent: Recent[]
  onSearch: (query: string, smart: boolean) => void
  onSearchEmployees: (query: string, smart: boolean) => void
  /** Opens one citizen: the citizens results for their ID, with their card open. */
  onOpenPerson: (id: string, rid: number) => void
  onOpenEmployee: (query: string, rid: number) => void
  onNavigate: (s: Screen) => void
  onToggleTheme: () => void
}

export function Palette(p: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const { onOpen, onNavigate } = p

  // Ctrl K / ⌘K anywhere; «G» then «C» or «E» outside text fields.
  useEffect(() => {
    let g = 0
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpen()
        return
      }
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || t.closest('input, textarea, select, [contenteditable], dialog')) return
      const k = e.key.toLowerCase()
      if (k === 'g') { g = Date.now(); return }
      if (Date.now() - g < 1000 && (k === 'c' || k === 'e')) {
        e.preventDefault()
        onNavigate(k === 'c' ? 'results' : 'employees')
      }
      g = 0
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onOpen, onNavigate])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (p.open && !d.open) d.showModal()
    if (!p.open && d.open) d.close()
  }, [p.open])

  return (
    // A modal <dialog>: the page behind is inert, Esc closes it and focus goes back where it was.
    <dialog
      ref={ref}
      className="app-palette"
      aria-label="بحث سريع"
      onClose={p.onClose}
      onClick={e => { if (e.target === e.currentTarget) p.onClose() }}
    >
      {p.open && <Body {...p} />}
    </dialog>
  )
}

type Scope = 'all' | 'people' | 'employees' | 'commands'
type Item = { key: string; main: ReactNode; sub?: ReactNode; end?: ReactNode; run: () => void }
type Group = { label: ReactNode; items: Item[] }
type Data = { q: string; people: FindResponse | null; emps: EmployeesResponse | null }

const kbd = (...keys: string[]) => keys.map(k => <span key={k} className="sm-kbd">{k}</span>)

function Body(p: Props) {
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const [active, setActive] = useState(0)
  const [data, setData] = useState<Data | null>(null)
  const base = useId()
  const query = q.trim()
  const role = useUser().role
  const emps = canSee(role, 'employees')
  const prefs = usePrefs()

  useEffect(() => {
    if (!query) return
    let live = true
    const t = setTimeout(() => {
      Promise.all([
        validate(query) ? null : db.glance(query, p.smart),
        emps ? db.glanceEmployees(query, p.smart) : null,
      ]).then(([people, emps]) => { if (live) setData({ q: query, people: people && !people.error ? people : null, emps }) }, () => {})
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [query, p.smart, emps])

  const close = (then: () => void) => { p.onClose(); then() }
  // The list holds only a part of each record: the rest is asked for when one is picked, unless the palette closes first.
  const [opening, setOpening] = useState(false)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const pick = <T,>(get: Promise<T | null>, then: (r: T) => void) => {
    if (opening) return
    setOpening(true)
    get.then(
      r => { if (here.current) close(() => { if (r) then(r) }) },
      (e: Error) => { if (here.current) { setOpening(false); toast({ kind: 'danger', title: 'تعذّر فتح البطاقة', text: e.message }) } },
    )
  }
  const shown = query ? data : null
  const peopleTotal = shown?.people?.total ?? 0
  const empTotal = shown?.emps?.total ?? 0

  const nav: Item[] = [
    { key: 'home', main: 'الرئيسية', run: () => close(() => p.onNavigate('home')) },
    { key: 'people', main: 'المواطنون', end: kbd('G', 'C'), run: () => close(() => p.onNavigate('results')) },
    { key: 'employees', main: 'دليل الموظفين', end: kbd('G', 'E'), run: () => close(() => p.onNavigate('employees')) },
    { key: 'bulk', main: 'البحث الجماعي', run: () => close(() => p.onNavigate('bulk')) },
    { key: 'geo', main: 'المستكشف الجغرافي', run: () => close(() => p.onNavigate('geo')) },
    { key: 'exports', main: 'سجل التصدير', run: () => close(() => p.onNavigate('exports')) },
    { key: 'dups', main: 'كشف التكرار', run: () => close(() => p.onNavigate('dups')) },
    { key: 'metrics', main: 'مؤشرات النجاح', run: () => close(() => p.onNavigate('metrics')) },
    { key: 'admin', main: 'الإدارة: المستخدمون وسجل الاطلاع', run: () => close(() => p.onNavigate('admin')) },
    { key: 'settings', main: 'الإعدادات', run: () => close(() => p.onNavigate('settings')) },
  ].filter(n => canSee(role, (n.key === 'people' ? 'results' : n.key) as Screen))
  const commands: Item[] = [
    { key: 'theme', main: 'تبديل المظهر (فاتح / داكن)', run: () => close(p.onToggleTheme) },
    { key: 'privacy', main: prefs.privacy ? 'إيقاف وضع الخصوصية' : 'تشغيل وضع الخصوصية', run: () => close(() => setPrefs({ privacy: !prefs.privacy })) },
  ]
  const showAll = (): Item | null => peopleTotal > 0 && shown ? {
    key: 'all-people', end: kbd('Ctrl', '⇧', '↵'),
    main: <>عرض {peopleTotal === 1 ? 'النتيجة' : <>كل النتائج الـ <span className="sm-num">{count(peopleTotal)}</span></>} في جدول</>,
    run: () => close(() => p.onSearch(shown.q, p.smart)),
  } : null

  const groups: Group[] = []
  if (!query) {
    if (p.recent.length) {
      groups.push({
        label: 'عمليات البحث الأخيرة',
        items: p.recent.slice(0, ALL_SHOWN).map(r => ({
          key: `recent-${r.at}`,
          main: r.kind === 'id' ? <span className="sm-mono">{shownId(r.q)}</span> : r.q,
          sub: <>{results(r.total)} · {ago(r.at)}</>,
          run: () => close(() => p.onSearch(r.q, r.smart)),
        })),
      })
    }
    groups.push({ label: 'انتقال', items: nav }, { label: 'أوامر', items: commands })
  } else {
    const limit = scope === 'all' ? ALL_SHOWN : Infinity
    if ((scope === 'all' || scope === 'people') && shown?.people?.people.length) {
      groups.push({
        label: <>مواطنون · <span className="sm-num">{count(peopleTotal)}</span></>,
        items: shown.people.people.slice(0, limit).map(r => {
          const years = r.dob ? age(r.dob) : null
          const place = [r.gov, r.area].filter(Boolean).join('، ')
          return {
            key: `p-${r.rid}`,
            main: <Name name={r} query={shown.q} smart={p.smart} />,
            sub: <><span className="sm-mono">{shownId(r.id)}</span>{place && <> · {place}</>}{years && <> · {years}</>}</>,
            end: r.eid && emps && prefs.badge ? <span className="sm-badge sm-badge--accent">موظف</span> : undefined,
            run: () => pick(db.view(r.rid), x => p.onOpenPerson(x.id, x.rid)),
          }
        }),
      })
    }
    if ((scope === 'all' || scope === 'employees') && shown?.emps?.rows.length) {
      groups.push({
        label: <>موظفون · <span className="sm-num">{count(empTotal)}</span></>,
        items: shown.emps.rows.slice(0, limit).map(r => ({
          key: `e-${r.rid}`,
          main: <Name name={r} query={shown.q} smart={p.smart} />,
          sub: <>{[r.job, r.workplace].filter(Boolean).join(' · ')}{r.eid && <> · <span className="sm-mono">{r.eid}</span></>}</>,
          run: () => r.eid ? close(() => p.onOpenEmployee(r.eid!, r.rid))
            : pick(db.employee(r.rid), ({ employee: e }) => p.onOpenEmployee(e.id ?? [e.first, e.family].filter(Boolean).join(' '), e.rid)),
        })),
      })
    }
    if (scope === 'all' || scope === 'commands') {
      const n = normalize(query)
      const matching = [...nav, ...commands].filter(c => typeof c.main === 'string' && normalize(c.main).includes(n))
      const all = showAll()
      const emps: Item | null = empTotal > 0 && shown ? {
        key: 'all-emps', main: <>عرض {employeesCount(empTotal)} في دليل الموظفين</>,
        run: () => close(() => p.onSearchEmployees(shown.q, p.smart)),
      } : null
      const items = [all, emps, ...matching].filter((x): x is Item => x !== null)
      if (items.length) groups.push({ label: 'أوامر', items })
    }
  }

  const items = groups.flatMap(g => g.items)
  const at = Math.min(active, items.length - 1)
  const optId = (i: number) => `${base}-opt-${i}`

  useEffect(() => { document.getElementById(`${base}-opt-${at}`)?.scrollIntoView({ block: 'nearest' }) }, [base, at])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (items.length) setActive((at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if ((e.ctrlKey || e.metaKey) && e.shiftKey) showAll()?.run()
      else items[at]?.run()
    }
  }

  const loading = query !== '' && data?.q !== query
  let i = -1
  return (
    <div className="sm-palette">
      <div className="sm-palette__input">
        <MagnifyingGlassIcon size={18} {...ic} />
        <input
          autoFocus
          value={q}
          onChange={e => { setQ(e.target.value); setActive(0) }}
          onKeyDown={onKey}
          placeholder="ابحث عن شخص، أو اكتب أمرًا..."
          aria-label="بحث سريع"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={`${base}-list`}
          aria-activedescendant={items.length ? optId(at) : undefined}
        />
        <span className="sm-kbd">Esc</span>
      </div>
      {query && (
        <div className="sm-palette__scope sm-chips" role="group" aria-label="النطاق">
          {([['all', 'الكل', null], ['people', 'المواطنون', peopleTotal], ['employees', 'الموظفون', empTotal], ['commands', 'أوامر', null]] as const).filter(([s]) => emps || s !== 'employees').map(([s, label, n]) => (
            <button key={s} type="button" className="sm-chip" aria-pressed={scope === s} onClick={() => { setScope(s); setActive(0) }}>
              {label}{n !== null && shown && <span className="sm-chip__count">{count(n)}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="sm-palette__list" id={`${base}-list`} role="listbox" aria-label="النتائج" aria-busy={loading || opening}>
        {groups.map((g, gi) => (
          <div key={gi} role="group" aria-labelledby={`${base}-g-${gi}`}>
            <div id={`${base}-g-${gi}`} className="sm-palette__group">{g.label}</div>
            {g.items.map(item => {
              const n = ++i
              return (
                <div
                  key={item.key}
                  id={optId(n)}
                  className="sm-cmd"
                  role="option"
                  aria-selected={n === at}
                  data-active={n === at ? '' : undefined}
                  onMouseMove={() => { if (n !== at) setActive(n) }}
                  onClick={item.run}
                >
                  <span className="sm-cmd__main"><span>{item.main}</span>{item.sub && <span className="sm-cmd__sub">{item.sub}</span>}</span>
                  {(item.end || n === at) && <span className="sm-cmd__end">{item.end}{n === at && !item.end && <span className="sm-kbd">↵</span>}</span>}
                </div>
              )
            })}
          </div>
        ))}
        {query && !loading && !items.length && (
          <div className="app-palette__empty">
            لا نتائج لـ «{query}»
          </div>
        )}
      </div>
      <div className="sm-palette__foot">
        <span>{kbd('↑', '↓')}تنقل</span>
        <span>{kbd('↵')}فتح</span>
      </div>
      <div className="sm-sr" aria-live="polite">
        {shown && !loading ? `${results(peopleTotal)} · ${employeesCount(empTotal)}` : ''}
      </div>
    </div>
  )
}

/** The name as plain text, with the matched parts highlighted. */
function Name({ name, query, smart }: { name: NameParts; query: string; smart: boolean }) {
  const hl = highlightParts({ ...name, id: '' }, query, smart)
  const parts = [name.first, name.father, name.grand, name.family]
  return <>{parts.map((s, k) => s && <span key={k}>{k > 0 && ' '}{hl[k] ? <mark className="sm-hl">{s}</mark> : s}</span>)}</>
}
