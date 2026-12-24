// Shared with Mud Wire (src/ui/controls.tsx there).
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { useStore } from '../state/store'
import type { HelpId } from '../help/topics'
import { HelpInfo, HelpTip, helpHover } from './HelpCard'

/** True in Advanced mode. */
export function useAdvanced(): boolean {
  return useStore((s) => s.uiMode === 'advanced')
}

/** Small tag on an expert control that shows in Simple mode only because it is set (not at its default). */
export function AdvancedTag() {
  return (
    <span
      title="An Advanced setting, shown because it is changed from the default"
      className="inline-flex items-center rounded-full border border-line px-1.5 py-px text-[9px] font-medium uppercase tracking-wide text-muted"
    >
      Advanced
    </span>
  )
}

/**
 * An expert control: shown in Advanced mode, and in Simple mode only while it is in use (changed from its
 * default, so nothing shapes the print out of sight), then with an Advanced tag.
 */
export function Adv({ inUse = false, children }: { inUse?: boolean; children: ReactNode }) {
  const advanced = useAdvanced()
  if (advanced) return <>{children}</>
  if (!inUse) return null
  return (
    <div className="space-y-1">
      <AdvancedTag />
      {children}
    </div>
  )
}

export function Section({
  title,
  icon,
  defaultOpen = true,
  disabled,
  note,
  advanced,
  help,
  children,
}: {
  title: string
  /** Help topic for the section header (hover the title; ⓘ on touch). */
  help?: HelpId
  icon?: ReactNode
  defaultOpen?: boolean
  /** An expert section: hidden in Simple mode unless `{ inUse: true }`. */
  advanced?: boolean | { inUse: boolean }
  /** Grey out and block the section's controls. */
  disabled?: boolean
  note?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const isAdvanced = useAdvanced()
  const inUse = typeof advanced === 'object' && advanced.inUse
  if (advanced && !isAdvanced && !inUse) return null
  return (
    <section className="border-b border-line">
      {/* The ⓘ can't sit inside the toggle button, so the header is the title button, the ⓘ, then the rest. */}
      <div className="flex items-center text-[13px] font-semibold tracking-tight hover:bg-panel-2/60">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-2 py-3 pl-4 pr-1 text-left">
          <span className="text-muted">{icon}</span>
          <span className={disabled ? 'text-muted' : ''} {...helpHover(help)}>
            {title}
          </span>
        </button>
        {help && <HelpInfo id={help} />}
        <button type="button" tabIndex={-1} aria-hidden onClick={() => setOpen(!open)} className="flex flex-1 items-center justify-end gap-2 self-stretch pr-4">
          {advanced && !isAdvanced && <AdvancedTag />}
          <ChevronDown size={15} className={`text-muted transition-transform ${open ? '' : '-rotate-90'}`} />
        </button>
      </div>
      {open && (
        <div className="px-4 pb-4">
          {note && <p className="mb-3 rounded-lg border border-line bg-panel-2 p-2.5 text-[11px] leading-snug text-muted">{note}</p>}
          <div inert={disabled} aria-disabled={disabled} className={`space-y-3.5 ${disabled ? 'pointer-events-none select-none opacity-40 grayscale' : ''}`}>
            {children}
          </div>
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
  slider = true,
  disabled,
  help,
}: {
  label: string
  help?: HelpId
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  unit?: string
  hint?: ReactNode
  slider?: boolean
  disabled?: boolean
}) {
  const id = useId()
  const [text, setText] = useState(String(value))
  // While you type, what you typed stays: the design may only be able to go part of the way there.
  const typing = useRef(false)
  useEffect(() => {
    if (!typing.current && Number(text) !== value) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const commit = (s: string) => {
    setText(s)
    const v = Number(s)
    // Out of range is often only half typed (the 1 of 100), so it waits for the field to be left.
    if (s.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v)
  }
  const leave = () => {
    const v = Number(text)
    // Only something typed counts: the value itself may be outside what the field offers.
    if (typing.current && text.trim() !== '' && Number.isFinite(v) && (v < min || v > max)) onChange(Math.min(Math.max(v, min), max))
    typing.current = false
    setText(String(value))
  }
  return (
    <div className={disabled ? 'pointer-events-none opacity-50' : ''}>
      <div className="mb-1 flex items-baseline gap-2" {...helpHover(help)}>
        <span className="flex flex-1 items-center gap-1">
          <label htmlFor={id} className="text-xs text-muted">
            {label}
          </label>
          {help && <HelpInfo id={help} />}
        </span>
        <div className="flex items-center rounded-md border border-line bg-panel-2 focus-within:border-accent">
          <input
            id={id}
            type="number"
            value={text}
            min={min}
            max={max}
            step={step}
            onChange={(e) => {
              typing.current = true
              commit(e.target.value)
            }}
            onBlur={leave}
            onKeyDown={(e) => e.key === 'Enter' && leave()}
            className="w-[4.5rem] bg-transparent px-2 py-1 text-right text-xs tabular-nums outline-none"
          />
          {unit && <span className="pr-2 text-[11px] text-muted">{unit}</span>}
        </div>
      </div>
      {slider && (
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
      )}
      {hint && <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; disabled?: boolean; title?: string; help?: HelpId }[]
  size?: 'sm' | 'md'
}) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-panel-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.help ? undefined : o.title}
          {...helpHover(o.help)}
          disabled={o.disabled}
          aria-pressed={value === o.value}
          onClick={() => value !== o.value && onChange(o.value)}
          className={`flex items-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
            size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-[13px]'
          } ${value === o.value ? 'bg-panel text-fg shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg'}`}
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
  help,
}: {
  children: ReactNode
  /** Help topic: hovering opens its card (and the native title tooltip is dropped). */
  help?: HelpId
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
      title={help ? undefined : title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      {...helpHover(help)}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  )
}

export function Row({ label, children, help }: { label: string; children: ReactNode; help?: HelpId }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <HelpTip id={help} className="text-xs text-muted">
        <span className="text-xs text-muted">{label}</span>
      </HelpTip>
      {children}
    </div>
  )
}

export function Check({ label, checked, onChange, help }: { label: string; checked: boolean; onChange: (v: boolean) => void; help?: HelpId }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-muted" {...helpHover(help)}>
      <span className="flex items-center gap-1">
        {label}
        {help && <HelpInfo id={help} />}
      </span>
      <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--color-accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** A line of small print under a control. */
export const Hint = ({ children }: { children: ReactNode }) => <p className="text-[11px] leading-snug text-muted">{children}</p>
