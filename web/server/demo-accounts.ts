// The accounts of the demo server (demo.ts), all fictional. Their passwords are test values for this app only.
import type { Role } from '../src/auth/accounts.ts'

export const ACCOUNTS: Record<Role, { username: string; name: string; password: string }> = {
  admin: { username: 'mahmoud.a', name: 'محمود أبو طير', password: 'admin-pass-1' },
  clerk: { username: 'samar.k', name: 'سمر خليل', password: 'samar-pass-1' },
  hr: { username: 'heba.s', name: 'هبة سالم', password: 'heba-pass-1' },
}
