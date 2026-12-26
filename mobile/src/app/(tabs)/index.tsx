import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { can } from '@web/auth/accounts.ts'
import type { IndexStats } from '@web/db/protocol.ts'
import { validate } from '@web/search/search.ts'
import { compact, count, dayTime, results } from '@web/ui/format.ts'
import { clearRecent, loadRecent, type Recent } from '@web/ui/recent.ts'
import { api, useSession } from '../../api.ts'
import { store, usePrefs } from '../../prefs.ts'
import { ErrorText, ltr, Text } from '../../ui/kit.tsx'
import { Chip, COLUMN, IdText, Screen, SearchField } from '../../ui/parts.tsx'

export default function Home() {
  const router = useRouter()
  const user = useSession().session?.user
  const { smart } = usePrefs()
  const [text, setText] = useState('')
  const [employees, setEmployees] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<IndexStats | null>(null)
  const [recent, setRecent] = useState<Recent[]>([])
  useEffect(() => { api.stats().then(setStats, () => {}) }, [])
  useFocusEffect(useCallback(() => setRecent(loadRecent(store)), []))

  const open = (q: string, how: boolean) => router.navigate({ pathname: '/people', params: { q, exact: how ? '' : '1', at: Date.now() } })
  const submit = () => {
    const wrong = employees ? null : validate(text)
    setError(wrong)
    if (wrong) return
    if (employees) router.navigate({ pathname: '/employees', params: { q: text.trim(), at: Date.now() } })
    else open(text.trim(), smart)
    setText('')
  }
  return (
    <Screen title="سجل مدني">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName={`gap-6 ${COLUMN}`}>
        <View className="gap-3">
          <Text accessibilityRole="header" className="text-2xl font-bold">ابحث في السجل المدني</Text>
          <SearchField label={employees ? 'البحث في دليل الموظفين' : 'البحث في السجل'} placeholder={employees ? 'الاسم أو الرقم الوظيفي أو الهوية' : 'الاسم أو رقم الهوية'} value={text} onChange={setText} onSubmit={submit} />
          {error && <ErrorText>{error}</ErrorText>}
          {can(user?.role, 'employees') && (
            <View className="flex-row gap-2">
              <Chip on={!employees} onPress={() => { setEmployees(false); setError(null) }} count={stats ? compact(stats.people) : undefined}>المواطنون</Chip>
              <Chip on={employees} onPress={() => { setEmployees(true); setError(null) }} count={stats ? count(stats.employees) : undefined}>الموظفون</Chip>
            </View>
          )}
        </View>
        {recent.length > 0 && (
          <View className="gap-2">
            <View className="flex-row items-center">
              <Text accessibilityRole="header" className="flex-1 text-lg font-semibold">عمليات البحث الأخيرة</Text>
              <Pressable accessibilityRole="button" onPress={() => setRecent(clearRecent(store))} className="min-h-12 justify-center rounded-sm px-2 active:bg-surface-hover">
                <Text className="text-sm font-medium text-primary-text">مسح السجل</Text>
              </Pressable>
            </View>
            <View className="overflow-hidden rounded-md border border-border bg-surface">
              {recent.map((r, i) => (
                <Pressable key={`${r.q}|${r.smart}`} accessibilityRole="button" onPress={() => open(r.q, r.smart)} className={`px-4 py-3 active:bg-surface-hover ${i ? 'border-t border-border' : ''}`}>
                  {r.kind === 'id' ? <IdText id={r.q.replace(/\s/g, '')} /> : <Text numberOfLines={1}>{r.q}</Text>}
                  <Text className="text-xs text-ink-muted">{r.smart ? '' : 'مطابقة حرفية · '}{results(r.total)} · {dayTime(r.at)}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        {stats && <Text className="text-sm text-ink-muted">آخر تحديث للبيانات {ltr(stats.builtAt.slice(0, 10))}</Text>}
      </ScrollView>
    </Screen>
  )
}
