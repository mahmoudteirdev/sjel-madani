// Step 11 checklist, automated: axe (WCAG 2.2 AA) on every screen and state in both themes,
// reflow at 320px, and reduced motion. Real screen readers (NVDA, TalkBack) stay a manual check.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, search, test } from './fixtures.ts'

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const found = r.violations.map(v => `${label}: ${v.id} (${v.impact}) ×${v.nodes.length} ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`)
  expect(found).toEqual([])
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe: every screen passes WCAG 2.2 AA (${theme})`, async ({ ready: page }) => {
    test.slow() // six full axe scans in one test
    if (theme === 'dark') await page.getByRole('button', { name: 'تبديل المظهر' }).first().click()
    await axe(page, 'home')
    await search(page, 'سجى ناجي ابو طير')
    await expect(page.getByRole('button', { name: 'نسخ رقم الهوية' }).first()).toBeVisible()
    await axe(page, 'results')
    await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).click()
    for (const tab of ['الهوية والعائلة', 'العنوان', 'سكان المنزل']) {
      await page.getByRole('tab', { name: new RegExp(tab) }).click()
      await expect(page.locator('[role=tabpanel] .sm-skel')).toHaveCount(0)
      await axe(page, `drawer/${tab}`)
    }
    await page.keyboard.press('Escape')
    await search(page, 'زززز')
    await expect(page.getByText('لا توجد نتائج')).toBeVisible()
    await axe(page, 'no results')
  })
}

test('reflow: nothing scrolls sideways at 320px (WCAG 1.4.10)', async ({ ready: page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  expect(await sideways()).toBe(false)
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.getByRole('button', { name: 'نسخ رقم الهوية' }).first()).toBeVisible()
  expect(await sideways()).toBe(false)
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).click()
  expect(await sideways()).toBe(false)
})

test('reduced motion: the drawer does not animate', async ({ ready: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await search(page, '401237958')
  await page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' }).click()
  const anim = await page.locator('.sm-drawer').evaluate(el => getComputedStyle(el).animationName)
  expect(anim).toBe('none')
})

test('overlay drawer (below 1024px): the page behind it is inert until it closes', async ({ ready: page }) => {
  await page.setViewportSize({ width: Math.min(page.viewportSize()!.width, 800), height: 800 })
  await search(page, 'سجى ناجي ابو طير')
  const name = page.getByRole('button', { name: 'سجى ناجي محمد ابو طير' })
  await name.click()
  const behind = () => page.locator('.results-split__main').evaluate(el => !!el.closest('[inert]') || (el as HTMLElement).inert)
  expect(await behind()).toBe(true)
  // Tab never reaches the page behind: focus stays in the drawer (or passes to the browser's own UI).
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab')
    const where = await page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'browser' : a.closest('.sm-drawer') ? 'drawer' : a.outerHTML.slice(0, 80) })
    expect(['drawer', 'browser']).toContain(where)
  }
  await page.keyboard.press('Escape')
  expect(await behind()).toBe(false)
  await expect(name).toBeFocused()
})
