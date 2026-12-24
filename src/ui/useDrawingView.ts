import { useEffect, useRef, useState, type RefObject } from 'react'

/** Part of the drawing, in mm with y down (as SVG has it). */
export interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}
export interface Size {
  w: number
  h: number
}

/** The rulers, and the bar along the bottom, px. */
export const RULER = { top: 22, left: 34 }
const BOTTOM = 52

/** The view that shows an area whole, clear of the rulers and the bottom bar, in the window's own proportions. */
export function fitTo(area: ViewBox, size: Size): ViewBox {
  const [w, h] = [Math.max(size.w - RULER.left - 12, 40), Math.max(size.h - RULER.top - BOTTOM, 40)]
  const px = Math.max(area.w / w, area.h / h)
  return { x: area.x + area.w / 2 - (RULER.left + w / 2) * px, y: area.y + area.h / 2 - (RULER.top + h / 2) * px, w: size.w * px, h: size.h * px }
}

/** Closest and furthest, as mm across the window. */
const [CLOSEST, FURTHEST] = [4, 3000]

/**
 * What part of the drawing is on show. It fits the pot until you zoom or pan, and never moves during a drag, which would
 * pull things away from the pointer. Scroll or pinch zooms at the pointer.
 */
export function useDrawingView(svg: RefObject<SVGSVGElement | null>, fitted: (size: Size) => ViewBox, dragging: boolean) {
  const [size, setSize] = useState<Size>({ w: 800, h: 600 })
  const [camera, setCamera] = useState<{ x: number; y: number; w: number } | null>(null)
  const live: ViewBox = camera ? { ...camera, h: (camera.w * size.h) / Math.max(size.w, 1) } : fitted(size)
  const frozen = useRef(live)
  if (!dragging || camera) frozen.current = live
  const box = frozen.current
  const now = useRef({ box, size })
  now.current = { box, size }

  useEffect(() => {
    const el = svg.current
    if (!el) return
    const watcher = new ResizeObserver(([e]) => {
      // While hidden it measures 0 by 0, which would make the view box, and so the grid, endless.
      const { width: w, height: h } = e.contentRect
      if (w > 0 && h > 0) setSize({ w, h })
    })
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [svg])

  /** Zooms about a place in the window, px from its top left. */
  const zoomAt = (px: number, py: number, k: number) => {
    const { box, size } = now.current
    const w = Math.min(Math.max(box.w * k, CLOSEST), FURTHEST)
    const by = w / box.w
    const next = { x: box.x + (px / size.w) * box.w * (1 - by), y: box.y + (py / size.h) * box.h * (1 - by), w }
    now.current = { size, box: { ...next, h: (w * size.h) / size.w } }
    setCamera(next)
  }
  const panBy = (dx: number, dy: number) => {
    const { box, size } = now.current
    const next = { x: box.x - (dx * box.w) / size.w, y: box.y - (dy * box.h) / size.h, w: box.w }
    now.current = { size, box: { ...next, h: box.h } }
    setCamera(next)
  }

  useEffect(() => {
    const el = svg.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const lines = e.deltaMode === 1 ? 16 : 1
      // A pinch on a trackpad arrives as a scroll with Ctrl, in much smaller steps.
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(Math.max(-60, Math.min(60, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.003)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg])

  return {
    box,
    size,
    /** mm per screen pixel. */
    px: box.w / Math.max(size.w, 1),
    moved: camera !== null,
    zoomAt,
    panBy,
    fit: () => setCamera(null),
    show: (area: ViewBox) => setCamera(fitTo(area, size)),
  }
}
