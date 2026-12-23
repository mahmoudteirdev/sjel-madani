// A national ID on screen. In privacy mode it is masked, with «إظهار»: the full number shows for 10 seconds.
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'
import { useEffect, useState, type CSSProperties } from 'react'
import { maskId } from '../auth/entry.ts'
import { formatId } from '../search/search.ts'
import { usePrefs } from './settings.ts'

export const REVEAL_MS = 10_000

export function IdText({ id, style }: { id: string; style?: CSSProperties }) {
  const { privacy } = usePrefs()
  // The ID itself, not a flag: another person in the same place starts hidden.
  const [revealed, setRevealed] = useState<string | null>(null)
  const shown = revealed === id
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setRevealed(null), REVEAL_MS)
    return () => clearTimeout(t)
  }, [shown])
  const text = <span className="sm-mono" style={style}>{privacy && !shown ? maskId(id) : formatId(id)}</span>
  if (!privacy) return text
  return (
    <span className="id-text">
      {text}
      <button
        type="button"
        className="sm-copy"
        aria-label={shown ? 'إخفاء رقم الهوية' : 'إظهار رقم الهوية'}
        title={shown ? 'إخفاء' : 'إظهار'}
        onClick={e => { e.stopPropagation(); setRevealed(shown ? null : id) }}
      >
        {shown ? <EyeSlashIcon size={14} aria-hidden /> : <EyeIcon size={14} aria-hidden />}
      </button>
    </span>
  )
}
