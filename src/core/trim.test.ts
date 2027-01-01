import type { Manifold } from 'manifold-3d'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { CLIP, CLIP_SLOT, defaultProject, HOLLOW, normalizeProject, PRESETS, TRIM } from './defaults'
import { buildMouldSolids, deleteSolids, pieceCount, placeInCup, type MouldSolids } from './mould'
import type { MouldSettings, MouldType, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const design = (mouldType: MouldType, mould: Partial<MouldSettings> = {}, preset = 'Cup'): Project => {
  const d = defaultProject()
  return normalizeProject({ ...d, mouldType, pot: { ...d.pot, points: PRESETS.find((p) => p.name === preset)!.points }, mould: { ...d.mould, ...mould } })
}
const volume = (m: Manifold) => {
  const v = m.volume()
  m.delete()
  return v
}
/** A design made with its boards trimmed, and without. */
const both = (mouldType: MouldType, mould: Partial<MouldSettings>, preset: string | undefined, check: (trimmed: MouldSolids, whole: MouldSolids) => void) => {
  const made = [true, false].map((trimBoards) => buildMouldSolids(api, design(mouldType, { ...mould, trimBoards }, preset)))
  check(made[0], made[1])
  made.forEach(deleteSolids)
}
const liftOf = (s: MouldSolids) => Math.abs(s.pours[0].foot.axisHeight ?? 0)
const sidePlastic = (s: MouldSolids) => s.print.filter((p) => p.name.startsWith('side-')).reduce((sum, p) => sum + p.count * p.solid.volume(), 0)

const CASES: [MouldType, string, Partial<MouldSettings>][] = [
  ['five-part', 'Cup', {}],
  ['four-part', 'Cup', { blockShape: 'octagon' }],
  ['five-part', 'Tumbler', { blockShape: 'octagon', footStyle: 'seam' }],
  ['five-part', 'Bowl', { blockShape: 'round' }],
  ['four-part', 'Vase', { footStyle: 'outside' }],
  ['five-part', 'Bottle', { blockShape: 'round', footStyle: 'outside' }],
  ['five-part', 'Cup', { hollowBoards: false }],
  ['five-part', 'Cup', { clipSlots: false }],
  ['four-part', 'Tumbler', { clipSlots: false }],
]

describe.each(CASES)('trimmed side boards: %s, %s, %o', (mouldType, preset, mould) => {
  it('leave the plaster as it was, in shorter boxes', () =>
    both(mouldType, mould, preset, (trimmed, whole) => {
      const lift = liftOf(trimmed)
      expect(lift).toBeGreaterThanOrEqual(TRIM.least)
      expect(liftOf(whole)).toBe(0)
      trimmed.pours.forEach((p, i) => {
        const [a, b] = [placeInCup(p.plaster, p.toCup), placeInCup(whole.pours[i].plaster, whole.pours[i].toCup)]
        expect(volume(a.subtract(b)) + volume(b.subtract(a)), p.name).toBeLessThan(1)
        a.delete()
        b.delete()
      })
      const tall = (s: MouldSolids) => s.print.filter((p) => ['side-wall', 'side-clip-jaw'].includes(p.name)).map((p) => p.solid.boundingBox()).map((b) => b.max[2] - b.min[2])
      tall(trimmed).forEach((h, i) => expect(tall(whole)[i] - h).toBeCloseTo(lift, 3))
      expect(sidePlastic(trimmed)).toBeLessThan(0.93 * sidePlastic(whole))
      // What is under the sides is the same piece either way.
      const under = (s: MouldSolids) => s.print.filter((p) => !p.name.startsWith('side-')).map((p) => [p.name, p.count, p.solid.volume().toFixed(1)])
      expect(under(trimmed)).toEqual(under(whole))
      expect(trimmed.noRoomForAmounts).toBe(whole.noRoomForAmounts)
      for (const { name, solid } of trimmed.print) {
        expect(solid.status(), name).toBe('NoError')
        expect(pieceCount(solid), name).toBe(1)
      }
    }), 60_000)

  it('hold the plaster, let it go, and print without supports', () => {
    const s = buildMouldSolids(api, design(mouldType, mould, preset))
    const { board, walls, poured, foot, floorThickness } = s.pours[0]
    // The plaster stays clear of the plate, whose top is under it all along.
    expect(poured.boundingBox().min[1]).toBeGreaterThan(0)
    for (const [a, b] of [[board, poured], [walls[0], board], [walls[1], board], [walls[0], walls[1]], [walls[0], poured]]) expect(volume(a.intersect(b))).toBeLessThan(0.05)
    for (const up of [0.5, 5, 30]) {
      const raised = poured.translate([0, up, 0])
      expect(volume(raised.intersect(board))).toBeLessThan(0.05)
      raised.delete()
    }
    // Everything stands level on the bench.
    for (const m of [board, ...walls]) expect(m.boundingBox().min[1]).toBeCloseTo(-floorThickness, 3)
    for (const { name, solid } of s.print.filter((p) => ['side-board', 'side-wall'].includes(p.name))) {
      const mesh = solid.getMesh()
      const v = (i: number) => mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3)
      let hanging = 0
      for (let t = 0; t < mesh.triVerts.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => v(mesh.triVerts[t + k]))
        const [u, w] = [b, c].map((q) => [q[0] - a[0], q[1] - a[1], q[2] - a[2]])
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
        const size = Math.hypot(...n)
        if (size > 0.02 && -n[2] / size > Math.sin((46 * Math.PI) / 180) && Math.min(a[2], b[2], c[2]) > 0.1) hanging += size / 2
      }
      expect(hanging, name).toBeLessThan(mould.hollowBoards === false ? 120 : 40)
    }
    expect(foot.depth).toBeGreaterThan(20)
    deleteSolids(s)
  }, 60_000)
})

