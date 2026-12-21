import { Languages, Search } from 'lucide-react'
import { useId, useState } from 'react'
import { flushSync } from 'react-dom'
import { maskId } from '../auth/log.ts'
import { isIdQuery, validate } from '../search/search.ts'
import { usePrefs } from './settings.ts'

interface Props {
  initialQuery?: string
  smart: boolean
  onSmartChange: (smart: boolean) => void
  onSubmit: (query: string) => void
  disabled?: boolean
  /** hero: شريط الرئيسية (52)، md: شريط شاشة النتائج (44). */
  size?: 'hero' | 'md'
  label?: string
  placeholder?: string
  validate?: (query: string) => string | null
}

/** شريط البحث: حقل واحد للاسم أو الهوية، وشارة المطابقة، والتحقق قبل الإرسال. */
export function SearchBar({
  initialQuery = '', smart, onSmartChange, onSubmit, disabled, size = 'hero',
  label = 'بحث بالاسم أو رقم الهوية', placeholder = 'مثال: سجى ناجي ابو طير · أو 401237958', validate: check = validate,
}: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [error, setError] = useState<string | null>(null)
  const errId = useId()
  // Privacy mode: an ID shows in full only while it is being typed (a card opened elsewhere puts its ID here too).
  const { privacy } = usePrefs()
  const [focused, setFocused] = useState(false)
  const hidden = privacy && !focused && isIdQuery(query)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const err = check(query)
    setError(err)
    if (!err) onSubmit(query.trim())
  }

  return (
    <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxWidth: size === 'hero' ? 760 : undefined }}>
      <div className={`sm-search${size === 'md' ? ' sm-search--md' : ''}${error ? ' is-err' : ''}`}>
        <span style={{ color: 'var(--ink-subtle)', display: 'flex' }}><Search size={20} strokeWidth={1.75} aria-hidden /></span>
        <input
          aria-label={label}
          placeholder={placeholder}
          value={hidden ? maskId(query) : query}
          onFocus={e => {
            if (!hidden) { setFocused(true); return }
            // Changing the value drops the selection: select it again, so that typing replaces the old number.
            flushSync(() => setFocused(true))
            e.target.select()
          }}
          onBlur={() => setFocused(false)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={e => { setQuery(e.target.value); setError(null) }}
        />
        <button
          type="button"
          className="sm-norm"
          aria-pressed={smart}
          title="أ/إ/آ = ا · ى = ي · ة = ه"
          onClick={() => onSmartChange(!smart)}
        >
          <Languages size={14} strokeWidth={1.75} aria-hidden />
          {smart ? 'مطابقة ذكية' : 'مطابقة حرفية'}
        </button>
        <button type="submit" className={`sm-btn sm-btn--primary${size === 'hero' ? ' sm-btn--lg' : ''}`} disabled={disabled}>بحث</button>
      </div>
      {error && (
        <span id={errId} role="alert" className="sm-badge sm-badge--danger" style={{ alignSelf: 'flex-start' }}>{error}</span>
      )}
    </form>
  )
}
