import { ArrowRight, FilePlus2, MousePointer2, Play, Save, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { changelogAnchor, WHATS_NEW } from '../help/whatsNew'
import { clipUrl, docsPageUrl } from '../help/topics'
import { APP_VERSION } from '../version'
import { DAY_MS, HAD_SAVED_WORK, useStore } from '../state/store'
import { saveSession } from './files'

/**
 * The welcome screen, on every visit unless snoozed for a day: continue or start afresh, the process at a glance,
 * the hover help, what's new. The About box (ⓘ) can show it again.
 */
export function Welcome() {
  const open = useStore((s) => s.welcomeOpen)
  if (!open) return null
  return <WelcomeDialog />
}

function WelcomeDialog() {
  const name = useStore((s) => s.project.name)
  const helpTips = useStore((s) => s.helpTips)
  const { setWelcomeOpen, setWelcomeSnoozeUntil, setHelpTips } = useStore.getState()
  const [snooze, setSnooze] = useState(() => useStore.getState().welcomeSnoozeUntil > Date.now())
  // A first visit has nothing to continue.
  const [returning] = useState(HAD_SAVED_WORK)
  const base = import.meta.env.BASE_URL

  const close = () => {
    setWelcomeSnoozeUntil(snooze ? Date.now() + DAY_MS : 0)
    setWelcomeOpen(false)
  }
  const startNew = () => {
    const s = useStore.getState()
    s.newProject()
    s.setSidebarTab('start')
    close()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/40 p-3 backdrop-blur-[2px]" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to Mud Box"
        className="w-full max-w-[580px] overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Branding */}
        <div className="flex items-center gap-3 px-5 pb-3 pt-5">
          <img src={`${base}icon.svg`} alt="" className="h-11 w-11 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-semibold leading-tight tracking-tight">
              Welcome to Mud Box
            </div>
            <div className="mt-0.5 text-xs text-muted">Turn a pot into a plaster mould, with a box you can 3D print</div>
          </div>
          <span className="shrink-0 text-right text-[10px] leading-tight text-muted">v{APP_VERSION}</span>
        </div>

        {/* The process at a glance */}
        <div className="relative mx-5 overflow-hidden rounded-xl bg-[#0b0b0d]">
          <video
            className="block aspect-video w-full"
            src={clipUrl('welcome.overview', 'mp4')}
            poster={clipUrl('welcome.overview', 'jpg')}
            autoPlay
            muted
            loop
            playsInline
          />
        </div>
        <div className="mx-5 mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted">From cup to plaster mould</span>
          <a href={docsPageUrl('getting-started')} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            <Play size={12} /> Your first mould guide
          </a>
        </div>

        <div className="mt-4 grid gap-3 px-5 sm:grid-cols-2">
          <HoverHelpBox helpTips={helpTips} onTurnOn={() => setHelpTips(true)} />
          {/* What's new */}
          <div className="rounded-xl border border-line bg-panel-2/60 p-3 text-xs leading-relaxed">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <Sparkles size={13} className="text-accent" /> New in {WHATS_NEW.version}
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-muted">
              {WHATS_NEW.bullets.slice(0, 3).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <a href={docsPageUrl(`changelog#${changelogAnchor(WHATS_NEW.version)}`)} target="_blank" rel="noreferrer" className="mt-1 inline-block font-medium text-accent hover:underline">
              Full changelog →
            </a>
          </div>
        </div>

        {/* Continue or start afresh */}
        <div className="mt-4 flex flex-col gap-2 border-t border-line px-5 py-4 sm:flex-row sm:items-center">
          {returning ? (
            <>
              <button type="button" onClick={close} autoFocus className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-fg shadow-sm hover:brightness-110">
                <span className="truncate">Continue “{name || 'Untitled mould'}”</span>
              </button>
              <button type="button" onClick={startNew} className="flex items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 py-2.5 text-sm hover:bg-panel-2">
                <FilePlus2 size={15} /> Start a new mould
              </button>
            </>
          ) : (
            <button type="button" onClick={close} autoFocus className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-fg shadow-sm hover:brightness-110">
              Get started <ArrowRight size={15} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-4 text-[11px] text-muted">
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--color-accent)]" checked={snooze} onChange={(e) => setSnooze(e.target.checked)} />
            Don’t show this for 24 hours
          </label>
          {returning && (
            <span className="flex items-center gap-1">
              <button type="button" onClick={saveSession} className="flex items-center gap-1 hover:text-fg hover:underline">
                <Save size={12} /> Save current design first
              </button>
              <span className="opacity-60">· a new mould can be undone with ⌘Z / Ctrl+Z</span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Tells you about the hover cards; hovering it (or tapping, on a phone) answers "Yes, like that!" and plays a little
 * demo of the pointer resting on a control and its card opening.
 */
function HoverHelpBox({ helpTips, onTurnOn }: { helpTips: boolean; onTurnOn: () => void }) {
  const [demo, setDemo] = useState(false)
  return (
    <div
      className="relative min-h-[132px] rounded-xl border border-line bg-panel-2/60 p-3 text-xs leading-relaxed transition-colors hover:border-accent/60"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setDemo(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setDemo(false)}
      onClick={() => setDemo((d) => !d)}
    >
      {!demo ? (
        <>
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <MousePointer2 size={13} className="text-accent" /> Help on every control
          </div>
          <span className="text-muted">Hover over any control for a moment to see what it does, often with a short clip, and a link to the docs. On a phone, tap the ⓘ.</span>
          {!helpTips && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onTurnOn()
              }}
              className="mt-1.5 block font-medium text-accent hover:underline"
            >
              Help cards are off: turn them on
            </button>
          )}
        </>
      ) : (
        <>
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-accent">
            <MousePointer2 size={13} /> Yes, like that!
          </div>
          <HoverDemo />
        </>
      )}
    </div>
  )
}

/** A mock slider: the pointer glides onto it, rests, and its help card opens. Loops (CSS, index.css). */
function HoverDemo() {
  return (
    <div className="relative h-[86px] select-none" aria-hidden>
      <div className="flex items-center gap-2 rounded-md px-1 py-0.5 text-[11px]">
        <span className="w-[62px] text-muted">Well height</span>
        <span className="relative h-1 flex-1 rounded-full bg-line">
          <span className="absolute inset-y-0 left-0 w-[45%] rounded-full bg-accent" />
          <span className="absolute left-[45%] top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-panel" />
        </span>
        <span className="w-8 text-right tabular-nums">15 mm</span>
      </div>
      <div className="hover-demo-card absolute left-6 top-6 flex w-[196px] gap-2 rounded-lg border border-line bg-panel p-1.5 shadow-xl">
        <video className="h-[46px] w-[69px] shrink-0 rounded bg-black object-cover" src={clipUrl('mould.slipWell', 'mp4')} poster={clipUrl('mould.slipWell', 'jpg')} autoPlay muted loop playsInline />
        <div className="min-w-0 text-[10px] leading-snug">
          <div className="font-semibold">Well height</div>
          <div className="text-muted">Space above the rim for spare slip.</div>
          <div className="font-medium text-accent">Learn more →</div>
        </div>
      </div>
      <MousePointer2 size={18} strokeWidth={1.5} className="hover-demo-pointer absolute left-0 top-0 fill-white text-black drop-shadow" />
    </div>
  )
}
