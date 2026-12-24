import { beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { useStore } from '../state/store'
import { defaultProject, defaultTexture, normalizeProject, PRESETS, sanitizeTexture, sideCount } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, placeInCup } from './mould'
import { curveShape } from './curve'
import { castPot } from './pot'
import { attractorWeight, goesOutward, sharedOut, textureOffset, TEXTURES } from './textures'
import { checkRelease } from './wall'
import type { Attractor, ControlPoint, Project, TextureSettings, TwistSettings } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

/** A small picture: soft grey rings. */
const picture = { name: 'rings', width: 32, height: 32, data: btoa(String.fromCharCode(...Array.from({ length: 1024 }, (_, i) => Math.round(127 + 127 * Math.cos(Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5) / 2))))) }
const textured = (texture: Partial<TextureSettings>, points = PRESETS[0].points, patch: Partial<Project> = {}, twist: TwistSettings = { degrees: 0, easing: 'linear' }): Project => {
  const d = defaultProject()
  return { ...d, ...patch, pot: { ...d.pot, points, twist, texture: { ...defaultTexture(), image: picture, ...texture } } }
}
const cylinder: ControlPoint[] = [0, 40, 80].map((height) => ({ height, radius: 33, ...curveShape() }))
/** Makes side A different from the others. */
const oneSide: Attractor = { id: 'a', kind: 'point', distanceFromAxis: 33, height: 40, secondDistanceFromAxis: 0, secondHeight: 0, angle: 0, reach: 40, effect: 'fade', strength: 100 }
const TYPES = TEXTURES.map((t) => t.id).filter((t) => t !== 'none')
const volume = (m: Manifold) => {
  const v = m.volume()
  m.delete()
  return v
}

describe('every texture', () => {
  const pot = { height: 80, circumference: 207, sides: 2 }

  it('closes: the wall at 0° is the wall at 360°', () => {
    for (const type of TYPES)
      for (const height of [11, 23.7, 40, 61.3])
        for (const twist of [0, 1.1]) {
          const at = (angle: number) => textureOffset({ ...defaultTexture(), image: picture, type, seamFadeAngle: 0 }, { angle, twist, height, radius: 33 }, pot)
          expect(at(0), type).toBeCloseTo(at(2 * Math.PI), 9)
          expect(Math.abs(at(1e-6) - at(2 * Math.PI - 1e-6)), type).toBeLessThan(1e-3)
        }
  })

  it('is nothing at the foot and the seams, and never more than the amplitude', () => {
    for (const type of TYPES) {
      const t = { ...defaultTexture(), image: picture, type, amplitude: 2 }
      const at = (angle: number, height: number) => textureOffset(t, { angle, twist: 0.4, height, radius: 33 }, pot)
      let most = 0
      for (let a = 0; a < 6.28; a += 0.05) {
        expect(at(a, 0)).toBeCloseTo(0, 9)
        for (let z = 0; z <= 80; z += 2) most = Math.max(most, Math.abs(at(a, z)))
      }
      for (const z of [10, 30, 50]) for (const seam of [0, Math.PI]) expect(at(seam, z)).toBeCloseTo(0, 9)
      expect(most, type).toBeGreaterThan(1.2)
      expect(most, type).toBeLessThanOrEqual(2)
    }
  })
})

describe('waves, bubbles and tiles', () => {
  it('share out evenly between the sides, whatever is asked for', () => {
    expect([1, 2, 3, 4].map((sides) => sharedOut(13, sides))).toEqual([13, 14, 12, 12])
    expect(sharedOut(1, 4)).toBe(4)
    expect(sharedOut(13.4, 0)).toBe(13)
  })
  it('make every side the same piece, with a twist and a gradient too', () => {
    for (const mouldType of ['three-part', 'four-part', 'five-part'] as const)
      for (const { points } of PRESETS)
        for (const texture of [{ type: 'waves', count: 13 }, { type: 'waves', count: 1 }, { type: 'bubbles', bubbleWidth: 7.3 }, { type: 'bubbles', bubbleWidth: 90 }, { type: 'flutes', fluteCount: 17 }, { type: 'flutes', fluteCut: 'flat', fluteCount: 9 }, { type: 'facets', bubbleWidth: 7.3, facetRandomness: 70 }, { type: 'image', imageFit: 'tile', imageScale: 31 }] as const)
          expect(castPot(textured({ ...texture, seamFadeAngle: 0, gradientStrength: 50 }, points, { mouldType }, { degrees: 77, easing: 'easeIn' })).wall.sidesMatch, `${mouldType} ${JSON.stringify(texture)}`).toBe(true)
  })
})

