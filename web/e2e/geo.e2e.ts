// «المستكشف الجغرافي» (Phase 2, task 12) on the fictional demo index, on desktop and phone.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, search, test } from './fixtures.ts'

const row = (page: Page, table: string, name: string) =>
  page.locator('table', { has: page.locator('caption', { hasText: table }) }).locator('tr', { has: page.getByRole('rowheader', { name, exact: true }) })

async function openGeo(page: Page) {
  await search(page, 'سجى')
  await page.getByRole('button', { name: 'المستكشف الجغرافي' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المستكشف الجغرافي')
}

test('geo: governorate, area and hood counts, then a name search inside the hood that stays on', async ({ ready: page }) => {
  await openGeo(page)
  await expect(row(page, 'حسب المحافظة', 'خان يونس')).toContainText('517')
  await expect(row(page, 'حسب المحافظة', 'غير مسجّلة')).toContainText('35')

  await page.getByRole('button', { name: 'مناطق خان يونس' }).click()
  await expect(page.getByRole('heading', { name: 'مناطق خان يونس' })).toBeVisible()
  await expect(row(page, 'حسب المنطقة', 'بني سهيلا')).toContainText('160')
  await page.getByRole('button', { name: 'بني سهيلا', exact: true }).click()
  const aside = page.locator('aside')
  await expect(aside.getByRole('heading', { name: 'بني سهيلا' })).toBeVisible()
  await expect(aside.locator('b.num').first()).toHaveText('160')
  await aside.getByRole('button', { name: /^حي 4/ }).click()
  await expect(aside.getByRole('button', { name: /^حي 4/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('navigation', { name: 'المستوى' })).toContainText('كل المحافظات')

  await aside.getByRole('button', { name: 'البحث في بني سهيلا · حي 4' }).click()
  const chip = page.locator('.sm-chip--filter')
  await expect(chip).toContainText('خان يونس · بني سهيلا · حي 4')
  await expect(page.getByText('البحث في خان يونس · بني سهيلا · حي 4')).toBeVisible()
  await search(page, 'محمد')
  await expect(page.locator('.sm-toolbar__count')).toContainText('12 نتيجة')
  await search(page, 'سجى')
  await expect(chip).toContainText('بني سهيلا · حي 4') // a new search keeps the area
  await expect(page.locator('.sm-table tbody tr, .results-cards > li').filter({ hasNotText: 'بني سهيلا' })).toHaveCount(0)

  await chip.getByRole('button', { name: 'إزالة فلتر المنطقة' }).click()
  await expect(chip).toHaveCount(0)

  // Back through the three searches returns to the explorer with the same selection.
  for (let i = 0; i < 3; i++) await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المستكشف الجغرافي')
  await expect(aside.getByRole('button', { name: /^حي 4/ })).toHaveAttribute('aria-pressed', 'true')
})

test('axe: the geo explorer passes WCAG 2.2 AA (light and dark)', async ({ ready: page }) => {
  test.slow()
  await openGeo(page)
  await page.getByRole('button', { name: 'مناطق غزة' }).click()
  await page.getByRole('button', { name: 'الشجاعية', exact: true }).click()
  await expect(page.locator('aside')).toContainText('الأحياء')
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(r.violations.map(v => `${theme}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
  }
})
