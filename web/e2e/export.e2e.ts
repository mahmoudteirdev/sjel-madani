// Export and A4 print (Phase 2, task 6): real files, read back from disk. Fictional demo index only.
import AxeBuilder from '@axe-core/playwright'
import type { Download, Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readSheet } from 'read-excel-file/node'
import writeXlsxFile from 'write-excel-file/node'
import { expect, importDemo, search, seedAccounts, test } from './fixtures.ts'

const SAJA = 'سجى ناجي محمد ابو طير'
const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name })

async function save(page: Page): Promise<Download> {
  const file = page.waitForEvent('download')
  await dialog(page).getByRole('button', { name: /^تصدير/ }).click()
  const d = await file
  await expect(dialog(page)).toHaveCount(0)
  return d
}
const sheet = async (d: Download) => (await readSheet(await d.path())) as unknown[][]

/** Every file or print in the access log, oldest first. */
const logged = (page: Page) => page.evaluate(() => new Promise<{ name: string; count: number; format: string; masked: boolean }[]>(resolve => {
  const r = indexedDB.open('sjel-app')
  r.onsuccess = () => {
    const g = r.result.transaction('log').objectStore('log').getAll()
    g.onsuccess = () => resolve((g.result as { file?: { name: string; count: number; format: string; masked: boolean } }[]).flatMap(e => e.file ?? []))
  }
}))

/** Records that the print dialog was asked for, and leaves the sheet in place (no «afterprint»). */
const stubPrint = (page: Page) => page.evaluate(() => { window.print = () => { document.body.dataset.printed = document.title } })
const printed = (page: Page) => page.evaluate(() => document.body.dataset.printed)
const pages = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length

test('search results to Excel: masked by default, the full ID by choice, and logged', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await button(page, 'تصدير').click()
  await expect(dialog(page)).toContainText('11 سجلًا · نتائج «سجى ناجي ابو طير»')
  await expect(dialog(page).getByRole('checkbox', { name: 'رقم الهوية' })).toBeDisabled()
  let d = await save(page)
  expect(d.suggestedFilename()).toMatch(/^\d{4}-\d\d-\d\d_\d{4}_نتائج_المواطنين\.xlsx$/)
  let rows = await sheet(d)
  expect(rows[0]).toEqual(['رقم الهوية', 'الاسم الرباعي', 'اسم الأم', 'تاريخ الميلاد', 'المحافظة', 'المنطقة'])
  expect(rows).toHaveLength(12)
  for (const r of rows.slice(1)) expect(r[0]).toMatch(/^••• ••• \d{3}$/)

  await button(page, 'تصدير').click()
  await dialog(page).getByRole('switch', { name: 'إخفاء جزء من الهوية' }).click()
  await dialog(page).getByRole('checkbox', { name: 'اسم الأم' }).uncheck()
  d = await save(page)
  rows = await sheet(d)
  expect(rows[0]).not.toContain('اسم الأم')
  expect(rows.slice(1).map(r => r[0])).toContain('401237958')
  // Two exports of the same list in a row are two files: each has its own entry.
  expect((await logged(page)).map(f => [f.count, f.format, f.masked])).toEqual([[11, 'xlsx', true], [11, 'xlsx', false]])
})

test('an export of an ID search never names the ID, in the file name or the log', async ({ ready: page }) => {
  await search(page, '401237958')
  await button(page, 'تصدير').click()
  await expect(dialog(page)).toContainText('سجل واحد · نتائج «••• ••• 958»')
  await dialog(page).getByRole('button', { name: 'CSV' }).click()
  const d = await save(page)
  expect(d.suggestedFilename()).toMatch(/^\d{4}-\d\d-\d\d_\d{4}_نتائج_المواطنين\.csv$/)
  const text = await readFile(await d.path(), 'utf8')
  expect(text).toContain(`"••• ••• 958","${SAJA}"`)
  expect(text).not.toContain('401237958')
  const dump = await page.evaluate(() => new Promise<string>(resolve => {
    const r = indexedDB.open('sjel-app')
    r.onsuccess = () => { const g = r.result.transaction('log').objectStore('log').getAll(); g.onsuccess = () => resolve(JSON.stringify(g.result)) }
  }))
  expect(dump).toContain('"format":"csv"')
  expect(dump).not.toContain('401237958')
})