describe('flutes and facets', () => {
  const pot = { height: 80, circumference: 207, sides: 3 }
  const seam = Math.PI / 2 + Math.PI / 3
  const cut = (t: Partial<TextureSettings>, angle: number, height = 40) => textureOffset({ ...defaultTexture(), seamFadeAngle: 0, footFadeHeight: 0, ...t }, { angle, twist: 0, height, radius: 33 }, pot)

  it('only ever cut in, as deep as asked, with a ridge on every seam', () => {
    for (const texture of [{ type: 'flutes' }, { type: 'facets' }, { type: 'facets', facetRandomness: 100 }] as const) {
      let [low, high] = [0, 0]
      for (let a = 0; a < 6.28; a += 0.01) for (let z = 1; z < 80; z += 1.5) [low, high] = [Math.min(low, cut(texture, a, z)), Math.max(high, cut(texture, a, z))]
      expect(high).toBe(0)
      expect(low).toBeGreaterThanOrEqual(-1)
      expect(low).toBeLessThan(-0.97)
    }
    for (const side of [0, 1, 2]) expect(cut({ type: 'flutes', fluteCount: 15 }, seam + (side * 2 * Math.PI) / 3)).toBeCloseTo(0, 6)
  })

  it('make flat faces really flat', () => {
    // Everywhere on one of 12 faces is as far from the axis, measured square to the face.
    const facing = seam + Math.PI / 12
    for (const off of [-0.2, -0.1, 0, 0.15, 0.25]) expect((33 + cut({ type: 'flutes', fluteCut: 'flat', fluteCount: 12 }, facing + off)) * Math.cos(off)).toBeCloseTo(33 * Math.cos(Math.PI / 12), 6)
  })

  it('flat faces let go in every mould with sides, with no seam fade', () => {
    for (const mouldType of ['three-part', 'four-part', 'five-part'] as const)
      for (const fluteCount of [6, 8, 12, 20, 40])
        for (const plainRim of [0, 14]) {
          const p = textured({ type: 'flutes', fluteCut: 'flat', fluteCount, plainRim, seamFadeAngle: 0 }, undefined, { mouldType })
          expect(checkRelease(castPot(p).wall, sideCount(mouldType)).locking, `${mouldType} ${fluteCount} ${plainRim}`).toBeNull()
        }
  })

  it('let go as they come in a mould with three or four sides', () => {
    for (const mouldType of ['four-part', 'five-part'] as const)
      for (const type of ['flutes', 'facets'] as const) expect(buildMould(api, textured({ type, seamFadeAngle: 0, plainRim: 14 }, undefined, { mouldType }), 0.5).warnings, `${mouldType} ${type}`).toEqual([])
  })

  it('take the seam fade away for flat faces, and put it back', () => {
    const s = useStore.getState
    s().newProject()
    const fade = () => s().project.pot.texture.seamFadeAngle
    s().setMouldType('three-part')
    s().setTexture({ type: 'flutes' })
    expect(fade()).toBe(45)
    s().setTexture({ fluteCut: 'flat' })
    expect(fade()).toBe(0)
    s().setMouldType('four-part')
    s().setMouldType('three-part')
    expect(fade()).toBe(0)
    s().setTexture({ type: 'waves' })
    expect(fade()).toBe(45)
    s().setTexture({ seamFadeAngle: 20 })
    s().setTexture({ type: 'flutes' })
    expect(fade()).toBe(20)
    s().newProject()
  })
})

