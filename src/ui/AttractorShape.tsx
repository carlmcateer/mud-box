// Adapted from Mud Wire (src/ui/ProfileEditor.tsx there).
import type { PointerEvent } from 'react'
import type { Attractor } from '../core/types'
import { ATTRACTOR_COLORS } from './TextureTab'
import type { ViewBox } from './useDrawingView'

export type Part = 'first' | 'second' | 'all'

/** An attractor and how far it reaches: a point with a circle, or a line right across the view with a band each side. */
export function AttractorShape({ a, name, box, px, selected, faint, onGrab }: { a: Attractor; name: string; box: ViewBox; px: number; selected: boolean; faint: boolean; onGrab: (part: Part, e: PointerEvent<SVGElement>) => void }) {
  const color = ATTRACTOR_COLORS[a.effect]
  const turned = Math.abs(a.angle % 360) > 0.5
  const label = `${name}${turned ? ` at ${Math.round(a.angle)}°` : ''}`
  const dashed = { stroke: color, strokeDasharray: '4 4', vectorEffect: 'non-scaling-stroke', pointerEvents: 'none' } as const
  const handle = (x: number, z: number, part: Part) => (
    <g>
      <rect x={x - 6 * px} y={-z - 6 * px} width={12 * px} height={12 * px} transform={`rotate(45 ${x} ${-z})`} fill={selected ? color : 'var(--panel)'} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      <circle cx={x} cy={-z} r={14 * px} fill="transparent" className="cursor-grab active:cursor-grabbing" onPointerDown={(e) => onGrab(part, e)} />
    </g>
  )
  const text = (x: number, z: number) =>
    selected && (
      <text x={x + 12 * px} y={-z - 10 * px} fontSize={11 * px} fill={color} className="font-medium" pointerEvents="none">
        {label}
      </text>
    )
  const opacity = (faint ? 0.35 : 1) * (turned ? 0.55 : 1)
  if (a.kind === 'point')
    return (
      <g opacity={opacity}>
        <circle cx={a.distanceFromAxis} cy={-a.height} r={a.reach} fill={color} fillOpacity={0.08} {...dashed} />
        {handle(a.distanceFromAxis, a.height, 'first')}
        {text(a.distanceFromAxis, a.height)}
      </g>
    )
  let [across, up] = [a.secondDistanceFromAxis - a.distanceFromAxis, a.secondHeight - a.height]
  const length = Math.hypot(across, up)
  ;[across, up] = length < 1e-6 ? [1, 0] : [across / length, up / length]
  const far = 2 * Math.hypot(box.w, box.h)
  /** The line moved `by` mm to one side, right across the view. */
  const beside = (by: number) => {
    const [x, z] = [a.distanceFromAxis - up * by, a.height + across * by]
    return { x1: x - across * far, y1: -(z - up * far), x2: x + across * far, y2: -(z + up * far) }
  }
  const [high, low] = [beside(a.reach), beside(-a.reach)]
  return (
    <g opacity={opacity}>
      <polygon points={`${high.x1},${high.y1} ${high.x2},${high.y2} ${low.x2},${low.y2} ${low.x1},${low.y1}`} fill={color} fillOpacity={0.07} pointerEvents="none" />
      <line {...high} {...dashed} />
      <line {...low} {...dashed} />
      <line {...beside(0)} stroke={color} strokeWidth={selected ? 2 : 1.25} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      {/* Grab the line between its ends to move all of it. */}
      <line x1={a.distanceFromAxis} y1={-a.height} x2={a.secondDistanceFromAxis} y2={-a.secondHeight} stroke="transparent" strokeWidth={16 * px} className="cursor-move" onPointerDown={(e) => onGrab('all', e)} />
      {handle(a.distanceFromAxis, a.height, 'first')}
      {handle(a.secondDistanceFromAxis, a.secondHeight, 'second')}
      {text(a.secondDistanceFromAxis, a.secondHeight)}
    </g>
  )
}
