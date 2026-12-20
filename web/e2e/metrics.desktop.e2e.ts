// «مؤشرات النجاح» (Phase 2, task 12): the device-local search log and the indicators drawn from it. Desktop only:
// the admin pages are reached from «الإدارة» in the top bar.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, search, test } from './fixtures.ts'

const stat = (page: Page, head: string) => page.locator('.sm-stat', { hasText: head })

async function openMetrics(page: Page) {
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name: 'الإدارة' }).click()
  await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'مؤشرات النجاح' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مؤشرات النجاح')
}

test('metrics: searches are logged without their text, summed up, and cleared', async ({ ready: page }) => {
  await openMetrics(page)
  await expect(page.getByText('لا عمليات بحث بعد')).toBeVisible()
  await expect(stat(page, 'معدل إتمام البحث')).toContainText('لا بيانات بعد')

  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name: 'المواطنون' }).click()
  await search(page, 'سجى ناجي ابو طير')
  await page.locator('.row-open').first().click()
  await expect(page.locator('.sm-drawer')).toBeVisible()
  await page.keyboard.press('Escape')
  await search(page, 'زززز')
  await expect(page.getByText('لا توجد نتائج لـ «زززز»')).toBeVisible()
  await page.goBack() // going back to the first search does not log it again

  const log = await page.evaluate(() => localStorage.getItem('sjel.metrics') ?? '')
  expect(JSON.parse(log)).toHaveLength(2)
  expect(log).not.toMatch(/[\u0600-\u06FF]|40\d{7}/) // no Arabic text and no ID

  await openMetrics(page)
  await expect(stat(page, 'معدل إتمام البحث')).toContainText('100.0%')
  await expect(stat(page, 'معدل إتمام البحث')).toContainText('ضمن الهدف')
  await expect(stat(page, 'البحث بلا نتائج')).toContainText('50.0%')
  await expect(stat(page, 'البحث بلا نتائج')).toContainText('دون الهدف')
  await expect(page.locator('tr', { hasText: 'لا سجل بالاسم' })).toContainText('100%')
  await expect(page.locator('.mx-col').last()).toHaveAttribute('title', /: 2 عملية بحث$/)

  await page.getByRole('button', { name: 'مسح سجل المؤشرات' }).click()
  await expect(page.getByText('لا عمليات بحث بعد')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('sjel.metrics'))).toBeNull()
})

test('axe: metrics pass WCAG 2.2 AA (light and dark)', async ({ ready: page }) => {
  test.slow()
  await search(page, 'سجى ناجي ابو طير')
  await search(page, 'زززز')
  await expect(page.getByText('لا توجد نتائج لـ «زززز»')).toBeVisible()
  await openMetrics(page)
  await expect(page.locator('.mx-chart')).toBeVisible()
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(r.violations.map(v => `${theme}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
  }
})
