import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { anglesOf, between, directionOf, distanceFor, fit, FLAT, nearFor, OPENING, reachAt, SIDES, spot, WIDE, type V3 } from './viewCamera'

const NINTHS = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b] as const))
const SPOTS = [...new Map(SIDES.flatMap((s) => NINTHS.map(([a, b]) => spot(s, a, b))).map((v) => [v.join(), v])).values()]

/** A camera placed as the rig places it. */
function camera(target: V3, from: V3, reach: number, fov: number, aspect: number) {
  const d = distanceFor(reach, fov)
  const c = new THREE.PerspectiveCamera(fov, aspect, nearFor(d), d + 20000)
  c.position.set(...directionOf(anglesOf(from))).multiplyScalar(d).add(new THREE.Vector3(...target))
  c.lookAt(...target)
  c.updateMatrixWorld()
  return c
}
const corners = (min: V3, max: V3) => Array.from({ length: 8 }, (_, k) => new THREE.Vector3(...(min.map((v, i) => ((k >> i) & 1 ? max[i] : v)) as V3)))

describe('the view cube', () => {
  it('has 6 sides, 12 edges and 8 corners, and neighbouring sides agree on the ones they share', () => {
    expect(SPOTS).toHaveLength(26)
    const meeting = (n: number) => SPOTS.filter((v) => v.filter(Boolean).length === n).length
    expect([1, 2, 3].map(meeting)).toEqual([6, 12, 8])
  })

  it('shows each side the right way round', () => {
    for (const s of SIDES) {
      const c = camera([0, 0, 0], s.faces, 100, FLAT, 1)
      const [right, up] = [new THREE.Vector3(...s.right), new THREE.Vector3(...s.up)].map((v) => v.multiplyScalar(50).project(c))
      expect(right.x, s.name).toBeCloseTo(0.5, 2)
      expect(right.y, s.name).toBeCloseTo(0, 2)
      expect(up.x, s.name).toBeCloseTo(0, 2)
      expect(up.y, s.name).toBeCloseTo(0.5, 2)
      // The CSS that turns it into place, whose y runs down, agrees.
      const turn = new THREE.Matrix4()
      const m = /rotate([XY])\((-?\d+)deg\)/.exec(s.css)
      if (m) turn[m[1] === 'X' ? 'makeRotationX' : 'makeRotationY']((Number(m[2]) * Math.PI) / 180)
      const css = (v: V3) => new THREE.Vector3(...v).applyMatrix4(turn).toArray().map((x, i) => Math.round(i === 1 ? -x : x) || 0)
      expect(css([0, 0, 1])).toEqual(s.faces)
      expect(css([1, 0, 0])).toEqual(s.right)
      expect(css([0, -1, 0])).toEqual(s.up)
    }
  })
})

describe('home', () => {
  it('has the whole of a box in view from anywhere, and fills the view with it', () => {
    const boxes: [V3, V3][] = [[[-50, 0, -50], [50, 120, 50]], [[-400, 0, 0], [380, 60, 200]], [[10, -40, 5], [30, 500, 25]]]
    for (const [min, max] of boxes)
      for (const aspect of [2.2, 1, 0.55])
        for (const from of [OPENING, [0.24, 0.66, 0.95] as V3, ...SPOTS]) {
          const { target, reach } = fit(min, max, from, aspect)
          const seen = corners(min, max).map((v) => v.project(camera(target, from, reach, WIDE, aspect)))
          const [x, y] = [seen.map((v) => v.x), seen.map((v) => v.y)]
          // Nearer the top than the bottom, where the controls are, and out to the edge one way or the other.
          expect(Math.max(...x.map(Math.abs))).toBeLessThan(0.881)
          expect(Math.max(...y)).toBeLessThan(0.881)
          expect(Math.min(...y)).toBeGreaterThan(-0.721)
          expect(Math.max(Math.max(...x) - Math.min(...x) - 1.76, Math.max(...y) - Math.min(...y) - 1.6)).toBeGreaterThan(-0.001)
        }
  })
})

describe('gliding', () => {
  it('ends where it is going, the short way round', () => {
    for (const a of SPOTS)
      for (const b of SPOTS) {
        const [from, to] = [anglesOf(a), anglesOf(b)]
        expect(directionOf(between(from, to, 0)).every((v, i) => Math.abs(v - directionOf(from)[i]) < 1e-9)).toBe(true)
        expect(directionOf(between(from, to, 1)).every((v, i) => Math.abs(v - directionOf(to)[i]) < 1e-9)).toBe(true)
        expect(Math.abs(between(from, to, 1).round - from.round)).toBeLessThanOrEqual(Math.PI + 1e-9)
      }
  })
})

describe('a flat view', () => {
  it('keeps the size on screen, and has no perspective', () => {
    const [height, reach] = [1000, 150]
    expect(reachAt(distanceFor(reach, FLAT), FLAT)).toBeCloseTo(reach, 9)
    const y = (fov: number, z: number) => (new THREE.Vector3(0, 100, z).project(camera([0, 0, 0], [0, 0, 1], reach, fov, 1)).y * height) / 2
    expect(y(FLAT, 0)).toBeCloseTo(y(WIDE, 0), 1)
    // The front and back of a 200 mm mould.
    expect(Math.abs(y(FLAT, 100) - y(FLAT, -100))).toBeLessThan(1)
    expect(Math.abs(y(WIDE, 100) - y(WIDE, -100))).toBeGreaterThan(50)
  })

  it('tells surfaces a tenth of a millimetre apart from each other at any distance', () => {
    for (const fov of [FLAT, 1, 5, 15, WIDE])
      for (const reach of [30, 150, 600]) {
        const d = distanceFor(reach, fov)
        const [near, far] = [nearFor(d), d + 20000]
        expect(near).toBeLessThan(d)
        const step = ((d * d * (far - near)) / (far * near)) / 2 ** 24
        expect(step, `${fov} ${reach}`).toBeLessThan(0.1)
      }
  })
})
