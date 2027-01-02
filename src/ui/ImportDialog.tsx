import { Box, FlipVertical2, Loader2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { boundsOf, guessScale, guessUp, placeModel, UNITS, UP_AXES, type UpAxis } from '../import/mesh'
import { useStore } from '../state/store'
import { Button, Row, Segmented } from './controls'
import { prepareModel } from './importModel'
import { Scene } from './Scene'
import { useGeometry } from './geometry'
import type { MeshArrays } from '../core/types'

/** Shows what is in an STL or STEP file, to say which way is up and how big it is before a mould is made of it. */
export function ImportDialog() {
  const raw = useStore((s) => s.pendingModel)
  return raw ? <Dialog key={raw.name} /> : null
}

function Dialog() {
  const raw = useStore((s) => s.pendingModel)!
  const { setPendingModel, importPot, notify } = useStore.getState()
  const [up, setUp] = useState<UpAxis>(() => guessUp(raw))
  const [scale, setScale] = useState(() => guessScale(raw))
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const placed = useMemo(() => placeModel(raw, up, scale), [raw, up, scale])
  const { max } = useMemo(() => boundsOf(placed), [placed])
  const [width, depth, height] = [2 * max[0], 2 * max[1], max[2]]
  const axis = up.replace('-', '') as 'x' | 'y' | 'z'
  const box = useRef<HTMLDivElement>(null)
  const stop = useRef<(() => void) | null>(null)
  const close = () => {
    stop.current?.()
    setPendingModel(null)
  }
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => before?.focus?.()
  }, [])
  useEffect(() => setError(null), [up, scale])

  const confirm = async () => {
    setWorking(true)
    setError(null)
    const job = prepareModel(raw, up, scale, useStore.getState().project)
    stop.current = job.stop
    try {
      const { project, option, notes } = await job.done
      importPot(project)
      const kind = `${option.mouldType}${option.base ? ' with a base' : ''}`
      const why = option.verdict === 'works' ? `A ${kind} mould is the simplest that works.` : `No kind of mould is sure to let go of it. A ${kind} one comes closest.`
      notify({ kind: 'info', text: [why, ...notes].join(' ') })
      setPendingModel(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setWorking(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Import a shape"
        className="scroll-thin max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-panel p-5 shadow-2xl outline-none"
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          // The drawing's shortcuts, undo among them, must not reach the design behind this.
          e.stopPropagation()
        }}
      >
        <div className="mb-3 flex items-start gap-3">
          <div className="rounded-lg bg-accent-soft p-2 text-accent">
            <Box size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold">Import a shape</h2>
            <p className="truncate text-xs text-muted">{raw.name}</p>
          </div>
          <button type="button" aria-label="Cancel" onClick={close} className="rounded-md p-1 text-muted hover:bg-panel-2 hover:text-fg">
            <X size={16} />
          </button>
        </div>
        <div className="mb-3 h-56 overflow-hidden rounded-lg border border-line">
          <Scene center={[0, 0, height / 2]} size={Math.max(width, depth, height)} fitKey={`${up} ${scale}`} grid={false} cube={false}>
            {placed.map((mesh, i) => (
              <Body key={i} mesh={mesh} />
            ))}
          </Scene>
        </div>
        <div className="space-y-3">
          <Row label="This way up" help="import.up">
            <span className="flex gap-1.5">
              <Segmented<'x' | 'y' | 'z'> size="sm" value={axis} onChange={(a) => setUp(a)} options={(['z', 'y', 'x'] as const).map((a) => ({ value: a, label: a.toUpperCase() }))} />
              <Button title="Turn it upside down" onClick={() => setUp(UP_AXES.find((a) => a !== up && a.endsWith(axis))!)}>
                <FlipVertical2 size={14} />
              </Button>
            </span>
          </Row>
          {!raw.knowsUnits && (
            <Row label="Units in the file" help="import.units">
              <Segmented size="sm" value={String(scale)} onChange={(v) => setScale(Number(v))} options={UNITS.map((u) => ({ value: String(u.scale), label: u.label }))} />
            </Row>
          )}
          <p className="flex justify-between rounded-lg border border-line bg-panel-2 p-3 text-xs">
            <span className="text-muted">Size</span>
            <span className="font-medium tabular-nums">
              {width.toFixed(0)} × {depth.toFixed(0)} × {height.toFixed(0)} mm
            </span>
          </p>
          {error ? (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-2.5 text-xs leading-snug">
              {error}
            </p>
          ) : (
            <p className="text-[11px] leading-snug text-muted">The opening goes at the top. Only the outside is used, so it can be hollow or solid. This is taken as the size after firing. It replaces your pot, and undo brings that back.</p>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => void confirm()} disabled={working}>
            {working ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Finding a mould…
              </>
            ) : (
              'Import'
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

function Body({ mesh }: { mesh: MeshArrays }) {
  const geometry = useGeometry(mesh)
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#c9b79c" roughness={0.85} side={2} />
    </mesh>
  )
}
