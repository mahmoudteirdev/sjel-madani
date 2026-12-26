import { useLocalSearchParams, useRouter } from 'expo-router'
import { View } from 'react-native'
import { can } from '@web/auth/accounts.ts'
import { age } from '@web/ui/format.ts'
import { api, useSession } from '../../api.ts'
import { ltr, Text } from '../../ui/kit.tsx'
import { Fields, fullName, LinkRow, NumberLine, RecordScreen } from '../../ui/parts.tsx'

export default function Person() {
  const rid = Number(useLocalSearchParams<{ rid: string }>().rid)
  const router = useRouter()
  const role = useSession().session?.user.role
  return (
    <RecordScreen title="بطاقة الشخص" load={() => api.view(rid)}>
      {p => (
        <>
          <Text accessibilityRole="header" className="text-xl font-semibold">{fullName(p)}</Text>
          <NumberLine label="رقم الهوية" value={p.id} national />
          {p.eid && can(role, 'employees') && (
            <View className="rounded-md bg-accent-soft px-4 py-3">
              <Text className="font-medium text-accent-text">مسجّل في قائمة الموظفين</Text>
              <Text className="text-sm text-accent-text">{[p.job, p.workplace, ltr(p.eid)].filter(Boolean).join(' · ')}</Text>
            </View>
          )}
          <Fields title="الهوية والعائلة" rows={[
            ['اسم الأب', p.father], ['اسم الجد', p.grand], ['العائلة', p.family], ['اسم الأم', p.mother],
            ['تاريخ الميلاد', p.dob], ['العمر', p.dob && age(p.dob)],
          ]} />
          <Fields title="العنوان" rows={[
            ['المحافظة', p.gov], ['المنطقة', p.area], ['الحي', p.hood], ['رقم الحي', p.hood_no], ['الناحية', p.nahia], ['رقم المنزل', p.house_no],
          ]} />
          {can(role, 'household') && (
            <View className="gap-2">
              <LinkRow title="سكان المنزل" onPress={() => router.push({ pathname: '/household/[rid]', params: { rid } })} />
              <LinkRow title="روابط العائلة" onPress={() => router.push({ pathname: '/family/[rid]', params: { rid } })} />
            </View>
          )}
        </>
      )}
    </RecordScreen>
  )
}
