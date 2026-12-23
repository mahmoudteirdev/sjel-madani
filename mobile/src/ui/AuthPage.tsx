import type { ReactNode } from 'react'
import { KeyboardAvoidingView, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

/** The page of the sign-in screens: one narrow column that stays above the keyboard. */
export const AuthPage = ({ children }: { children: ReactNode }) => (
  <SafeAreaView className="flex-1 bg-surface">
    <KeyboardAvoidingView behavior="padding" className="flex-1">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="grow justify-center p-6">
        <View className="w-full max-w-[400px] gap-4 self-center">{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>
)
