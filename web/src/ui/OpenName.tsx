import type { RefCallback } from 'react'
import { highlightParts } from '../search/search.ts'
import { Missing } from './Missing.tsx'

export interface NameParts { first: string | null; father: string | null; grand: string | null; family: string | null }

/** The four-part name with the matched parts highlighted, inside the button that opens the drawer. */
export function OpenName({ name, query, smart, selected, buttonRef }: {
  name: NameParts; query: string; smart: boolean; selected: boolean; buttonRef: RefCallback<HTMLButtonElement>
}) {
  const hl = highlightParts({ ...name, id: '' }, query, smart)
  const parts = [name.first, name.father, name.grand, name.family]
  const full = parts.filter(Boolean).join(' ')
  const part = (i: number) => (hl[i] ? <mark className="sm-hl">{parts[i]}</mark> : parts[i])
  const rest = [1, 2, 3].filter(i => parts[i])
  return (
    <button ref={buttonRef} type="button" className="row-open" aria-expanded={selected}>
      {full ? (
        <span className="cell-clip" title={full}>
          {name.first && <span className="sm-name">{part(0)}</span>}
          {name.first && rest.length > 0 && ' '}
          {rest.length > 0 && <span className="sm-name__rest">{rest.map((i, k) => <span key={i}>{k > 0 && ' '}{part(i)}</span>)}</span>}
        </span>
      ) : <Missing />}
    </button>
  )
}
