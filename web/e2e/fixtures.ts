import { test as base, expect, type Page } from '@playwright/test'
import { ACCOUNTS } from '../server/demo-accounts.ts'
import type { Role } from '../src/auth/accounts.ts'

export { ACCOUNTS }

export async function search(page: Page, query: string) {
  const input = page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })
  await input.fill(query)
  await input.press('Enter')
}

/** The access log as the server stores it, oldest first. */
export async function storedLog(page: Page) {
  const r = await page.request.get('/__demo/log')
  return (await r.json()) as { action: string; text: string; file: { name: string; count: number; format: string; masked: boolean } | null }[]
}

/** Opens the app signed in as this role: the server's own sign-in, without the screen. Once per page: a reload keeps
 *  whatever the test changed since. */
export async function openAs(page: Page, role: Role) {
  const { username, password } = ACCOUNTS[role]
  const r = await page.request.post('/api/login', { data: { username, password }, headers: { origin: new URL(test.info().project.use.baseURL!).origin } })
  const { user } = (await r.json()).data
  await page.addInitScript(user => {
    if (sessionStorage.getItem('test.seeded')) return
    sessionStorage.setItem('test.seeded', '1')
    sessionStorage.setItem('sjel.session', JSON.stringify({ user, locked: false, sid: 'test' }))
    localStorage.setItem('sjel.active', JSON.stringify({ id: user.id, at: Date.now() }))
  }, user)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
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

/**
 * Every test starts on a demo server as new (server/demo.ts): the three accounts, nobody signed in, an empty log.
 * ready: signed in as the admin. asRole: signed in as that role instead.
 */
export const test = base.extend<{ fresh: void; ready: Page; asRole: (role: Role) => Promise<Page> }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the names in the braces
  extraHTTPHeaders: async ({}, provide, info) => provide({ 'x-sjel-worker': `w${info.parallelIndex}` }),
  fresh: [async ({ request }, provide) => {
    expect((await request.post('/__demo/reset')).ok()).toBe(true)
    await provide()
  }, { auto: true }],
  ready: async ({ page }, provide) => {
    await openAs(page, 'admin')
    await provide(page)
  },
  asRole: async ({ page }, provide) => provide(async role => { await openAs(page, role); return page }),
})
export { expect }
