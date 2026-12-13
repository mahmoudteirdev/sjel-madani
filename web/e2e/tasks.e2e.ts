// The five tasks of the step 10 user test plan, run on desktop and phone with the fictional demo index.
import { expect, importDemo, search, test } from './fixtures.ts'

const drawer = (page: import('@playwright/test').Page) => page.locator('.sm-drawer')

test('task 1: a misspelled name is found by smart matching and opens', async ({ ready: page }) => {
  await search(page, 'عايشه ابو سمره')
  await page.getByRole('button', { name: 'عائشة محمود خليل أبو سمرة' }).click()
  await expect(drawer(page).getByRole('heading', { level: 2 })).toHaveText('عائشة محمود خليل أبو سمرة')
})

test('task 2: search by ID and copy it without spaces', async ({ ready: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await search(page, '401237958')
  await expect(page.getByRole('button', { name: 'نسخ رقم الهوية' })).toHaveCount(1)
  await page.getByRole('button', { name: 'نسخ رقم الهوية' }).click()
  await expect(page.locator('.sm-toast--success')).toContainText('تم نسخ رقم الهوية')
  await expect(page.locator('.sm-toast--success')).toContainText('401 237 958')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('401237958')
  await expect(drawer(page)).toHaveCount(0) // copying does not open the person
})

test('task 3: see that a person is an employee and where they work', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  const person = page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' })
  await expect(person.locator('xpath=ancestor::*[self::tr or self::li][1]')).toContainText('موظف')
  await person.click()
  await expect(drawer(page)).toContainText('مسجّل في قائمة الموظفين')
  await expect(drawer(page)).toContainText(/\b\d{5}\b/) // employee number (digits only, as in the real list)
})

test('task 4: a typo offers «هل تقصد» and the suggestion finds results', async ({ ready: page }) => {
  await search(page, 'سجى نادي ابو طير')
  await page.getByRole('button', { name: /هل تقصد/ }).click()
  await expect(page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })).not.toHaveValue('سجى نادي ابو طير')
  await expect(page.getByRole('button', { name: 'نسخ رقم الهوية' }).first()).toBeVisible()
})

test('task 5: update the index, then page through the household', async ({ ready: page }) => {
  await importDemo(page) // second import = update while an index is open
  await search(page, '401237958')
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).click()
  const tab = drawer(page).getByRole('tab', { name: /سكان المنزل/ })
  await tab.click()
  await expect(tab).toHaveText(/33/)
  await expect(drawer(page).locator('.sm-li')).toHaveCount(20)
  await drawer(page).getByRole('button', { name: 'الصفحة التالية من سكان المنزل' }).click()
  await expect(drawer(page).locator('.sm-li')).toHaveCount(13)
})

test('search validation: empty query and a too-short ID explain the problem', async ({ ready: page }) => {
  const input = page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })
  await input.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('اكتب الاسم (جزء واحد على الأقل) أو رقم الهوية.')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await search(page, '1234')
  await expect(page.getByRole('alert')).toHaveText('رقم الهوية يتكون من 9 أرقام.')
})

test('an index older than 30 days says so on results and offers an update', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByRole('status').filter({ hasText: 'الفهرس قديم' })).toHaveCount(0)
  await page.clock.setFixedTime(Date.now() + 31 * 86_400_000)
  await search(page, 'محمد')
  const bar = page.getByRole('status').filter({ hasText: 'الفهرس قديم' })
  await expect(bar).toContainText(/آخر تحديث \d{4}-\d{2}-\d{2}/)
  await bar.getByRole('button', { name: 'تحديث' }).click()
  await expect(page.getByRole('button', { name: 'تحديث الفهرس' })).toBeVisible()
})
