import { useRef, useState } from 'react'
import { View, type TextInput } from 'react-native'
import { loginError } from '@web/auth/accounts.ts'
import { api, useSession } from '../api.ts'
import { AuthPage } from '../ui/AuthPage.tsx'
import { Button, Field, Text } from '../ui/kit.tsx'

export default function Login() {
  const { notice } = useSession()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const next = useRef<TextInput>(null)
  const submit = async () => {
    if (!username.trim() || !password) { setError('اكتب اسم المستخدم وكلمة المرور.'); return }
    setBusy(true)
    setError(null)
    try {
      const r = await api.login(username, password) // on success the layout moves on
      if (!r.ok) { setError(loginError(r)); setPassword('') }
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <AuthPage>
      <View className="mb-2 flex-row items-center gap-3">
        <View className="h-12 w-12 items-center justify-center rounded-md bg-primary"><Text className="text-2xl font-bold text-on-primary">س</Text></View>
        <Text className="text-lg font-bold">سجل مدني</Text>
      </View>
      <Text accessibilityRole="header" className="text-2xl font-bold">تسجيل الدخول</Text>
      {notice && !error && <Text accessibilityRole="alert" className="rounded-sm bg-warning-soft p-3 text-sm text-warning-text">{notice}</Text>}
      <Field label="اسم المستخدم" value={username} onChangeText={setUsername} autoComplete="username" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => next.current?.focus()} />
      <Field ref={next} label="كلمة المرور" secret value={password} onChangeText={setPassword} error={error} autoComplete="current-password" returnKeyType="go" onSubmitEditing={submit} />
      <Button onPress={submit} busy={busy}>دخول</Button>
      <Text className="text-xs text-ink-muted">للاستخدام الرسمي فقط. كل عملية اطلاع على سجل تُحفظ باسم المستخدم ووقتها.</Text>
      <Text className="text-xs text-ink-muted">نسيت كلمة المرور؟ يعيد تعيينها مدير النظام.</Text>
    </AuthPage>
  )
}
