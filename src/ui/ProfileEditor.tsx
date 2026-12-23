// Adapted from Mud Wire (src/ui/ProfileEditor.tsx there).
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactElement } from 'react'
import { castScale, firedOutline, fixedBoxOutline } from '../core/pot'
import { edgeWeight, goesInward, gradientWeight, textureReach, textureWeight, viewAngle } from '../core/textures'
import type { Attractor } from '../core/types'
import { useStore } from '../state/store'
import { ATTRACTOR_COLORS } from './TextureTab'

/** Grid spacing of 1, 2 or 5 times a power of ten, for about `target` lines across. */
function niceStep(range: number, target = 8) {
  const raw = range / target
  const pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * pow
}

interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

const tenth = (v: number) => Math.round(v * 10) / 10

type Part = 'first' | 'second' | 'all'

/** An attractor and how far it reaches: a point with a circle, or a line right across the view with a band each side. */
function AttractorShape({ a, name, box, px, selected, faint, onGrab }: { a: Attractor; name: string; box: ViewBox; px: number; selected: boolean; faint: boolean; onGrab: (part: Part, e: PointerEvent<SVGElement>) => void }) {
  const color = ATTRACTOR_COLORS[a.effect]
  const turned = Math.abs(a.angle % 360) > 0.5
  const label = `${name}${turned ? ` at ${Math.round(a.angle)}°` : ''}`
  const dashed = { stroke: color, strokeDasharray: '4 4', vectorEffect: 'non-scaling-stroke', pointerEvents: 'none' } as const
  const handle = (x: number, z: number, part: Part) => (
    <g>
      <rect x={x - 6 * px} y={-z - 6 * px} width={12 * px} height={12 * px} transform={`rotate(45 ${x} ${-z})`} fill={selected ? color : 'var(--panel)'} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      <circle cx={x} cy={-z} r={14 * px} fill="transparent" className="cursor-grab active:cursor-grabbing" onPointerDown={(e) => onGrab(part, e)} onDoubleClick={(e) => e.stopPropagation()} />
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
      <line x1={a.distanceFromAxis} y1={-a.height} x2={a.secondDistanceFromAxis} y2={-a.secondHeight} stroke="transparent" strokeWidth={16 * px} className="cursor-move" onPointerDown={(e) => onGrab('all', e)} onDoubleClick={(e) => e.stopPropagation()} />
      {handle(a.distanceFromAxis, a.height, 'first')}
      {handle(a.secondDistanceFromAxis, a.secondHeight, 'second')}
      {text(a.secondDistanceFromAxis, a.secondHeight)}
    </g>
  )
}

