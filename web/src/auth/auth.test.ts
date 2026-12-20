import { beforeEach, describe, expect, it } from 'vitest'
import { adminUpdate, can, changePassword, createUser, listUsers, LOCK_MS, login, loadUsers } from './accounts'
import { idHash, maskId } from './log'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}

describe('roles', () => {
  it('follow the design grid', () => {
    expect(['household', 'employees', 'bulk', 'admin'].map(p => (['clerk', 'hr', 'admin'] as const).map(r => can(r, p as never))))
      .toEqual([[true, false, true], [false, true, true], [false, true, true], [false, false, true]])
    expect(can(undefined, 'household')).toBe(false)
  })
})

describe('accounts', () => {
  beforeEach(() => { globalThis.localStorage = memory() as unknown as Storage })
  const admin = () => createUser({ username: ' Mahmoud.A ', name: 'محمود أبو طير', role: 'admin', password: 'admin-pass-1', mustChange: false })

  it('stores a salted hash, never the password', async () => {
    const a = await admin()
    expect(a).toMatchObject({ username: 'mahmoud.a', role: 'admin', mustChange: false, locked: null })
    expect(a).not.toHaveProperty('hash')
    const stored = localStorage.getItem('sjel.users')!
    expect(stored).not.toContain('admin-pass-1')
    const b = await createUser({ username: 'samar.k', name: 'سمر خليل', role: 'clerk', password: 'admin-pass-1', mustChange: true })
    const [x, y] = loadUsers()
    expect(x.hash).not.toBe(y.hash) // same password, different salts
    expect(listUsers().map(u => u.id)).toEqual([a.id, b.id])
  })

  it('rejects bad input and duplicate usernames', async () => {
    await admin()
    await expect(createUser({ username: 'MAHMOUD.A', name: 'x', role: 'clerk', password: '12345678', mustChange: true })).rejects.toThrow('مستخدم من قبل')
    await expect(createUser({ username: 'سمر', name: 'x', role: 'clerk', password: '12345678', mustChange: true })).rejects.toThrow('لاتينيًا')
    await expect(createUser({ username: 'ab.c', name: 'x', role: 'clerk', password: 'short', mustChange: true })).rejects.toThrow('8 أحرف')
    await expect(createUser({ username: 'ab.c', name: '  ', role: 'clerk', password: '12345678', mustChange: true })).rejects.toThrow('الاسم الكامل')
  })

  it('counts wrong passwords, locks for 15 minutes on the fifth, then lets the right one in', async () => {
    await admin()
    const t = 1_000_000
    for (const left of [4, 3]) expect(await login('nobody', 'x', t)).toEqual({ ok: false, error: 'wrong', left }) // unknown names count down too
    for (const left of [4, 3, 2, 1]) expect(await login('mahmoud.a', 'nope', t)).toEqual({ ok: false, error: 'wrong', left })
    expect(await login('mahmoud.a', 'nope', t)).toEqual({ ok: false, error: 'tempLocked', until: t + LOCK_MS })
    expect(await login('mahmoud.a', 'admin-pass-1', t + 1000)).toEqual({ ok: false, error: 'tempLocked', until: t + LOCK_MS })
    expect(await login('mahmoud.a', 'nope', t + LOCK_MS)).toEqual({ ok: false, error: 'wrong', left: 4 }) // a fresh count after the lock
    const ok = await login('MAHMOUD.A', 'admin-pass-1', t + LOCK_MS)
    expect(ok).toMatchObject({ ok: true, user: { failed: 0, lockedUntil: null, lastLogin: t + LOCK_MS } })
  })

  it('admin locks, resets and protects the last admin', async () => {
    const a = await admin()
    const s = await createUser({ username: 'samar.k', name: 'سمر خليل', role: 'clerk', password: 'samar-pass-1', mustChange: false })
    await adminUpdate(a.id, s.id, { locked: true }, 5)
    expect(await login('samar.k', 'samar-pass-1')).toEqual({ ok: false, error: 'locked', reason: 'admin' })
    await adminUpdate(a.id, s.id, { locked: false, password: 'temp-pass-9' })
    expect(await login('samar.k', 'samar-pass-1')).toMatchObject({ ok: false, error: 'wrong' })
    expect(await login('samar.k', 'temp-pass-9')).toMatchObject({ ok: true, user: { mustChange: true } })
    expect(await changePassword(s.id, 'my-own-pass')).toMatchObject({ mustChange: false })
    expect(await login('samar.k', 'my-own-pass')).toMatchObject({ ok: true })

    await expect(adminUpdate(a.id, a.id, { role: 'clerk' })).rejects.toThrow('آخر مدير')
    await expect(adminUpdate(s.id, a.id, { locked: true })).rejects.toThrow('آخر مدير')
    await adminUpdate(a.id, s.id, { role: 'admin' })
    await expect(adminUpdate(a.id, a.id, { locked: true })).rejects.toThrow('حسابك')
    expect(await adminUpdate(s.id, a.id, { role: 'hr' })).toMatchObject({ role: 'hr' }) // another admin remains
  })
})

describe('access log helpers', () => {
  it('masks an ID down to its last three digits', () => {
    expect(maskId('401237958')).toBe('••• ••• 958')
    expect(maskId('401 237 958')).toBe('••• ••• 958')
  })
  it('hashes IDs without spaces, so the same person is found again', async () => {
    expect(await idHash('401 237 958')).toBe(await idHash('401237958'))
    expect(await idHash('401237958')).not.toBe(await idHash('401237959'))
  })
})
