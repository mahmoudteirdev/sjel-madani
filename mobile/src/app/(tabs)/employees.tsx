import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList, Pressable, View } from 'react-native'
import type { EmployeeRow } from '@web/db/protocol.ts'
import { count, employeesCount } from '@web/ui/format.ts'
import { api } from '../../api.ts'
import { usePrefs } from '../../prefs.ts'
import { ErrorText, ltr, Text } from '../../ui/kit.tsx'
import { Badge, Chip, COLUMN, Empty, fullName, Loading, Screen, SearchField } from '../../ui/parts.tsx'
import { useSearch } from '../../ui/useSearch.ts'

interface Filter { smart: boolean; unlinked: boolean }
const ask = (query: string, { smart, unlinked }: Filter, offset: number) => api.findEmployees(query, smart, unlinked, offset)

export default function Employees() {
  const { q = '', at } = useLocalSearchParams<{ q?: string; at?: string }>()
  const router = useRouter()
  const { smart } = usePrefs()
  const { found, busy, error, search, loadMore } = useSearch(ask)
  const [text, setText] = useState('')
  const start = (query: string, unlinked = false) => { setText(query); search(query, { smart, unlinked }) }
  useEffect(() => { start(q) }, [q, at]) // the whole directory, or a search from the home screen
  const unlinked = !!found?.filter.unlinked
  return (
    <Screen title="دليل الموظفين">
      <FlatList
        contentContainerClassName={`gap-2 ${COLUMN}`} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        data={busy ? [] : found?.rows ?? []} keyExtractor={e => String(e.rid)} onEndReached={loadMore} onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View className="gap-2 pb-1">
            <SearchField label="البحث في دليل الموظفين" placeholder="الاسم أو الرقم الوظيفي أو الهوية" value={text} onChange={setText} onSubmit={() => start(text.trim())} busy={busy} />
            {error && <ErrorText>{error}</ErrorText>}
            {found && (unlinked || found.unlinked > 0) && (
              <View className="flex-row"><Chip on={unlinked} count={count(found.unlinked)} onPress={() => start(found.query, !unlinked)}>غير مرتبط</Chip></View>
            )}
            {!busy && found && found.total > 0 && <Text accessibilityLiveRegion="polite" className="text-sm text-ink-muted">{employeesCount(found.total)}</Text>}
          </View>
        }
        ListEmptyComponent={busy ? <Loading /> : found
          ? <Empty title={found.query ? `لا يوجد موظفون لـ «${found.query}»` : 'لا يوجد موظفون'} text="جرّب الاسم الأول والعائلة فقط، أو الرقم الوظيفي كاملًا، أو أول خمسة أرقام من الهوية." />
          : null}
        renderItem={({ item }) => <Card row={item} onPress={() => router.push({ pathname: '/employee/[rid]', params: { rid: item.rid } })} />}
      />
    </Screen>
  )
}

function Card({ row, onPress }: { row: EmployeeRow; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="gap-1 rounded-md border border-border bg-surface px-4 py-3 active:bg-surface-hover">
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 text-lg font-semibold">{fullName(row)}</Text>
        {row.link !== 'linked' && <Badge tone="warning">غير مرتبط</Badge>}
      </View>
      <Text className="font-mono">{row.eid ? ltr(row.eid) : 'بلا رقم وظيفي'}</Text>
      <Text className="text-xs text-ink-muted">{[row.job, row.workplace].filter(Boolean).join(' · ')}</Text>
    </Pressable>
  )
}
