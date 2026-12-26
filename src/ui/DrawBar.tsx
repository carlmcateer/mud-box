/** The Profile view's floating bars: one for whatever is picked, and one along the bottom for the drawing aids. */
import { ChevronDown, AlignCenterHorizontal, AlignCenterVertical, AlignVerticalSpaceAround, Crosshair, Eye, EyeOff, Grid3x3, Keyboard, Lock, Magnet, Maximize, Plus, RotateCcw, Ruler, Slash, Spline, Trash2, Unlock } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { MAX_CORNER, clearHandles, insertNode, isEnd, isStraight, setKind, setStraight, spaceEvenly, splitStretch, type Corner, type CurveNode } from '../core/curve'
import { GUIDE_FROM, guideRefs, measureFrom } from '../core/guides'
import { POINTS } from '../core/defaults'
import { CURVE_LIMITS, type CurveId } from '../core/pot'
import type { Guide, PointKind } from '../core/types'
import type { HelpId } from '../help/topics'
import { GRID_LIMITS, GRID_SIZES, useStore } from '../state/store'
import { helpHover } from './HelpCard'

const round = (v: number) => Math.round(v * 100) / 100

const shown = (v: number | null) => (v === null ? '' : String(round(v)))

/** A small number box. What you type counts on Enter, or when you leave it. `value` is null when several things differ. */
export function Mini({ label, name, value, onChange, min = -500, max = 500, unit, focus, wide, disabled, usual, onDone }: { label: string; /** For screen readers, when there is no label to see. */ name?: string; value: number | null; disabled?: boolean; /** Values to offer in a list beside the box. Any other can still be typed. */ usual?: number[]; onChange: (v: number) => void; min?: number; max?: number; unit?: string; focus?: boolean; wide?: boolean; onDone?: () => void }) {
  const [text, setText] = useState(shown(value))
  const typing = useRef(false)
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!typing.current) setText(shown(value))
  }, [value])
  useEffect(() => {
    if (focus) box.current?.select()
  }, [focus])
  const commit = () => {
    const v = Number(text.replace(',', '.'))
    if (typing.current && text.trim() !== '' && Number.isFinite(v)) onChange(Math.min(Math.max(v, min), max))
    typing.current = false
    setText(shown(value))
  }
  return (
    <label className={`flex items-center gap-1 text-[11px] text-muted ${disabled ? 'opacity-40' : ''}`}>
      {label}
      <input
        ref={box}
        aria-label={name}
        disabled={disabled}
        placeholder={value === null ? 'mixed' : undefined}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          typing.current = true
          setText(e.target.value)
        }}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit()
            e.currentTarget.blur()
            onDone?.()
          }
          if (e.key === 'Escape') {
            typing.current = false
            setText(shown(value))
            e.currentTarget.blur()
            onDone?.()
          }
        }}
        className={`${wide ? 'w-16' : 'w-12'} rounded-md border border-line bg-panel-2 px-1.5 py-0.5 text-right text-xs tabular-nums text-fg outline-none focus:border-accent`}
      />
      {unit}
      {usual && (
        <span className="relative -ml-0.5 grid h-5 w-4 place-items-center rounded hover:bg-panel-2 hover:text-fg">
          <ChevronDown size={12} />
          <select aria-label={`Usual sizes for ${(name ?? label).toLowerCase()}`} disabled={disabled} value="" onChange={(e) => onChange(Number(e.target.value))} className="absolute inset-0 cursor-pointer opacity-0">
            <option value="" disabled hidden />
            {usual.map((v) => (
              <option key={v} value={v}>
                {v} {unit}
              </option>
            ))}
          </select>
        </span>
      )}
    </label>
  )
}

const CORNERS = [1, 2, 3, 5, 10, 20]
/** The radius of every rounded point given: any size, typed or from the list. */
function CornerBox({ curve, nodes, picks, corners }: { curve: CurveId; nodes: CurveNode[]; picks: number[]; corners: Map<number, Corner> }) {
  const round_ = picks.filter((i) => nodes[i]?.kind === 'rounded' && !isEnd(nodes, i))
  if (round_.length === 0) return null
  const [first] = round_
  const same = round_.every((i) => nodes[i].cornerRadius === nodes[first].cornerRadius)
  const fits = Math.min(...round_.map((i) => corners.get(i)?.radius ?? Infinity))
  const tight = round_.some((i) => (corners.get(i)?.radius ?? Infinity) < nodes[i].cornerRadius - 0.05)
  return (
    <>
      <Mini label="Corner" name="Corner radius" unit="mm" usual={CORNERS} value={same ? nodes[first].cornerRadius : null} min={0} max={MAX_CORNER} onChange={(cornerRadius) => useStore.getState().editCurve(curve, (n) => n.map((q, k) => (round_.includes(k) ? { ...q, cornerRadius } : q)))} />
      {tight && <span className="text-[10px] text-warn">only {fits.toFixed(1)} fits</span>}
    </>
  )
}

