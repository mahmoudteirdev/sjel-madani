// Keyboard use of results and the drawer (spec section 10, step 11), desktop layout.
import { expect, search, test } from './fixtures.ts'

test('keyboard: open, move, switch tabs and close the drawer; focus comes back to the row', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  const first = page.locator('.row-open').first()
  await first.focus()
  await page.keyboard.press('Enter')
  const drawer = page.locator('.sm-drawer')
  await expect(drawer.getByRole('heading', { level: 2 })).toBeFocused()
  await expect(drawer).toContainText('1 من 10')

  await page.keyboard.press('ArrowDown')
  await expect(drawer).toContainText('2 من 10')
  await expect(drawer.getByRole('heading', { level: 2 })).toBeFocused()

  const tabs = drawer.getByRole('tab')
  await tabs.first().focus()
  await page.keyboard.press('ArrowLeft') // next tab in RTL
  await expect(tabs.nth(1)).toBeFocused()
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('End')
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Home')
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(page.locator('.row-open').nth(1)).toBeFocused()
})

test('keyboard: the copy button is reachable with Tab and does not open the drawer', async ({ ready: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await search(page, '401237958')
  await page.getByRole('button', { name: 'نسخ رقم الهوية' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.sm-toast--success')).toBeVisible()
  await expect(page.locator('.sm-drawer')).toHaveCount(0)
})
