// The few pieces every screen is made of, in the web's colours and type scale.
import { useState, type ComponentType, type ReactNode, type Ref } from 'react'
import { ActivityIndicator, Pressable, Text as RNText, TextInput, View, type TextInputProps, type TextProps } from 'react-native'
// One file per icon: the package's index would put all of its icons in the app (6 MB more).
import { EyeIcon } from 'phosphor-react-native/src/icons/Eye'
import { EyeSlashIcon } from 'phosphor-react-native/src/icons/EyeSlash'
import type { Icon, IconProps } from 'phosphor-react-native'
import { cssInterop } from 'nativewind'

/** Lets an icon take its colour from a class, like text does. */
export const themed = (I: Icon) => cssInterop(I, { className: { target: 'style', nativeStyleToProp: { color: true } } }) as ComponentType<IconProps & { className?: string }>
const Show = themed(EyeIcon)
const Hide = themed(EyeSlashIcon)
cssInterop(ActivityIndicator, { className: { target: 'style', nativeStyleToProp: { color: true } } })

const SIZE = /(^| )text-(xs|sm|md|lg|xl|2xl)( |$)/
const COLOUR = /(^| )text-(?!(xs|sm|md|lg|xl|2xl|center)( |$))/
/** The usual font, size and colour, each only where the class names none: of two, the later in the stylesheet would win. */
export const Text = ({ className = '', ...p }: TextProps) => (
  <RNText className={`${className.includes('font-mono') ? '' : 'font-sans'} ${SIZE.test(className) ? '' : 'text-md'} ${COLOUR.test(className) ? '' : 'text-ink'} ${className}`} {...p} />
)

/** Numbers in groups, read left to right. The mark before them keeps a line of nothing else on the right, as Arabic is. */
export const ltr = (s: string | number) => `\u200f\u2066${s}\u2069`

export function Button({ children, onPress, busy, kind = 'primary' }: { children: string; onPress: () => void; busy?: boolean; kind?: 'primary' | 'ghost' }) {
  const primary = kind === 'primary'
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!busy, busy: !!busy }} disabled={busy} onPress={onPress}
      className={`min-h-12 flex-row items-center justify-center gap-2 rounded-sm px-4 ${primary ? 'bg-primary active:bg-primary-hover' : 'active:bg-surface-hover'}`}>
      {busy && <ActivityIndicator size="small" className={primary ? 'text-on-primary' : 'text-ink'} />}
      <Text className={`font-medium ${primary ? 'text-on-primary' : 'text-primary-text'}`}>{children}</Text>
    </Pressable>
  )
}

export function Field({ label, error, secret, ...p }: { label: string; error?: string | null; secret?: boolean; ref?: Ref<TextInput> } & TextInputProps) {
  const [shown, setShown] = useState(false)
  const [focus, setFocus] = useState(false)
  const Eye = shown ? Hide : Show
  return (
    <View className="gap-1">
      <Text className="text-xs font-medium text-ink-muted">{label}</Text>
      <View className={`min-h-12 flex-row items-center rounded-sm border bg-surface ${error ? 'border-danger' : focus ? 'border-focus' : 'border-border-control'}`}>
        <TextInput accessibilityLabel={label} className="min-h-12 flex-1 px-3 font-sans text-lg text-ink placeholder:text-ink-subtle" autoCapitalize="none" autoCorrect={false}
          secureTextEntry={secret && !shown} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} {...p} />
        {secret && (
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onPress={() => setShown(s => !s)} className="h-12 w-12 items-center justify-center">
            <Eye size={20} className="text-ink-muted" />
          </Pressable>
        )}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  )
}

export const ErrorText = ({ children }: { children: ReactNode }) => <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-sm text-danger-text">{children}</Text>
