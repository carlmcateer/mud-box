import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { capacityOf, FLUID_OUNCE, resizeToHold } from './capacity'
import { betterMould, START_KINDS, startChoice, startHandle, startingFrom, startPoints, tooBigFor } from './catalogue'
import { defaultFootRing, defaultMould, defaultPot, defaultProject, normalizeProject, PRESETS, sanitizePot } from './defaults'
import { buildMould } from './mould'
import { castPiece } from './piece'
import { bedOf, fitsBed } from './printBed'
import { buildProfile } from './profile'
import type { MeshArrays, MouldType, PotDesign } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

const ALL = START_KINDS.flatMap((kind) => kind.variations.flatMap((variation) => variation.sizes.map((size) => ({ id: size.id, kind, variation, size }))))
const startWith = (id: string, wall = 5): PotDesign => {
  const { size } = startChoice(id)!
  const points = startPoints(size, defaultPot(), wall)
  return sanitizePot({ ...defaultPot(), points, handle: startHandle(size, points[points.length - 1].height) })
}
const volume = ({ positions, indices }: MeshArrays) => {
  const m = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices }))
  const v = m.volume()
  m.delete()
  return v
}

describe('the lists', () => {
  it('have a usual size for every kind, and no two sizes with the same id or words', () => {
    for (const k of START_KINDS) {
      expect(startChoice(k.usual)?.kind.name, k.name).toBe(k.name)
      for (const v of k.variations) expect(new Set(v.sizes.map((s) => s.name + s.label)).size, `${k.name} ${v.name}`).toBe(v.sizes.length)
    }
    expect(new Set(ALL.map((x) => x.id)).size).toBe(ALL.length)
  })
  it('say the same in both units', () => {
    const number = (words: string) => (parseInt(words) || 0) + ({ '¼': 0.25, '½': 0.5, '¾': 0.75 }[/[¼½¾]/.exec(words)?.[0] ?? ''] ?? 0)
    for (const { id, size } of ALL) {
      const [a, b] = size.label.split(' · ')
      const [metric, other] = a.includes('oz') ? [b, a] : [a, b]
      const [mm, imperial] = [parseInt(metric), number(other) * (size.by === 'capacity' ? FLUID_OUNCE : 25.4)]
      expect(Math.abs(mm / size.value - 1), id).toBeLessThan(0.02)
      expect(Math.abs(imperial / size.value - 1), `${id}: ${size.label}`).toBeLessThan(0.04)
    }
  })
  it('know the pot they made, until you change it', () => {
    for (const { id, size } of ALL) for (const wall of [3, 5]) expect(startingFrom(startWith(id, wall), wall)?.size.id, `${id} at ${wall} mm`).toBe(size.id)
    const mug = startWith('mug-straight-standard')
    expect(startingFrom({ ...mug, points: mug.points.map((p, i) => (i === 1 ? { ...p, radius: p.radius + 1 } : p)) }, 5)).toBeNull()
    // A new design is the starting cup.
    expect(startingFrom(defaultPot(), 5)?.size.name).toBe('Starting cup')
    expect(startWith('cup-rounded-starting-cup').points).toEqual(PRESETS[0].points)
  })
  it('suggest the mould that suits', () => {
    const better = (id: string, mouldType: MouldType) => betterMould(startChoice(id)!, { ...defaultProject(), mouldType }, startWith(id).points)
    expect(better('mug-straight-standard', 'four-part')).toBe('three-part')
    expect(better('plate-coupe-side-plate', 'three-part')).toBe('one-piece')
    expect(better('moon-jar-round-small', 'one-piece')).toBe('three-part')
    expect(better('moon-jar-round-small', 'four-part')).toBeNull()
    // A true ball needs a seam across it. Other shapes keep theirs, unless a level seam won't let them out.
    for (const type of ['one-piece', 'three-part'] as const) expect(better('moon-jar-full-round-small', type)).toBe('two-part')
    for (const id of ['moon-jar-full-round-small', 'moon-jar-round-small', 'cup-rounded-starting-cup']) expect(better(id, 'two-part'), id).toBeNull()
    for (const id of ['vase-flared-neck-bud', 'vase-cylinder-bud']) expect(better(id, 'two-part'), id).toBe('three-part')
    expect(better('bowl-round-cereal', 'two-part')).toBe('one-piece')
  })
})

describe('a size', () => {
  it.each([3, 5, 7])('measures what it says with clay %s mm thick', (wall) => {
    for (const { id, size } of ALL) {
      const pot = startWith(id, wall)
      expect(sanitizePot(pot), id).toEqual(pot)
      const { rises, height, maxRadius } = buildProfile(pot.points)
      expect(rises, id).toBe(true)
      const is = size.by === 'capacity' ? capacityOf(pot, wall).usual : size.by === 'height' ? height : 2 * maxRadius
      expect(Math.abs(is / size.value - 1), `${id}: ${is}`).toBeLessThan(0.01)
    }
  })
  it('is about the size of what you can buy', () => {
    const at = (id: string) => {
      const { height, maxRadius } = buildProfile(startWith(id, 4).points)
      return [2 * maxRadius, height]
    }
    const mug = at('mug-straight-standard')
    expect(mug[0]).toBeGreaterThan(76)
    expect(mug[0]).toBeLessThan(88)
    expect(mug[1]).toBeGreaterThan(90)
    expect(mug[1]).toBeLessThan(103)
  })
})

