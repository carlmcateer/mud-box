import { useFrame, useThree } from '@react-three/fiber'
import { Home } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { helpHover } from './HelpCard'
import { anglesOf, between, clampDown, directionOf, distanceFor, eased, fit, FLAT, nearFor, reachAt, SIDES, spot, WIDE, type Angles, type V3 } from './viewCamera'

/** What the cube asks of the camera. */
export interface ViewControl {
  /** Glides round to look from a direction, flat or with perspective. */
  look: (from: V3, flat: boolean) => void
  home: () => void
  /** Turns the view by a drag on the cube, px. */
  turn: (x: number, y: number) => void
}
/** What a view frames: the middle and size of it, in model space, as `Scene` takes them. */
export type Framed = { center: V3; size: number }

/** How long the camera takes to get there, and to get its perspective back when a flat view is turned, ms. */
const GLIDE = 450
const UNFLATTEN = 220
/** How far a drag on the cube turns the view, radians a px. */
const TURN = 0.011

interface Orbit {
  target: THREE.Vector3
  addEventListener: (type: string, fn: () => void) => void
  removeEventListener: (type: string, fn: () => void) => void
}
interface Glide {
  began: number
  takes: number
  /** How far it had got in the last frame. Zoom and aim move by what is left, so that `Follow` and the user can move them too. */
  done: number
  turn: { from: Angles; to: Angles } | null
  home: boolean
  fov: number
}

/** The distance and size `Scene` has always framed its `size` with. */
export const reachOf = (size: number, from: V3) => reachAt(Math.max(size, 60) * 2.2 * Math.hypot(...from), WIDE)
export const toThree = ([x, y, z]: V3): V3 => [x, z, -y]

/**
 * Moves the camera for the cube and the home button, and turns the cube with the camera. `frame` is what home shows; without it, it is
 * everything in `group`, and the view opens like that too. When `center` (three.js space) moves with the design, so does the view. A flat view is the same camera, far away with a narrow lens: an orthographic one would need its own
 * handling in `Follow`, and the filled cuts in `ActorMesh` only work with lines of sight that meet.
 */
export function CameraRig({ control, cube, group, orbit, center, from, frame }: { control: RefObject<ViewControl | null>; cube: RefObject<HTMLElement | null>; group: RefObject<THREE.Group | null>; orbit: RefObject<unknown>; center: V3; from: V3; frame?: (aspect: number) => Framed }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const get = useThree((s) => s.get)
  const glide = useRef<Glide | null>(null)
  const held = useRef(false)
  /** Which way the camera was left facing here. Any other way, and the user has turned it. */
  const left = useRef(new THREE.Quaternion())
  const latest = useRef({ from, frame })
  latest.current = { from, frame }

  const homeNow = (): { target: V3; reach: number } => {
    const { from, frame } = latest.current
    const { width, height } = get().size
    const aspect = width / Math.max(1, height)
    if (frame) {
      const { center, size } = frame(aspect)
      return { target: toThree(center), reach: reachOf(size, from) }
    }
    const box = new THREE.Box3()
    if (group.current) box.setFromObject(group.current)
    return box.isEmpty() ? { target: [0, 0, 0], reach: 100 } : fit(box.min.toArray(), box.max.toArray(), from, aspect)
  }
  const offset = (o: Orbit) => camera.position.clone().sub(o.target)
  const place = (o: Orbit, angles: Angles, distance: number) => {
    camera.position.set(...directionOf(angles)).multiplyScalar(distance).add(o.target)
    camera.lookAt(o.target)
  }

  useLayoutEffect(() => {
    const o = orbit.current as Orbit | null
    // A moving view opens on the frame it was given, and `Follow` takes it from there.
    if (o && !latest.current.frame) {
      const { target, reach } = homeNow()
      o.target.set(...target)
      place(o, anglesOf(latest.current.from), distanceFor(reach, WIDE))
    }
    left.current.copy(camera.quaternion)
    const begin = (turn: V3 | null, flat: boolean, home: boolean) => {
      const o = orbit.current as Orbit | null
      if (!o) return
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      glide.current = { began: performance.now(), takes: still ? 1 : GLIDE, done: 0, turn: turn && { from: anglesOf(offset(o).toArray()), to: anglesOf(turn) }, home, fov: flat ? FLAT : WIDE }
    }
    const mine: ViewControl = {
      look: (from, flat) => begin(from, flat, false),
      home: () => begin(latest.current.from, false, true),
      turn: (x, y) => {
        const o = orbit.current as Orbit | null
        if (!o) return
        if (glide.current?.turn) glide.current = null
        const at = offset(o)
        const { round, down } = anglesOf(at.toArray())
        place(o, { round: round - x * TURN, down: clampDown(down - y * TURN) }, at.length())
      },
    }
    control.current = mine
    return () => {
      if (control.current === mine) control.current = null
    }
    // Once for each canvas: a view with another `fitKey` has a new one.
  }, [])

  const was = useRef(center)
  useLayoutEffect(() => {
    const o = orbit.current as Orbit | null
    const moved = new THREE.Vector3(...center).sub(new THREE.Vector3(...was.current))
    was.current = center
    if (!o || moved.lengthSq() === 0) return
    o.target.add(moved)
    camera.position.add(moved)
  }, [center.join()])

  useEffect(() => {
    const o = orbit.current as Orbit | null
    const [start, end] = [() => void (held.current = true), () => void (held.current = false)]
    o?.addEventListener('start', start)
    o?.addEventListener('end', end)
    return () => {
      o?.removeEventListener('start', start)
      o?.removeEventListener('end', end)
    }
  }, [orbit])

  useFrame(() => {
    const o = orbit.current as Orbit | null
    if (!o) return
    const turned = camera.quaternion.angleTo(left.current) > 1e-3
    if (turned && held.current && glide.current?.turn) glide.current = null
    if (turned && !glide.current && camera.fov < WIDE) glide.current = { began: performance.now(), takes: UNFLATTEN, done: 0, turn: null, home: false, fov: WIDE }
    const g = glide.current
    let fov = camera.fov
    if (g) {
      const u = Math.min(1, (performance.now() - g.began) / g.takes)
      const e = eased(u)
      const step = u >= 1 ? 1 : (e - g.done) / (1 - g.done)
      const at = offset(o)
      let reach = reachAt(at.length(), fov)
      const angles = g.turn ? between(g.turn.from, g.turn.to, e) : anglesOf(at.toArray())
      if (g.home) {
        const goal = homeNow()
        o.target.lerp(new THREE.Vector3(...goal.target), step)
        reach *= (goal.reach / reach) ** step
      }
      fov = u >= 1 ? g.fov : fov + (g.fov - fov) * step
      place(o, angles, distanceFor(reach, fov))
      g.done = e
      left.current.copy(camera.quaternion)
      if (u >= 1) glide.current = null
    }
    const distance = camera.position.distanceTo(o.target)
    const [near, far] = [nearFor(distance), distance + 20000]
    if (fov !== camera.fov || near !== camera.near || far !== camera.far) {
      Object.assign(camera, { fov, near, far })
      camera.updateProjectionMatrix()
    }
    if (cube.current) {
      // From the model's space to the screen's, whose y runs down in CSS.
      const m = new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion.clone().invert()).elements
      const n = (v: number) => v.toFixed(5)
      cube.current.style.transform = `matrix3d(${n(m[0])},${n(-m[1])},${n(m[2])},0,${n(-m[4])},${n(m[5])},${n(-m[6])},0,${n(m[8])},${n(-m[9])},${n(m[10])},0,0,0,0,1)`
    }
  })
  return null
}