describe('the grips of a trimmed board', () => {
  it.each([['five-part', 'Cup'], ['four-part', 'Cup'], ['five-part', 'Tumbler'], ['five-part', 'Bowl'], ['five-part', 'Vase'], ['five-part', 'Bottle']] as [MouldType, string][])('have room for three fingers: %s, %s', (mouldType, preset) => {
    const s = buildMouldSolids(api, design(mouldType, { clipSlots: false }, preset))
    const { board, grips, foot, floorThickness } = s.pours[0]
    expect(liftOf(s)).toBeGreaterThanOrEqual(TRIM.least)
    const { gap, bar, hole, along } = grips!
    expect(along[1] - along[0]).toBeGreaterThanOrEqual(TRIM.fingers)
    expect(hole[1] - hole[0]).toBeGreaterThanOrEqual(15)
    // Nothing is in the way of a fingertip beside either bar, from the back to well past the plate. The holes are pointed at both ends.
    const end = (hole[1] - hole[0]) / 2
    for (const side of [1, -1])
      for (const x of [hole[0] + 1, hole[0] + 7.5])
        for (let z = along[0] + end; z <= along[1] - end; z += 4) expect(Math.min(...board.rayCast([side * x, -floorThickness - 5, z], [side * x, 300, z]).map((h) => h.position[1])), `${side * x}, ${z}`).toBeGreaterThan(HOLLOW.finger.deep - 0.5)
    // The bars stay clear of the shell, and apart from each other, from end to end.
    for (let z = foot.zMin + 1; z < foot.zMax; z += 3) {
      for (const x of [0, gap / 2 - 0.2, 0.2 - gap / 2]) expect(board.rayCast([x, -floorThickness - 5, z], [x, 0.4, z]), `gap at ${z}`).toHaveLength(0)
      // The ends have the groove for the walls' ridge in them.
      if (z < foot.zMin + 3 || z > foot.zMax - 3) continue
      for (const x of [gap / 2 + 2, gap / 2 + bar - 2]) {
        const [, top, shell] = board.rayCast([x, -floorThickness - 5, z], [x, 300, z]).map((h) => h.position[1]).sort((a, b) => a - b)
        // A bar stops where the pot is too narrow for it, such as in a bottle's neck.
        if (top > 0.5 && shell !== undefined) expect(shell - top, `bar at ${z}`).toBeGreaterThan(1.5)
      }
    }
    deleteSolids(s)
  }, 60_000)
})