describe('smooth bands', () => {
  it('are left plain by every texture, which still makes a sound mould', () => {
    for (const type of TYPES) {
      const t = { ...defaultTexture(), image: picture, type, seamFadeAngle: 0, plainFoot: 12, plainRim: 15, facetRandomness: 100 }
      let most = 0
      for (let a = 0; a < 6.28; a += 0.02)
        for (let z = 0; z <= 80; z += 0.5) {
          const v = Math.abs(textureOffset(t, { angle: a, twist: 0.3, height: z, radius: 33 }, { height: 80, circumference: 207, sides: 4 }))
          if (z <= 12 || z >= 65) expect(v, `${type} at ${z}`).toBeLessThan(1e-9)
          most = Math.max(most, v)
        }
      expect(most, type).toBeGreaterThan(0.9)
      const r = buildMould(api, textured({ ...t }, undefined, { mouldType: 'five-part' }), 0.5)
      expect(r.sidesMatch, type).toBe(type !== 'image')
      expect(r.warnings.filter((w) => /valid|one piece\./.test(w)), type).toEqual([])
      expect(r.warnings.join(), type).not.toContain('steeper than 45')
    }
  })
  it('may leave no room at all', () => {
    expect(buildMould(api, textured({ type: 'facets', plainFoot: 60, plainRim: 60 }), 0.5).warnings).toEqual([])
  })
})

describe('at the ends', () => {
  it('a wrapped picture has its own top at the rim, not its bottom', () => {
    // White, with a black bottom row.
    const image = { name: 'line', width: 32, height: 32, data: btoa(String.fromCharCode(...Array.from({ length: 1024 }, (_, i) => (i >= 992 ? 0 : 255)))) }
    const at = (height: number) => textureOffset({ ...defaultTexture(), type: 'image', image, seamFadeAngle: 0 }, { angle: 1.5, twist: 0, height, radius: 33 }, { height: 80, circumference: 207, sides: 2 })
    expect(at(80)).toBeCloseTo(at(79.99), 6)
  })

  it('the air valve keeps inside the troughs at a narrow foot', () => {
    const narrow = [[0, 12], [40, 20], [80, 30]].map(([height, radius]) => ({ height, radius, ...curveShape() }))
    for (const amplitude of [2, 3, 4]) {
      const p = textured({ type: 'waves', count: 8, amplitude, footFadeHeight: 0 }, narrow, { mouldType: 'one-piece' })
      const s = buildMouldSolids(api, { ...p, mould: { ...p.mould, airRelease: true }, pot: { ...p.pot, footRing: { ...p.pot.footRing, enabled: false } } })
      const { plug, plaster } = s.pours[0]
      if (plug) expect(volume(plug.intersect(plaster)), `${amplitude} mm`).toBeLessThan(0.01)
      else expect(s.noRoomForAir).toBe(true)
      deleteSolids(s)
    }
  })
})

describe('the release check', () => {
  const locks = (p: Project) => checkRelease(castPot(p).wall, 2)

  it('passes every plain pot in a three-part mould', () => {
    for (const { points } of PRESETS) expect(locks(textured({ type: 'none' }, points)).locking).toBeNull()
  })

  it('finds what locks: 12 waves on a 66 mm pot', () => {
    // [amplitude, seam fade, how far from the seam it locks (0 lets go)]
    const table = [[1, 0, 17], [1, 30, 0], [1, 45, 0], [1.5, 0, 19], [1.5, 30, 17], [1.5, 45, 0], [3, 0, 45], [3, 30, 45], [3, 45, 45]]
    for (const [amplitude, seamFadeAngle, to] of table) {
      const r = locks(textured({ type: 'waves', amplitude, seamFadeAngle }, cylinder, { shrinkagePercent: 0 }))
      expect(Math.abs(r.lockedTo - to), `${amplitude} mm, ${seamFadeAngle}°: ${r.lockedTo}`).toBeLessThan(2.5)
      expect(r.locking === null).toBe(to === 0)
    }
  })

  it('agrees with pulling the finished plaster off the pot', () => {
    for (const [amplitude, seamFadeAngle, holds] of [[1, 45, false], [1, 0, true], [3, 45, true]] as const) {
      const s = buildMouldSolids(api, textured({ type: 'waves', amplitude, seamFadeAngle }))
      const side = placeInCup(s.pours[0].plaster, s.pours[0].toCup)
      expect(volume(side.intersect(s.cavity))).toBeLessThan(1)
      const away = side.translate([0, 1, 0])
      const caught = volume(away.intersect(s.cavity))
      expect(s.release.locking !== null).toBe(holds)
      if (holds) expect(caught).toBeGreaterThan(5)
      else expect(caught).toBeLessThan(1)
      for (const m of [side, away]) m.delete()
      deleteSolids(s)
    }
  }, 30_000)

  it('warns with a fix, and only suggests three parts for a one-piece mould', () => {
    expect(buildMould(api, textured({ type: 'waves' })).warnings).toEqual([])
    const locked = buildMould(api, textured({ type: 'waves', amplitude: 3 }))
    expect(locked.warnings.join()).toContain('locks into the mould near the seam')
    expect(locked.locking!.indices.length).toBeGreaterThan(0)
    const one = buildMould(api, textured({ type: 'waves' }, PRESETS[1].points, { mouldType: 'one-piece' }))
    expect(one.warnings.join()).toContain('Change to a three-part mould')
    expect(one.parts[0].name).toBe('one-piece')
    // A bowl that widens a lot can carry a slight texture that fades out slowly.
    const bowl = buildMould(api, textured({ type: 'waves', amplitude: 0.5, footFadeHeight: 25, rimFadeHeight: 25 }, PRESETS[2].points, { mouldType: 'one-piece' }))
    expect(bowl.warnings).toEqual([])
  }, 30_000)
})