function Tool({ title, onClick, on, disabled, help, children }: { title: string; onClick: () => void; on?: boolean; disabled?: boolean; help?: HelpId; children: ReactNode }) {
  return (
    <button
      type="button"
      title={help ? undefined : title}
      aria-label={title}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      {...helpHover(help)}
      className={`flex h-7 min-w-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs transition disabled:opacity-35 ${on ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-panel-2 hover:text-fg'}`}
    >
      {children}
    </button>
  )
}
const Gap = () => <span className="mx-0.5 h-5 w-px bg-line" />

/** The shape of a sharp, rounded or smooth point. */
function KindIcon({ kind }: { kind: PointKind }) {
  const d = { sharp: 'M2 13V3H12', rounded: 'M2 13V8Q2 3 7 3H12', smooth: 'M2 13C2 6 7 3 13 3' }[kind]
  return (
    <svg width={15} height={15} viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
      <path d={d} />
    </svg>
  )
}
const KINDS: { kind: PointKind; label: string }[] = [
  { kind: 'sharp', label: 'Sharp' },
  { kind: 'rounded', label: 'Rounded' },
  { kind: 'smooth', label: 'Smooth' },
]

/** Sharp, Rounded or Smooth, for every point given. Ends have no kind. */
export function KindPicker({ nodes, picks, labels = false, edit }: { /** Changes the curve. */ edit: (change: (nodes: CurveNode[]) => CurveNode[]) => void; nodes: CurveNode[]; picks: number[]; labels?: boolean }) {
  const inner = picks.filter((i) => !isEnd(nodes, i))
  if (inner.length === 0) return null
  return (
    <span className="flex" role="group" aria-label="Kind of point">
      {KINDS.map(({ kind, label }) => (
        <Tool key={kind} title={label} help="draw.kind" on={inner.every((i) => nodes[i].kind === kind)} onClick={() => edit((n) => setKind(n, picks, kind))}>
          <KindIcon kind={kind} /> {labels && label}
        </Tool>
      ))}
    </span>
  )
}

/** One point's radius from the axis. The foot and the rim can't be too narrow for the mould's own parts. */
export const leastRadius = (curve: CurveId, nodes: CurveNode[], i: number) => (curve === 'outline' && isEnd(nodes, i) ? POINTS.endRadius : 0.5)

export interface PickInfo {
  curve: CurveId
  nodes: CurveNode[]
  corners: Map<number, Corner>
  /** Where the pointer was for a right-click, in the drawing and along the stretch. */
  at: { x: number; y: number; t: number } | null
}

