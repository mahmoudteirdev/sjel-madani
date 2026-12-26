// What the screens of the registry share: the page with its header, the search field, and how a person is written.
import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, TextInput, ToastAndroid, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight'
import { CopyIcon } from 'phosphor-react-native/src/icons/Copy'
import { EyeIcon } from 'phosphor-react-native/src/icons/Eye'
import { EyeSlashIcon } from 'phosphor-react-native/src/icons/EyeSlash'
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass'
import { maskId } from '@web/auth/entry.ts'
import { formatId } from '@web/search/search.ts'
import { api } from '../api.ts'
import { usePrefs } from '../prefs.ts'
import { Button, ltr, Text, themed } from './kit.tsx'

const Back = themed(CaretRightIcon)
const Copy = themed(CopyIcon)
const Show = themed(EyeIcon)
const Hide = themed(EyeSlashIcon)
const Glass = themed(MagnifyingGlassIcon)

/** Keeps the lines readable on a tablet. */
export const COLUMN = 'w-full max-w-[640px] self-center p-4'
export const missing = 'غير مسجّل'
export const fullName = (p: { first: string | null; father: string | null; grand: string | null; family: string | null }) =>
  [p.first, p.father, p.grand, p.family].filter(Boolean).join(' ') || missing

export function Screen({ title, back, children }: { title: string; back?: boolean; children: ReactNode }) {
  const router = useRouter()
  return (
    <SafeAreaView className="flex-1 bg-surface" edges={back ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}>
      <View className={`h-14 flex-row items-center border-b border-border pe-4 ${back ? 'ps-1' : 'ps-4'}`}>
        {back && (
          <Pressable accessibilityRole="button" accessibilityLabel="رجوع" onPress={router.back} className="h-12 w-12 items-center justify-center rounded-sm active:bg-surface-hover">
            <Back size={20} className="text-ink-muted" />
          </Pressable>
        )}
        <Text accessibilityRole="header" numberOfLines={1} className="flex-1 text-lg font-semibold">{title}</Text>
      </View>
      <View className="flex-1 bg-bg">{children}</View>
    </SafeAreaView>
  )
}

export function Empty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <View className="items-center gap-3 px-4 py-12">
      <Text className="text-center text-lg font-semibold">{title}</Text>
      {text && <Text className="text-center text-sm text-ink-muted">{text}</Text>}
      {children}
    </View>
  )
}

/** The place of cards still on their way. */
export const Loading = () => (
  <View accessible accessibilityLabel="جارٍ التحميل" accessibilityState={{ busy: true }} className="gap-2">
    {[0, 1, 2, 3].map(i => (
      <View key={i} className="gap-3 rounded-md border border-border bg-surface p-4">
        <View className="h-4 w-3/5 rounded-sm bg-surface-sunken" />
        <View className="h-3 w-2/5 rounded-sm bg-surface-sunken" />
      </View>
    ))}
  </View>
)

/** A page about one record, asked for as it opens: loading, the reason it did not come, or the record. */
export function RecordScreen<T>({ title, load, scroll = true, children }: { title: string; load: () => Promise<T | null>; scroll?: boolean; children: (record: T) => ReactNode }) {
  const [got, setGot] = useState<{ record: T | null } | { error: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    load().then(record => { if (live) setGot({ record }) }, (e: Error) => { if (live) setGot({ error: e.message }) })
    return () => { live = false }
  }, [attempt]) // a screen shows one record from its opening to its closing
  const ready = got && 'record' in got && got.record
  const body = !got ? <Loading />
    : 'error' in got ? <Empty title="تعذّر عرض الصفحة" text={got.error}><Button onPress={() => { setGot(null); setAttempt(n => n + 1) }}>إعادة المحاولة</Button></Empty>
    : got.record ? children(got.record)
    : <Empty title="السجل غير موجود" text="ربما تغيّرت البيانات منذ البحث. ابحث من جديد." />
  return <Screen title={title} back>{ready && !scroll ? body : <ScrollView contentContainerClassName={`gap-4 ${COLUMN}`}>{body}</ScrollView>}</Screen>
}

