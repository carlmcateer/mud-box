import { Info, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { HELP, clipUrl, docsUrl, type HelpId } from '../help/topics'
import { useStore } from '../state/store'

/**
 * Fusion-style help: hover a control for a moment and a card opens beside it with a fuller explanation, a short
 * clip and a link into the docs. Touch screens get a small ⓘ that opens the same card as a bottom sheet.
 */

interface Anchor {
  left: number
  right: number
  top: number
  bottom: number
}
interface OpenCard {
  id: HelpId
  anchor: Anchor
  /** Bottom sheet (touch) rather than a card beside the control. */
  sheet: boolean
}

const useHelpUi = create<{ open: OpenCard | null }>(() => ({ open: null }))

const OPEN_DELAY = 700
/** Moving from one control to the next while a card is open swaps quickly, as Fusion does. */
const SWAP_DELAY = 200
const CLOSE_GRACE = 150

let openTimer: number | undefined
let closeTimer: number | undefined
const clearTimers = () => {
  window.clearTimeout(openTimer)
  window.clearTimeout(closeTimer)
}
export function closeHelp() {
  clearTimers()
  useHelpUi.setState({ open: null })
}

function anchorOf(el: Element): Anchor {
  // A group of controls that a card for one of them mustn't cover.
  const r = (el.closest('[data-help-beside]') ?? el).getBoundingClientRect()
  // Controls in the sidebar open their card just past the sidebar's edge, over the viewport.
  const aside = el.closest('aside')?.getBoundingClientRect()
  return { left: r.left, right: aside && window.innerWidth >= 768 ? aside.right : r.right, top: r.top, bottom: r.bottom }
}

/** Pointer handlers that open a topic's card on hover. Spread them on the element the card explains. */
export function helpHover(id: HelpId | undefined) {
  if (!id) return {}
  return {
    onPointerEnter: (e: RPointerEvent<Element>) => {
      if (e.pointerType !== 'mouse' || !useStore.getState().helpTips) return
      const el = e.currentTarget
      clearTimers()
      const current = useHelpUi.getState().open
      if (current?.id === id) return
      openTimer = window.setTimeout(
        () => useHelpUi.setState({ open: { id, anchor: anchorOf(el), sheet: false } }),
        current ? SWAP_DELAY : OPEN_DELAY,
      )
    },
    onPointerLeave: () => {
      window.clearTimeout(openTimer)
      if (useHelpUi.getState().open?.sheet) return
      closeTimer = window.setTimeout(() => useHelpUi.setState({ open: null }), CLOSE_GRACE)
    },
    // Using the control hides its card, as a tooltip would.
    onPointerDown: () => {
      if (!useHelpUi.getState().open?.sheet) closeHelp()
    },
  }
}

/**
 * The ⓘ button: always shown on touch screens; on a desktop it stays hidden until it gets keyboard focus, so
 * keyboard users can open the card too.
 */
export function HelpInfo({ id }: { id: HelpId }) {
  const on = useStore((s) => s.helpTips)
  if (!on) return null
  return (
    <button
      type="button"
      aria-label={`About ${HELP[id].title}`}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        clearTimers()
        const touch = window.matchMedia('(hover: none)').matches
        useHelpUi.setState({ open: { id, anchor: anchorOf(e.currentTarget), sheet: touch } })
      }}
      className="help-info inline-flex shrink-0 items-center justify-center rounded-full text-muted hover:text-accent focus-visible:text-accent"
    >
      <Info size={12} />
    </button>
  )
}

/** A label (or any inline content) that explains itself: hover opens the card, ⓘ on touch. */
export function HelpTip({ id, children, className = '' }: { id?: HelpId; children: ReactNode; className?: string }) {
  if (!id) return <>{children}</>
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`} {...helpHover(id)}>
      {children}
      <HelpInfo id={id} />
    </span>
  )
}

const CARD_W = 340

/** The one card on screen. Mounted once, in App. */
export function HelpLayer() {
  const open = useHelpUi((s) => s.open)
  const setHelpTips = useStore((s) => s.setHelpTips)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [clipFailed, setClipFailed] = useState(false)

  useEffect(() => setClipFailed(false), [open?.id])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeHelp()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Beside the control (right of the sidebar), or below it when it sits in the top bar; kept on screen.
  useLayoutEffect(() => {
    if (!open || open.sheet || !ref.current) return setPos(null)
    const h = ref.current.offsetHeight
    const { anchor: a } = open
    const W = window.innerWidth
    const H = window.innerHeight
    let left: number
    let top: number
    if (a.top < 64) {
      left = Math.min(Math.max(8, (a.left + a.right) / 2 - CARD_W / 2), W - CARD_W - 8)
      top = a.bottom + 8
    } else {
      left = a.right + 12 + CARD_W <= W - 8 ? a.right + 12 : Math.max(8, a.left - CARD_W - 12)
      top = Math.min(Math.max(8, a.top - 12), H - h - 8)
    }
    setPos({ left, top })
  }, [open, clipFailed])

  if (!open) return null
  const t = HELP[open.id] as { title: string; body: string; clip?: boolean }
  const hasClip = t.clip && !clipFailed

  const card = (
    <div
      ref={ref}
      role="dialog"
      aria-label={t.title}
      onPointerEnter={() => window.clearTimeout(closeTimer)}
      onPointerLeave={() => {
        if (!open.sheet) closeTimer = window.setTimeout(() => useHelpUi.setState({ open: null }), CLOSE_GRACE)
      }}
      className={
        open.sheet
          ? 'fixed inset-x-0 bottom-0 z-[60] mx-auto max-w-md rounded-t-2xl border border-line bg-panel p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl'
          : 'fixed z-[60] rounded-xl border border-line bg-panel p-3 shadow-2xl'
      }
      style={open.sheet ? undefined : { width: CARD_W, left: pos?.left ?? -9999, top: pos?.top ?? 0 }}
    >
      <div className="mb-2 flex items-start gap-2">
        <h3 className="flex-1 text-[13px] font-semibold tracking-tight">{t.title}</h3>
        {open.sheet && (
          <button type="button" aria-label="Close" onClick={closeHelp} className="text-muted hover:text-fg">
            <X size={16} />
          </button>
        )}
      </div>
      {hasClip && (
        <video
          key={open.id}
          src={clipUrl(open.id, 'mp4')}
          poster={clipUrl(open.id, 'jpg')}
          autoPlay
          muted
          loop
          playsInline
          onError={() => setClipFailed(true)}
          className="mb-2.5 aspect-[3/2] w-full rounded-lg bg-[#0b0b0d] object-cover"
        />
      )}
      <p className="text-[12px] leading-snug text-fg/85">{t.body}</p>
      <div className="mt-3 flex items-center justify-between text-[11px]">
        <a href={docsUrl(open.id)} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
          Learn more →
        </a>
        <button
          type="button"
          className="text-muted hover:text-fg"
          onClick={() => {
            setHelpTips(false)
            closeHelp()
          }}
        >
          Hide tips
        </button>
      </div>
    </div>
  )

  return createPortal(
    open.sheet ? (
      <>
        <div className="fixed inset-0 z-[59] bg-black/30" onClick={closeHelp} />
        {card}
      </>
    ) : (
      card
    ),
    document.body,
  )
}
