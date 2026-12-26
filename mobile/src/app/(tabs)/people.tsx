import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, ScrollView, View } from 'react-native'
import { can } from '@web/auth/accounts.ts'
import type { GovCount, PersonRow } from '@web/db/protocol.ts'
import { highlightParts, isIdQuery, validate } from '@web/search/search.ts'
import { count, results } from '@web/ui/format.ts'
import { addRecent } from '@web/ui/recent.ts'
import { api, useSession } from '../../api.ts'
import { store, usePrefs } from '../../prefs.ts'
import { Button, ErrorText, ltr, Text } from '../../ui/kit.tsx'
import { Badge, Chip, COLUMN, Empty, IdText, Loading, missing, Screen, SearchField } from '../../ui/parts.tsx'
import { useSearch } from '../../ui/useSearch.ts'

/** gov: null = غير مسجّلة، undefined = كل المحافظات. */
interface Filter { smart: boolean; gov?: number | null }
const ask = async (query: string, { smart, gov }: Filter, offset: number) => {
  const r = await api.find(query, smart, offset, gov)
  if (r.error) throw new Error(r.error)
  return { total: r.total, rows: r.people, suggestion: r.suggestion }
}

export default function People() {
  const { q, exact, at } = useLocalSearchParams<{ q?: string; exact?: string; at?: string }>()
  const router = useRouter()
  const user = useSession().session?.user
  const prefs = usePrefs()
  const { found, busy, error, setError, search, loadMore } = useSearch(ask)
  const [text, setText] = useState('')
  const [govs, setGovs] = useState<GovCount[] | null>(null)
  const latest = useRef('')

  const start = async (query: string, smart = prefs.smart) => {
    const wrong = validate(query)
    if (wrong) { setError(wrong); return }
    setText(query)
    setGovs(null)
    const key = latest.current = `${query}|${Date.now()}`
    const r = await search(query, { smart })
    if (!r) return
    addRecent({ q: query, smart, kind: isIdQuery(query) ? 'id' : 'name', total: r.total, at: Date.now() }, store)
    if (r.total > 1) api.govCounts(query, smart).then(c => { if (key === latest.current) setGovs(c) }, () => {})
  }
  useEffect(() => { if (q) start(q, !exact) }, [q, at]) // a search from the home screen
  const rows = found?.rows ?? []
  return (
    <Screen title="سجل المواطنين">
      <FlatList
        contentContainerClassName={`gap-2 ${COLUMN}`} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        data={busy ? [] : rows} keyExtractor={p => String(p.rid)} onEndReached={loadMore} onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View className="gap-2 pb-1">
            <SearchField label="البحث في السجل" placeholder="الاسم أو رقم الهوية" value={text} onChange={setText} onSubmit={() => start(text.trim())} busy={busy} />
            {error && <ErrorText>{error}</ErrorText>}
            {found && govs && govs.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 py-1">
                <Chip on={found.filter.gov === undefined} onPress={() => search(found.query, { smart: found.filter.smart })}>الكل</Chip>
                {govs.map(g => (
                  <Chip key={String(g.gov)} on={found.filter.gov === g.gov} count={count(g.n)} onPress={() => search(found.query, { smart: found.filter.smart, gov: g.gov })}>
                    {g.name ?? (g.gov === null ? 'غير مسجّلة' : `رمز ${g.gov}`)}
                  </Chip>
                ))}
              </ScrollView>
            )}
            {!busy && found && found.total > 0 && <Text accessibilityLiveRegion="polite" className="text-sm text-ink-muted">{results(found.total)}</Text>}
          </View>
        }
        ListEmptyComponent={busy ? <Loading /> : found ? (
          <Empty title={`لا توجد نتائج لـ «${found.query}»`} text={found.suggestion ? undefined : 'جرّب حذف اسم الجد، أو ابحث بالاسم والعائلة فقط.'}>
            {found.suggestion && <Button onPress={() => start(found.suggestion!)}>{`هل تقصد «${found.suggestion}»؟`}</Button>}
          </Empty>
        ) : null}
        renderItem={({ item }) => (
          <Card row={item} query={found!.query} smart={found!.filter.smart} employee={!!item.eid && can(user?.role, 'employees')}
            onPress={() => router.push({ pathname: '/person/[rid]', params: { rid: item.rid } })} />
        )}
      />
    </Screen>
  )
}

function Card({ row, query, smart, employee, onPress }: { row: PersonRow; query: string; smart: boolean; employee: boolean; onPress: () => void }) {
  const marked = highlightParts(row, query, smart)
  const place = [row.gov, row.area].filter(Boolean).join(' · ')
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="gap-1 rounded-md border border-border bg-surface px-4 py-3 active:bg-surface-hover">
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 text-lg font-semibold">
          {[row.first, row.father, row.grand, row.family].map((part, i) => part && (
            <Text key={i} className={`text-lg font-semibold ${marked[i] ? 'bg-highlight' : ''}`}>{part}{i < 3 ? ' ' : ''}</Text>
          ))}
        </Text>
        {employee && <Badge tone="accent">موظف</Badge>}
      </View>
      <IdText id={row.id} />
      <View className="flex-row flex-wrap gap-x-3">
        <Text className="text-xs text-ink-muted">الأم: {row.mother ?? missing}</Text>
        <Text className="text-xs text-ink-muted">{row.dob ? ltr(row.dob) : `الميلاد: ${missing}`}</Text>
        <Text className="text-xs text-ink-muted">{place || `المكان: ${missing}`}</Text>
      </View>
    </Pressable>
  )
}
