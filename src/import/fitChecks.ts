import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { normalizeProject } from '../core/defaults'
import { buildMouldSolids, deleteSolids, pieceCount, placeInCup, type MouldSolids } from '../core/mould'
import type { ImportedPot, MouldType, Project } from '../core/types'
import { guessScale, placeModel } from './mesh'
import { preparePot } from './prepare'
import { modelOf, type SHAPES } from './testShapes'

// What every mould of an imported pot must do. The cases are shared out between test files, which run side by side.

export type Shape = keyof typeof SHAPES
export interface Case {
  shape: Shape
  mouldType: MouldType
  more?: { mould?: object; imported?: Partial<ImportedPot>; seamHeight?: number }
}
export const potOf = (api: ManifoldApi, shape: Shape) => {
  const raw = modelOf(api, shape)
  return preparePot(api, placeModel(raw, 'z', guessScale(raw)), raw.name).pot
}
export const projectOf = (imported: ImportedPot, mouldType: MouldType, more: Case['more'] = {}): Project =>
  normalizeProject({ mouldType, potSource: 'import', shrinkagePercent: 0, seamHeight: more.seamHeight ?? null, imported: { ...imported, ...more.imported }, mould: { amountsOnWalls: false, ...more.mould } })
export const using = <T,>(m: Manifold, f: (m: Manifold) => T): T => {
  const r = f(m)
  m.delete()
  return r
}
const overlap = (a: Manifold, b: Manifold) => using(a.intersect(b), (m) => m.volume())

export function checkFit(cases: Case[]) {
  describe.each(cases)('an imported $shape in a $mouldType mould', ({ shape, mouldType, more }) => {
    let solids: MouldSolids
    let parts: Manifold[]
    beforeAll(async () => {
      const api = await loadManifold()
      solids = buildMouldSolids(api, projectOf(potOf(api, shape), mouldType, more))
      parts = solids.pours.map((p) => placeInCup(p.plaster, p.toCup))
    }, 60_000)
    afterAll(() => {
      deleteSolids(solids)
      for (const p of parts) p.delete()
    })

    it('makes valid pieces, each in one part', () => {
      for (const { name, solid } of solids.print) {
        expect(solid.status(), name).toBe('NoError')
        expect(pieceCount(solid), name).toBe(1)
      }
      for (const p of solids.pours) expect(pieceCount(p.plaster), p.name).toBe(1)
    })

    it('fits round the pot without overlaps, and fills all the room round it', () => {
      parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(2)))
      // Sides that are one piece share its facets, which are a hair out of step with the pot's own.
      for (const p of parts) expect(overlap(p, solids.cavity)).toBeLessThan(30)
      const all = parts.reduce((sum, p) => using(sum, (x) => x.add(p)), solids.cavity.translate([0, 0, 0]))
      const pieces = using(all, (m) => m.decompose())
      expect(pieces.filter((x) => Math.abs(x.volume()) > 0.1)).toHaveLength(1)
      for (const x of pieces) x.delete()
    })

    it('comes apart: each part pulls off the pot', () => {
      if (solids.release.locking) return expect(shape).toBe('nothing here locks')
      const sides = solids.pours.filter((p) => p.name.startsWith('side-')).length
      solids.pours.forEach((pour, i) => {
        const way = i < sides ? (Math.PI / 2 + (2 * Math.PI * i) / sides) : null
        for (const d of [0.5, 3, 15]) {
          const by: [number, number, number] = way !== null ? [d * Math.cos(way), d * Math.sin(way), 0] : [0, 0, pour.name === 'top-half' ? d : -d]
          // The slip well is trimmed out before the top half of a two-part mould comes off.
          const off = using(parts[i].translate(by), (m) => overlap(m, mouldType === 'two-part' ? solids.shape : solids.cavity))
          // Facets on the seam rub by a hair.
          expect(off, `${pour.name} by ${d}`).toBeLessThan(30)
        }
      })
    })

    it('lifts off its boards, and nothing clashes in the box', () => {
      for (const p of solids.pours) {
        for (const d of [0.5, 5, 40]) expect(using(p.poured.translate([0, d, 0]), (m) => overlap(m, p.board)), `${p.name} by ${d}`).toBeLessThan(12)
        for (const w of p.walls) {
          expect(overlap(w, p.board), p.name).toBeLessThan(0.5)
          expect(overlap(w, p.poured), p.name).toBeLessThan(0.5)
        }
      }
    })
  })
}
