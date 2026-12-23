// Phase 2, task 10: bulk ID search on the fictional demo index (desktop and phone).
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, search, test } from './fixtures.ts'

// Fictional demo IDs: 3 that exist, one too short, one repeat, one unknown, one with a letter.
const LIST = '401237958\n426671148\n٤٥٩٣٣٢٥٨٤\n4012379\n401237958\n999000111\n40123795a'

async function openBulk(page: Page) {
  await search(page, 'سجى ناجي ابو طير')
  await page.getByRole('button', { name: 'بحث جماعي بقائمة هويات' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'البحث الجماعي' })).toBeAttached()
}
const area = (page: Page) => page.getByRole('textbox', { name: 'أرقام الهوية، رقم في كل سطر' })
const stat = (page: Page, label: string) => page.locator('.sm-stat').filter({ hasText: label }).locator('.sm-stat__value')

test('check a pasted list, match it, filter, and correct a line', async ({ ready: page }) => {
  await openBulk(page)
  await area(page).fill(LIST)
  const checkPanel = page.getByRole('complementary', { name: 'فحص القائمة' })
  await expect(checkPanel).toContainText('سطر 4: 4012379 فيه 7 أرقام فقط (أول خطأ من 2)')
  await page.getByRole('button', { name: 'مطابقة 4 أرقام فريدة' }).click()

  await expect(stat(page, 'مطابق')).toHaveText('3')
  await expect(stat(page, 'غير موجود')).toHaveText('1')
  await expect(stat(page, 'صيغة خاطئة')).toHaveText('2')
  await expect(stat(page, 'مكرر')).toHaveText('1')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(7)
  await expect(rows.nth(0)).toContainText('سجى ناجي محمد ابو طير')
  await expect(rows.nth(4)).toContainText('مكرر مع السطر 1')

  await page.getByRole('button', { name: /يحتاج مراجعة/ }).click()
  await expect(rows).toHaveCount(4)

  await page.getByRole('button', { name: 'تصحيح السطر 6' }).click()
  await expect(area(page)).toBeFocused()
  expect(await area(page).evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd))).toBe('999000111')
  // The list is never put in the URL or the history state.
  expect(page.url()).not.toContain('401237958')
  expect(JSON.stringify(await page.evaluate(() => history.state))).not.toMatch(/\d{9}/)
})

test('a CSV file: only its ID column is read', async ({ ready: page }) => {
  await openBulk(page)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'رفع ملف Excel أو CSV' }).click()
  await (await chooser).setFiles({
    name: 'كشف.csv', mimeType: 'text/csv',
    buffer: Buffer.from('الاسم,رقم الهوية,المبلغ\nسجى,401237958,100\nعائشة,426671148,50\n', 'utf8'),
  })
  await expect(area(page)).toHaveValue('401237958\n426671148')
  await expect(page.getByText('من الملف: كشف.csv')).toBeVisible()
  await page.getByRole('button', { name: 'مطابقة رقمين' }).click()
  await expect(stat(page, 'مطابق')).toHaveText('2')
  await expect(page.locator('.results-head')).toContainText('كشف.csv')
})

test('more than 5,000 IDs cannot be matched at once', async ({ ready: page, context }) => {
  await openBulk(page)
  // Pasted through the clipboard, as a user would: Playwright's fill() types it in and is far slower.
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(s => navigator.clipboard.writeText(s), Array.from({ length: 5001 }, (_, i) => String(400000000 + i)).join('\n'))
  await area(page).focus()
  await page.keyboard.press('ControlOrMeta+V')
  await expect(page.getByRole('alert')).toContainText('الحد 5,000 في المرة')
  await expect(page.getByRole('button', { name: /^مطابقة/ })).toBeDisabled()
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: bulk search passes WCAG 2.2 AA (${theme})`, async ({ ready: page }) => {
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const axe = async (label: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map(v => `${label}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
    }
    await openBulk(page)
    await area(page).fill(LIST)
    // The button fades from disabled to enabled: half-way colors are not what anyone reads.
    await page.getByRole('button', { name: /^مطابقة/ }).evaluate(b => Promise.all(b.getAnimations().map(x => x.finished)))
    await axe('bulk input')
    await page.getByRole('button', { name: /^مطابقة/ }).click()
    await expect(stat(page, 'مطابق')).toHaveText('3')
    await axe('bulk results')
  })
}
