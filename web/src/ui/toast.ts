// Notifications (spec: toast bottom inline-start, auto-dismiss). A small module-level store so
// any screen can call toast() without passing callbacks around; <Toasts /> renders it.
import { createElement, type ReactNode } from 'react'
import { getPrefs, shownId } from './settings.ts'

export type ToastKind = 'success' | 'warning' | 'danger'
export type ToastItem = { id: number; kind: ToastKind; title: string; text?: ReactNode; leaving?: boolean }

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()
const set = (next: ToastItem[]) => { items = next; for (const l of listeners) l() }

export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const getToasts = () => items

export function toast(t: Omit<ToastItem, 'id' | 'leaving'>) {
  const id = nextId++
  set([...items.slice(-2), { ...t, id }]) // at most three on screen
  setTimeout(() => {
    set(items.map(x => (x.id === id ? { ...x, leaving: true } : x)))
    setTimeout(() => set(items.filter(x => x.id !== id)), 180)
  }, t.kind === 'success' ? 4000 : 7000)
}

/** Copies an ID without spaces (spec). On failure: danger toast and the shown number is selected for manual copying. */
export async function copyId(id: string, shown?: Element | null, what: 'id' | 'eid' = 'id'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(id)
    toast({ kind: 'success', title: what === 'id' ? 'تم نسخ رقم الهوية' : 'تم نسخ الرقم الوظيفي', text: createElement('span', { className: 'sm-mono' }, what === 'id' ? shownId(id) : id) })
    return true
  } catch {
    if (what === 'id' && getPrefs().privacy) {
      toast({ kind: 'danger', title: 'تعذّر النسخ', text: 'اضغط «إظهار»، ثم حدّد الرقم وانسخه يدويًا بـ Ctrl+C.' })
      return false
    }
    if (shown) getSelection()?.selectAllChildren(shown)
    toast({ kind: 'danger', title: 'تعذّر النسخ', text: 'حدّدنا الرقم، انسخه يدويًا بـ Ctrl+C.' })
    return false
  }
}
