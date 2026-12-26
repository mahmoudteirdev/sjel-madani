export type AdminTab = 'users' | 'roles' | 'log' | 'dups' | 'metrics'
const TABS: [AdminTab, string][] = [['users', 'المستخدمون'], ['roles', 'الأدوار والصلاحيات'], ['log', 'سجل الاطلاع'], ['dups', 'كشف التكرار'], ['metrics', 'مؤشرات النجاح']]

/** The tabs of the admin area, shown on each of its pages. */
export function AdminTabs({ current, onTab }: { current: AdminTab; onTab: (t: AdminTab) => void }) {
  return (
    <nav className="sm-tabs admin-tabs" aria-label="أقسام الإدارة">
      {TABS.map(([t, label]) => (
        <a key={t} href="/" className="sm-tab" aria-current={t === current ? 'page' : undefined} onClick={e => { e.preventDefault(); onTab(t) }}>{label}</a>
      ))}
    </nav>
  )
}
