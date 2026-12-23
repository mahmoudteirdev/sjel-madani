// «سجل التصدير» and the admin's lists (Phase 2, task 6). Desktop only, like the top bar's links.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { readSheet } from 'read-excel-file/node'
import { ACCOUNTS, expect, search, signIn, signOut, test } from './fixtures.ts'

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('link', { name })
async function exportList(page: Page, name: string) {
  await page.getByRole('main').getByRole('button', { name, exact: true }).click()
  const file = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: /^تصدير/ }).click()
  const rows = (await readSheet(await (await file).path())) as unknown[][]
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return rows
}

test('the export log: the admin sees everyone, HR only their own, clerks have no link', async ({ asRole }) => {
  const page = await asRole('hr')
  await nav(page, 'الموظفون').click()
  const employees = await exportList(page, 'تصدير')
  expect(employees).toHaveLength(144)
  expect(employees[0].slice(0, 3)).toEqual(['رقم الهوية', 'الاسم الرباعي', 'الرقم الوظيفي'])

  await signOut(page)
  await signIn(page, 'admin')
  await search(page, 'سجى ناجي ابو طير')
  await exportList(page, 'تصدير')
  await nav(page, 'التصدير').click()
  const rows = page.locator('.exports-table tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(page.locator('.sm-toolbar__count')).toHaveText('ملفان خلال 7 أيام · 154 سجلًا')
  await expect(rows.nth(0)).toContainText(ACCOUNTS.admin.name)
  await expect(rows.nth(1)).toContainText(ACCOUNTS.hr.name)
  await expect(rows.nth(1)).toContainText('هوية مخفية')
  await expect(page.locator('.sm-toast')).toHaveCount(0) // a toast fading out has no fixed contrast to check
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme)
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(r.violations.map(v => `${theme}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
  }

  await signOut(page)
  await signIn(page, 'hr')
  await nav(page, 'التصدير').click()
  await expect(rows).toHaveCount(1)
  await expect(rows.nth(0)).toContainText(ACCOUNTS.hr.name)

  await signOut(page)
  await signIn(page, 'clerk')
  await expect(nav(page, 'المواطنون')).toBeVisible()
  await expect(nav(page, 'التصدير')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'بحث سريع' })
  await expect(palette).toContainText('انتقال')
  await expect(palette).not.toContainText('سجل التصدير')
})

test('the duplicates report and the access log', async ({ ready: page }) => {
  await nav(page, 'الإدارة').click()
  const tab = (name: string) => page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name })
  await tab('كشف التكرار').click()
  const shown = await page.locator('.sm-table tbody tr').filter({ has: page.getByRole('button', { name: 'مقارنة' }) })
  await expect(shown.first()).toBeVisible()
  const report = await exportList(page, 'تقرير لجهة السجل')
  expect(report).toHaveLength((await shown.count()) + 1)
  expect(report[0].slice(0, 4)).toEqual(['هوية السجل الأول', 'اسم السجل الأول', 'هوية السجل الثاني', 'اسم السجل الثاني'])
  expect(report[1][0]).toMatch(/^••• ••• \d{3}$/)
  expect(report[1][1]).toBeTruthy()

  await tab('سجل الاطلاع').click()
  // The report, and before it the records shown on the page, which the server logs by itself.
  await expect(page.locator('.admin-log tbody tr')).toHaveCount(2)
  await expect(page.locator('.admin-log tbody tr').first()).toContainText('تصدير')
  const log = await exportList(page, 'تصدير السجل')
  expect(log[0]).toEqual(['الوقت', 'المستخدم', 'العملية', 'السجل أو الاستعلام', 'الهوية'])
  expect(log[1][3]).toContain('كشف التكرار: احتمال عالٍ')
})
