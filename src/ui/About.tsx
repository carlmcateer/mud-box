import { useEffect, useState } from 'react'
import { BOOK, MAKERS, NOT_LINKED, type Credit } from '../help/credits'
import { docsPageUrl } from '../help/topics'
import { APP_VERSION } from '../version'
import { DAY_MS, useStore } from '../state/store'

const formatDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

const Name = ({ credit: { name, url } }: { credit: Credit }) =>
  url ? (
    <a href={url} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
      {name}
    </a>
  ) : (
    <span className="font-medium">{name}</span>
  )

function Acknowledgements({ onBack }: { onBack: () => void }) {
  return (
    <div className="text-left text-xs leading-relaxed">
      <div className="text-[15px] font-semibold tracking-tight">Acknowledgements</div>
      <p className="mt-3">
        <Name credit={BOOK} /> by {BOOK.by}
        <span className="block text-muted">{BOOK.for}</span>
      </p>
      <p className="mt-4 text-muted">The boxes were inspired by the work of:</p>
      <ul className="mt-1.5 space-y-2">
        {MAKERS.map((m) => (
          <li key={m.name}>
            <Name credit={m} />
            <span className="block text-muted">{m.for}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[11px] text-muted">{NOT_LINKED}</p>
      <button type="button" className="mt-4 font-medium text-accent hover:underline" onClick={onBack}>
        ← Back
      </button>
    </div>
  )
}

/** Minimal About card: name, designer, version, last updated, and who it learned from. */
export function About({ onClose }: { onClose: () => void }) {
  const helpTips = useStore((s) => s.helpTips)
  const setHelpTips = useStore((s) => s.setHelpTips)
  const snoozeUntil = useStore((s) => s.welcomeSnoozeUntil)
  const { setWelcomeSnoozeUntil, setWelcomeOpen } = useStore.getState()
  const snoozed = snoozeUntil > Date.now()
  const docs = docsPageUrl()
  const [credits, setCredits] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-label="About Mud Box"
        className="w-[280px] rounded-2xl border border-line bg-panel px-6 py-7 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {credits ? (
          <Acknowledgements onBack={() => setCredits(false)} />
        ) : (
          <>
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="mx-auto mb-3 h-11 w-11 rounded-xl" />
            <div className="text-[15px] font-semibold tracking-tight">Mud Box</div>
            <div className="mt-1 text-xs text-muted">Designed by Carl McAteer</div>
            <div className="mt-5 text-[11px] leading-relaxed text-muted">
              Version {APP_VERSION}
              <br />
              Last updated {formatDate(__BUILD_DATE__)}
            </div>
            <div className="mt-5 flex flex-col items-center gap-2 border-t border-line pt-4 text-xs">
              <a href={docs} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
                Read the docs →
              </a>
              <label className="flex cursor-pointer items-center gap-2 text-muted">
                <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--color-accent)]" checked={helpTips} onChange={(e) => setHelpTips(e.target.checked)} />
                Show help cards on hover
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-muted">
                <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--color-accent)]" checked={!snoozed} onChange={(e) => setWelcomeSnoozeUntil(e.target.checked ? 0 : Date.now() + DAY_MS)} />
                Show welcome on start
              </label>
              {snoozed && <div className="-mt-1 text-[10.5px] text-muted/80">Hidden until {new Date(snoozeUntil).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</div>}
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={() => {
                  onClose()
                  setWelcomeOpen(true)
                }}
              >
                Show welcome screen
              </button>
              <button type="button" className="font-medium text-accent hover:underline" onClick={() => setCredits(true)}>
                Acknowledgements
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
