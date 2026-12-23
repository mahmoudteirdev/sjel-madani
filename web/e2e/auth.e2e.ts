// Accounts (Phase 2, tasks 1, 2 and 5), kept by the server: sign-in, the idle lock and the roles.
// Fictional accounts only (server/demo-accounts.ts).
import AxeBuilder from '@axe-core/playwright'
import { ACCOUNTS, expect, search, openAs, signIn, signOut, test } from './fixtures.ts'

const axe = async (page: import('@playwright/test').Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze())
    .violations.map(v => `${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)

/** The status of a request with only the browser's cookie. */
const asServer = async (page: import('@playwright/test').Page) =>
  (await page.request.post('/api/session', { data: {}, headers: { origin: new URL(page.url()).origin } })).status()

test('sign-in: wrong passwords count down, the fifth locks for 15 minutes; others still sign in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible()
  for (const left of ['بقيت 4 محاولات', 'بقيت 3 محاولات', 'بقيت محاولتان', 'بقيت محاولة واحدة']) {
    await signIn(page, 'clerk', 'not-the-password')
    await expect(page.getByRole('alert')).toContainText(left)
  }
  await signIn(page, 'clerk', 'not-the-password')
  await expect(page.getByRole('alert')).toContainText('حاول بعد 15 دقيقة')
  await signIn(page, 'clerk') // the right password, but locked for now
  await expect(page.getByRole('alert')).toContainText('حاول بعد')
  expect(await axe(page)).toEqual([])

  await signIn(page, 'hr')
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
})

test('idle lock: after 5 minutes the session locks; the password brings the same results back', async ({ page }) => {
  await page.clock.install()
  await openAs(page, 'admin')
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByText('11 نتيجة').first()).toBeVisible()

  await page.clock.fastForward('05:10')
  const lock = page.getByRole('dialog', { name: 'الجلسة مقفلة' })
  await expect(lock).toBeVisible()
  await expect(lock).toContainText(`${ACCOUNTS.admin.name} · مدير النظام`)
  // Behind the lock and out of the accessibility tree.
  await expect(page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'بحث سريع' })).toHaveCount(0) // shortcuts are off while locked
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    expect(await axe(page)).toEqual([])
  }

  // The server ended the session too: what is behind the lock cannot be fetched.
  await expect.poll(() => asServer(page)).toBe(401)
  await page.reload()
  await expect(lock).toBeVisible()

  await lock.getByLabel('كلمة المرور', { exact: true }).fill('wrong-password')
  await lock.getByRole('button', { name: 'متابعة الجلسة' }).click()
  await expect(lock.getByRole('alert')).toContainText('بقيت 4 محاولات')
  await lock.getByLabel('كلمة المرور', { exact: true }).fill(ACCOUNTS.admin.password)
  await lock.getByRole('button', { name: 'متابعة الجلسة' }).click()
  await expect(lock).toHaveCount(0)
  await expect(page.getByText('11 نتيجة').first()).toBeVisible()
})

test('clerk: no employees, bulk search or admin; household links stay', async ({ asRole }) => {
  const page = await asRole('clerk')
  const nav = page.getByRole('navigation', { name: /التنقل الرئيسي|التنقل السفلي/ }).filter({ visible: true })
  await expect(nav.getByRole('link', { name: 'المواطنون' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'الموظفون' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'الإدارة' })).toHaveCount(0)
  await expect(page.getByText(/آخر تحديث للبيانات \d{4}-\d{2}-\d{2}/)).toBeVisible()

  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByRole('button', { name: 'بحث جماعي بقائمة هويات' })).toHaveCount(0)
  await expect(page.locator('.sm-badge', { hasText: 'موظف' })).toHaveCount(0)
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).first().click()
  const drawer = page.locator('.sm-drawer')
  await expect(drawer.getByRole('tab', { name: /سكان المنزل/ })).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'ملف الموظف' })).toHaveCount(0)
})

test('hr: employees and bulk search, but no household or family pages', async ({ asRole }) => {
  const page = await asRole('hr')
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByRole('button', { name: 'بحث جماعي بقائمة هويات' })).toBeVisible()
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).first().click()
  const drawer = page.locator('.sm-drawer')
  await expect(drawer.getByRole('tab')).toHaveText(['الهوية والعائلة', 'العنوان'])
  await expect(drawer.getByRole('button', { name: 'روابط العائلة' })).toHaveCount(0)
})

test('sign-out: the next user does not see the last one\'s searches, and Back does not bring them up', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByText('11 نتيجة').first()).toBeVisible()
  await signOut(page)
  await signIn(page, 'clerk')
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
  await expect(page.getByText('لا توجد عمليات بحث بعد.')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
  await expect(page.getByText('11 نتيجة')).toHaveCount(0)
})

test('a session the server ended locks the screen; the password brings the results back', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByText('11 نتيجة').first()).toBeVisible()
  await page.context().clearCookies()
  await search(page, 'محمد')
  const lock = page.getByRole('dialog', { name: 'الجلسة مقفلة' })
  await expect(lock).toContainText('انتهت جلستك على الخادم.')
  await lock.getByLabel('كلمة المرور', { exact: true }).fill(ACCOUNTS.admin.password)
  await lock.getByRole('button', { name: 'متابعة الجلسة' }).click()
  await expect(page.getByText('329 نتيجة').first()).toBeVisible()
})

test('someone else signs in in a second tab: the first one gets nothing under their name', async ({ ready: page, context }) => {
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible() // a new tab asks again
  await signIn(other, 'clerk')
  await expect(other.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
  await search(page, '401237958')
  await expect(page.getByRole('dialog', { name: 'الجلسة مقفلة' })).toBeVisible()
  // Signing out of the locked tab leaves the other one signed in.
  await page.getByRole('dialog', { name: 'الجلسة مقفلة' }).getByRole('button', { name: /خروج/ }).click()
  await search(other, '401237958')
  await expect(other.locator('.row-open')).toHaveCount(1)
})

test('no connection: said in words, and trying again works', async ({ ready: page }) => {
  await page.route('**/api/**', r => r.abort())
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByRole('alert').filter({ hasText: 'تعذّر البحث' })).toContainText('تعذّر الاتصال بالخادم')
  await expect(page.getByText('لا يوجد اتصال').filter({ visible: true })).toBeVisible()
  await page.unroute('**/api/**')
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click()
  await expect(page.getByText('11 نتيجة').first()).toBeVisible()
  await expect(page.getByText('لا يوجد اتصال')).toHaveCount(0)
})
