// «الإعدادات» (Phase 2, task 4) on desktop and phone: every setting is proven by what it changes elsewhere.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, importDemo, search, seedAccounts, signIn, signOut, test } from './fixtures.ts'

const SAJA = 'سجى ناجي محمد ابو طير'
const openSettings = async (page: Page) => {
  await page.getByRole('link', { name: /^(الإعدادات|المزيد)$/ }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'الإعدادات' })).toBeVisible()
}
const choose = (page: Page, group: string, option: string) => page.getByRole('group', { name: group }).getByRole('button', { name: option, exact: true }).click()
const people = (page: Page) => page.locator('.results-split__main .row-open')
const axe = async (page: Page, label: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(r.violations.map(v => `${label}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
}

/** Every full ID on the page: in the text, the fields and the labels that screen readers and tooltips use. */
const fullIds = (page: Page) => page.evaluate(() => {
  const all = [document.body.innerText, ...Array.from(document.querySelectorAll('input, textarea'), e => (e as HTMLInputElement).value),
    ...Array.from(document.querySelectorAll('[aria-label], [title]'), e => `${e.getAttribute('aria-label')} ${e.getAttribute('title')}`)]
  return all.flatMap(t => t.match(/(?<!\d)\d{3}[ \u00a0]?\d{3}[ \u00a0]?\d{3}(?!\d)/g) ?? [])
})

test('search settings: rows per page, the badge, «هل تقصد» and the starting mode', async ({ ready: page }) => {
  await search(page, 'محمد')
  await expect(people(page)).toHaveCount(50)
  await page.getByRole('button', { name: 'التالي' }).click()
  await page.getByRole('button', { name: 'التالي' }).click()
  await expect(page.locator('.sm-pager')).toContainText('101–150')
  await search(page, '401237958')
  await expect(page.getByText('موظف', { exact: true })).toBeVisible()

  await openSettings(page)
  await choose(page, 'عدد النتائج في الصفحة', '100')
  await page.getByRole('switch', { name: 'إظهار شارة «موظف» في نتائج المواطنين' }).click()
  await page.getByRole('switch', { name: 'اقتراح «هل تقصد» عند عدم وجود نتائج' }).click()
  await search2(page, '401237958')
  await expect(people(page)).toHaveCount(1)
  await expect(page.getByText('موظف', { exact: true })).toHaveCount(0)
  await search(page, 'محمد')
  await expect(people(page)).toHaveCount(100)
  await search(page, 'سجا ناجي')
  await expect(page.getByText('لا توجد نتائج')).toBeVisible()
  await expect(page.getByRole('button', { name: /هل تقصد/ })).toHaveCount(0)

  await openSettings(page)
  await page.getByRole('switch', { name: 'اقتراح «هل تقصد» عند عدم وجود نتائج' }).click()
  await choose(page, 'المطابقة الافتراضية', 'حرفية')
  await search2(page, 'سجا ناجي', false)
  await expect(page.getByRole('button', { name: 'مطابقة حرفية' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'مطابقة حرفية' })).toBeVisible()
})

/** From the settings page: to the citizens screen, then a search. */
async function search2(page: Page, q: string, run = true) {
  await page.getByRole('link', { name: 'المواطنون' }).filter({ visible: true }).click()
  if (run) await search(page, q)
}

test('a page past the end, after more rows per page, goes back to the first', async ({ ready: page }) => {
  await search(page, 'محمد') // 329 people: 7 pages of 50, 4 of 100
  await page.getByRole('button', { name: '5', exact: true }).click()
  await page.getByRole('button', { name: '7', exact: true }).click()
  await expect(page.locator('.sm-pager')).toContainText('301–329')
  await openSettings(page)
  await choose(page, 'عدد النتائج في الصفحة', '100')
  await page.goBack()
  await expect(page.locator('.sm-pager')).toContainText('1–100')
  await expect(people(page)).toHaveCount(100)
  await page.goBack() // the correction left no extra step behind
  await expect(page.getByRole('heading', { name: 'ابحث في السجل المدني' })).toBeVisible()
})

test('appearance: theme, text size without sideways scrolling, and each user has their own', async ({ ready: page }) => {
  test.slow()
  const root = page.locator('html')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root).toHaveAttribute('data-theme', 'dark') // «حسب النظام» by default
  await openSettings(page)
  await axe(page, 'dark')
  await choose(page, 'المظهر', 'فاتح')
  await expect(root).toHaveAttribute('data-theme', 'light')
  await axe(page, 'light')

  const before = (await page.getByRole('heading', { level: 1 }).boundingBox())!.height
  await choose(page, 'حجم الخط', 'أكبر')
  expect((await page.getByRole('heading', { level: 1 }).boundingBox())!.height).toBeGreaterThan(before * 1.2)
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  expect(await sideways()).toBe(false)
  await axe(page, 'larger text')
  await search2(page, 'سجى ناجي ابو طير')
  await expect(people(page)).toHaveCount(11)
  expect(await sideways()).toBe(false)
  await page.getByRole('button', { name: SAJA }).click()
  await expect(page.locator('.sm-drawer')).toBeVisible()
  expect(await sideways()).toBe(false)
  // The whole card fits on the screen, its buttons too: heights follow the zoom.
  expect((await page.locator('.sm-drawer').boundingBox())!.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1)
  await page.keyboard.press('Escape')

  await page.reload()
  await expect(root).toHaveAttribute('data-font', 'larger')
  await expect(root).toHaveAttribute('data-theme', 'light')
  await signOut(page)
  await expect(root).toHaveAttribute('data-font', 'normal')
  await signIn(page, 'hr')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await openSettings(page)
  await expect(page.getByRole('group', { name: 'حجم الخط' }).getByRole('button', { name: 'عادي' })).toHaveAttribute('aria-pressed', 'true')
})

test('privacy mode: no full ID on any screen', async ({ ready: page }) => {
  test.slow()
  await search(page, '401237958')
  await expect(people(page)).toHaveCount(1)
  expect(await fullIds(page)).not.toEqual([]) // the check itself finds them while the mode is off
  await openSettings(page)
  await page.getByRole('switch', { name: 'وضع الخصوصية' }).click()

  const clean = async (label: string) => expect(await fullIds(page), label).toEqual([])
  await page.getByRole('link', { name: 'الرئيسية' }).filter({ visible: true }).click()
  await expect(page.getByText('••• ••• 958').first()).toBeVisible()
  await clean('home, recent searches')
  await search(page, 'سجى ناجي ابو طير')
  await expect(people(page)).toHaveCount(11)
  await clean('results')
  await page.getByRole('button', { name: SAJA }).click()
  await page.locator('.sm-drawer').getByRole('tab', { name: /سكان المنزل/ }).click()
  await expect(page.locator('.sm-drawer .sm-li').first()).toBeVisible()
  await clean('card and household tab')
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme)
    await axe(page, `privacy mode, ${theme}`)
  }
  await page.locator('.sm-drawer').getByRole('button', { name: 'نسخ الهوية' }).click()
  await expect(page.getByText(/تم نسخ رقم الهوية|تعذّر النسخ/)).toBeVisible()
  await clean('the copy message')
  await page.locator('.sm-drawer').getByRole('button', { name: 'صفحة سكان المنزل' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('سكان المنزل 112')
  await clean('household page')
  await page.getByRole('button', { name: 'عرض روابط العائلة' }).click()
  await expect(page.locator('.family-card').first()).toBeVisible()
  await clean('family links')
  // Opening a person searches for their ID: it is in the search field too, though nobody typed it.
  await page.locator('.family-card', { hasText: 'ناجي محمد يوسف ابو طير' }).click()
  await expect(page.locator('.sm-drawer')).toBeVisible()
  await clean('a card opened by ID')
  await page.keyboard.press('Escape')
  await search(page, '999999999')
  await expect(page.getByText('لا توجد نتائج')).toBeVisible()
  await clean('no results')

  await page.getByRole('link', { name: 'الموظفون' }).filter({ visible: true }).click()
  await people(page).first().click()
  await expect(page.locator('.sm-drawer').getByText(/رقم الهوية/).first()).toBeVisible()
  await clean('employee card')
  await page.keyboard.press('Escape')

  await search2(page, 'سجى')
  await page.getByRole('button', { name: 'بحث جماعي بقائمة هويات' }).click()
  await page.getByRole('textbox', { name: 'أرقام الهوية، رقم في كل سطر' }).fill('401237958\n426671148\n40123795')
  await page.getByRole('button', { name: /^مطابقة/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await clean('bulk results')
})

test('privacy mode: «إظهار» shows one ID for 10 seconds; the field shows an ID only while typing', async ({ page }) => {
  await page.clock.install()
  await seedAccounts(page, 'admin')
  await importDemo(page)
  await openSettings(page)
  await page.getByRole('switch', { name: 'وضع الخصوصية' }).click()
  await search2(page, 'سجى ناجي ابو طير')
  await expect(people(page)).toHaveCount(11)
  await page.getByRole('button', { name: 'إظهار رقم الهوية' }).first().click()
  expect(await fullIds(page)).toHaveLength(1)
  await page.clock.runFor(9_000)
  expect(await fullIds(page)).toHaveLength(1)
  await page.clock.runFor(1_500)
  await expect.poll(() => fullIds(page)).toEqual([])
  await page.getByRole('button', { name: 'إظهار رقم الهوية' }).first().click()
  await page.getByRole('button', { name: 'إخفاء رقم الهوية' }).click()
  expect(await fullIds(page)).toEqual([])

  const field = page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })
  await field.fill('401237958')
  await expect(field).toHaveValue('401237958')
  await field.press('Enter')
  await expect(people(page)).toHaveCount(1)
  await expect(field).toHaveValue('••• ••• 958')
  await field.focus()
  await expect(field).toHaveValue('401237958')
  await page.keyboard.type('سجى') // replaces the number, never adds to it
  await expect(field).toHaveValue('سجى')
})

test('clerks see their own settings only', async ({ asRole }) => {
  const page = await asRole('clerk')
  await openSettings(page)
  await expect(page.getByRole('switch', { name: 'وضع الخصوصية' })).toBeVisible()
  await expect(page.getByText('غير متاح لدورك')).toBeVisible()
  for (const name of [/قفل الجلسة/]) await expect(page.getByRole('group', { name })).toHaveCount(0)
  await expect(page.getByRole('switch', { name: /شارة «موظف»|الملفات المصدّرة/ })).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'اسم الجهاز' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /فحص الآن|تحديث الفهرس/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'سجل التصدير' })).toHaveCount(0)
})

test('phone: «المزيد» leads to the export log; the device settings stay on the desktop', async ({ ready: page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await search(page, '401237958')
  await page.getByRole('main').getByRole('button', { name: 'تصدير' }).click()
  const file = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: /^تصدير/ }).click()
  await file
  await openSettings(page)
  await expect(page.getByRole('link', { name: 'المزيد' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByText('إعدادات الفهرس والجهاز وإدارة المستخدمين من شاشة الكمبيوتر.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'اسم الجهاز' })).toHaveCount(0)
  await page.getByRole('button', { name: 'سجل التصدير' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'سجل التصدير' })).toBeVisible()
  await expect(page.locator('.exports-table tbody tr')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false)
  await axe(page, 'export log on a phone')
})
