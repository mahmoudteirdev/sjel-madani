// Household page and family links (Phase 2, task 8), on the fictional demo family of «سجى ناجي محمد ابو طير».
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, search, test } from './fixtures.ts'

const drawer = (page: Page) => page.locator('.sm-drawer')
const SAJA = 'سجى ناجي محمد ابو طير'

/** Opens a person's card from a search for their ID, then one of the two pages from the household tab. */
async function openPage(page: Page, id: string, name: string, button: 'صفحة سكان المنزل' | 'روابط العائلة') {
  await search(page, id)
  await page.getByRole('button', { name }).click()
  await drawer(page).getByRole('tab', { name: /سكان المنزل/ }).click()
  await drawer(page).getByRole('button', { name: button }).first().click()
  await expect(page.locator('main nav[aria-label="مسار التنقل"] [aria-current=page]')).toHaveText(button === 'روابط العائلة' ? 'روابط العائلة' : 'سكان المنزل')
}

test('household page: everyone in the house, the person and their relatives first', async ({ ready: page }) => {
  await openPage(page, '401237958', SAJA, 'صفحة سكان المنزل')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('سكان المنزل 112')
  await expect(page.locator('.sm-toolbar__count')).toHaveText('36 مسجّلًا في هذا المنزل')
  // Phones show cards, desktops a table: both list the relation badges in the same order.
  const first = page.locator('.sm-table tbody tr, .results-cards > li')
  await expect(first.nth(0)).toContainText('الشخص المحدد')
  await expect(first.nth(0)).toContainText(SAJA)
  for (const [i, rel] of ['الأب', 'الأم', 'أخ', 'أخت'].entries()) await expect(first.nth(i + 1)).toContainText(rel)
  await expect(page.getByText(/«الصلة» يستنتجها التطبيق/)).toBeVisible()
})

test('family links: sure in the house, possible elsewhere; a card opens that person; back and the breadcrumb return', async ({ ready: page }) => {
  await openPage(page, '401237958', SAJA, 'روابط العائلة')
  const card = (name: string) => page.locator('.family-card', { hasText: name })
  await expect(card('ناجي محمد يوسف ابو طير')).toContainText('الأب')
  await expect(card('ناجي محمد يوسف ابو طير')).toContainText('مؤكد')
  await expect(card('آمنة حسن علي ابو طير')).toContainText('مؤكد')
  await expect(card('محمد يوسف علي ابو طير')).toContainText('الجد لأب · منزل آخر')
  await expect(card('محمد يوسف علي ابو طير')).toContainText('محتمل')
  await expect(card('هدى ناجي محمد ابو طير')).toContainText('أخت · منزل آخر')
  await expect(card('هدى ناجي محمد ابو طير')).toContainText('محتمل')
  await expect(card('يوسف ناجي محمد ابو طير')).toContainText('مؤكد')

  await card('ناجي محمد يوسف ابو طير').click()
  await expect(drawer(page).getByRole('heading', { level: 2 })).toHaveText('ناجي محمد يوسف ابو طير')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('روابط العائلة')

  await page.getByRole('link', { name: 'نتائج البحث' }).click()
  await expect(drawer(page).getByRole('heading', { level: 2 })).toHaveText(SAJA)
  // The pages keep IDs out of the address bar.
  expect(page.url()).not.toContain('401237958')
})

test('no house number: the household page says so, family links still work', async ({ ready: page }) => {
  await openPage(page, '494713126', 'إبراهيم أحمد علي أبو عبد الله', 'روابط العائلة')
  await expect(page.getByText('لم يُعثر على الوالدين بالأسماء.')).toBeVisible()
  await page.getByRole('button', { name: 'سكان المنزل' }).click()
  await expect(page.locator('.sm-empty__title')).toHaveText('رقم المنزل غير مسجّل')
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: household and family pages pass WCAG 2.2 AA (${theme})`, async ({ ready: page }) => {
    test.slow()
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const axe = async (label: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map(v => `${label}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
    }
    await openPage(page, '401237958', SAJA, 'صفحة سكان المنزل')
    await expect(page.locator('.sm-toolbar__count')).toContainText('36')
    await axe('household')
    await page.getByRole('button', { name: 'عرض روابط العائلة' }).click()
    await expect(page.locator('.family-card').first()).toBeVisible()
    await axe('family')
  })
}
