// The device's settings (Phase 2, task 4): the admin only, on the desktop.
import type { Page } from '@playwright/test'
import { expect, importDemo, search, seedAccounts, signIn, signOut, test } from './fixtures.ts'

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name })
const DAY = 86_400_000

test('the idle lock follows the admin\'s choice, for every user', async ({ page }) => {
  await page.clock.install()
  await seedAccounts(page, 'admin')
  await importDemo(page)
  await nav(page, 'الإعدادات').click()
  await page.getByRole('group', { name: 'قفل الجلسة بعد الخمول' }).getByRole('button', { name: 'دقيقتين' }).click()
  await signOut(page)
  await expect(page.getByText('تُقفل الجلسة بعد دقيقتين من الخمول')).toBeVisible()
  await signIn(page, 'clerk')
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
  await page.clock.runFor(100_000)
  await expect(page.getByRole('heading', { name: 'الجلسة مقفلة' })).toHaveCount(0)
  await page.clock.runFor(30_000)
  await expect(page.getByRole('heading', { name: 'الجلسة مقفلة' })).toBeVisible()
  await expect(page.getByText(/قُفلت بعد دقيقتين/)).toBeVisible()
})

test('an old index is announced after the chosen days; a bad number is not saved', async ({ page }) => {
  await page.clock.install({ time: Date.now() + 10 * DAY })
  await seedAccounts(page, 'admin')
  await importDemo(page)
  const banner = page.getByText(/الفهرس قديم/)
  await search(page, '401237958')
  await expect(page.locator('.row-open')).toHaveCount(1)
  await expect(banner).toHaveCount(0)
  await nav(page, 'الإعدادات').click()
  const days = page.getByRole('textbox', { name: 'عدد الأيام قبل التنبيه' })
  await days.fill('5')
  await days.fill('0')
  await expect(page.getByRole('alert')).toContainText('من 1 إلى 365')
  await nav(page, 'المواطنون').click()
  await expect(banner).toBeVisible()
})

test('exports start unmasked when the admin says so, and the device name is on the printed card', async ({ ready: page }) => {
  await nav(page, 'الإعدادات').click()
  await page.getByRole('switch', { name: 'إخفاء جزء من الهوية في الملفات المصدّرة' }).click()
  await page.getByRole('textbox', { name: 'اسم الجهاز' }).fill('حاسوب الشباك 2')
  await nav(page, 'المواطنون').click()
  await search(page, '401237958')
  await page.getByRole('main').getByRole('button', { name: 'تصدير' }).click()
  await expect(page.getByRole('dialog').getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('dialog').getByRole('button', { name: 'إلغاء' }).click()

  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = '1' } })
  await page.locator('.row-open').click()
  await page.locator('.sm-drawer').getByRole('button', { name: 'طباعة' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', '1')
  await expect(page.locator('.print-foot')).toContainText('(mahmoud.a) · حاسوب الشباك 2')
})

test('larger text and privacy mode never reach the paper', async ({ ready: page }) => {
  await nav(page, 'الإعدادات').click()
  await page.getByRole('group', { name: 'حجم الخط' }).getByRole('button', { name: 'أكبر' }).click()
  await page.getByRole('switch', { name: 'وضع الخصوصية' }).click()
  await nav(page, 'المواطنون').click()
  await search(page, '401237958')
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = '1' } })
  await page.locator('.row-open').click()
  await page.locator('.sm-drawer').getByRole('button', { name: 'طباعة' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', '1')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print-id')).toContainText('401 237 958')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).zoom)).toBe('1')
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length).toBe(1)
})

test('the index check, and the palette switches privacy mode', async ({ ready: page }) => {
  await nav(page, 'الإعدادات').click()
  await expect(page.getByText('مواطن ·')).toContainText('2,049')
  await page.getByRole('button', { name: 'فحص الآن' }).click()
  await expect(page.getByText('سليم ·')).toBeVisible()
  await page.reload()
  await nav(page, 'الإعدادات').click()
  await expect(page.getByText('سليم ·')).toBeVisible()

  await page.keyboard.press('Control+k')
  await page.getByRole('option', { name: 'تشغيل وضع الخصوصية' }).click()
  await expect(page.getByRole('switch', { name: 'وضع الخصوصية' })).toHaveAttribute('aria-checked', 'true')
})