/** What you can do with whatever is picked. */
export function PickBar({ curve, nodes, corners, at, typeGuide, onAdded, onFit, ref }: PickInfo & { typeGuide: boolean; onAdded: () => void; onFit: () => void; ref: Ref<HTMLDivElement> }) {
  const { picked, pickedStretch, pickedGuide } = useStore()
  const guides = useStore((s) => s.project.guides)
  const { editCurve, deletePicked, removeGuide, pick, addGuide } = useStore.getState()
  const guide = guides.find((g) => g.id === pickedGuide)
  const bin = (what: string, run = deletePicked, disabled = false) => (
    <Tool title={`Delete ${what}`} onClick={run} disabled={disabled}>
      <Trash2 size={14} />
    </Tool>
  )
  let content: ReactNode = null
  if (guide) content = <GuideTools guide={guide} focus={typeGuide} bin={bin('this guide', () => removeGuide(guide.id))} />
  else if (picked.length === 1 && nodes[picked[0]]) {
    const i = picked[0]
    const node = nodes[i]
    const set = (patch: Partial<CurveNode>) => editCurve(curve, (n) => n.map((q, k) => (k === i ? { ...q, ...patch } : q)))
    const byHand = node.handleIn || node.handleOut
    content = (
      <>
        <KindPicker edit={(change) => editCurve(curve, change)} nodes={nodes} picks={picked} />
        <CornerBox curve={curve} nodes={nodes} picks={picked} corners={corners} />
        {byHand && (
          <Tool title="Automatic curve: forget the handles set by hand" onClick={() => editCurve(curve, (n) => clearHandles(n, [i]))}>
            <RotateCcw size={13} /> Auto
          </Tool>
        )}
        {!isEnd(nodes, i) && <Gap />}
        {/* The handle's ends are on the wall, wherever that is. */}
        {!(curve === 'handle' && isEnd(nodes, i)) && <Mini label="R" value={node.x} min={leastRadius(curve, nodes, i)} max={200} onChange={(x) => set({ x })} />}
        {(i > 0 || curve === 'handle') && <Mini label="Z" value={node.y} min={0} max={300} onChange={(y) => set({ y })} />}
        <Gap />
        {bin('this point', undefined, nodes.length <= CURVE_LIMITS[curve].min)}
      </>
    )
  } else if (picked.length > 1) {
    const at = picked.filter((i) => nodes[i])
    const mean = (k: 'x' | 'y') => at.reduce((sum, i) => sum + nodes[i][k], 0) / at.length
    const line = (k: 'x' | 'y') => editCurve(curve, (n) => n.map((q, i) => (at.includes(i) ? { ...q, [k]: round(mean(k)) } : q)))
    content = (
      <>
        <span className="px-1 text-[11px] text-muted">{at.length} points</span>
        <KindPicker edit={(change) => editCurve(curve, change)} nodes={nodes} picks={at} />
        <CornerBox curve={curve} nodes={nodes} picks={at} corners={corners} />
        <Gap />
        <Tool title="Same radius: line them up above each other" onClick={() => line('x')}>
          <AlignCenterVertical size={14} />
        </Tool>
        <Tool title="Same height: line them up level" onClick={() => line('y')}>
          <AlignCenterHorizontal size={14} />
        </Tool>
        <Tool title="Space their heights evenly" disabled={at.length < 3} onClick={() => editCurve(curve, (n) => spaceEvenly(n, at))}>
          <AlignVerticalSpaceAround size={14} />
        </Tool>
        <Gap />
        {bin('these points', undefined, nodes.length - at.length < CURVE_LIMITS[curve].min)}
      </>
    )
  } else if (pickedStretch !== null && nodes[pickedStretch + 1]) {
    const straight = isStraight(nodes, pickedStretch)
    content = (
      <>
        <Tool title="Make it straight" on={straight} onClick={() => !straight && editCurve(curve, (n) => setStraight(n, pickedStretch, true))}>
          <Slash size={13} /> Straight
        </Tool>
        <Tool title="Make it curved" on={!straight} onClick={() => straight && editCurve(curve, (n) => setStraight(n, pickedStretch, false))}>
          <Spline size={13} /> Curved
        </Tool>
        <Gap />
        <Tool
          title="Add a point here"
          onClick={() => {
            editCurve(curve, (n) => splitStretch(n, pickedStretch, at?.t ?? 0.5), [pickedStretch + 1])
            onAdded()
          }}
        >
          <Plus size={14} /> Point
        </Tool>
      </>
    )
  } else if (at) {
    content = (
      <>
        <Tool
          title="Add a point here"
          onClick={() => {
            const added = insertNode(nodes, Math.abs(at.x), at.y)
            editCurve(curve, () => added.nodes, [added.at])
            onAdded()
          }}
        >
          <Plus size={14} /> Point
        </Tool>
        <Tool title="Select every point" onClick={() => pick(curve, nodes.map((_, i) => i))}>
          Select all
        </Tool>
        <Gap />
        <Tool title="Add a level guide here" onClick={() => addGuide({ kind: 'height', from: 'base', distance: round(at.y), degrees: 0, asDiameter: false })}>
          Level guide
        </Tool>
        <Tool title="Add an upright guide here" onClick={() => addGuide({ kind: 'radius', from: 'base', distance: round(Math.abs(at.x)), degrees: 0, asDiameter: false })}>
          Upright guide
        </Tool>
        <Gap />
        <Tool title="Fit the whole pot in the view" onClick={onFit}>
          <Maximize size={13} /> Fit
        </Tool>
      </>
    )
  }
  if (!content) return null
  return (
    <div ref={ref} role="toolbar" aria-label="What is selected" className="absolute left-0 top-0 z-10 flex max-w-[calc(100%-16px)] flex-wrap items-center gap-1 rounded-lg border border-line bg-panel px-1.5 py-1 shadow-lg" onContextMenu={(e) => e.preventDefault()}>
      {content}
    </div>
  )
}

