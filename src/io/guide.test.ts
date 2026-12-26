import { PDFDocument } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { defaultProject, normalizeProject } from '../core/defaults'
import { buildMould } from '../core/mould'
import type { MouldType } from '../core/types'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { makeGuide } from './guide'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

describe('PDF guide', () => {
  it.each([['one-piece', false], ['three-part', false], ['five-part', false], ['three-part', true]] as [MouldType, boolean][])('is a few A4 pages for a %s mould, without pictures (handle %s)', async (mouldType, enabled) => {
    const d = defaultProject()
    const project = normalizeProject({ ...d, mouldType, pot: { ...d.pot, handle: { ...d.pot.handle, enabled } }, name: 'Mug 🏺 “été” 茶碗 '.repeat(20), plaster: { ...d.plaster, units: 'lb' }, mould: { ...d.mould, airRelease: true, boxSize: 'large' } })
    const doc = await PDFDocument.load(await makeGuide(project, buildMould(api, project)))
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(3)
    expect(doc.getPageCount()).toBeLessThanOrEqual(6)
    expect(doc.getTitle()).toMatch(/^Mug \? “été” \?\?/)
    for (const page of doc.getPages()) expect(page.getWidth()).toBeCloseTo(595.28, 1)
  }, 60_000)
})