test('no file leaves without a log entry', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await button(page, 'تصدير').click()
  await page.evaluate(() => { IDBObjectStore.prototype.add = () => { throw new Error('log failed') } })
  let left = false
  page.on('download', () => { left = true })
  await dialog(page).getByRole('button', { name: /^تصدير/ }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('log failed')
  expect(left).toBe(false)
})

test('clerks print a card but export nothing, the household sheet included', async ({ asRole }) => {
  const page = await asRole('clerk')
  await search(page, 'سجى ناجي ابو طير')
  await expect(page.locator('.row-open').first()).toBeVisible()
  await expect(button(page, 'تصدير')).toHaveCount(0)
  await search(page, '401237958')
  await page.locator('.row-open').first().click()
  // Clerks do not see work data on screen, so it is not on paper either (this person is an employee).
  await stubPrint(page)
  await page.locator('.sm-drawer').getByRole('button', { name: 'طباعة' }).click()
  await expect.poll(() => printed(page)).toMatch(/^PR-/)
  await expect(page.locator('.print-sheet')).toContainText(SAJA)
  await expect(page.locator('.print-sheet')).not.toContainText(/السجل الوظيفي|وزارة المالية|12094/)
  await page.evaluate(() => { dispatchEvent(new Event('afterprint')) })
  await page.locator('.sm-drawer').getByRole('button', { name: 'سكان المنزل', exact: true }).click()
  await page.locator('.sm-drawer').getByRole('button', { name: 'صفحة سكان المنزل' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('سكان المنزل 112')
  await expect(page.getByRole('button', { name: /طباعة كشف المنزل|تصدير/ })).toHaveCount(0)
})

test('HR are refused at 501 records', async ({ asRole }) => {
  const page = await asRole('hr')
  await search(page, 'سجى')
  await button(page, 'بحث جماعي بقائمة هويات').click()
  await page.getByRole('textbox', { name: 'أرقام الهوية، رقم في كل سطر' }).fill(Array.from({ length: 501 }, (_, i) => 900000000 + i).join('\n'))
  await button(page, /^مطابقة/).click()
  await button(page, 'تصدير النتائج').click()
  await expect(dialog(page).getByRole('alert')).toContainText('فوق 500 سجل يحتاج صلاحية المدير')
  await expect(dialog(page).getByRole('button', { name: /^تصدير/ })).toBeDisabled()
})

test('bulk search: an Excel list in, the matched list out', async ({ ready: page }) => {
  await search(page, 'سجى')
  await button(page, 'بحث جماعي بقائمة هويات').click()
  const list = await writeXlsxFile([
    [{ value: 'الاسم' }, { value: 'رقم الهوية' }],
    [{ value: 'سجى' }, { value: 401237958, type: Number }],
    [{ value: 'سليم' }, { value: 12345678, type: Number }], // 012345678 typed as a number: Excel dropped the zero
    [{ value: 'عائشة' }, { value: '426671148', type: String }],
  ]).toBuffer()
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'رفع ملف Excel أو CSV').click()
  await (await chooser).setFiles({ name: 'كشف.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: list })
  await expect(page.getByRole('textbox', { name: 'أرقام الهوية، رقم في كل سطر' })).toHaveValue('401237958\n012345678\n426671148')
  await button(page, /^مطابقة/).click()
  await button(page, 'تصدير النتائج').click()
  const rows = await sheet(await save(page))
  expect(rows[0].slice(0, 5)).toEqual(['السطر', 'الرقم المُدخل', 'الحالة', 'ملاحظة', 'الاسم الرباعي'])
  expect(rows.slice(1).map(r => [r[0], r[1], r[2]])).toEqual([[1, '••• ••• 958', 'مطابق'], [2, '••• ••• 678', 'غير موجود'], [3, '••• ••• 148', 'مطابق']])

  await button(page, /إدخال القائمة/).click()
  const again = page.waitForEvent('filechooser')
  await button(page, 'رفع ملف Excel أو CSV').click()
  await (await again).setFiles({ name: 'تالف.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a workbook') })
  await expect(page.getByRole('alert')).toContainText('تعذّرت قراءة الملف')
})

test('print a card: one A4 page with a reference; Ctrl+P on a list prints no one', async ({ ready: page }) => {
  await search(page, '401237958')
  await page.locator('.row-open').first().click()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('#root')).toBeHidden()
  await page.emulateMedia({ media: null })

  await stubPrint(page)
  await page.locator('.sm-drawer').getByRole('button', { name: 'طباعة' }).click()
  await expect.poll(() => printed(page)).toMatch(/^PR-\d{4}-\d\d-\d\d-0001$/)
  await page.emulateMedia({ media: 'print' })
  const card = page.locator('.print-sheet')
  await expect(card).toBeVisible()
  await expect(page.locator('#root')).toBeHidden()
  for (const t of [SAJA, '401 237 958', 'آمنة', 'للاستخدام الرسمي فقط', 'محمود أبو طير (mahmoud.a)']) await expect(card).toContainText(t)
  expect(pages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(1)

  await page.emulateMedia({ media: null })
  await page.evaluate(() => { dispatchEvent(new Event('afterprint')) })
  await expect(page.locator('.print-root')).toHaveCount(0)
  await expect(page).toHaveTitle('سجل مدني')

  // Printing again is a new sheet with its own entry; a double click is still one.
  await page.locator('.sm-drawer').getByRole('button', { name: 'طباعة' }).evaluate((b: HTMLElement) => { b.click(); b.click() })
  await expect.poll(() => printed(page)).toMatch(/-0002$/)
  await expect(page.locator('.print-sheet')).toHaveCount(1)
  expect((await logged(page)).map(f => [f.name.slice(-4), f.format])).toEqual([['0001', 'print'], ['0002', 'print']])
})

test('household: print the sheet and export it with the relations', async ({ ready: page }) => {
  await search(page, '401237958')
  await page.locator('.row-open').first().click()
  await page.locator('.sm-drawer').getByRole('button', { name: 'سكان المنزل', exact: true }).click()
  await page.locator('.sm-drawer').getByRole('button', { name: 'صفحة سكان المنزل' }).click()
  await button(page, 'تصدير').click()
  const rows = await sheet(await save(page))
  expect(rows).toHaveLength(37)
  expect(rows.slice(1, 4).map(r => r.at(-1))).toEqual(['الشخص المحدد', 'الأب', 'الأم'])

  await stubPrint(page)
  await button(page, 'طباعة كشف المنزل').click()
  await expect.poll(() => printed(page)).toMatch(/^PR-/)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print-table tbody tr')).toHaveCount(36)
  await expect(page.locator('.print-sheet')).toContainText('سكان المنزل 112')
})

test('an open export dialog closes when the session locks', async ({ page }) => {
  await page.clock.install()
  await seedAccounts(page, 'admin')
  await importDemo(page)
  await search(page, 'سجى ناجي ابو طير')
  await button(page, 'تصدير').click()
  await expect(dialog(page)).toBeVisible()
  await page.clock.runFor(6 * 60_000)
  await expect(page.getByRole('heading', { name: 'الجلسة مقفلة' })).toBeVisible()
  await expect(page.locator('.export-dialog')).toHaveCount(0)
})

test('axe: the export dialog passes WCAG 2.2 AA (light and dark)', async ({ ready: page }) => {
  await search(page, 'سجى ناجي ابو طير')
  await button(page, 'تصدير').click()
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme)
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(r.violations.map(v => `${theme}: ${v.id} ×${v.nodes.length} ${v.nodes[0].target.join(' ')}`)).toEqual([])
  }
})
