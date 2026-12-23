import { X } from 'lucide-react'
import { useEffect } from 'react'
import { useStore } from '../state/store'

/** A message at the top of the view: info fades after 6 s, errors stay until dismissed. */
export function Toast() {
  const notice = useStore((s) => s.notice)
  const notify = useStore((s) => s.notify)
  useEffect(() => {
    if (!notice || notice.kind === 'error') return
    const t = setTimeout(() => notify(null), 6000)
    return () => clearTimeout(t)
  }, [notice, notify])
  if (!notice) return null
  const error = notice.kind === 'error'
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={`absolute left-1/2 top-4 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-start gap-2 rounded-xl border bg-panel px-3.5 py-2.5 text-[12.5px] leading-snug shadow-lg ${error ? 'border-danger/60 text-danger' : 'border-line'}`}
    >
      <span className="flex-1">{notice.text}</span>
      <button type="button" aria-label="Dismiss" onClick={() => notify(null)} className="rounded p-0.5 text-muted hover:text-fg">
        <X size={14} />
      </button>
    </div>
  )
}