export function SearchField({ label, placeholder, value, onChange, onSubmit, busy }: { label: string; placeholder: string; value: string; onChange: (s: string) => void; onSubmit: () => void; busy?: boolean }) {
  return (
    <View className="min-h-12 flex-row items-center rounded-md border border-border-control bg-surface ps-3">
      <TextInput accessibilityLabel={label} placeholder={placeholder} value={value} onChangeText={onChange} onSubmitEditing={onSubmit} returnKeyType="search" autoCorrect={false}
        autoComplete="off" importantForAutofill="no" className="min-h-12 flex-1 font-sans text-lg text-ink placeholder:text-ink-subtle" />
      <Pressable accessibilityRole="button" accessibilityLabel="بحث" onPress={onSubmit} className="h-12 w-12 items-center justify-center">
        {busy ? <ActivityIndicator size="small" className="text-primary" /> : <Glass size={20} className="text-primary" />}
      </Pressable>
    </View>
  )
}

/** One of a row of choices. */
export function Chip({ children, count, on, onPress }: { children: string; count?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} hitSlop={4}
      className={`min-h-10 flex-row items-center gap-2 rounded-full border px-4 ${on ? 'border-primary bg-primary' : 'border-border-control bg-surface active:bg-surface-hover'}`}>
      <Text className={`text-sm font-medium ${on ? 'text-on-primary' : 'text-ink'}`}>{children}</Text>
      {count && <Text className={`text-xs ${on ? 'text-on-primary' : 'text-ink-muted'}`}>{count}</Text>}
    </Pressable>
  )
}

export type Tone = 'accent' | 'success' | 'warning'
const TONE: Record<Tone, string> = { accent: 'bg-accent-soft text-accent-text', success: 'bg-success-soft text-success-text', warning: 'bg-warning-soft text-warning-text' }
export const Badge = ({ tone, children }: { tone: Tone; children: string }) => <Text className={`self-start rounded-sm px-2 text-xs font-medium ${TONE[tone]}`}>{children}</Text>

/** An ID where it cannot be revealed: masked in privacy mode. */
export function IdText({ id, className = '' }: { id: string; className?: string }) {
  return <Text className={`font-mono ${className}`}>{ltr(usePrefs().privacy ? maskId(id) : formatId(id))}</Text>
}

const REVEAL_MS = 10_000
/** The number at the top of a card, with «نسخ». In privacy mode it shows for ten seconds after «إظهار». */
export function NumberLine({ label, value, national }: { label: string; value: string; national?: boolean }) {
  const { privacy } = usePrefs()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setShown(false), REVEAL_MS)
    return () => clearTimeout(t)
  }, [shown])
  const hides = !!national && privacy
  const copy = async () => {
    await Clipboard.setStringAsync(value)
    api.logCopy(national ? 'رقم الهوية' : `الرقم الوظيفي ${value}`, national ? value : undefined)
    ToastAndroid.show(national ? 'تم نسخ رقم الهوية' : 'تم نسخ الرقم الوظيفي', ToastAndroid.SHORT)
  }
  const Eye = shown ? Hide : Show
  return (
    <View className="flex-row items-center rounded-md border border-border bg-surface py-1 pe-1 ps-4">
      <View className="flex-1">
        <Text className="text-xs text-ink-muted">{label}</Text>
        <Text className="font-mono text-lg">{ltr(!national ? value : hides && !shown ? maskId(value) : formatId(value))}</Text>
      </View>
      {hides && (
        <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'إخفاء رقم الهوية' : 'إظهار رقم الهوية'} onPress={() => setShown(s => !s)} className="h-12 w-12 items-center justify-center rounded-sm active:bg-surface-hover">
          <Eye size={20} className="text-ink-muted" />
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`نسخ ${label}`} onPress={copy} className="h-12 w-12 items-center justify-center rounded-sm active:bg-surface-hover">
        <Copy size={20} className="text-primary-text" />
      </Pressable>
    </View>
  )
}

/** Labels and values, one line each. */
export function Fields({ title, rows }: { title: string; rows: [label: string, value: string | number | null | undefined][] }) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-lg font-semibold">{title}</Text>
      <View className="rounded-md border border-border bg-surface px-4">
        {rows.map(([label, value], i) => (
          <View key={label} accessible className={`flex-row gap-3 py-2 ${i ? 'border-t border-border' : ''}`}>
            <Text className="w-28 text-sm text-ink-muted">{label}</Text>
            <Text className={`flex-1 ${value ? '' : 'text-ink-subtle'}`}>{value ? (/^[\d-]+$/.test(String(value)) ? ltr(value) : value) : missing}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

/** A line that opens another page. */
export function LinkRow({ title, text, onPress }: { title: string; text?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-12 justify-center rounded-md border border-border bg-surface px-4 py-3 active:bg-surface-hover">
      <Text className="font-medium text-primary-text">{title}</Text>
      {text && <Text className="text-sm text-ink-muted">{text}</Text>}
    </Pressable>
  )
}
