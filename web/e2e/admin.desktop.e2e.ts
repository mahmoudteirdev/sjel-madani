// «الإدارة» (Phase 2, task 2): users, roles and the access log. Desktop only, like the other admin pages.
// Fictional accounts and the fictional demo index only.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { ACCOUNTS, expect, search, signIn, signOut, storedLog, test } from './fixtures.ts'

async function openAdmin(page: Page, tab: 'المستخدمون' | 'الأدوار والصلاحيات' | 'سجل الاطلاع') {
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name: 'الإدارة' }).click()
  await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: tab }).click()
}
const search2 = async (page: Page, q: string) => {
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name: 'المواطنون' }).click()
  await search(page, q)
}
const userRow = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name })

test('users: add a clerk who picks a password at first sign-in; lock and unlock', async ({ ready: page }) => {
  await openAdmin(page, 'المستخدمون')
  await expect(userRow(page, ACCOUNTS.admin.name)).toContainText('(أنت)')
  await page.getByRole('button', { name: 'إضافة مستخدم' }).click()
  const form = page.getByRole('form', { name: 'مستخدم جديد' })
  await form.getByLabel('الاسم الكامل').fill('رامي حسن')
  await form.getByLabel('اسم المستخدم').fill('rami.h')
  await form.getByLabel('كلمة مرور مؤقتة').fill('temp-pass-9')
  await form.getByRole('button', { name: 'إضافة' }).click()
  await expect(userRow(page, 'رامي حسن')).toContainText('بانتظار أول دخول')

  // The last admin cannot lose the role, and nobody locks themselves out.
  await page.getByRole('button', { name: `تعديل ${ACCOUNTS.admin.name}` }).click()
  const self = page.getByRole('form', { name: ACCOUNTS.admin.name })
  await expect(self.getByRole('button', { name: 'قفل الحساب' })).toHaveCount(0)
  await self.getByLabel('الدور').selectOption('clerk')
  await self.getByRole('button', { name: 'حفظ التغييرات' }).click()
  await expect(self.getByRole('alert')).toContainText('آخر مدير نشط')
  await self.getByRole('button', { name: 'إلغاء' }).click()

  await page.getByRole('button', { name: `تعديل ${ACCOUNTS.clerk.name}` }).click()
  await page.getByRole('form', { name: ACCOUNTS.clerk.name }).getByRole('button', { name: 'قفل الحساب' }).click()
  await expect(userRow(page, ACCOUNTS.clerk.name)).toContainText('مقفل')

  await signOut(page)
  await signIn(page, 'clerk')
  await expect(page.getByRole('alert')).toContainText('الحساب مقفل')
  await page.getByRole('textbox', { name: 'اسم المستخدم' }).fill('rami.h')
  await page.getByLabel('كلمة المرور', { exact: true }).fill('temp-pass-9')
  await page.getByRole('button', { name: 'دخول' }).click()
  await expect(page.getByRole('heading', { name: 'اختر كلمة مرور جديدة' })).toBeVisible()
  await page.getByLabel('كلمة المرور الجديدة').fill('rami-own-pass')
  await page.getByLabel('تأكيد كلمة المرور').fill('rami-own-pass')
  await page.getByRole('button', { name: 'حفظ والمتابعة' }).click()
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
})

