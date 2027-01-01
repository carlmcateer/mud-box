import type { Manifold } from 'manifold-3d'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { CLIP, CLIP_SLOT, defaultProject, normalizeProject, PRESETS, PRY, PRY_BAR, RAIL } from './defaults'
import { buildMouldSolids, deleteSolids, pieceCount, type MouldSolids } from './mould'
import { pryBar, PRY_BAR_LENGTH } from './pryBar'
import type { MouldSettings, MouldType } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const held: { delete(): void }[] = []
const tmp = <T extends { delete(): void }>(x: T): T => (held.push(x), x)
afterEach(() => held.splice(0).forEach((x) => x.delete()))
const shared = (a: Manifold, b: Manifold) => tmp(a.intersect(b)).volume()
const build = (mouldType: MouldType, mould: Partial<MouldSettings> = {}, preset = 'Cup'): MouldSolids => {
  const d = defaultProject()
  return buildMouldSolids(api, normalizeProject({ ...d, mouldType, pot: { ...d.pot, points: PRESETS.find((p) => p.name === preset)!.points }, mould: { ...d.mould, pryBars: true, ...mould } }))
}
const bars = (s: MouldSolids) => s.print.filter((p) => p.kind === 'pry-bar')

describe('the pry bar', () => {
  it('is one solid that prints flat with no supports, a handful long', () => {
    const bar = tmp(pryBar(api))
    expect(bar.status()).toBe('NoError')
    expect(pieceCount(bar)).toBe(1)
    const { min, max } = bar.boundingBox()
    expect(min[2]).toBeCloseTo(0, 5)
    expect(max[0] - min[0]).toBeCloseTo(PRY_BAR_LENGTH, 3)
    expect(max[0] + min[0]).toBeCloseTo(0, 3)
    const { positions: p, indices } = toArrays(bar)
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [...p.slice(indices[t + k] * 3, indices[t + k] * 3 + 3)])
      const [u, w] = [b, c].map((q) => q.map((v, i) => v - a[i]))
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      const size = Math.hypot(...n)
      if (size > 0.02 && Math.max(a[2], b[2], c[2]) > 0.05) expect(-n[2] / size).toBeLessThan(Math.sin((46 * Math.PI) / 180))
    }
  })

  it('is the same whatever the design and the settings, and there are two or none', () => {
    const designs = [build('five-part'), build('four-part', { clipClearance: 0.3, boardClearance: 0.3, boxFloorThickness: 8, boxWallThickness: 3, edgeChamfer: 3 }, 'Vase'), build('five-part', { blockShape: 'round', footStyle: 'seam' }, 'Bowl')]
    const [first, ...rest] = designs.map((s) => {
      expect(bars(s)).toHaveLength(1)
      expect(bars(s)[0].count).toBe(2)
      return toArrays(bars(s)[0].solid)
    })
    for (const other of rest) expect(other).toEqual(first)
    designs.forEach(deleteSolids)
    // Only for boards that have slots, and only if you ask.
    for (const s of [build('five-part', { pryBars: false }), build('five-part', { clipSlots: false }), build('five-part', { boxSize: 'medium' }), build('three-part'), build('one-piece')]) {
      expect(bars(s)).toHaveLength(0)
      deleteSolids(s)
    }
    expect(defaultProject().mould.pryBars).toBe(false)
  }, 60_000)

  it.each([['five-part', 'Cup', {}], ['four-part', 'Cup', {}], ['five-part', 'Bowl', { blockShape: 'round' }], ['five-part', 'Bottle', { blockShape: 'round' }], ['four-part', 'Vase', { blockShape: 'octagon' }]] as [MouldType, string, Partial<MouldSettings>][])('goes into both slots of a board, and its key into the walls: %s, %s, %o', (mouldType, preset, mould) => {
    const s = build(mouldType, mould, preset)
    const bar = bars(s)[0].solid
    const { slots, board, floorThickness } = s.pours[0]
    const { x, z, deep } = slots!
    const back = -floorThickness
    expect(PRY_BAR.blade).toBe(Math.max(...CLIP_SLOT.deep))
    for (const side of [1, -1]) {
      // Blade up, flat side to the middle.
      const turned = tmp(tmp(tmp(bar.translate([PRY_BAR_LENGTH / 2, 0, -CLIP.gripThickness / 2])).rotate([0, 0, -90])).rotate([0, side * 90, 0]))
      const at = (up: number) => tmp(turned.translate([side * x, back + deep + up, z]))
      expect(at(0).boundingBox().max[1]).toBeCloseTo(back + deep, 3)
      expect(shared(at(0), board)).toBeLessThan(0.01)
      expect(shared(at(1), board)).toBeGreaterThan(50)
    }
    // Its key goes into every pry slot and turns either way: that spreads the walls, and touches nothing else.
    for (const p of s.pours) {
      const rails = p.walls[0].boundingBox()
      const top = rails.max[1]
      const lean = (Math.atan((PRY.keyRoot - PRY.keyTip) / PRY.keyLength) * 90) / Math.PI
      const centres = [top - PRY.height / 2, rails.min[1] + PRY.lowFrom + PRY.height / 2].slice(0, top - rails.min[1] > 45 ? 2 : 1)
      const key = tmp(tmp(bar.translate([-PRY_BAR_LENGTH / 2, 0, -PRY.keyTip / 2])).rotate([0, 90 - lean, 0]))
      for (const y of centres)
        for (const end of [-1, 1]) {
          const low = [0, 38, -38].map((turn) => {
            const at = tmp(tmp(tmp(key.rotate([0, end === 1 ? 0 : 180, 0])).rotate([0, 0, turn])).translate([0, y, end === 1 ? rails.max[2] - RAIL.length + PRY.from + 0.6 : rails.min[2] + RAIL.length - PRY.from - 0.6]))
            const inWalls = (gap: number) => p.walls.reduce((sum, wall, i) => sum + shared(tmp(wall.translate([(i === 0 ? -1 : 1) * gap, 0, 0])), at), 0)
            if (turn === 0) expect(inWalls(0)).toBeLessThan(0.01)
            else {
              expect(inWalls(0)).toBeGreaterThan(5)
              expect(inWalls(1.5)).toBeGreaterThan(0.5)
              expect(inWalls(6)).toBeLessThan(0.01)
            }
            expect(shared(at, p.poured)).toBeLessThan(0.01)
            return at.boundingBox().min[1]
          })
          // Clear of the bench the walls stand on, if its round side is turned up.
          expect(low[0]).toBeGreaterThan(rails.min[1])
          expect(Math.max(low[1], low[2]), `${p.name} at ${y}`).toBeGreaterThan(rails.min[1])
        }
    }
    deleteSolids(s)
  }, 60_000)
})