describe('the slots for the clips', () => {
  it.each([['five-part', 'Cup', {}], ['four-part', 'Cup', {}], ['five-part', 'Tumbler', { footStyle: 'seam' }], ['five-part', 'Bowl', { blockShape: 'round' }], ['four-part', 'Vase', { blockShape: 'octagon' }], ['five-part', 'Bottle', { blockShape: 'round' }]] as [MouldType, string, Partial<MouldSettings>][])('take a clip on each side, with solid plastic all round: %s, %s, %o', (mouldType, preset, mould) => {
    const s = buildMouldSolids(api, design(mouldType, mould, preset))
    const { board, slots, grips, foot, floorThickness } = s.pours[0]
    expect(grips).toBeNull()
    const { x, z, deep } = slots!
    expect(CLIP_SLOT.deep).toContain(deep)
    const [thick, long] = [CLIP.gripThickness / 2, CLIP.gripHeight / 2]
    const back = -floorThickness
    for (const side of [1, -1]) {
      // A block the size of the grip goes in, and the plastic over and beside it is at least as thick as it should be.
      const block = (grown: number, y: number) => {
        const cube = api.Manifold.cube([2 * (thick + grown), y, 2 * (long + grown)])
        const at = cube.translate([side * x - thick - grown, back, z - long - grown])
        cube.delete()
        return at
      }
      const grip = block(0, deep)
      expect(volume(grip.intersect(board))).toBe(0)
      grip.delete()
      const round = block(CLIP_SLOT.gap + CLIP_SLOT.wall - 0.05, deep - 1)
      const [empty] = [volume(round.subtract(board))]
      round.delete()
      // The slot with its pointed end and eased mouth, and nothing else: no wall of it is broken through.
      const [w, l] = [2 * (thick + CLIP_SLOT.gap), 2 * (long + CLIP_SLOT.gap)]
      const point = Math.min(w / 2, CLIP_SLOT.wall - 0.05)
      const pointed = w * point - point ** 2
      expect(empty).toBeGreaterThan((deep - 1) * w * l)
      expect(empty).toBeLessThan((deep - 1) * (w * l + pointed) + 2 * (w + l) + 20)
      for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]]) {
        const [end, face] = board.rayCast([side * x + dx * thick, back - 5, z + dz * long], [side * x + dx * thick, 300, z + dz * long]).map((h) => h.position[1]).sort((a, b) => a - b)
        expect(end).toBeCloseTo(back + deep, 2)
        expect(face - end).toBeGreaterThan(CLIP_SLOT.skin - 0.05)
      }
    }
    // The halves of the board meet in a strip at each end, and nowhere else.
    for (const end of [foot.zMin + 5, foot.zMax - 5]) {
      const ys = (at: number) => board.rayCast([at, back - 5, end], [at, 0.3, end])
      expect(ys(CLIP_SLOT.between / 2 - 0.1)).toHaveLength(0)
      expect(ys(CLIP_SLOT.between / 2 + 0.1).length).toBeGreaterThan(0)
    }
    const middle = (foot.zMin + foot.zMax) / 2
    expect(board.rayCast([CLIP_SLOT.between / 2 + 3, back - 5, middle], [CLIP_SLOT.between / 2 + 3, 0.3, middle])).toHaveLength(0)
    deleteSolids(s)
  }, 60_000)

  it('save plastic over finger grips, and give way to them where there is no room', () => {
    const [slotted, gripped] = [true, false].map((clipSlots) => buildMouldSolids(api, design('five-part', { clipSlots })))
    expect(sidePlastic(slotted)).toBeLessThan(sidePlastic(gripped))
    expect(liftOf(slotted)).toBeGreaterThan(liftOf(gripped))
    expect(gripped.pours[0].slots).toBeNull()
    // Too short a pot for a clip's grip to lie along.
    const d = design('five-part', { galleryHeight: 5, footStyle: 'seam' })
    const low = buildMouldSolids(api, { ...d, pot: { ...d.pot, points: d.pot.points.map((q) => ({ ...q, height: q.height * 0.35 })) } })
    expect(low.pours[0].slots).toBeNull()
    for (const { name, solid } of low.print) expect(pieceCount(solid), name).toBe(1)
    for (const s of [slotted, gripped, low]) deleteSolids(s)
  }, 60_000)
})

describe('trimming', () => {
  const lift = (p: Project) => {
    const s = buildMouldSolids(api, p, 0.5)
    const by = liftOf(s)
    deleteSolids(s)
    return by
  }
  it('is on for a new design, and off for one saved before it was added', () => {
    expect(defaultProject().mould.trimBoards).toBe(true)
    expect(normalizeProject({ mould: {} } as never).mould.trimBoards).toBe(true)
    const { trimBoards: _, clipSlots: __, ...old } = defaultProject().mould
    expect(normalizeProject({ ...defaultProject(), mould: old as never }).mould).toMatchObject({ trimBoards: false, clipSlots: false })
    // One trimmed in 0.13, before there were slots, keeps its finger grips.
    expect(normalizeProject({ ...defaultProject(), mould: { ...old, trimBoards: true } as never }).mould).toMatchObject({ trimBoards: true, clipSlots: false })
  })
  it('leaves two sides, fixed boxes and boards with end plugs at their full height', () => {
    expect(lift(design('three-part'))).toBe(0)
    expect(lift(design('five-part', { boxSize: 'medium' }))).toBe(0)
    expect(lift(design('five-part', { endPlugs: true }))).toBe(0)
  }, 60_000)
  it('goes all the way up on a pot too narrow for finger holes', () => {
    const d = design('five-part')
    const small = { ...d, pot: { ...d.pot, points: d.pot.points.map((q) => ({ ...q, radius: q.radius * 0.5 })) } }
    const s = buildMouldSolids(api, small)
    expect(s.pours[0].grips).toBeNull()
    expect(liftOf(s)).toBeGreaterThan(5)
    for (const { name, solid } of s.print) expect(pieceCount(solid), name).toBe(1)
    deleteSolids(s)
  }, 60_000)
})
