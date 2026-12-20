// «كشف التكرار» and «مقارنة سجلين» (Phase 2, task 11) on the fictional demo pairs. Desktop only: the admin pages
// are reached from «الإدارة» in the top bar, which the phone layout does not have.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const stat = (page: Page, label: string) => page.locator('.sm-stat', { hasText: label }).locator('.sm-stat__value')

async function openDups(page: Page) {
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name: 'الإدارة' }).click()
  await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'كشف التكرار' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('كشف التكرار')
  await expect(stat(page, 'احتمال عالٍ')).toHaveText('2')
}

test('duplicates: counts and reasons; a decision is saved without IDs and the pair moves to «رُوجعت»', async ({ ready: page }) => {
  await openDups(page)
  await expect(stat(page, 'احتمال متوسط')).toHaveText('2')
  await expect(stat(page, 'رُوجعت')).toHaveText('0')
  const saja = page.locator('tbody tr', { hasText: '407 551 203' })
  await expect(saja).toContainText('الاسم بعد التطبيع + الأم + الميلاد')
  await expect(page.locator('tbody tr', { hasText: '402 667 051' })).toContainText('الرقمان متقاربان · اسم الأم غير مسجّل')

  await saja.getByRole('button', { name: 'مقارنة' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مقارنة سجلين')
  await expect(page.locator('.app-page__head')).toContainText('7 حقول متطابقة · 3 مختلفة')
  await expect(page.locator('tr', { hasText: 'العائلة' })).toContainText('بعد التطبيع')
  await page.getByRole('button', { name: 'ليسا نفس الشخص' }).click()

  // The last pair of the list: back to it, with the counts updated.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('كشف التكرار')
  await expect(stat(page, 'احتمال عالٍ')).toHaveText('1')
  await expect(stat(page, 'رُوجعت')).toHaveText('1')
  const stored = await page.evaluate(() => localStorage.getItem('sjel.dupReviews') ?? '')
  expect(stored).toContain('different')
  expect(stored).not.toMatch(/40\d{7}/)

  await page.getByRole('button', { name: /^رُوجعت/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody tr')).toContainText('ليسا نفس الشخص')
})

test('compare: «تخطّي» opens the next pair; after the last decision the list comes back', async ({ ready: page }) => {
  await openDups(page)
  await page.getByRole('button', { name: /^متوسط/ }).click()
  await page.getByRole('button', { name: 'مقارنة' }).first().click()
  await expect(page.locator('.cmp-table thead')).toContainText('علي حسن محمود نصار')
  await page.getByRole('button', { name: 'تخطّي' }).click()
  await expect(page.locator('.cmp-table thead')).toContainText('عائشه محمود خليل ابوسمره')
  await expect(page.locator('.app-page__head')).toContainText('حقل واحد مختلف')
  await page.getByRole('button', { name: 'تأكيد: نفس الشخص' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('كشف التكرار')
  await expect(stat(page, 'احتمال متوسط')).toHaveText('1')
  await expect(stat(page, 'رُوجعت')).toHaveText('1')
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: duplicates and compare pass WCAG 2.2 AA (${theme})`, async ({ ready: page }) => {
    test.slow()
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const axe = async (label: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map(v => `${label}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
    }
    await openDups(page)
    await expect(page.locator('tbody .sm-name').first()).toBeVisible()
    await axe('duplicates')
    await page.getByRole('button', { name: 'مقارنة' }).first().click()
    await expect(page.locator('.cmp-table')).toBeVisible()
    await axe('compare')
  })
}
