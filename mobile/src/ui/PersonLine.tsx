import { useRouter } from 'expo-router'
import { Pressable, View } from 'react-native'
import { can } from '@web/auth/accounts.ts'
import type { PersonRow } from '@web/db/protocol.ts'
import { age } from '@web/ui/format.ts'
import { useSession } from '../api.ts'
import { Text } from './kit.tsx'
import { Badge, fullName, IdText, type Tone } from './parts.tsx'

/** A person of a household or a family: opens their card. */
export function PersonLine({ person, relation, badge, self }: { person: PersonRow; relation?: string; badge?: { tone: Tone; text: string }; self?: boolean }) {
  const router = useRouter()
  const role = useSession().session?.user.role
  const years = person.dob && age(person.dob)
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/person/[rid]', params: { rid: person.rid } })}
      className={`gap-1 rounded-md border px-4 py-3 active:bg-surface-hover ${self ? 'border-primary bg-surface-selected' : 'border-border bg-surface'}`}>
      {(relation || badge) && (
        <View className="flex-row items-center gap-2">
          {relation && <Text className="text-xs font-medium text-ink-muted">{relation}</Text>}
          {badge && <Badge tone={badge.tone}>{badge.text}</Badge>}
        </View>
      )}
      <Text className="font-semibold">{fullName(person)}</Text>
      <View className="flex-row flex-wrap items-center gap-x-3">
        <IdText id={person.id} className="text-sm" />
        {years && <Text className="text-xs text-ink-muted">{years}</Text>}
        {person.eid && can(role, 'employees') && <Badge tone="accent">موظف</Badge>}
      </View>
    </Pressable>
  )
}
