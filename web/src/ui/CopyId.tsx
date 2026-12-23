// The small copy button next to an ID (.sm-idcell / .sm-idchip). Does not open the row it sits in.
import { CheckIcon, CopyIcon } from '@phosphor-icons/react'
import { useState, type MouseEvent } from 'react'
import { db } from '../db/client.ts'
import { copyId } from './toast.ts'

export function CopyButton({ id, what = 'id' }: { id: string; what?: 'id' | 'eid' }) {
  const [copied, setCopied] = useState(false)
  const onClick = async (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (await copyId(id, e.currentTarget.parentElement?.querySelector('.sm-mono'), what)) {
      if (what === 'id') db.logCopy('رقم الهوية', id)
      else db.logCopy(`الرقم الوظيفي ${id}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }
  return (
    <button type="button" className={`sm-copy sm-copy--row${copied ? ' is-copied' : ''}`} aria-label={what === 'id' ? 'نسخ رقم الهوية' : 'نسخ الرقم الوظيفي'} onClick={onClick}>
      {copied ? <CheckIcon size={14} aria-hidden="true" /> : <CopyIcon size={14} aria-hidden="true" />}
    </button>
  )
}
