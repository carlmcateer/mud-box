/** The section of the cup's handle, cut across: one half to draw, and the other its mirror image. */
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { fitSection, sectionNodes, sectionPoints } from '../core/cupHandle'
import { handleOf, insertNode, isEnd, longestStretch, setHandle, splitStretch, stretches, type CurveNode, type Side } from '../core/curve'
import { CUP_HANDLE } from '../core/defaults'
import { useStore } from '../state/store'
import { Button, Hint } from './controls'
import { KindPicker } from './DrawBar'
import { HelpTip } from './HelpCard'

type XY = [number, number]
/** The drawing's size, px: room round the section for its points. */
const [WIDE, HIGH, ROOM] = [264, 170, 18]
const COLOR = '#8b5cf6'

export function SectionEditor() {
  const { section, middle } = useStore((s) => s.project.pot.handle)
  const { setCupHandle } = useStore.getState()
  const [picked, setPicked] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ i: number; side: Side | null; from: CurveNode[]; at: XY } | null>(null)
  const nodes = useMemo(() => sectionNodes(section), [section])
  const made = useMemo(() => fitSection(section), [section])
  const i = picked !== null && nodes[picked] ? picked : null
  /** px for 1% of half the width, and of half the thickness, so that it looks as wide as it will be. */
  const k = Math.min((WIDE - 2 * ROOM) / middle.width, (HIGH - 2 * ROOM) / middle.thickness)
  const [kx, ky] = [(k * middle.width) / 200, (k * middle.thickness) / 200]
  const px = ([x, y]: XY): XY => [WIDE / 2 + x * kx, HIGH / 2 - y * ky]
  const toSection = (e: { clientX: number; clientY: number }): XY => {
    const r = svg.current!.getBoundingClientRect()
    return [(((e.clientX - r.left) / r.width) * WIDE - WIDE / 2) / kx, (HIGH / 2 - ((e.clientY - r.top) / r.height) * HIGH) / ky]
  }
  const edit = (change: (nodes: CurveNode[]) => CurveNode[]) => {
    const now = change(sectionNodes(useStore.getState().project.pot.handle.section))
    if (now.length < CUP_HANDLE.section.min || now.length > CUP_HANDLE.section.max) return false
    const tidy = (v: number) => Math.round(v * 10) / 10
    setCupHandle({ section: sectionPoints(now).map((p) => ({ ...p, through: tidy(p.through), across: tidy(p.across) })) })
    return true
  }
  const grab = (e: PointerEvent<Element>, at: number, side: Side | null) => {
    if (e.button !== 0) return
    e.stopPropagation()
    svg.current!.setPointerCapture(e.pointerId)
    drag.current = { i: at, side, from: nodes, at: toSection(e) }
    setPicked(at)
  }
  const move = (e: PointerEvent<Element>) => {
    const d = drag.current
    if (!d) return
    const [x, y] = toSection(e)
    const n = d.from[d.i]
    if (d.side) return void edit(() => setHandle(d.from, d.i, d.side!, [x - n.x, y - n.y]))
    // The two ends are on the seam's own line, in the middle.
    if (isEnd(d.from, d.i)) return
    const to = { x: Math.min(Math.max(n.x + x - d.at[0], 0), 100), y: Math.min(Math.max(n.y + y - d.at[1], -100), 100) }
    edit(() => d.from.map((q, j) => (j === d.i ? { ...q, ...to } : q)))
  }
  const line = (points: XY[], sign: 1 | -1) => points.map(([x, y]) => px([sign * x, y]).map((v) => v.toFixed(2)).join(',')).join('L')
  const whole = `M${line(made.half.map(([x, y]) => [x * 100, y * 100]), 1)}L${line([...made.half].reverse().map(([x, y]) => [x * 100, y * 100]), -1)}Z`
  const drawn = stretches(nodes).map((s) => `M${px(s[0])}C${s.slice(1).map((p) => px(p as XY)).join(' ')}`).join('')
  const handles = i === null ? [] : (['in', 'out'] as const).flatMap((side) => {
    const next = side === 'out' ? i : i - 1
    if (next < 0 || next >= nodes.length - 1 || nodes[next].straight || (nodes[i].kind === 'rounded' && !isEnd(nodes, i))) return []
    const h = handleOf(nodes, i, side)
    return h ? [{ side, at: px([nodes[i].x + h[0], nodes[i].y + h[1]]) }] : []
  })
  return (
    <div className="rounded-lg border border-line bg-panel-2/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <HelpTip id="form.handleSection">
          <span className="text-xs font-semibold">{i === null ? 'Draw the section' : `Section point ${i + 1} of ${nodes.length}`}</span>
        </HelpTip>
        <div className="flex">
          <Button
            variant="ghost"
            title="Add a section point"
            disabled={nodes.length >= CUP_HANDLE.section.max}
            onClick={() => {
              const at = longestStretch(nodes)
              if (edit((n) => splitStretch(n, at, 0.5))) setPicked(at + 1)
            }}
          >
            <Plus size={14} />
          </Button>
          <Button variant="ghost" title="Delete this section point" disabled={i === null || isEnd(nodes, i) || nodes.length <= CUP_HANDLE.section.min} onClick={() => (edit((n) => n.filter((_, j) => j !== i)), setPicked(null))}>
            <Trash2 size={14} />
          </Button>
        </div>
      </div>
      <svg
        ref={svg}
        role="group"
        aria-label="Section of the handle"
        viewBox={`0 0 ${WIDE} ${HIGH}`}
        className="w-full touch-none select-none rounded-md border border-line bg-bg"
        onPointerDown={() => setPicked(null)}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={(e) => {
          const [x, y] = toSection(e)
          const at: XY = [Math.min(Math.max(x, 0), 100), Math.min(Math.max(y, -100), 100)]
          if (x < 0 || nodes.some((n) => Math.hypot((n.x - x) * kx, (n.y - y) * ky) < 12)) return
          const added = insertNode(nodes, ...at)
          if (edit(() => added.nodes)) setPicked(added.at)
        }}
      >
        <path d={whole} fill={COLOR} fillOpacity={0.16} stroke={COLOR} strokeOpacity={0.6} strokeWidth={1.25} pointerEvents="none" />
        <line x1={WIDE / 2} x2={WIDE / 2} y1={4} y2={HIGH - 4} className="stroke-muted" strokeDasharray="6 4" opacity={0.6} />
        <text x={WIDE / 2 + 6} y={13} fontSize={9.5} className="fill-muted">outside</text>
        <text x={WIDE / 2 + 6} y={HIGH - 6} fontSize={9.5} className="fill-muted">fingers</text>
        <path d={drawn} fill="none" stroke={COLOR} strokeWidth={2.25} pointerEvents="none" />
        {handles.map(({ side, at }) => (
          <g key={side}>
            <line x1={px([nodes[i!].x, 0])[0]} y1={px([0, nodes[i!].y])[1]} x2={at[0]} y2={at[1]} stroke={COLOR} strokeWidth={1.25} opacity={0.6} pointerEvents="none" />
            <g transform={`translate(${at})`}>
              <circle r={10} fill="transparent" className="cursor-crosshair" onPointerDown={(e) => grab(e, i!, side)} />
              <rect x={-3} y={-3} width={6} height={6} transform="rotate(45)" fill="var(--panel)" stroke={COLOR} strokeWidth={1.5} pointerEvents="none" />
            </g>
          </g>
        ))}
        {nodes.map((n, j) => (
          <g key={j} transform={`translate(${px([n.x, n.y])})`}>
            <circle r={11} fill="transparent" className={isEnd(nodes, j) ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'} onPointerDown={(e) => grab(e, j, null)} />
            <circle r={j === i ? 5.5 : 4.5} fill={j === i ? COLOR : 'var(--panel)'} stroke={j === i ? 'var(--panel)' : COLOR} strokeWidth={2} pointerEvents="none" />
          </g>
        ))}
      </svg>
      <div className="mt-2 space-y-2">
        {i !== null && !isEnd(nodes, i) && <KindPicker edit={edit} nodes={nodes} picks={[i]} labels />}
        <Hint>{made.changed ? 'The section can only get thinner away from the middle line, or the mould would lock, so part of it has been filled in.' : 'Drag the points of the right half. Double-click to add one. The middle line is the seam.'}</Hint>
      </div>
    </div>
  )
}
