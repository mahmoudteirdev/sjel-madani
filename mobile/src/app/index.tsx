import { useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass'
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut'
import { can } from '@web/auth/accounts.ts'
import type { PersonRow } from '@web/db/protocol.ts'
import { formatId, highlightParts, validate } from '@web/search/search.ts'
import { results } from '@web/ui/format.ts'
import { api, useSession } from '../api.ts'
import { Button, ErrorText, Text, themed } from '../ui/kit.tsx'

const SearchIcon = themed(MagnifyingGlassIcon)
const ExitIcon = themed(SignOutIcon)

interface Found { query: string; total: number; people: PersonRow[]; suggestion: string | null }

export default function Search() {
  const user = useSession().session?.user
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const asked = useRef(0) // only the answer to the latest request counts
  const more = useRef(false)

  const search = async (query: string) => {
    const wrong = validate(query)
    setError(wrong)
    if (wrong) return
    const turn = ++asked.current
    setText(query)
    setBusy(true)
    try {
      const r = await api.find(query)
      if (turn !== asked.current) return
      if (r.error) setError(r.error)
      else setFound({ query, total: r.total, people: r.people, suggestion: r.suggestion })
    } catch (x) {
      if (turn === asked.current) { setFound(null); setError((x as Error).message) }
    } finally {
      if (turn === asked.current) setBusy(false)
    }
  }
  const loadMore = async () => {
    if (!found || busy || more.current || found.people.length >= found.total) return
    more.current = true
    const turn = asked.current
    try {
      const r = await api.find(found.query, found.people.length)
      if (turn === asked.current) setFound({ ...found, people: [...found.people, ...r.people] })
    } catch (x) {
      if (turn === asked.current) setError((x as Error).message)
    } finally {
      more.current = false
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-surface" edges={['top', 'left', 'right']}>
      <View className="h-14 flex-row items-center border-b border-border pe-1 ps-4">
        <Text accessibilityRole="header" className="flex-1 text-lg font-semibold">سجل المواطنين</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="تسجيل الخروج" onPress={api.logout} className="h-12 w-12 items-center justify-center rounded-sm active:bg-surface-hover">
          <ExitIcon size={20} className="text-ink-muted" />
        </Pressable>
      </View>
      <FlatList
        className="flex-1 bg-bg" contentContainerClassName="gap-2 p-4" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        data={found?.people ?? []} keyExtractor={p => String(p.rid)} onEndReached={loadMore} onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View className="gap-2 pb-1">
            <View className="min-h-12 flex-row items-center rounded-md border border-border-control bg-surface ps-3">
              <TextInput accessibilityLabel="البحث في السجل" placeholder="الاسم أو رقم الهوية" value={text} onChangeText={setText} onSubmitEditing={() => search(text)}
                returnKeyType="search" autoCorrect={false} autoComplete="off" importantForAutofill="no" className="min-h-12 flex-1 font-sans text-lg text-ink placeholder:text-ink-subtle" />
              <Pressable accessibilityRole="button" accessibilityLabel="بحث" onPress={() => search(text)} className="h-12 w-12 items-center justify-center">
                {busy ? <ActivityIndicator size="small" className="text-primary" /> : <SearchIcon size={20} className="text-primary" />}
              </Pressable>
            </View>
            {error && <ErrorText>{error}</ErrorText>}
            {found && found.total > 0 && <Text accessibilityLiveRegion="polite" className="text-sm text-ink-muted">{results(found.total)}</Text>}
          </View>
        }
        ListEmptyComponent={found ? (
          <View className="items-center gap-3 py-12">
            <Text className="text-center text-lg font-semibold">لا توجد نتائج لـ «{found.query}»</Text>
            {found.suggestion
              ? <Button onPress={() => search(found.suggestion!)}>{`هل تقصد «${found.suggestion}»؟`}</Button>
              : <Text className="text-center text-sm text-ink-muted">جرّب حذف اسم الجد، أو ابحث بالاسم والعائلة فقط.</Text>}
          </View>
        ) : null}
        renderItem={({ item }) => <Card row={item} query={found!.query} employee={!!item.eid && can(user?.role, 'employees')} />}
      />
    </SafeAreaView>
  )
}

const missing = 'غير مسجّل'

function Card({ row, query, employee }: { row: PersonRow; query: string; employee: boolean }) {
  const marked = highlightParts(row, query)
  const place = [row.gov, row.area].filter(Boolean).join(' · ')
  return (
    <View className="gap-1 rounded-md border border-border bg-surface px-4 py-3">
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 text-lg font-semibold">
          {[row.first, row.father, row.grand, row.family].map((part, i) => part && (
            <Text key={i} className={`text-lg font-semibold ${marked[i] ? 'bg-highlight' : ''}`}>{part}{i < 3 ? ' ' : ''}</Text>
          ))}
        </Text>
        {employee && <Text className="rounded-sm bg-accent-soft px-2 text-xs font-medium text-accent-text">موظف</Text>}
      </View>
      <Text className="font-mono text-md">{formatId(row.id)}</Text>
      <View className="flex-row flex-wrap gap-x-3">
        <Text className="text-xs text-ink-muted">الأم: {row.mother ?? missing}</Text>
        <Text className="text-xs text-ink-muted">{row.dob ?? `الميلاد: ${missing}`}</Text>
        <Text className="text-xs text-ink-muted">{place || `المكان: ${missing}`}</Text>
      </View>
    </View>
  )
}
