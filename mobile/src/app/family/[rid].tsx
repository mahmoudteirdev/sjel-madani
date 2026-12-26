import { useLocalSearchParams } from 'expo-router'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import type { Relation } from '@web/db/protocol.ts'
import { relationLabel } from '@web/ui/format.ts'
import { api } from '../../api.ts'
import { Text } from '../../ui/kit.tsx'
import { RecordScreen } from '../../ui/parts.tsx'
import { PersonLine } from '../../ui/PersonLine.tsx'

export default function FamilyLinks() {
  const rid = Number(useLocalSearchParams<{ rid: string }>().rid)
  return (
    <RecordScreen title="روابط العائلة" load={() => api.family(rid)}>
      {f => {
        const of = (...rels: Relation[]) => f.links.filter(l => rels.includes(l.rel)).sort((a, b) => Number(b.sure) - Number(a.sure)).map(l => (
          <PersonLine key={l.person.rid} person={l.person} relation={relationLabel(l.rel, l.gender) + (l.sameHouse ? '' : ' · منزل آخر')}
            badge={l.sure ? { tone: 'success', text: 'مؤكد' } : { tone: 'warning', text: 'محتمل' }} />
        ))
        const kids = of('child')
        return (
          <>
            <Generation title="الجيل الأول" empty="لم يُعثر على الجد لأب بالأسماء.">{of('grandfather')}</Generation>
            <Generation title="الوالدان" empty="لم يُعثر على الوالدين بالأسماء.">{of('father', 'mother')}</Generation>
            <Generation title="الشخص وإخوته">{[<PersonLine key="self" person={f.person} relation="الشخص المحدد" self />, ...of('sibling')]}</Generation>
            {kids.length > 0 && <Generation title="الأبناء">{kids}</Generation>}
            <Text className="text-xs text-ink-muted">«مؤكد»: نفس المنزل والأسماء متطابقة. «محتمل»: الأسماء متطابقة فقط. الروابط مستنتجة من الأسماء وليست حقلًا في السجل، ولا تُعتمد رسميًا.</Text>
          </>
        )
      }}
    </RecordScreen>
  )
}

const Generation = ({ title, empty, children }: { title: string; empty?: string; children: ReactNode[] }) => (
  <View className="gap-2">
    <Text accessibilityRole="header" className="text-lg font-semibold">{title}</Text>
    {children.length ? children : <Text className="text-sm text-ink-muted">{empty}</Text>}
  </View>
)