describe('what a pot holds', () => {
  const measured = (pot: PotDesign, wall: number) => {
    const project = normalizeProject({ ...defaultProject(), shrinkagePercent: 0, pot })
    const mould = buildMould(api, project, 0.5)
    const { slip } = castPiece(api, project, wall, 0, mould.cavity, 1)
    const all = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: slip!.positions, triVerts: slip!.indices }))
    const top = buildProfile(pot.points).height
    const upTo = (z: number) => all.trimByPlane([0, 0, -1], -z).volume() / 1000
    return { brim: upTo(top), usual: upTo(top * 0.9) }
  }
  it.each([['cup-rounded-starting-cup', 5, true], ['mug-straight-large', 3, true], ['bowl-round-cereal', 4, true], ['plate-rimmed-side-plate', 4, true], ['moon-jar-round-small', 6, false], ['vase-flared-neck-bud', 5, false], ['bottle-flask-sake-flask', 4, true]] as const)('is what the finished pot has room for: %s, %s mm, foot ring %s', (id, wall, enabled) => {
    const start = startWith(id, wall)
    const pot = { ...start, footRing: { ...defaultFootRing(), enabled }, handle: { ...start.handle, enabled: false } }
    const [is, should] = [capacityOf(pot, wall), measured(pot, wall)]
    expect(Math.abs(is.brim / should.brim - 1), `${is.brim} for ${should.brim}`).toBeLessThan(0.02)
    expect(Math.abs(is.usual / should.usual - 1), `${is.usual} for ${should.usual}`).toBeLessThan(0.02)
  })
  it('scales a shape of your own to hold more or less, as far as a pot may go', () => {
    const pot = defaultPot()
    for (const ml of [60, 250, 900]) expect(capacityOf({ ...pot, points: resizeToHold(pot, ml, 5) }, 5).usual / ml).toBeCloseTo(1, 2)
    const { maxRadius } = buildProfile(resizeToHold(pot, 1e6, 5))
    expect(maxRadius).toBeGreaterThan(118)
    expect(buildProfile(resizeToHold(pot, 0, 5)).maxRadius).toBeLessThan(12)
  })
})

const GROUPS: [string, string[]][] = [['drinking', ['Mug', 'Cup', 'Tumbler']], ['eating', ['Bowl', 'Plate', 'Candle jar']], ['keeping', ['Vase', 'Moon jar', 'Bottle', 'Planter']]]
describe.each(GROUPS)('builds for %s', (_, kinds) => {
  it.each(ALL.filter((x) => kinds.includes(x.kind.name)).map((x) => [x.id, x.variation.suits] as const))('%s in a %s mould', (id, mouldType) => {
    for (const type of mouldType === 'one-piece' ? (['one-piece', 'three-part'] as const) : betterMould({ ...startChoice(id)!, size: { ...startChoice(id)!.size, handle: undefined } }, { ...defaultProject(), mouldType: 'two-part' }, startWith(id).points) === null && mouldType !== 'two-part' ? ([mouldType, 'two-part'] as const) : ([mouldType] as const)) {
      const project = normalizeProject({ ...defaultProject(), mouldType: type, pot: type === 'two-part' ? { ...startWith(id), handle: { ...startWith(id).handle, enabled: false } } : startWith(id), mould: defaultMould(type) })
      const result = buildMould(api, project, 0.5)
      // A tiny cup's foot has no room for an air valve, nor for words in a mould it doesn't need.
      expect(result.warnings.filter((w) => !w.includes('too small for the air release') && (type === mouldType || !w.includes('plaster amounts'))), type).toEqual([])
      // The marks in the list agree with the pieces, give or take 2 mm right at the edge.
      for (const bed of [180, 220, 256, 300, 'h2d'] as const) {
        const { most, height } = bedOf(bed)
        const fits = (spare: number) => result.pieces.every((p) => fitsBed([p.size[0] + spare, p.size[1] + spare, p.size[2] + spare], bed))
        const marked = tooBigFor(startChoice(id)!.size, project.pot.points, project, bed)
        if (fits(2)) expect(marked, `${type}, fits ${bed} (${most.x}, ${height})`).toBe(false)
        else if (!fits(-2)) expect(marked, `${type}, too big for ${bed}`).toBe(true)
      }
      for (const p of result.parts) expect(volume(p.plaster), p.name).toBeGreaterThan(0)
    }
  })
})
