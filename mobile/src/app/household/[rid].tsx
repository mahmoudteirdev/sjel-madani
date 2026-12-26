import { useLocalSearchParams } from 'expo-router'
import { FlatList, View } from 'react-native'
import type { Family, PersonRow, Relation } from '@web/db/protocol.ts'
import { relationLabel, residents } from '@web/ui/format.ts'
import { api } from '../../api.ts'
import { ltr, Text } from '../../ui/kit.tsx'
import { COLUMN, Empty, RecordScreen } from '../../ui/parts.tsx'
import { PersonLine } from '../../ui/PersonLine.tsx'

const RANK: Relation[] = ['grandfather', 'father', 'mother', 'sibling', 'child']

export default function Household() {
  const rid = Number(useLocalSearchParams<{ rid: string }>().rid)
  return <RecordScreen title="سكان المنزل" load={() => api.family(rid)} scroll={false}>{f => <Residents f={f} />}</RecordScreen>
}

function Residents({ f }: { f: Family }) {
  const me = f.person
  if (!f.household) return <Empty title="رقم المنزل غير مسجّل" text="لا يمكن عرض سكان المنزل بدونه. روابط العائلة تبقى متاحة بالأسماء." />
  const links = new Map(f.links.filter(l => l.sameHouse).map(l => [l.person.rid, l]))
  // As on the website: the selected person, then their relatives, then everyone else by birth date (the sort is stable).
  const rank = (p: PersonRow) => (p.rid === me.rid ? -1 : links.has(p.rid) ? RANK.indexOf(links.get(p.rid)!.rel) : RANK.length)
  return (
    <FlatList
      contentContainerClassName={`gap-2 ${COLUMN}`} data={[...f.household].sort((a, b) => rank(a) - rank(b))} keyExtractor={p => String(p.rid)}
      ListHeaderComponent={
        <View className="pb-2">
          <Text accessibilityRole="header" className="text-xl font-semibold">منزل {ltr(me.house_no!)}</Text>
          <Text className="text-sm text-ink-muted">{[me.gov, me.area, me.hood ?? (me.hood_no !== null ? `حي ${me.hood_no}` : null), residents(f.household.length)].filter(Boolean).join(' · ')}</Text>
        </View>
      }
      ListFooterComponent={<Text className="pt-2 text-xs text-ink-muted">الصلة مستنتجة من الأسماء وليست حقلًا في السجل، ولا تُعتمد رسميًا.</Text>}
      renderItem={({ item }) => {
        const l = links.get(item.rid)
        return <PersonLine person={item} self={item.rid === me.rid} relation={item.rid === me.rid ? 'الشخص المحدد' : l && relationLabel(l.rel, l.gender)} badge={l && !l.sure ? { tone: 'warning', text: 'محتمل' } : undefined} />
      }}
    />
  )
}