describe('a textured mould', () => {
  it.each(PRESETS.flatMap(({ name, points }) => TYPES.map((type) => ({ name, points, type }))))('is sound: $name with $type', ({ points, type }) => {
    // The Tumbler and Bowl also suit one piece, whose plaster only has to be sound here.
    for (const mouldType of points.every((p, i) => i === 0 || p.radius > points[i - 1].radius) ? (['three-part', 'one-piece'] as const) : (['three-part'] as const)) {
      const project = textured({ type, count: 12 }, points, { mouldType })
      const s = buildMouldSolids(api, project, 0.5)
      for (const m of [s.shape, s.cavity, ...s.pours.map((p) => p.plaster), ...s.print.map((p) => p.solid)]) {
        expect(m.status()).toBe('NoError')
        expect(pieceCount(m)).toBe(1)
      }
      const parts = s.pours.map((p) => placeInCup(p.plaster, p.toCup))
      parts.forEach((a, i) => {
        expect(volume(a.intersect(s.cavity))).toBeLessThan(1)
        parts.slice(i + 1).forEach((b) => expect(volume(a.intersect(b))).toBeLessThan(1))
      })
      // Full thickness of plaster beside the furthest the texture reaches.
      const { wall } = castPot(project)
      if (goesOutward(type)) expect(wall.outer).toBeGreaterThan(Math.max(...wall.plain.map(([r]) => r)) - 1e-6)
      expect(s.pours[0].foot.halfWidth - s.shape.boundingBox().max[0]).toBeGreaterThanOrEqual(project.mould.plasterThickness - 1e-3)
      parts.forEach((m) => m.delete())
      deleteSolids(s)
    }
  }, 30_000)

  it('uses one board for both sides when they match, and two when they do not', () => {
    const boards = (p: Project) => {
      const r = buildMould(api, p, 0.5)
      expect(r.sidesMatch).toBe(r.pieces.some((x) => x.name === 'side-board'))
      return r.pieces.filter((x) => x.kind === 'board').map((x) => `${x.name}×${x.count}`)
    }
    expect(boards(textured({ type: 'waves', count: 12 }))).toEqual(['side-board×2', 'foot-board×1'])
    expect(boards(textured({ type: 'waves', count: 12 }, undefined, {}, { degrees: 90, easing: 'easeInOut' }))).toEqual(['side-board×2', 'foot-board×1'])
    expect(boards(textured({ type: 'waves', attractors: [oneSide] }))).toEqual(['side-a-board×1', 'side-b-board×1', 'foot-board×1'])
  }, 30_000)

  it('fits together when the sides differ', () => {
    const s = buildMouldSolids(api, textured({ type: 'waves', attractors: [oneSide] }))
    const parts = s.pours.map((p) => placeInCup(p.plaster, p.toCup))
    parts.forEach((a, i) => {
      expect(volume(a.intersect(s.cavity))).toBeLessThan(1)
      parts.slice(i + 1).forEach((b) => expect(volume(a.intersect(b))).toBeLessThan(1))
    })
    parts.forEach((m) => m.delete())
    deleteSolids(s)
  }, 30_000)

  it('keeps the skin over the relief cuts, inside the deepest part of the texture', () => {
    const project = textured({ type: 'waves', amplitude: 2.5, count: 6 })
    const { wall } = castPot(project)
    const plain = Math.max(...wall.plain.map(([r]) => r))
    expect(Math.max(...wall.inner.map(([r]) => r))).toBeLessThan(plain - 1)
    const s = buildMouldSolids(api, project)
    const board = s.pours[0]
    // Straight up from the cut on the axis there is always solid plastic before the plaster.
    for (const z of [20, 40, 60]) {
      const hits = board.board.rayCast([0.1, -50, z], [0.1, 200, z]).map((x) => x.position[1])
      const [low, high] = [Math.min(...hits), Math.max(...hits)]
      expect(high - low).toBeGreaterThan(project.mould.reliefSkin - 0.05)
    }
    deleteSolids(s)
  }, 30_000)

  it('grows with the clay shrinkage like the rest of the pot', () => {
    const outer = (shrinkagePercent: number) => castPot(textured({ type: 'waves', amplitude: 2 }, cylinder, { shrinkagePercent })).wall.outer
    expect(outer(12) / outer(0)).toBeCloseTo(1 / 0.88, 6)
  })
})

