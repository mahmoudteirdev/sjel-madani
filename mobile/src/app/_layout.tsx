import '../../global.css'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { View } from 'react-native'
import { can } from '@web/auth/accounts.ts'
import { touched, useSession } from '../api.ts'
import '../prefs.ts' // the theme, before the first screen

export default function Layout() {
  const user = useSession().session?.user
  const inside = !!user && !user.mustChange
  return (
    <View className="flex-1" onTouchStart={touched}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Protected guard={inside}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="person/[rid]" />
        </Stack.Protected>
        <Stack.Protected guard={inside && can(user?.role, 'household')}>
          <Stack.Screen name="household/[rid]" />
          <Stack.Screen name="family/[rid]" />
        </Stack.Protected>
        <Stack.Protected guard={inside && can(user?.role, 'employees')}><Stack.Screen name="employee/[rid]" /></Stack.Protected>
        <Stack.Protected guard={!!user?.mustChange}><Stack.Screen name="password" /></Stack.Protected>
        <Stack.Protected guard={!user}><Stack.Screen name="login" /></Stack.Protected>
      </Stack>
    </View>
  )
}
