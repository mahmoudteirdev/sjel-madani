import { useState } from 'react'
import { MIN_PASSWORD } from '@web/auth/accounts.ts'
import { api, useSession } from '../api.ts'
import { AuthPage } from '../ui/AuthPage.tsx'
import { Button, Field, Text } from '../ui/kit.tsx'

/** After an admin set the password (a new account or a reset): the user picks their own before going on. */
export default function ChangePassword() {
  const name = useSession().session?.user.name
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (password !== again) { setError('كلمتا المرور غير متطابقتين.'); return }
    setBusy(true)
    setError(null)
    try { await api.password(password) } catch (x) { setError((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <AuthPage>
      <Text accessibilityRole="header" className="text-2xl font-bold">اختر كلمة مرور جديدة</Text>
      <Text className="text-sm text-ink-muted">{name}، عيّن مدير النظام كلمة مرورك. اختر كلمة مرور خاصة بك ({MIN_PASSWORD} أحرف على الأقل) لا يعرفها غيرك.</Text>
      <Field label="كلمة المرور الجديدة" secret value={password} onChangeText={setPassword} autoComplete="new-password" />
      <Field label="تأكيد كلمة المرور" secret value={again} onChangeText={setAgain} error={error} autoComplete="new-password" onSubmitEditing={submit} />
      <Button onPress={submit} busy={busy}>حفظ والمتابعة</Button>
      <Button kind="ghost" onPress={api.logout}>تسجيل الخروج</Button>
    </AuthPage>
  )
}
