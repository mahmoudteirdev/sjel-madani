import { test as base, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export const DEMO_INDEX = fileURLToPath(new URL('../../demo-index.sqlite', import.meta.url))

/** Imports the fictional demo index through the home screen's file picker and waits until it is ready. */
export async function importDemo(page: Page) {
  await page.goto('/')
  const button = page.getByRole('button', { name: /استيراد الفهرس|تحديث الفهرس/ })
  await expect(button).toBeEnabled()
  const chooser = page.waitForEvent('filechooser')
  await button.click()
  await (await chooser).setFiles(DEMO_INDEX)
  // Generous wait: with many browsers importing in parallel, one import can take well over 5 s.
  await expect(page.getByRole('status').filter({ hasText: 'اكتمل تحديث الفهرس' })).toBeVisible({ timeout: 30_000 })
}

export async function search(page: Page, query: string) {
  const input = page.getByRole('textbox', { name: 'بحث بالاسم أو رقم الهوية' })
  await input.fill(query)
  await input.press('Enter')
}

export const test = base.extend<{ ready: Page }>({
  ready: async ({ page }, provide) => {
    await importDemo(page)
    await provide(page)
  },
})
export { expect }
