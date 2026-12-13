// Which row of the current page is open in the drawer. Closes by itself when the page, query or
// filter changes (key), and gives focus back to the row's name button on close (spec, section 10).
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'

export function useRowSelection(key: string, count: number) {
  const [sel, setSel] = useState<{ key: string; index: number } | null>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const open = sel?.key === key && sel.index < count ? sel.index : null
  return {
    open,
    openAt: (i: number) => setSel({ key, index: i }),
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
    buttonRef: (i: number) => (el: HTMLButtonElement | null) => { buttons.current[i] = el },
  }
}
