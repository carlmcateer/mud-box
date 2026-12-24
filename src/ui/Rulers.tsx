import type { PointerEvent, ReactElement, Ref } from 'react'
import { closeHelp, helpHover } from './HelpCard'
import { RULER, type Size, type ViewBox } from './useDrawingView'

/** Grid spacing of 1, 2 or 5 times a power of ten, at least `least` mm. */
export function niceStep(least: number) {
  const pow = 10 ** Math.floor(Math.log10(least))
  const n = least / pow
  return (n <= 1.0001 ? 1 : n <= 2.0001 ? 2 : n <= 5.0001 ? 5 : 10) * pow
}
const label = (v: number) => String(Math.round(Math.abs(v) * 100) / 100)

/** Rulers along the top (out from the axis) and the left (up from the table), fired mm. Drag a guide out of one. */
export function Rulers({ box, size, markers, onPull }: { box: ViewBox; size: Size; markers: { x: Ref<HTMLElement>; y: Ref<HTMLElement> }; onPull: (kind: 'height' | 'radius', e: PointerEvent<Element>) => void }) {
  const px = box.w / Math.max(size.w, 1)
  const big = niceStep(px * 55)
  const small = big / (String(big).includes('2') ? 4 : 5)
  const across: ReactElement[] = []
  for (let i = Math.ceil((box.x + RULER.left * px) / small); i * small <= box.x + box.w; i++) {
    const [v, at] = [i * small, (i * small - box.x) / px]
    const main = Math.abs(v / big - Math.round(v / big)) < 1e-6
    across.push(<line key={i} x1={at} x2={at} y1={main ? 9 : 16} y2={RULER.top} className="stroke-muted" opacity={main ? 0.8 : 0.45} />)
    if (main) across.push(<text key={`t${i}`} x={at + 3} y={11} fontSize={9.5} className="fill-muted">{label(v)}</text>)
  }
  const up: ReactElement[] = []
  for (let i = Math.ceil((box.y + RULER.top * px) / small); i * small <= box.y + box.h; i++) {
    const [v, at] = [-i * small, (i * small - box.y) / px]
    const main = Math.abs(v / big - Math.round(v / big)) < 1e-6
    up.push(<line key={i} y1={at} y2={at} x1={main ? 22 : 28} x2={RULER.left} className="stroke-muted" opacity={main ? 0.8 : 0.45} />)
    if (main) up.push(<text key={`t${i}`} x={2} y={at - 2.5} fontSize={9.5} className="fill-muted">{v < -1e-9 ? `-${label(v)}` : label(v)}</text>)
  }
  const pull = (kind: 'height' | 'radius', e: PointerEvent<Element>) => {
    closeHelp()
    onPull(kind, e)
  }
  const strip = 'absolute touch-none select-none bg-panel/95'
  return (
    <>
      <div className={`${strip} left-0 right-0 top-0 cursor-ns-resize overflow-hidden border-b border-line`} style={{ height: RULER.top }} role="img" aria-label="Ruler: distance from the middle of the pot. Drag down from it for a level guide." {...helpHover('draw.guides')} onPointerDown={(e) => pull('height', e)}>
        <svg width={size.w} height={RULER.top}>{across}</svg>
        <i ref={markers.x} className="pointer-events-none absolute left-0 top-0 h-full w-px bg-accent opacity-0" />
      </div>
      <div className={`${strip} bottom-0 left-0 top-0 cursor-ew-resize overflow-hidden border-r border-line`} style={{ width: RULER.left }} role="img" aria-label="Ruler: height above the table. Drag right from it for an upright guide." {...helpHover('draw.guides')} onPointerDown={(e) => pull('radius', e)}>
        <svg width={RULER.left} height={size.h}>{up}</svg>
        <i ref={markers.y} className="pointer-events-none absolute left-0 top-0 h-px w-full bg-accent opacity-0" />
      </div>
      <div className="absolute left-0 top-0 grid place-items-center border-b border-r border-line bg-panel text-[9px] text-muted" style={{ width: RULER.left, height: RULER.top }}>
        mm
      </div>
    </>
  )
}
