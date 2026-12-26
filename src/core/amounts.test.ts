import { beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { BOX_SIZES, defaultProject, EARS, LABEL, LETTERS, normalizeProject } from './defaults'
import { boxName, canWrite, fitLetters } from './lettering'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount } from './mould'
import { boxWords, bucketLitres, defaultPlaster, easyWeight, exactMix, formatWeight, mixes, mixFor } from './plaster'
import type { BlockShape, MeshArrays, MouldType, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const design = (mouldType: MouldType, mould: object = {}, rest: Partial<Project> = {}) => {
  const d = defaultProject()
  return normalizeProject({ ...d, mouldType, ...rest, mould: { ...d.mould, ...mould } })
}
const volumeOf = (m: Manifold) => {
  const v = m.volume()
  m.delete()
  return v
}

describe('how much plaster and water', () => {
  const usual = defaultPlaster()
  it('matches the usual figures for pottery plaster', () => {
    // At 70 : 100 a litre of wet plaster holds about 0.93 kg of plaster and 0.65 kg of water.
    const bare = exactMix(1e6, { ...usual, extraPercent: 0 })
    expect(bare.plaster).toBeCloseTo(935, -1)
    expect(bare.water / bare.plaster).toBeCloseTo(0.7, 6)
    // A common rule of thumb, 1.36 kg of plaster in 0.95 L of water for 1.31 L of mould, has about a tenth to spare.
    const rule = exactMix(1.311e6, usual)
    expect(rule.plaster / 1360).toBeCloseTo(1, 1)
    expect(rule.water / 946).toBeCloseTo(1, 1)
  })
  it('fills the space: more water needs less plaster', () => {
    const [thin, thick] = [exactMix(1e6, { ...usual, waterRatio: 90 }), exactMix(1e6, { ...usual, waterRatio: 45 })]
    expect(thin.plaster).toBeLessThan(thick.plaster)
    for (const m of [thin, thick]) expect((m.water + m.plaster / 2.7) / 1000).toBeCloseTo(1.1, 6)
  })
  it('rounds to what is easy to weigh, and adds up', () => {
    expect([12.4, 88, 742, 1060.4].map((g) => easyWeight(g, 'g'))).toEqual([12, 90, 740, 1060])
    const { each, total } = mixes([{ pouredVolume: 1.03e6 }, { pouredVolume: 0.086e6 }], usual)
    expect(total.plaster).toBe(each[0].mix.plaster + each[1].mix.plaster)
    expect(bucketLitres(1540)).toBe(3.5)
  })
  it('writes weights in each unit', () => {
    expect(formatWeight(1060, 'g')).toBe('1060 g')
    expect(formatWeight(1060, 'kg')).toBe('1.06 kg')
    expect(formatWeight(60, 'kg')).toBe('0.060 kg')
    expect(formatWeight(mixFor(1.03e6, { ...usual, units: 'lb' }).plaster, 'lb')).toMatch(/^2 lb \d+(\.5)? oz$/)
    // Never sixteen ounces.
    for (let g = 1; g < 3000; g += 7) expect(formatWeight(easyWeight(g, 'lb'), 'lb')).not.toMatch(/16 oz|^0 lb/)
  })
  it('keeps the settings in range, and gives an older design the defaults', () => {
    expect(normalizeProject({}).plaster).toEqual(usual)
    expect(normalizeProject({ plaster: { waterRatio: 5000, extraPercent: -3, units: 'stone' } }).plaster).toEqual({ waterRatio: 120, extraPercent: 0, units: 'g' })
  })
})

describe('the words', () => {
  it('can all be written', () => {
    for (const units of ['g', 'kg', 'lb'] as const)
      for (const name of ['SIDE', 'FOOT', null])
        for (let v = 1e4; v < 9e6; v *= 1.37) {
          const w = boxWords(name, v, { waterRatio: 66.5, extraPercent: 10, units })
          for (const line of [w.name ?? '', ...w.amounts, w.ratio]) expect(canWrite(line), line).toBe(true)
        }
  })
  it('lose the ratio, then the name, before they get too small', () => {
    const w = boxWords('SIDE', 1e6, defaultPlaster())
    const at = (width: number, height: number) => fitLetters(w, width, height)?.lines.length
    expect(at(150, 70)).toBe(4)
    expect(fitLetters(w, 500, 500)!.size).toBe(LETTERS.most)
    expect([at(150, 21), at(150, 14), at(150, 8)]).toEqual([3, 2, undefined])
    expect(at(20, 70)).toBeUndefined()
  })
})

describe("the design's name on the box", () => {
  const long = "Carl's fluted vase & jug #2 (quick test)"
  it('is in capitals, with no letters it cannot write', () => {
    expect(boxName('Blue mug')).toBe('BLUE MUG')
    expect(boxName('  Káva_hrnek  v2.1 ☕️ ')).toBe('KAVA-HRNEK V2.1')
    expect(boxName('Carl’s jug')).toBe("CARL'S JUG")
    for (const none of ['', '  ', '!!', '花瓶', defaultProject().name]) expect(boxName(none), none).toBe('')
    for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -+/#()'!&.:") expect(canWrite(c), c).toBe(true)
  })
  it('comes first, is kept longest, and never makes the amounts smaller', () => {
    const [short, named, none] = ['MUG', boxName(long), ''].map((d) => boxWords('SIDE', 1e6, defaultPlaster(), d))
    const lines = (h: number) => fitLetters(short, 150, h)?.lines.map((l) => l.split(' ')[0])
    expect(lines(70)).toEqual(['MUG', 'SIDE', 'PLASTER', 'WATER', '70'])
    expect([lines(27), lines(21), lines(14), lines(8)]).toEqual([['MUG', 'SIDE', 'PLASTER', 'WATER'], ['MUG', 'PLASTER', 'WATER'], ['PLASTER', 'WATER'], undefined])
    expect(fitLetters(none, 150, 70)!.lines[0]).toBe('SIDE')
    for (const width of [50, 80, 150, 300]) {
      const [a, b] = [fitLetters(short, width, 45)!, fitLetters(named, width, 45)!]
      expect(b.size).toBe(a.size)
      expect(b.first).toBeGreaterThanOrEqual(LETTERS.least)
      expect(boxName(long).startsWith(b.lines[0])).toBe(true)
      expect(b.lines[0].length).toBeGreaterThan(8)
    }
  })
  it('is on the walls and the labels of every part, prints without supports, and leaves fixed walls alone', () => {
    const volumes = (name: string, mould: object) => {
      const s = buildMouldSolids(api, design('three-part', mould, { name }))
      const print = Object.fromEntries(s.print.map((p) => {
        expect(p.solid.status()).toBe('NoError')
        expect(pieceCount(p.solid), p.name).toBe(1)
        if (/wall|label/.test(p.name)) expect(overhang(toArrays(p.solid)), p.name).toBeLessThan(45.5)
        return [p.name, p.solid.volume()]
      }))
      deleteSolids(s)
      return print
    }
    const [plain, named] = [volumes('', {}), volumes(long, {})]
    for (const wall of ['side-wall', 'foot-wall']) expect(named[wall], wall).toBeGreaterThan(plain[wall] + 5)
    const [bare, fixed] = [volumes('', { boxSize: 'medium' }), volumes(long, { boxSize: 'medium' })]
    expect(fixed['side-wall']).toBe(bare['side-wall'])
    expect(fixed['side-label']).toBeGreaterThan(bare['side-label'] + 5)
  })
})

/** The steepest any face leans out over nothing, degrees past upright, leaving out the bed. */
function overhang({ positions: p, indices: ix }: MeshArrays): number {
  let worst = 0
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < 0.01) continue
    if ([a, b, c].every((q) => Math.abs(p[q + 2] - EARS.recess.height) < 1e-3)) continue // the roof of a brim ear's recess, a ledge 0.6 mm deep
    const [u, v] = [b, c].map((q) => [0, 1, 2].map((k) => p[q + k] - p[a + k]))
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const size = Math.hypot(...n)
    if (size > 1e-4) worst = Math.max(worst, (Math.asin(Math.max(0, -n[2] / size)) * 180) / Math.PI)
  }
  return worst
}