const NINTHS = [1, 0, -1].flatMap((above) => [-1, 0, 1].map((across) => ({ across, above })))

/** The cube and the home button, in the corner of a 3D view. */
export function ViewCube({ control, cube }: { control: RefObject<ViewControl | null>; cube: RefObject<HTMLDivElement | null> }) {
  const [lit, setLit] = useState('')
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  return (
    <div data-help-beside className="pointer-events-none absolute right-2 top-2 z-10 flex select-none items-start gap-1 [--cube:44px] md:right-[17rem] md:top-4 md:[--cube:58px]">
      <button
        type="button"
        aria-label="Home view"
        onClick={() => control.current?.home()}
        className="pointer-events-auto rounded-lg border border-line bg-panel/90 p-1.5 text-muted shadow-sm backdrop-blur hover:text-fg"
        {...helpHover('view.home')}
      >
        <Home size={15} />
      </button>
      <div
        className="flex h-[calc(var(--cube)*1.6)] w-[calc(var(--cube)*1.6)] items-center justify-center"
        role="group"
        aria-label="View cube"
        {...helpHover('view.cube')}
      >
        <div
          ref={cube}
          className="pointer-events-auto relative h-[var(--cube)] w-[var(--cube)] cursor-pointer touch-none [transform-style:preserve-3d]"
          onPointerDown={(e) => {
            if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, moved: false }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d) return
            const [x, y] = [e.clientX - d.x, e.clientY - d.y]
            if (!d.moved && Math.hypot(x, y) < 4) return
            // Only once it is a drag: until then a click must reach the side under the pointer.
            if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, moved: true }
            setLit('')
            control.current?.turn(x, y)
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onPointerLeave={() => setLit('')}
        >
          {SIDES.map((side) => (
            <div
              key={side.name}
              className="absolute inset-0 grid grid-cols-[22%_56%_22%] grid-rows-[22%_56%_22%] border border-line bg-panel text-fg [backface-visibility:hidden]"
              style={{ transform: `${side.css} translateZ(calc(var(--cube) / 2))` }}
            >
              <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-[10px] font-semibold md:text-[12px]">{side.name}</span>
              {NINTHS.map(({ across, above }) => {
                const from = spot(side, across, above)
                const key = from.join()
                const middle = !across && !above
                const props = {
                  onClick: () => control.current?.look(from, middle),
                  onPointerEnter: () => !drag.current && setLit(key),
                  className: `outline-none ${lit === key ? 'bg-accent/45' : ''}`,
                }
                return middle ? <button key={key} type="button" aria-label={`${side.name} view`} onFocus={() => setLit(key)} onBlur={() => setLit('')} {...props} /> : <div key={key} {...props} />
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
