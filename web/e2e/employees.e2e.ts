// Phase 2, task 3: the employees directory, on the fictional demo index (143 employees, 30 unlinked).
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const drawer = (page: Page) => page.getByRole('complementary', { name: 'بطاقة الموظف' })

/** Searches employees from the home screen's «نطاق البحث» buttons. */
async function searchEmployees(page: Page, query: string) {
  await page.getByRole('group', { name: 'نطاق البحث' }).getByRole('button', { name: /الموظفون/ }).click()
  const input = page.getByRole('textbox', { name: 'بحث بالاسم أو الرقم الوظيفي أو رقم الهوية' })
  await input.fill(query)
  await input.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'دليل الموظفين' })).toBeVisible()
}

test('find an employee by number, check the link, and move between the employee and the citizen', async ({ ready: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await searchEmployees(page, 'E-١٢٠٩٤') // prefix and Arabic digits are accepted
  await expect(page.locator('.sm-toolbar__count')).toContainText(/موظف واحد ·/)
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).click()
  await expect(drawer(page)).toContainText('مرتبط')
  await expect(drawer(page)).toContainText('الاسم الأول مطابق')

  await drawer(page).getByRole('button', { name: 'نسخ الرقم الوظيفي' }).last().click()
  await expect(page.getByRole('status').filter({ hasText: 'تم نسخ الرقم الوظيفي' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('12094')

  await drawer(page).getByRole('button', { name: 'فتح السجل المدني' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'سجل المواطنين' })).toBeAttached()
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).click()
  await page.getByRole('button', { name: 'ملف الموظف' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'دليل الموظفين' })).toBeAttached()
  await expect(page.locator('.sm-toolbar__count')).toContainText(/موظف واحد ·/)

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'سجل المواطنين' })).toBeAttached()
})

test('the «غير مرتبط» filter lists only unlinked employees, each with its reason', async ({ ready: page }) => {
  await searchEmployees(page, '')
  await expect(page.locator('.sm-toolbar__count')).toContainText(/143 موظفًا ·/)
  const chip = page.getByRole('button', { name: /غير مرتبط/ })
  await expect(chip).toContainText('30')
  await chip.click()
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.sm-toolbar__count')).toContainText(/30 موظفًا ·/)
  const rows = page.locator('tbody tr, .results-card')
  await expect(rows).toHaveCount(30)
  for (const row of await rows.all()) await expect(row).toContainText('غير مرتبط')

  await rows.first().locator('.row-open').click()
  await expect(drawer(page).locator('.sm-household')).toContainText(/غير مطابق:/)
  await page.keyboard.press('Escape')
  await expect(drawer(page)).toHaveCount(0)
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: employees screen and card pass WCAG 2.2 AA (${theme})`, async ({ ready: page }) => {
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    await searchEmployees(page, '')
    await expect(page.locator('.sm-toolbar__count')).toContainText(/143 موظفًا ·/)
    const axe = async (label: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map(v => `${label}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
    }
    await axe('employees')
    await page.getByRole('button', { name: /غير مرتبط/ }).click()
    await page.locator('tbody tr, .results-card').first().locator('.row-open').click()
    await expect(drawer(page).locator('.sm-skel')).toHaveCount(0)
    await axe('employee card')
  })
}