const FROM_LABEL: Record<Guide['kind'], Record<string, string>> = {
  height: { base: 'the table', rim: 'the rim' },
  radius: { base: 'the middle', foot: 'the foot’s edge', rim: 'the rim’s edge' },
  angle: { foot: 'the foot’s edge', rim: 'the rim’s edge' },
}
/** What a guide is measured from, in words. Guides have the number of their place in the list. */
const fromLabel = (g: Guide, guides: Guide[]) => FROM_LABEL[g.kind][g.from] ?? `guide ${guides.findIndex((o) => o.id === g.from) + 1}`

/** A guide's dimension, as it reads beside its line. */
export function guideLabel(g: Guide, guides: Guide[]): string {
  const mm = round(Math.abs(g.distance))
  if (g.kind === 'angle') return `${round(g.degrees)}° from ${fromLabel(g, guides)}${mm ? ` ${g.distance < 0 ? '−' : '+'}${mm}` : ''}`
  if (g.kind === 'radius' && g.from === 'base') return g.asDiameter ? `Ø ${round(mm * 2)}` : `R ${mm}`
  if (g.from === 'base') return `Z ${round(g.distance)}`
  const way = g.kind === 'height' ? (g.distance < 0 ? 'below' : 'above') : g.distance < 0 ? 'inside' : 'outside'
  return `${mm} ${way} ${fromLabel(g, guides)}`
}

function GuideTools({ guide: g, focus, bin }: { guide: Guide; focus: boolean; bin: ReactNode }) {
  const guides = useStore((s) => s.project.guides)
  const { setGuide } = useStore.getState()
  const diameter = g.kind === 'radius' && g.from === 'base' && g.asDiameter
  const others = guides.filter((o) => g.kind !== 'angle' && o.kind === g.kind && o.id !== g.id)
  const refs = guideRefs(useStore.getState().project.pot.points)
  return (
    <>
      <span className="px-1 text-[11px] font-medium text-fg">Guide {guides.indexOf(g) + 1}</span>
      {g.kind === 'angle' && <Mini label="Lean" unit="°" focus={focus} value={g.degrees} min={-89} max={89} onChange={(degrees) => setGuide(g.id, { degrees })} />}
      <Mini key={String(diameter)} label={g.kind === 'angle' ? 'Shift' : diameter ? 'Ø' : ''} unit="mm" wide focus={focus && g.kind !== 'angle'} value={diameter ? g.distance * 2 : g.distance} onChange={(v) => setGuide(g.id, { distance: diameter ? v / 2 : v })} />
      <label className="flex items-center gap-1 text-[11px] text-muted">
        from
        <select value={g.from} onChange={(e) => setGuide(g.id, measureFrom(g, e.target.value, guides, refs))} className="rounded-md border border-line bg-panel-2 px-1 py-0.5 text-xs text-fg outline-none focus:border-accent">
          {GUIDE_FROM[g.kind].map((from) => (
            <option key={from} value={from}>
              {FROM_LABEL[g.kind][from]}
            </option>
          ))}
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              guide {guides.indexOf(o) + 1} ({guideLabel(o, guides)})
            </option>
          ))}
        </select>
      </label>
      {g.kind === 'radius' && g.from === 'base' && (
        <Tool title="Show it as a diameter" on={g.asDiameter} onClick={() => setGuide(g.id, { asDiameter: !g.asDiameter })}>
          Ø
        </Tool>
      )}
      <Gap />
      {bin}
    </>
  )
}

const KEYS: [string, string][] = [
  ['Click or drag a box', 'Select points (Shift adds)'],
  ['Double-click', 'Add a point'],
  ['Alt-click a point', 'Sharp, rounded or smooth'],
  ['Alt-drag a point', 'Corner radius, or how full the curve is'],
  ['Alt-drag the line', 'Bend it'],
  ['Shift while dragging', 'Keep level or upright'],
  ['⌘ or Ctrl while dragging', 'No snapping'],
  ['Arrow keys', 'Move 0.5 mm (Shift: 5 mm)'],
  ['Click a coloured arrow', 'Type a distance'],
  ['Scroll or pinch', 'Zoom'],
  ['Space and drag', 'Move the view'],
  ['Right-click', 'Options for what is there'],
]