test('access log: searches, views and copies, with IDs masked and found again by ID', async ({ ready: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await search(page, '401237958')
  await page.getByRole('button', { name: 'نسخ رقم الهوية' }).click()
  await expect(page.locator('.sm-toast--success')).toContainText('تم نسخ رقم الهوية')
  await page.locator('.row-open').first().click()
  await expect(page.locator('.sm-drawer')).toBeVisible()
  await page.keyboard.press('Escape')
  await search(page, 'سجى ناجي ابو طير')

  await openAdmin(page, 'سجل الاطلاع')
  const rows = page.locator('.admin-log tbody tr')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('«سجى ناجي ابو طير» · 11 نتيجة')
  await expect(rows.nth(1)).toContainText('اطلاع')
  await expect(rows.nth(1)).toContainText('سجى ناجي محمد ابو طير')
  await expect(rows.nth(2)).toContainText('نسخ')
  await expect(rows.nth(3)).toContainText('••• ••• 958 · نتيجة واحدة')
  await expect(page.getByText('401237958')).toHaveCount(0)
  for (const r of [1, 2, 3]) await expect(rows.nth(r).locator('td').last()).toHaveText('••• ••• 958')

  await page.getByLabel('رقم هوية').fill('401 237 958')
  await expect(rows).toHaveCount(3)
  await page.getByLabel('نوع العملية').selectOption({ label: 'اطلاع' })
  await expect(rows).toHaveCount(1)

  // Stored masked and hashed: the full ID is nowhere in the log.
  const dump = JSON.stringify(await storedLog(page))
  expect(dump).not.toContain('401237958')
  expect(dump).toContain('958')

  await expect(page.locator('.sm-toast')).toHaveCount(0) // a toast fading out has no fixed contrast to check

  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(r.violations.map(v => `${theme}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
  }
})

test('access log: employee cards, family pages and lists are logged too; a card that cannot be logged closes', async ({ ready: page }) => {
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name: 'الموظفون' }).click()
  await page.locator('.row-open').first().click()
  await expect(page.locator('.sm-drawer')).toBeVisible()
  await search2(page, '401237958')
  await page.locator('.row-open').first().click()
  await page.locator('.sm-drawer').getByRole('button', { name: 'روابط العائلة' }).click()
  await expect(page.locator('.family-card').first()).toBeVisible()
  await expect.poll(async () => (await storedLog(page)).filter(e => e.action === 'view').map(e => e.text)).toEqual([
    expect.stringContaining('· موظف'), expect.stringContaining('سجى ناجي محمد ابو طير'), expect.stringContaining('· العائلة والمنزل'),
  ])

  await search2(page, 'سجى ناجي ابو طير')
  await expect(page.locator('.row-open')).toHaveCount(11)
  await page.route('**/api/view', r => r.fulfill({ status: 429, json: { error: 'too-many', message: 'وصلت الحد' } }))
  await page.locator('.row-open').first().click()
  await expect(page.locator('.sm-toast').filter({ hasText: 'تعذّر فتح البطاقة' })).toContainText('وصلت الحد')
  await expect(page.locator('.sm-drawer')).toHaveCount(0)
})

test('unusual activity: a clerk opening more than 40 records in an hour is locked, and the admin sees why', async ({ asRole }) => {
  test.slow()
  const page = await asRole('clerk')
  await search(page, 'محمد')
  await page.locator('.row-open').first().click()
  const next = page.locator('.sm-drawer').getByRole('button', { name: 'التالي' })
  for (let i = 0; i < 40; i++) await next.click() // the first card and 40 more: 41 records
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('نشاط غير معتاد')

  await signIn(page, 'admin')
  await openAdmin(page, 'سجل الاطلاع')
  await expect(page.getByRole('alert').filter({ hasText: 'نشاط غير معتاد' })).toContainText(`${ACCOUNTS.clerk.name} — اطّلع على 41 سجلًا`)
  await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'المستخدمون' }).click()
  await expect(userRow(page, ACCOUNTS.clerk.name)).toContainText('مقفل · نشاط غير معتاد')
})

test('axe: users and roles pass WCAG 2.2 AA (light and dark)', async ({ ready: page }) => {
  await openAdmin(page, 'المستخدمون')
  await page.getByRole('button', { name: `تعديل ${ACCOUNTS.clerk.name}` }).click()
  for (const tab of ['المستخدمون', 'الأدوار والصلاحيات'] as const) {
    if (tab !== 'المستخدمون') await openAdmin(page, tab)
    for (const theme of ['light', 'dark']) {
      await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map(v => `${tab} ${theme}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
    }
  }
})

test('access log: comes a page at a time, and a new filter starts at the first page', async ({ ready: page }) => {
  const origin = new URL(page.url()).origin
  await Promise.all(Array.from({ length: 60 }, (_, i) => page.request.post('/api/find', { data: { query: `بحث رقم${i}`, smart: true, offset: 0 }, headers: { origin } })))
  await openAdmin(page, 'سجل الاطلاع')
  const rows = page.locator('.admin-log tbody tr')
  await expect(page.getByRole('status').filter({ hasText: 'عملية' })).toContainText('60 عملية اليوم')
  await expect(rows).toHaveCount(50)
  await page.getByRole('button', { name: 'التالي' }).click()
  await expect(rows).toHaveCount(10)
  await page.getByLabel('نوع العملية').selectOption({ label: 'بحث' })
  await expect(rows).toHaveCount(50)
})

test('a screen whose file does not come says so, and the rest of the app goes on', async ({ ready: page }) => {
  await page.route('**/assets/Settings-*.js', r => r.abort())
  const nav = page.getByRole('navigation', { name: 'التنقل الرئيسي' })
  await nav.getByRole('link', { name: 'الإعدادات' }).click()
  await expect(page.getByText('تعذّر فتح الصفحة')).toBeVisible()
  await nav.getByRole('link', { name: 'المواطنون' }).click()
  await expect(page.getByRole('heading', { name: 'سجل المواطنين' })).toBeVisible()
  await page.unroute('**/assets/Settings-*.js')
  await nav.getByRole('link', { name: 'الإعدادات' }).click()
  await page.getByRole('button', { name: 'إعادة التحميل' }).click()
  await nav.getByRole('link', { name: 'الإعدادات' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'الإعدادات' })).toBeVisible()
})
