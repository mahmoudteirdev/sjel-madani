import Constants from 'expo-constants'
import { ScrollView, Switch, View } from 'react-native'
import { ROLE_TEXT } from '@web/auth/accounts.ts'
import { api, useSession } from '../../api.ts'
import { setPrefs, usePrefs } from '../../prefs.ts'
import { Button, ltr, Text } from '../../ui/kit.tsx'
import { Chip, COLUMN, Screen } from '../../ui/parts.tsx'

const THEMES = [['system', 'حسب الجهاز'], ['light', 'فاتح'], ['dark', 'داكن']] as const

export default function More() {
  const user = useSession().session?.user
  const { smart, privacy, theme } = usePrefs()
  if (!user) return null
  return (
    <Screen title="المزيد">
      <ScrollView contentContainerClassName={`gap-6 ${COLUMN}`}>
        <View>
          <Text className="text-xl font-semibold">{user.name}</Text>
          <Text className="text-sm text-ink-muted">{ROLE_TEXT[user.role]} · {ltr(user.username)}</Text>
        </View>
        <View className="rounded-md border border-border bg-surface px-4">
          <Toggle label="المطابقة الذكية" hint="تتجاهل اختلاف الهمزات والتاء المربوطة والياء." value={smart} onChange={v => setPrefs({ smart: v })} />
          <View className="border-t border-border" />
          <Toggle label="وضع الخصوصية" hint="يخفي أرقام الهوية حتى تضغط «إظهار»." value={privacy} onChange={v => setPrefs({ privacy: v })} />
        </View>
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-lg font-semibold">المظهر</Text>
          <View className="flex-row flex-wrap gap-2">
            {THEMES.map(([id, label]) => <Chip key={id} on={theme === id} onPress={() => setPrefs({ theme: id })}>{label}</Chip>)}
          </View>
        </View>
        <Button kind="ghost" onPress={api.logout}>تسجيل الخروج</Button>
        <Text className="text-center text-xs text-ink-muted">الإصدار {ltr(Constants.expoConfig?.version ?? '')}</Text>
      </ScrollView>
    </Screen>
  )
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3 py-3">
      <View className="flex-1">
        <Text className="font-medium">{label}</Text>
        <Text className="text-xs text-ink-muted">{hint}</Text>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  )
}
