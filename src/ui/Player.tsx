import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

export const CARD = 'rounded-xl border border-line bg-panel/90 px-3 py-2 text-xs shadow-sm backdrop-blur'

/** Playback from 0 to 1 over `duration` ms. */
export function usePlayback(duration: number) {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const step = Math.max(0, now - last) / duration
      last = now
      setT((was) => Math.min(1, was + step))
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, duration])
  useEffect(() => {
    if (t >= 1) setPlaying(false)
  }, [t])
  return {
    t,
    playing,
    toggle: () => {
      if (!playing && t >= 1) setT(0)
      setPlaying(!playing)
    },
    /** Stops, and goes to a moment. */
    seek: (to: number) => {
      setPlaying(false)
      setT(Math.min(1, Math.max(0, to)))
    },
  }
}

/** Play, scrub and, given where the steps start, skip between them. The children are the line underneath. */
export function PlayerBar({ playback: { t, playing, toggle, seek }, label, step, starts, children }: { playback: ReturnType<typeof usePlayback>; label: string; step: string; starts?: number[]; children: ReactNode }) {
  const small = 'grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:text-fg disabled:opacity-30'
  const before = starts?.filter((s) => s < t - 0.004).pop()
  const after = starts?.find((s) => s > t + 0.0005)
  return (
    <div className={`w-full max-w-md space-y-1.5 ${CARD}`}>
      <div className="flex items-center gap-2">
        {starts && (
          <button type="button" className={small} aria-label="Previous step" disabled={before === undefined} onClick={() => seek(before!)}>
            <SkipBack size={14} />
          </button>
        )}
        <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        {starts && (
          <button type="button" className={small} aria-label="Next step" disabled={t >= 1} onClick={() => seek(after ?? 1)}>
            <SkipForward size={14} />
          </button>
        )}
        <input type="range" aria-label={label} aria-valuetext={`${Math.round(t * 100)}%: ${step}`} min={0} max={1} step={0.001} value={t} onChange={(e) => seek(Number(e.target.value))} className="ml-1 min-w-0 flex-1 accent-accent" />
      </div>
      {children}
    </div>
  )
}