const SHAPES: BlockShape[] = ['box', 'octagon', 'round']
const KINDS = (['one-piece', 'three-part', 'four-part', 'five-part'] as const).flatMap((kind) => SHAPES.map((shape) => [kind, shape] as const))

describe.each(KINDS)('amounts on the walls: %s, %s', (kind, blockShape) => {
  it.each(['inset', 'outside'] as const)('stand out from every wall and nothing else, and print without supports (%s foot)', (footStyle) => {
    if (kind === 'one-piece' && footStyle === 'outside') return
    const [bare, lettered] = [false, true].map((amountsOnWalls) => buildMouldSolids(api, design(kind, { blockShape, footStyle, amountsOnWalls })))
    expect(lettered.noRoomForAmounts).toBe(false)
    lettered.pours.forEach((p, i) => {
      const was = bare.pours[i]
      expect(p.label).toBeNull()
      p.walls.forEach((wall, k) => {
        expect(wall.status()).toBe('NoError')
        expect(pieceCount(wall)).toBe(1)
        // Nothing taken away, and a useful amount added, all of it outside.
        expect(volumeOf(was.walls[k].subtract(wall))).toBeLessThan(0.01)
        const added = wall.subtract(was.walls[k])
        expect(added.volume()).toBeGreaterThan(20)
        for (const x of [p.poured, p.board, ...p.clips, ...p.handles]) expect(volumeOf(added.intersect(x))).toBeLessThan(0.001)
        // Clear of the clips as they come up, and of the other wall.
        for (const clip of p.clips) for (const up of [40, 80]) expect(volumeOf(clip.translate([0, up, 0]).intersect(added))).toBeLessThan(0.001)
        added.delete()
      })
    })
    for (const x of lettered.print.filter((q) => q.kind === 'wall')) expect(overhang(toArrays(x.solid)), x.name).toBeLessThanOrEqual(45.05)
    expect(lettered.print.filter((x) => x.kind === 'label')).toHaveLength(0)
    for (const s of [bare, lettered]) deleteSolids(s)
  }, 60_000)

  it('go on a label for a fixed box, whose walls stay the same for every design', () => {
    for (const { name } of BOX_SIZES.slice(0, 2)) {
      const mould = { blockShape, boxSize: name, footStyle: 'outside' }
      const small = design(kind, mould)
      small.pot.points = small.pot.points.map((q) => ({ ...q, height: q.height * 0.6, radius: q.radius * 0.8 }))
      const [a, b] = [small, { ...small, plaster: { ...small.plaster, waterRatio: 80 } }].map((p) => buildMouldSolids(api, p))
      const of = (s: typeof a, k: string) => s.print.filter((x) => x.kind === k)
      expect(a.boxNote).toBeNull()
      expect(of(a, 'label').map((x) => x.count)).toEqual(kind === 'one-piece' ? [1] : [a.pours.length - 1, 1])
      of(a, 'wall').forEach((x, i) => expect(x.solid.volume()).toBe(of(b, 'wall')[i].solid.volume()))
      expect(of(a, 'label')[0].solid.volume()).not.toBeCloseTo(of(b, 'label')[0].solid.volume(), 3)
      for (const x of [...of(a, 'label'), ...of(a, 'wall')]) {
        expect(x.solid.status()).toBe('NoError')
        expect(pieceCount(x.solid), x.name).toBe(1)
        // The gaps between the tabs of a wall's brim ears are holes too, so the walls are checked without them below.
        if (x.kind === 'label') expect(x.solid.genus(), x.name).toBe(0)
        expect(x.solid.boundingBox().min[2]).toBeCloseTo(0, 6)
        expect(overhang(toArrays(x.solid)), x.name).toBeLessThanOrEqual(45.05)
      }
      for (const { label, walls, clips, handles, poured, board } of a.pours) {
        for (const x of [...walls, ...clips, ...handles, poured, board]) expect(volumeOf(label!.intersect(x))).toBeLessThan(0.001)
        for (const wall of walls) expect(wall.genus()).toBe(0)
        // It lifts straight out, but can't fall forwards, sideways or through.
        const moved = (v: [number, number, number]) => volumeOf(label!.translate(v).intersect(walls[0]))
        for (const up of [1, 10, LABEL.height]) expect(moved([0, up, 0])).toBeLessThan(0.001)
        for (const v of [[-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as [number, number, number][]) expect(moved(v)).toBeGreaterThan(1)
      }
      for (const s of [a, b]) deleteSolids(s)
    }
  }, 90_000)
})

describe('amounts in a finished mould', () => {
  it('says so when a wall is too small for them', () => {
    const tiny = design('three-part', {}, { potSource: 'test-cup', shrinkagePercent: 0 })
    const r = buildMould(api, normalizeProject({ ...tiny, shape: { height: 20, footDiameter: 10, bellyDiameter: 20, rimDiameter: 20 }, plaster: { units: 'lb' } }))
    expect(r.warnings.some((w) => w.includes('too small to write'))).toBe(true)
  })
  it('puts the label where the wall is', () => {
    const r = buildMould(api, design('one-piece', { boxSize: 'medium' }))
    expect(r.pieces.map((p) => `${p.name}×${p.count}`)).toContain('one-piece-label×1')
    expect(r.assembly.filter((p) => p.kind === 'label')).toHaveLength(1)
  })
})
