import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { rubberBands } from './bands'
import { defaultProject, normalizeProject } from './defaults'
import { buildMould } from './mould'
import type { MouldSettings, MouldType } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const bandsFor = (mouldType: MouldType, mould: Partial<MouldSettings> = {}) => {
  const d = defaultProject()
  return rubberBands(buildMould(api, normalizeProject({ ...d, mouldType, mould: { ...d.mould, ...mould } })))
}

describe('rubber bands', () => {
  it('stretch to between 1.5 and 2 times their size round a mould with sides', () => {
    for (const type of ['three-part', 'four-part', 'five-part'] as MouldType[]) {
      const b = bandsFor(type)!
      const stretch = b.around / (Math.PI * b.diameter)
      expect(stretch, type).toBeGreaterThan(1.5)
      expect(stretch, type).toBeLessThan(2)
      expect(b.range[0]).toBeLessThan(b.diameter)
      expect(b.range[1]).toBeGreaterThan(b.diameter)
    }
  }, 60_000)

  it('go round the plaster: a 160 mm box less its bevels', () => {
    const { around } = bandsFor('three-part', { boxSize: 'medium' })!
    expect(around).toBeGreaterThan(4 * 160 * 0.9)
    expect(around).toBeLessThanOrEqual(4 * 160)
  }, 60_000)

  it('go round the sides only when they stand on a base', () => {
    const [base, foot] = [bandsFor('three-part', { boxSize: 'medium', footStyle: 'seam' })!, bandsFor('three-part', { boxSize: 'medium' })!]
    expect(base.count).toBe(3)
    expect(base.around).toBeCloseTo(foot.around, 0)
  }, 60_000)

  it('go over the top and under the bottom of two halves', () => {
    const b = bandsFor('two-part', { boxSize: 'medium' })!
    expect(b.count).toBe(2)
    // 160 mm across and 260 mm tall, less the bevels.
    expect(b.around).toBeGreaterThan(2 * (160 + 260) * 0.93)
    expect(b.around).toBeLessThanOrEqual(2 * (160 + 260))
    expect(bandsFor('three-part')!.count).toBe(3)
  }, 60_000)

  it('are not needed for a one-piece mould', () => expect(bandsFor('one-piece')).toBeNull(), 60_000)
})
