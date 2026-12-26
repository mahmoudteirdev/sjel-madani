import { useLocalSearchParams, useRouter } from 'expo-router'
import { View } from 'react-native'
import type { EmployeeDetail } from '@web/db/protocol.ts'
import { age } from '@web/ui/format.ts'
import { api } from '../../api.ts'
import { Text } from '../../ui/kit.tsx'
import { Badge, Fields, fullName, LinkRow, NumberLine, RecordScreen } from '../../ui/parts.tsx'

/** Why the employee is or is not linked to the registry. */
const linkText = ({ employee: e, person }: EmployeeDetail) =>
  e.link === 'linked' ? 'رقم الهوية والاسم الأول مطابقان للسجل المدني.'
  : e.link === 'no-id' ? 'رقم الهوية غير مسجّل في قائمة الموظفين.'
  : e.link === 'not-found' ? 'رقم الهوية غير موجود في السجل المدني.'
  : `رقم الهوية موجود، والاسم الأول مختلف: «${person?.first ?? '—'}» في السجل المدني.`

export default function Employee() {
  const rid = Number(useLocalSearchParams<{ rid: string }>().rid)
  const router = useRouter()
  return (
    <RecordScreen title="بطاقة الموظف" load={() => api.employee(rid)}>
      {d => {
        const e = d.employee
        return (
          <>
            <Text accessibilityRole="header" className="text-xl font-semibold">{fullName(e)}</Text>
            {e.eid && <NumberLine label="الرقم الوظيفي" value={e.eid} />}
            {e.id && <NumberLine label="رقم الهوية" value={e.id} national />}
            <Fields title="بيانات العمل" rows={[['العمل', e.job], ['الدرجة', e.grade], ['مكان العمل', e.workplace], ['بداية العمل', e.start], ['مدة العمل', e.start && age(e.start)]]} />
            <View className="gap-2">
              <Text accessibilityRole="header" className="text-lg font-semibold">الربط بالسجل المدني</Text>
              <Badge tone={e.link === 'linked' ? 'success' : 'warning'}>{e.link === 'linked' ? 'مرتبط' : 'غير مرتبط'}</Badge>
              <Text className="text-sm text-ink-muted">{linkText(d)}</Text>
              {d.person && <LinkRow title="فتح السجل المدني" text={fullName(d.person)} onPress={() => router.push({ pathname: '/person/[rid]', params: { rid: d.person!.rid } })} />}
            </View>
          </>
        )
      }}
    </RecordScreen>
  )
}
