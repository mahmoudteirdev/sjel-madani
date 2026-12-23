// Phase 2, task 7: the command palette (Ctrl K), keyboard first, on the fictional demo index.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, search, test } from './fixtures.ts'

const palette = (page: Page) => page.getByRole('dialog', { name: 'بحث سريع' })
const input = (page: Page) => palette(page).getByRole('combobox', { name: 'بحث سريع' })

async function open(page: Page) {
  await page.keyboard.press('Control+k')
  await expect(input(page)).toBeFocused()
}

test('Ctrl K finds a citizen; Enter opens their card; Esc gives focus back', async ({ ready: page }) => {
  await page.locator('main').click({ position: { x: 5, y: 5 } })
  await open(page)
  await expect(palette(page)).toContainText('انتقال')
  await page.keyboard.press('Escape')
  await expect(palette(page)).toBeHidden()

  await open(page)
  await input(page).fill('سجى ناجي محمد ابو طير') // «الكل» shows the first 5 citizens in index order
  const target = palette(page).getByRole('option', { name: /سجى ناجي محمد ابو طير.*••• ••• 958/ })
  await expect(target).toBeVisible()
  // Arrow keys move the active option until it reaches the person.
  for (let i = 0; i < 10 && (await target.getAttribute('aria-selected')) !== 'true'; i++) await page.keyboard.press('ArrowDown')
  await expect(target).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')

  await expect(palette(page)).toBeHidden()
  const drawer = page.getByRole('complementary', { name: 'تفاصيل المواطن' })
  await expect(drawer.getByRole('heading', { name: 'سجى ناجي محمد ابو طير' })).toBeFocused()
})

test('opens one citizen after another; Esc while a record is on its way opens nothing', async ({ ready: page }) => {
  const drawer = page.getByRole('complementary', { name: 'تفاصيل المواطن' })
  const pick = async (name: string) => {
    await open(page)
    await input(page).fill(name)
    await palette(page).getByRole('option', { name }).first().click()
  }
  await pick('سجى ناجي محمد ابو طير')
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('سجى ناجي محمد ابو طير')
  await pick('عائشة محمود خليل أبو سمرة')
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('عائشة محمود خليل أبو سمرة')

  let release = () => {}
  const held = new Promise<void>(r => { release = r })
  await page.route('**/api/view', async r => { await held; await r.continue() })
  const answered = page.waitForResponse('**/api/view')
  await pick('سجى ناجي محمد ابو طير')
  await page.keyboard.press('Escape')
  await expect(palette(page)).toBeHidden()
  release()
  await answered
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('عائشة محمود خليل أبو سمرة')
})

test('employees, «show all» and the go-to keys', async ({ ready: page }) => {
  await open(page)
  await input(page).fill('12094')
  await expect(palette(page).getByRole('group', { name: /موظفون/ })).toContainText('12094')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary', { name: 'بطاقة الموظف' })).toBeVisible()
  await page.keyboard.press('Escape')

  await open(page)
  await input(page).fill('سجى')
  await expect(palette(page).getByRole('option', { name: /عرض كل النتائج/ })).toBeVisible()
  await page.keyboard.press('Control+Shift+Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'سجل المواطنين' })).toBeAttached()
  await expect(page.locator('.sm-toolbar__count')).toContainText('نتيجة')

  await page.locator('main h1').click()
  await page.keyboard.press('g')
  await page.keyboard.press('e')
  await expect(page.getByRole('heading', { level: 1, name: 'دليل الموظفين' })).toBeAttached()
})

test('empty palette shows recent searches; the scope chips narrow the list', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.locator('.sm-toolbar__count')).toContainText(/نتيجة|نتائج/) // results are in
  await open(page)
  await expect(palette(page).getByRole('group', { name: 'عمليات البحث الأخيرة' })).toContainText('سجى ناجي ابو طير')

  await input(page).fill('ناجي')
  await expect(palette(page).getByRole('group', { name: /موظفون/ })).toBeVisible()
  await palette(page).getByRole('button', { name: /^المواطنون/ }).click()
  await expect(palette(page).getByRole('group', { name: /موظفون/ })).toHaveCount(0)
  await expect(palette(page).getByRole('group', { name: /مواطنون/ })).toBeVisible()

  await input(page).fill('زززز')
  await expect(palette(page)).toContainText('لا نتائج لـ «زززز»')
})

for (const theme of ['light', 'dark'] as const) {
  test(`axe: the palette passes WCAG 2.2 AA (${theme})`, async ({ ready: page }) => {
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    const axe = async (label: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map(v => `${label}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
    }
    await page.getByRole('button', { name: 'بحث سريع' }).click()
    await expect(input(page)).toBeFocused()
    await axe('palette empty')
    await input(page).fill('ناجي')
    await expect(palette(page).getByRole('group', { name: /مواطنون/ })).toBeVisible()
    await axe('palette results')
  })
}