/** The pot from the side, cut through its axis, in fired mm. Drag the points on the right to shape it. */
export function ProfileEditor() {
  const project = useStore((s) => s.project)
  const selected = useStore((s) => s.selectedPoint)
  const selectedAttractor = useStore((s) => s.selectedAttractor)
  const { movePoint, selectPoint, addPoint, deletePoint, selectAttractor, setAttractor, removeAttractor } = useStore.getState()
  const { mouldType, potSource, pot, shape, taperedCup, shrinkagePercent, mould } = project
  const drawn = potSource === 'profile'
  const points = drawn ? pot.points : []
  const { texture } = pot
  const attractors = drawn ? texture.attractors : []
  const reach = drawn ? textureReach(texture) : 0
  const outline = useMemo(() => firedOutline({ mouldType, potSource, pot, shape, taperedCup }), [mouldType, potSource, pot, shape, taperedCup])
  const scale = castScale(shrinkagePercent)
  const fixedBox = fixedBoxOutline(mouldType, mould, outline.height * scale)

  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [drag, setDrag] = useState<number | null>(null)
  /** The attractor being dragged: one end, or all of it, from where the drag began. */
  const [dragged, setDragged] = useState<{ part: Part; x: number; z: number; from: Attractor } | null>(null)
  /** The view box when a drag began: refitting during it would pull the point away from the pointer. */
  const frozen = useRef<ViewBox | null>(null)

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const watcher = new ResizeObserver(([e]) => {
      // While hidden it measures 0 by 0, which would make the view box, and so the grid, endless.
      const { width: w, height: h } = e.contentRect
      if (w > 0 && h > 0) setSize({ w, h })
    })
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select, dialog, [role="dialog"]')) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && (selected !== null || selectedAttractor !== null)) {
        e.preventDefault()
        if (selectedAttractor !== null) removeAttractor(selectedAttractor)
        else deletePoint(selected!)
      }
      if (e.key === 'Escape') selectPoint(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, selectedAttractor, deletePoint, removeAttractor, selectPoint])

  // Room for the pot, its size in the mould, every handle, and a fixed box.
  const ends = attractors.flatMap((a) => [[a.distanceFromAxis, a.height], ...(a.kind === 'plane' ? [[a.secondDistanceFromAxis, a.secondHeight]] : [])])
  const top = Math.max(outline.height * scale, fixedBox?.top ?? 0, ...points.map((p) => p.height), ...ends.map(([, z]) => z), 10)
  const below = Math.max(0, -(fixedBox?.bottom ?? 0), ...ends.map(([, z]) => -z))
  const side = Math.max((outline.maxRadius + reach) * scale, fixedBox?.halfWidth ?? 0, ...points.map((p) => p.radius), ...ends.map(([x]) => Math.abs(x)), 10)
  const liveBox: ViewBox = useMemo(() => {
    const pad = Math.max(top + below, side * 2) * 0.1
    const w = (side + pad) * 2
    const h = top + below + pad * 2
    // The same proportions as the window, so handles and text keep their size.
    const aspect = size.w / Math.max(size.h, 1)
    const [bw, bh] = [Math.max(w, h * aspect), Math.max(h, w / aspect)]
    return { x: -bw / 2, y: -top - pad - (bh - h) / 2, w: bw, h: bh }
  }, [top, below, side, size.w, size.h])
  const box = ((drag !== null || dragged) && frozen.current) || liveBox
  /** mm per screen pixel. */
  const px = box.w / Math.max(size.w, 1)

  const toPot = (e: { clientX: number; clientY: number }) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svgRef.current!.getScreenCTM()!.inverse())
    return { radius: Math.abs(p.x), height: -p.y, x: tenth(p.x), z: tenth(-p.y) }
  }

  const step = niceStep(Math.max(box.w, box.h) / 1.2)
  const text = 11 * px
  const grid: ReactElement[] = []
  for (let v = Math.ceil(box.x / step) * step; v <= box.x + box.w; v += step) grid.push(<line key={`x${v}`} x1={v} x2={v} y1={box.y} y2={box.y + box.h} className="stroke-line" vectorEffect="non-scaling-stroke" />)
  for (let v = Math.ceil(box.y / step) * step; v <= box.y + box.h; v += step) grid.push(<line key={`y${v}`} x1={box.x} x2={box.x + box.w} y1={v} y2={v} className="stroke-line" vectorEffect="non-scaling-stroke" />)
  for (let z = 0; z <= -box.y; z += step) grid.push(<text key={`h${z}`} x={box.x + 6 * px} y={-z - 3 * px} fontSize={text} className="fill-muted">{z}</text>)
  for (let r = step; r <= box.x + box.w; r += step) grid.push(<text key={`r${r}`} x={r + 3 * px} y={14 * px} fontSize={text} className="fill-muted">{r}</text>)

  const line = (sign: number, k = 1) => `M${outline.curve.map(([r, z]) => `${sign * r * k},${-z * k}`).join('L')}`
  const around = (k: number, extra: (z: number) => number = () => 0) => {
    const wall = outline.curve.map(([r, z]): [number, number] => [(r + extra(z)) * k, -z * k])
    return `M${[...wall, ...wall.map(([r, y]): [number, number] => [-r, y]).reverse()].map((p) => p.join(',')).join('L')}Z`
  }
  /** The most the texture stands out at a height, anywhere round the pot. */
  const most = (z: number) => (reach > 0 ? reach * edgeWeight(texture.edgeFadeHeight, z, outline.height) * gradientWeight(texture, z, outline.height) : 0)
  const band = useMemo(() => {
    if (reach === 0) return ''
    const size = { height: outline.height, circumference: 0, seams: mouldType === 'three-part' }
    const here = outline.curve.map(([radius, height]) => reach * textureWeight(texture, { angle: viewAngle(0), height, radius }, size))
    const out = outline.curve.map(([r, z], i) => `${r + here[i]},${-z}`)
    const back = outline.curve.map(([r, z], i) => `${Math.max(goesInward(texture.type) ? r - here[i] : r, 0)},${-z}`).reverse()
    return `M${[...out, ...back].join('L')}Z`
  }, [outline, texture, reach, mouldType])
  /** Where the wall leans in, which holds a pot in a one-piece mould. */
  const leansIn = useMemo(
    () => (mouldType === 'one-piece' ? outline.curve.flatMap(([r, z], i, all) => (i > 0 && r < all[i - 1][0] - 1e-6 ? [`M${all[i - 1][0]},${-all[i - 1][1]}L${r},${-z}`] : [])).join('') : ''),
    [outline, mouldType],
  )

  const endDrag = () => {
    setDrag(null)
    setDragged(null)
    frozen.current = null
  }

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        role="group"
        aria-label="Profile of the pot"
        className="h-full w-full touch-none select-none"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        onDoubleClick={(e) => {
          const at = toPot(e)
          if (drawn && at.height > 0) addPoint({ radius: at.radius, height: at.height })
        }}
        onPointerDown={(e) => {
          if (e.target === svgRef.current) selectPoint(null)
        }}
        onPointerMove={(e) => {
          if (dragged) {
            const { x, z } = toPot(e)
            const { part, from } = dragged
            const [dx, dz] = [x - dragged.x, z - dragged.z]
            const first = { distanceFromAxis: tenth(from.distanceFromAxis + dx), height: tenth(from.height + dz) }
            const second = { secondDistanceFromAxis: tenth(from.secondDistanceFromAxis + dx), secondHeight: tenth(from.secondHeight + dz) }
            setAttractor(from.id, part === 'first' ? first : part === 'second' ? second : { ...first, ...second })
          } else if (drag !== null) {
            const { radius, height } = toPot(e)
            movePoint(drag, { radius, height })
          }
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <g pointerEvents="none">
          {grid}
          <line x1={0} x2={0} y1={box.y} y2={box.y + box.h} className="stroke-muted" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" opacity={0.6} />
          <line x1={box.x} x2={box.x + box.w} y1={0} y2={0} className="stroke-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {scale > 1 && <path d={around(scale, most)} fill="none" className="stroke-muted" strokeWidth={1.25} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" opacity={0.7} />}
          {fixedBox && (
            <rect x={-fixedBox.halfWidth} y={-fixedBox.top} width={2 * fixedBox.halfWidth} height={fixedBox.top - fixedBox.bottom} fill="none" className="stroke-danger" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" opacity={0.6} />
          )}
          <path d={around(1)} className="fill-accent-soft" />
          {band && <path d={band} className="fill-accent" opacity={0.2} />}
          <path d={line(-1)} fill="none" className="stroke-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" opacity={0.7} />
          <path d={line(1)} fill="none" className={outline.rises ? 'stroke-accent' : 'stroke-danger'} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          {leansIn && <path d={leansIn} fill="none" className="stroke-danger" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          <polyline points={points.map((p) => `${p.radius},${-p.height}`).join(' ')} fill="none" className="stroke-muted" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        </g>
        {points.map((p, i) => {
          const isSelected = selected === i
          return (
            <g key={i}>
              {/* The part you grab is bigger than the dot, so it works by touch. */}
              <circle
                cx={p.radius}
                cy={-p.height}
                r={14 * px}
                fill="transparent"
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  // Leave any number field, so Delete removes the point.
                  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
                  frozen.current = liveBox
                  setDrag(i)
                  selectPoint(i)
                }}
                onDoubleClick={(e) => e.stopPropagation()}
              />
              <circle cx={p.radius} cy={-p.height} r={(isSelected ? 7 : 5.5) * px} pointerEvents="none" className={isSelected ? 'fill-accent stroke-panel' : 'fill-panel stroke-accent'} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              {isSelected && (
                <text x={p.radius + 12 * px} y={-p.height - 10 * px} fontSize={text} className="fill-fg font-medium" pointerEvents="none">
                  R {p.radius.toFixed(1)} · Z {p.height.toFixed(1)}
                </text>
              )}
            </g>
          )
        })}
        {attractors.map((a, i) => (
          <AttractorShape
            key={a.id}
            a={a}
            name={`${a.kind === 'point' ? 'Point' : 'Plane'} ${i + 1}`}
            box={box}
            px={px}
            selected={a.id === selectedAttractor}
            faint={reach === 0}
            onGrab={(part, e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
              frozen.current = liveBox
              const { x, z } = toPot(e)
              setDragged({ part, x, z, from: a })
              selectAttractor(a.id)
            }}
          />
        ))}
      </svg>
      {(scale > 1 || fixedBox || leansIn) && (
        <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap gap-x-3 gap-y-1 rounded-lg border border-line bg-panel/90 px-3 py-1.5 text-[11px] text-muted backdrop-blur">
          <Key mark="h-2 rounded-sm bg-accent">Fired size</Key>
          {scale > 1 && <Key mark="h-0 border-t border-dashed border-muted">Mould size (+{((scale - 1) * 100).toFixed(0)}%)</Key>}
          {fixedBox && <Key mark="h-0 border-t border-dashed border-danger">Plaster block</Key>}
          {leansIn && <Key mark="h-0.5 bg-danger">Leans in: needs a three-part mould</Key>}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-1 left-1/2 w-max max-w-[92%] -translate-x-1/2 rounded-full border border-line bg-panel/90 px-3 py-0.5 text-center text-[11px] text-muted shadow-sm backdrop-blur md:bottom-3 md:py-1">
        {drawn ? (
          <>
            <span className="md:hidden">Drag points · Double-tap to add</span>
            <span className="hidden md:inline">Drag points · Double-click to add · Delete to remove · Sizes are fired size (mm)</span>
          </>
        ) : 'A built-in cup. To drag its shape, press “Edit as a profile” in the Form tab.'}
      </div>
    </div>
  )
}

const Key = ({ mark, children }: { mark: string; children: React.ReactNode }) => (
  <span className="flex items-center gap-1.5">
    <i className={`inline-block w-3 ${mark}`} /> {children}
  </span>
)