/** Snapping, guides and the view, along the bottom. */
export function DraftingBar({ onFit, moved, onCloseUp }: { onFit: () => void; moved: boolean; onCloseUp: (() => void) | null }) {
  const d = useStore((s) => s.drafting)
  const guides = useStore((s) => s.project.guides)
  const { setDrafting, addGuide, clearGuides } = useStore.getState()
  const [open, setOpen] = useState<'keys' | 'guides' | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && setOpen(null)
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [open])
  const pop = 'absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-lg border border-line bg-panel p-2 shadow-lg'
  return (
    <div ref={panel} className="absolute bottom-2 left-1/2 z-10 w-max max-w-[calc(100%-44px)] -translate-x-1/2">
      {open === 'keys' && (
        <dl className={`${pop} grid w-max max-w-[92vw] grid-cols-[auto_auto] gap-x-4 gap-y-1 p-3 text-[11px]`}>
          {KEYS.map(([key, what]) => (
            <div key={key} className="contents">
              <dt className="font-medium">{key}</dt>
              <dd className="text-muted">{what}</dd>
            </div>
          ))}
        </dl>
      )}
      {open === 'guides' && (
        <div className={`${pop} flex flex-col items-stretch gap-0.5`}>
          <p className="max-w-52 px-1.5 pb-1 text-[11px] text-muted">Drag a guide out of a ruler, or back onto it to delete it.</p>
          <Tool title="Add an angled guide" onClick={() => addGuide({ kind: 'angle', from: 'foot', distance: 0, degrees: 3, asDiameter: false }) && (setDrafting({ guidesShown: true }), setOpen(null))}>
            <Slash size={13} /> Add an angled guide
          </Tool>
          <Tool title="Show or hide the guides" onClick={() => setDrafting({ guidesShown: !d.guidesShown })}>
            {d.guidesShown ? <EyeOff size={13} /> : <Eye size={13} />} {d.guidesShown ? 'Hide guides' : 'Show guides'}
          </Tool>
          <Tool title="Lock or unlock the guides" onClick={() => setDrafting({ guidesLocked: !d.guidesLocked })}>
            {d.guidesLocked ? <Unlock size={13} /> : <Lock size={13} />} {d.guidesLocked ? 'Unlock guides' : 'Lock guides'}
          </Tool>
          <Tool title="Delete every guide" disabled={guides.length === 0} onClick={clearGuides}>
            <Trash2 size={13} /> Clear guides
          </Tool>
        </div>
      )}
      <div role="toolbar" aria-label="Drawing aids" className="flex items-center gap-0.5 rounded-lg border border-line bg-panel/95 px-1 py-0.5 shadow-sm backdrop-blur">
        <Tool title="Snap to the grid" help="draw.grid" on={d.grid} onClick={() => setDrafting({ grid: !d.grid })}>
          <Grid3x3 size={14} /> <span className="hidden sm:inline">Grid</span>
        </Tool>
        <Mini label="" name="Grid step" unit="mm" usual={GRID_SIZES} disabled={!d.grid} value={d.gridSize} min={GRID_LIMITS.min} max={GRID_LIMITS.max} onChange={(gridSize) => setDrafting({ gridSize })} />
        <Tool title="Line up with other points" help="draw.align" on={d.align} onClick={() => setDrafting({ align: !d.align })}>
          <Magnet size={14} /> <span className="hidden sm:inline">Align</span>
        </Tool>
        <Tool title="Guides" help="draw.guides" on={open === 'guides'} onClick={() => setOpen(open === 'guides' ? null : 'guides')}>
          <Ruler size={14} /> <span className="hidden sm:inline">Guides{guides.length > 0 && ` (${guides.length}${d.guidesShown ? '' : ', hidden'})`}</span>
        </Tool>
        <Gap />
        <Tool title="Fit the whole pot in the view" help="draw.zoom" on={false} disabled={!moved} onClick={onFit}>
          <Maximize size={14} /> <span className="hidden sm:inline">Fit</span>
        </Tool>
        {onCloseUp && (
          <Tool title="Foot close-up" help="view.closeUp" onClick={onCloseUp}>
            <Crosshair size={14} /> <span className="hidden sm:inline">Foot</span>
          </Tool>
        )}
        <Tool title="Mouse and keyboard shortcuts" on={open === 'keys'} onClick={() => setOpen(open === 'keys' ? null : 'keys')}>
          <Keyboard size={14} />
        </Tool>
      </div>
    </div>
  )
}
