import { useEffect, useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

// Trimmed from Mud Wire's src/ui/controls.tsx (no help cards or Simple/Advanced mode yet).

export function Section({ title, icon, defaultOpen = true, note, children }: { title: string; icon?: ReactNode; defaultOpen?: boolean; note?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="border-b border-line">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-[13px] font-semibold tracking-tight hover:bg-panel-2/60"
      >
        <span className="text-muted">{icon}</span>
        <span className="flex-1">{title}</span>
        <ChevronDown size={15} className={`text-muted transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && (
        <div className="px-4 pb-4">
          {note && <p className="mb-3 rounded-lg border border-line bg-panel-2 p-2.5 text-[11px] leading-snug text-muted">{note}</p>}
          <div className="space-y-3.5">{children}</div>
        </div>
      )}
    </section>
  )
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  hint,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  unit?: string
  hint?: ReactNode
}) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => {
    if (Number(text) !== value) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const commit = (s: string) => {
    setText(s)
    const v = Number(s)
    if (s.trim() !== '' && Number.isFinite(v)) onChange(v)
  }
  return (
    <div>
      <div className="mb-1 flex items-baseline gap-2">
        <label htmlFor={id} className="flex-1 text-xs text-muted">
          {label}
        </label>
        <div className="flex items-center rounded-md border border-line bg-panel-2 focus-within:border-accent">
          <input
            id={id}
            type="number"
            value={text}
            min={min}
            max={max}
            step={step}
            onChange={(e) => commit(e.target.value)}
            onBlur={() => setText(String(value))}
            className="w-[4.5rem] bg-transparent px-2 py-1 text-right text-xs tabular-nums outline-none"
          />
          {unit && <span className="pr-2 text-[11px] text-muted">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={Math.min(Math.max(value, min), max)}
        onChange={(e) => commit(e.target.value)}
        className="h-1.5 w-full cursor-pointer"
      />
      {hint && <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p>}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[] }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-panel-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
            value === o.value ? 'bg-panel text-fg shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Button({
  children,
  onClick,
  variant = 'default',
  title,
  disabled,
  className = '',
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'default' | 'primary' | 'ghost'
  title?: string
  disabled?: boolean
  className?: string
}) {
  const styles = {
    default: 'border border-line bg-panel hover:bg-panel-2',
    primary: 'bg-accent text-accent-fg hover:brightness-110 shadow-sm',
    ghost: 'hover:bg-panel-2 text-muted hover:text-fg',
  }[variant]
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  )
}
