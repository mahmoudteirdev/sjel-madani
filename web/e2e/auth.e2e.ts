// Accounts on this device (Phase 2, tasks 1, 2 and 5): the first run, sign-in, the idle lock and the roles.
// Fictional accounts only (fixtures.ts).
import AxeBuilder from '@axe-core/playwright'
import { ACCOUNTS, DEMO_INDEX, expect, importDemo, search, seedAccounts, signIn, signOut, test } from './fixtures.ts'

const axe = async (page: import('@playwright/test').Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze())
    .violations.map(v => `${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)

test('first run: import the index, then create the admin, who is signed in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'استيراد الفهرس' })).toBeVisible()
  const next = page.getByRole('button', { name: 'التالي: حساب المدير' })
  await expect(next).toBeDisabled()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'استيراد الفهرس' }).click()
  await (await chooser).setFiles(DEMO_INDEX)
  await expect(page.getByRole('status').filter({ hasText: 'اكتمل تحديث الفهرس' })).toBeVisible({ timeout: 30_000 })
  await next.click()

  await expect(page.getByRole('note')).toContainText('غير مشفّر')
  await page.getByRole('textbox', { name: 'الاسم الكامل' }).fill('محمود أبو طير')
  await page.getByRole('textbox', { name: 'اسم المستخدم' }).fill('mahmoud.a')
  await page.getByLabel('كلمة المرور', { exact: true }).fill('admin-pass-1')
  await page.getByLabel('تأكيد كلمة المرور').fill('admin-pass-2')
  await page.getByRole('button', { name: 'إنشاء الحساب والبدء' }).click()
  await expect(page.getByRole('alert')).toHaveText('كلمتا المرور غير متطابقتين.')
  await page.getByLabel('تأكيد كلمة المرور').fill('admin-pass-1')
  await page.getByRole('button', { name: 'إنشاء الحساب والبدء' }).click()

  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'الحساب: محمود أبو طير' }).filter({ visible: true })).toBeVisible()
  const stored = await page.evaluate(() => localStorage.getItem('sjel.users') ?? '')
  expect(stored).not.toContain('admin-pass-1') // only a salted hash
})

test('sign-in: wrong passwords count down, the fifth locks for 15 minutes; others still sign in', async ({ page }) => {
  await seedAccounts(page, null)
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
  test.slow()
  await page.clock.install()
  await seedAccounts(page, 'admin')
  await importDemo(page)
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
  await expect(page.getByRole('button', { name: 'تحديث الفهرس' })).toHaveCount(0)
  await expect(page.getByText('يستورد مدير النظام الفهرس ويحدّثه.')).toBeVisible()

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
