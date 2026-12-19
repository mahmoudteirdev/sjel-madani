// Comparing two people picked in the search results (Phase 2, task 11), on desktop and phone.
import AxeBuilder from '@axe-core/playwright'
import { expect, search, test } from './fixtures.ts'

test('pick two results, compare them, and come back; picking never opens the card', async ({ ready: page }) => {
  await search(page, 'سجى ناجي محمد')
  const pick = (name: string) => page.getByRole('checkbox', { name: `تحديد ${name} للمقارنة` })
  await pick('سجى ناجي محمد ابو طير').check()
  await expect(page.getByRole('region', { name: 'المقارنة' })).toContainText('حدّد شخصًا آخر للمقارنة')
  await expect(page.getByRole('button', { name: 'مقارنة' })).toBeDisabled()
  await pick('سجى ناجي محمد ابوطير').check()
  await expect(page.locator('.sm-drawer')).toHaveCount(0)
  await expect(pick('سجى ناجي محمد أبو طير')).toBeDisabled() // two at most

  await page.getByRole('button', { name: 'مقارنة' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مقارنة سجلين')
  await expect(page.locator('.app-page__head')).toContainText('7 حقول متطابقة · 3 مختلفة')
  await expect(page.getByRole('link', { name: 'نتائج البحث' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'تأكيد: نفس الشخص' })).toHaveCount(0) // reviews belong to «كشف التكرار»
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(r.violations.map(v => `${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])

  await page.getByRole('link', { name: 'نتائج البحث' }).click()
  await expect(pick('سجى ناجي محمد ابو طير')).toBeVisible()
})
