import '../../global.css'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useSession } from '../api.ts'

export default function Layout() {
  const user = useSession().session?.user
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Protected guard={!!user && !user.mustChange}><Stack.Screen name="index" /></Stack.Protected>
        <Stack.Protected guard={!!user?.mustChange}><Stack.Screen name="password" /></Stack.Protected>
        <Stack.Protected guard={!user}><Stack.Screen name="login" /></Stack.Protected>
      </Stack>
    </>
  )
}
