// The small copy button next to an ID (.sm-idcell / .sm-idchip). Does not open the row it sits in.
import { Check, Copy } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { copyId } from './toast.ts'

export function CopyButton({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  const onClick = async (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (await copyId(id, e.currentTarget.parentElement?.querySelector('.sm-mono'))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }
  return (
    <button type="button" className={`sm-copy${copied ? ' is-copied' : ''}`} aria-label="نسخ رقم الهوية" onClick={onClick}>
      {copied ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={14} strokeWidth={1.75} aria-hidden="true" />}
    </button>
  )
}
