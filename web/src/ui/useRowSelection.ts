// Which row of the current page is open in the drawer. Closes by itself when the page, query or
// filter changes (key), and gives focus back to the row's name button on close (spec, section 10).
import { useCallback, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

/** auto: a row to open by itself once per key (a person or employee opened from the palette), or -1. */
export function useRowSelection(key: string, count: number, auto = -1) {
  const [sel, setSel] = useState<{ key: string; index: number } | null>(null)
  const [autoFor, setAutoFor] = useState<string | null>(null)
  if (auto >= 0 && autoFor !== key) {
    setAutoFor(key)
    setSel({ key, index: auto })
  }
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const open = sel?.key === key && sel.index < count ? sel.index : null
  // The same functions on every render, so a row that did not change is not drawn again.
  const openAt = useCallback((i: number) => setSel({ key, index: i }), [key])
  const setButton = useCallback((i: number, el: HTMLButtonElement | null) => { buttons.current[i] = el }, [])
  return {
    open,
    openAt,
    setButton,
    /** Prev/next from the drawer: also keeps the row in view. */
    select: (i: number) => {
      setSel({ key, index: i })
      buttons.current[i]?.closest('tr, li')?.scrollIntoView({ block: 'nearest' })
    },
    // flushSync: the drawer (and the inert state it puts on the page behind it) is gone before focusing.
    close: () => {
      flushSync(() => setSel(null))
      if (open !== null) buttons.current[open]?.focus()
    },
  }
}