test('duplicates and compare hide IDs in privacy mode; clerks get no «موظف» in the palette', async ({ ready: page }) => {
  await nav(page, 'الإعدادات').click()
  await page.getByRole('switch', { name: 'وضع الخصوصية' }).click()
  await nav(page, 'الإدارة').click()
  await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'كشف التكرار' }).click()
  const compare = page.getByRole('button', { name: 'مقارنة' }).first()
  await expect(compare).toBeVisible()
  const ids = () => page.evaluate(() => document.body.innerText.match(/(?<!\d)\d{3} ?\d{3} ?\d{3}(?!\d)/g) ?? [])
  expect(await ids()).toEqual([])
  await compare.click()
  await expect(page.getByRole('heading', { name: 'مقارنة سجلين' })).toBeVisible()
  await expect(page.locator('.cmp-table')).toBeVisible()
  expect(await ids()).toEqual([])

  const badge = page.getByRole('dialog', { name: 'بحث سريع' }).getByText('موظف', { exact: true })
  const find = async () => {
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'بحث سريع' }).fill('401237958')
    await expect(page.getByRole('option', { name: /سجى ناجي محمد ابو طير/ }).first()).toBeVisible()
  }
  await find()
  await expect(badge).toHaveCount(1)
  await page.keyboard.press('Escape')
  await signOut(page)
  await signIn(page, 'clerk')
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
  await find()
  await expect(badge).toHaveCount(0)
})

test('the largest text fits narrower screens, with the card beside the table', async ({ ready: page }) => {
  await nav(page, 'الإعدادات').click()
  await page.getByRole('group', { name: 'حجم الخط' }).getByRole('button', { name: 'أكبر' }).click()
  for (const width of [1366, 1093, 1024, 800, 660]) {
    await page.setViewportSize({ width, height: 768 })
    for (const screen of ['الرئيسية', 'الموظفون', 'التصدير', 'الإدارة', 'الإعدادات', 'المواطنون']) {
      await nav(page, screen).click()
      if (screen === 'المواطنون') {
        await search(page, 'سجى ناجي ابو طير')
        await page.locator('.row-open').first().click()
        await expect(page.locator('.sm-drawer')).toBeVisible()
      }
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${screen} at ${width}`).toBeLessThanOrEqual(0)
    }
    if (width >= 1024) {
      const [table, card] = [(await page.locator('.results-split__main').boundingBox())!, (await page.locator('.sm-drawer').boundingBox())!]
      expect.soft(Math.abs(table.y - card.y), `the card is beside the table at ${width}`).toBeLessThan(20)
    }
    await page.keyboard.press('Escape')
  }
})

test('table density applies to every data table', async ({ ready: page }) => {
  const height = async () => (await page.locator('tbody tr').first().boundingBox())!.height
  const heights = async () => {
    await nav(page, 'المواطنون').click()
    await search(page, 'سجى ناجي ابو طير')
    await expect(page.locator('.row-open')).toHaveCount(11)
    const citizens = await height()
    await nav(page, 'الموظفون').click()
    await expect(page.locator('.row-open')).toHaveCount(50)
    return [citizens, await height()]
  }
  const compact = await heights()
  await nav(page, 'الإعدادات').click()
  await page.getByRole('group', { name: 'كثافة الجداول' }).getByRole('button', { name: 'مريح' }).click()
  const comfortable = await heights()
  expect(comfortable[0]).toBeGreaterThan(compact[0])
  expect(comfortable[1]).toBeGreaterThan(compact[1])
})

test('a change in one tab reaches the other, and neither undoes it', async ({ ready: page, context }) => {
  await nav(page, 'الإعدادات').click()
  const other = await context.newPage()
  await seedAccounts(other, 'admin')
  await other.goto('/')
  await nav(other, 'الإعدادات').click()
  const privacy = (p: Page) => p.getByRole('switch', { name: 'وضع الخصوصية' })
  await privacy(other).click()
  await expect(privacy(page)).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('group', { name: 'حجم الخط' }).getByRole('button', { name: 'كبير' }).click()
  await expect(other.locator('html')).toHaveAttribute('data-font', 'large')
  await other.reload()
  await nav(other, 'الإعدادات').click()
  await expect(privacy(other)).toHaveAttribute('aria-checked', 'true')
})
