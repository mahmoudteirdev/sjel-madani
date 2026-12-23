import { CheckCircleIcon, WarningCircleIcon, WarningIcon } from '@phosphor-icons/react'
import { useSyncExternalStore } from 'react'
import { getToasts, subscribe } from './toast.ts'

const icons = { success: CheckCircleIcon, warning: WarningIcon, danger: WarningCircleIcon }

export function Toasts() {
  const list = useSyncExternalStore(subscribe, getToasts)
  return (
    <div className="sm-toast-stack" role="status">
      {list.map(t => {
        const Icon = icons[t.kind]
        return (
          <div key={t.id} className={`sm-toast sm-toast--${t.kind}${t.leaving ? ' is-leaving' : ''}`} role={t.kind === 'danger' ? 'alert' : undefined}>
            <span className="sm-toast__icon"><Icon size={18} aria-hidden="true" /></span>
            <span className="sm-toast__body">
              <span className="sm-toast__title">{t.title}</span>
              {t.text && <span className="sm-toast__text">{t.text}</span>}
            </span>
          </div>
        )
      })}
    </div>
  )
}