describe('attractors', () => {
  const point: Attractor = { id: 'a', kind: 'point', distanceFromAxis: 33, height: 40, secondDistanceFromAxis: 0, secondHeight: 0, angle: 0, reach: 20, effect: 'grow', strength: 100 }
  const weight = (list: Attractor[], angle: number, height: number, attractorOutside = 0) => attractorWeight({ ...defaultTexture(), attractors: list, attractorOutside }, angle, height, 33)

  it('sit at the middle of side A, and ease off to nothing at their reach', () => {
    expect(weight([], 0, 40)).toBe(1)
    expect(weight([point], Math.PI / 2, 40)).toBeCloseTo(1, 9)
    expect(weight([point], Math.PI / 2, 50)).toBeCloseTo(0.5, 9)
    expect(weight([point], Math.PI / 2, 61)).toBe(0)
    expect(weight([point], -Math.PI / 2, 40)).toBe(0)
    expect(weight([point], -Math.PI / 2, 40, 30)).toBeCloseTo(0.3, 9)
    expect(weight([{ ...point, angle: 180 }], -Math.PI / 2, 40)).toBeCloseTo(1, 9)
    expect(weight([{ ...point, effect: 'fade' }], Math.PI / 2, 40)).toBeCloseTo(0, 9)
    expect(weight([{ ...point, effect: 'fade' }], -Math.PI / 2, 40)).toBe(1)
  })

  it('as a level plane act all the way round', () => {
    const plane: Attractor = { ...point, kind: 'plane', distanceFromAxis: -50, secondDistanceFromAxis: 50, secondHeight: 40 }
    for (const angle of [0, 1, 2, 4]) {
      expect(weight([plane], angle, 40)).toBeCloseTo(1, 9)
      expect(weight([plane], angle, 61)).toBe(0)
    }
  })

  it('are never selected along with a point', () => {
    const s = useStore.getState
    s().newProject()
    s().pick('outline', [1])
    s().addAttractor(point)
    expect(s().picked).toEqual([])
    expect(s().selectedAttractor).toBe(s().project.pot.texture.attractors[0].id)
    s().pick('outline', [1])
    expect(s().selectedAttractor).toBeNull()
    s().newProject()
  })
})

describe('saved textures', () => {
  it('are clamped, and a broken picture is dropped', () => {
    const t = sanitizeTexture({ type: 'lava', amplitude: 99, count: 3.6, footFadeHeight: -5, attractors: Array.from({ length: 30 }, () => ({ reach: -1 })), image: { ...picture, width: 33 } })
    expect(t).toMatchObject({ type: 'none', amplitude: 10, count: 4, footFadeHeight: 0, image: null })
    expect(t.attractors).toHaveLength(12)
    // Patterns that were taken out.
    for (const type of ['verticalWaves', 'alternative']) expect(sanitizeTexture({ type, count: 9 })).toMatchObject({ type: 'waves', count: 9 })
    expect(sanitizeTexture({ image: picture }).image).toEqual(picture)
    const p = textured({ type: 'image', attractors: [{ id: 'q', kind: 'plane', distanceFromAxis: 1, height: 2, secondDistanceFromAxis: 3, secondHeight: 4, angle: 5, reach: 6, effect: 'fade', strength: 7 }] }, undefined, {}, { degrees: 45, easing: 'easeOut' })
    expect(normalizeProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
})
