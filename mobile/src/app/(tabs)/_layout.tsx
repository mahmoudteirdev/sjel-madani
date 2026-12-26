import { Tabs } from 'expo-router/js-tabs'
import { useState, type ComponentProps } from 'react'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BriefcaseIcon } from 'phosphor-react-native/src/icons/Briefcase'
import { DotsThreeIcon } from 'phosphor-react-native/src/icons/DotsThree'
import { HouseIcon } from 'phosphor-react-native/src/icons/House'
import { UsersIcon } from 'phosphor-react-native/src/icons/Users'
import { can } from '@web/auth/accounts.ts'
import { setRecentOwner } from '@web/ui/recent.ts'
import { useSession } from '../../api.ts'
import { store } from '../../prefs.ts'
import { Text, themed } from '../../ui/kit.tsx'

const TABS: Record<string, { label: string; Icon: ReturnType<typeof themed> }> = {
  index: { label: 'الرئيسية', Icon: themed(HouseIcon) },
  people: { label: 'المواطنون', Icon: themed(UsersIcon) },
  employees: { label: 'الموظفون', Icon: themed(BriefcaseIcon) },
  more: { label: 'المزيد', Icon: themed(DotsThreeIcon) },
}

export default function TabsLayout() {
  const user = useSession().session?.user
  useState(() => { if (user) setRecentOwner(user.id, store) }) // before the first screen reads the list
  return (
    <Tabs tabBar={p => <Bar {...p} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="people" />
      <Tabs.Protected guard={can(user?.role, 'employees')}><Tabs.Screen name="employees" /></Tabs.Protected>
      <Tabs.Screen name="more" />
    </Tabs>
  )
}

function Bar({ state, navigation }: Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]) {
  const { bottom } = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" className="flex-row border-t border-border bg-surface" style={{ paddingBottom: bottom }}>
      {state.routes.map((r, i) => {
        const { label, Icon } = TABS[r.name], on = i === state.index
        const colour = on ? 'text-primary-text' : 'text-ink-muted'
        return (
          <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => navigation.navigate(r.name)} className="min-h-14 flex-1 items-center justify-center gap-1 active:bg-surface-hover">
            <Icon size={22} weight={!on ? 'regular' : r.name === 'more' ? 'bold' : 'fill'} className={colour} />
            <Text className={`text-xs ${on ? 'font-semibold' : ''} ${colour}`}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
