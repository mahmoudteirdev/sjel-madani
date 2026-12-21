// A4 printing (Phase 2, task 6) through the browser's print dialog, which also saves as PDF. The print styles
// (app.css) print the sheet added here and nothing else, so Ctrl+P on a list never prints it unlogged.
import type { ReactElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { PublicUser } from '../auth/accounts.ts'
import { auditFile, signedIn } from '../auth/audit.ts'
import { db } from '../db/client.ts'
import { nextRef } from './export.ts'
import { getDevice } from '../ui/settings.ts'
import { toast } from '../ui/toast.ts'

export interface PrintMeta { ref: string; user: PublicUser; at: string; indexDate: string; device: string }

const two = (n: number) => String(n).padStart(2, '0')
let cleanup: (() => void) | null = null
let busy = false

/**
 * Logs the print, then opens the print dialog with the sheet. The browser does not say whether the user went on to
 * print, so the log has every sheet that was sent to the dialog. id: the person's ID, for a sheet about one person.
 */
export async function printSheet({ about, count, id = null, sheet }: { about: string; count: number; id?: string | null; sheet: (meta: PrintMeta) => ReactElement }) {
  // A double click is one print: two at once would put two sheets on the page under one reference.
  if (busy) return
  busy = true
  try {
    cleanup?.()
    const user = signedIn()
    if (!user) return
    const status = await db.status()
    const now = new Date()
    const ref = nextRef(now)
    await auditFile('print', `${about} · ${ref}`, { name: ref, count, format: 'print', masked: false }, id)

    const host = document.createElement('div')
    host.className = 'print-root'
    host.dataset.theme = 'light'
    document.body.append(host)
    const root = createRoot(host)
    flushSync(() => root.render(sheet({
      ref, user, device: getDevice().name, indexDate: status.ready ? status.builtAt.slice(0, 10) : '—',
      at: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`,
    })))
    // The title is the browser's page header and the PDF's file name: the reference, never a name or an ID.
    const title = document.title
    document.title = ref
    cleanup = () => {
      cleanup = null
      removeEventListener('afterprint', done)
      document.title = title
      root.unmount()
      host.remove()
    }
    const done = () => cleanup?.()
    addEventListener('afterprint', done)
    await document.fonts.ready
    window.print()
  } catch (e) {
    cleanup?.()
    toast({ kind: 'danger', title: 'تعذّرت الطباعة', text: (e as Error).message })
  } finally {
    busy = false
  }
}
