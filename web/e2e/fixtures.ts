import { test as base, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { hashPassword, type Role, type User } from '../src/auth/accounts.ts'

export const DEMO_INDEX = fileURLToPath(new URL('../../demo-index.sqlite', import.meta.url))

/** Imports the fictional demo index through the home screen's file picker and waits until it is ready. */
export async function importDemo(page: Page) {
  await page.goto('/')
  const button = page.getByRole('button', { name: /استيراد الفهرس|تحديث الفهرس/ })
  await expect(button).toBeEnabled()
  const chooser = page.waitForEvent('filechooser')
  await button.click()
  await (await chooser).setFiles(DEMO_INDEX)
  // Generous wait: with many browsers importing in parallel, one import can take well over 5 s.
  await expect(page.getByRole('status').filter({ hasText: 'اكتمل تحديث الفهرس' })).toBeVisible({ timeout: 30_000 })
}

export async function search(page: Page, query: string) {
  const input = page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })
  await input.fill(query)
  await input.press('Enter')
}

// Fictional test accounts (step 6g). Their passwords are test values for this app only.
export const ACCOUNTS: Record<Role, { username: string; name: string; password: string }> = {
  admin: { username: 'mahmoud.a', name: 'محمود أبو طير', password: 'admin-pass-1' },
  clerk: { username: 'samar.k', name: 'سمر خليل', password: 'samar-pass-1' },
  hr: { username: 'heba.s', name: 'هبة سالم', password: 'heba-pass-1' },
}
let seeded: Promise<User[]> | null = null
const users = () => seeded ??= Promise.all((Object.keys(ACCOUNTS) as Role[]).map(async (role, i): Promise<User> => ({
  id: `test-${role}`, username: ACCOUNTS[role].username, name: ACCOUNTS[role].name, role, ...(await hashPassword(ACCOUNTS[role].password)),
  mustChange: false, locked: null, failed: 0, lockedUntil: null, createdAt: Date.UTC(2026, 0, 1 + i), lastLogin: null, note: '',
})))

/**
 * Puts the three test accounts on the device before the page loads, and signs `as` in (no one when null), once per
 * test: a reload keeps whatever the test changed since.
 */
export async function seedAccounts(page: Page, as: Role | null) {
  await page.addInitScript(([list, id]) => {
    if (sessionStorage.getItem('test.seeded')) return
    sessionStorage.setItem('test.seeded', '1')
    localStorage.setItem('sjel.users', list)
    if (id) sessionStorage.setItem('sjel.session', JSON.stringify({ id, sid: 'test', last: Date.now() }))
  }, [JSON.stringify(await users()), as && `test-${as}`] as const)
}

/** Signs out from the account menu in the top bar. */
export async function signOut(page: Page) {
  await page.getByRole('button', { name: /^الحساب:/ }).filter({ visible: true }).click()
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click()
}

/** Signs in through the sign-in screen. */
export async function signIn(page: Page, role: Role, password = ACCOUNTS[role].password) {
  await page.getByRole('textbox', { name: 'اسم المستخدم' }).fill(ACCOUNTS[role].username)
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'دخول' }).click()
}

/** ready: the demo index imported, signed in as the admin. asRole: the same, then signed in as that role instead. */
export const test = base.extend<{ ready: Page; asRole: (role: Role) => Promise<Page> }>({
  ready: async ({ page }, provide) => {
    await seedAccounts(page, 'admin')
    await importDemo(page)
    await provide(page)
  },
  asRole: async ({ page }, provide) => {
    await provide(async role => {
      await seedAccounts(page, 'admin')
      await importDemo(page)
      await signOut(page)
      await signIn(page, role)
      await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
      return page
    })
  },
})
export { expect }
