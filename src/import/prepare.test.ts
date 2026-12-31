import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { unpackMesh } from '../core/meshCode'
import { normalizeProject, sanitizeImported } from '../core/defaults'
import type { MeshArrays } from '../core/types'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { writeBinaryStl } from '../io/stl'
import { guessScale, guessUp, parseStep, parseStl, placeModel, type RawModel } from './mesh'
import { preparePot } from './prepare'
import { modelOf, SHAPES, soup } from './testShapes'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const prepare = (raw: RawModel, up = guessUp(raw), scale = guessScale(raw)) => preparePot(api, placeModel(raw, up, scale), raw.name)
const measure = (mesh: MeshArrays) => {
  const solid = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices }))
  const { min, max } = solid.boundingBox()
  const found = { volume: solid.volume(), genus: solid.genus(), min, max, status: solid.status() }
  solid.delete()
  return found
}

describe('preparing a model', () => {
  it.each(Object.keys(SHAPES) as (keyof typeof SHAPES)[])('%s: one solid, standing on its foot, with its hollow filled', (shape) => {
    const { mesh, pot, notes } = prepare(modelOf(api, shape))
    const { volume, genus, min, max, status } = measure(mesh)
    expect(status).toBe('NoError')
    expect(genus).toBe(shape === 'mug' ? 1 : 0)
    expect(min[2]).toBeCloseTo(0, 3)
    expect(max[2]).toBeCloseTo(pot.outline[pot.outline.length - 1][1], 3)
    // As big as its outline turned about the axis, or a square a little smaller.
    const turned = pot.outline.slice(1).reduce((sum, [r, z], i) => { const [q, y] = pot.outline[i]; return sum + ((z - y) * Math.PI * (r * r + r * q + q * q)) / 3 }, 0)
    expect(volume / turned).toBeGreaterThan(shape === 'square' ? 0.6 : 0.93)
    expect(volume / turned).toBeLessThan(1.08)
    expect(notes).toEqual([])
  })

  it('saves small, and reads back the same', () => {
    const { mesh, pot } = prepare(modelOf(api, 'mug'))
    const back = unpackMesh(pot.mesh)!
    expect(Array.from(back.indices)).toEqual(Array.from(mesh.indices))
    expect(Math.max(...back.positions.map((v, i) => Math.abs(v - mesh.positions[i])))).toBeLessThan(0.002)
  })

  it('puts the axis through the opening, not the middle of the handle', () => {
    const { mesh, pot } = prepare(modelOf(api, 'mug'))
    const { min, max } = measure(mesh)
    expect(max[0]).toBeGreaterThan(55)
    expect(min[0]).toBeCloseTo(-42, 0)
    // The handle is no part of the outline.
    expect(Math.max(...pot.outline.map(([r]) => r))).toBeLessThan(43)
  })

  it('reads an STL file, whatever its units and whichever way it is up', async () => {
    const solid = SHAPES.tapered(api)
    const small = solid.scale(1 / 25.4)
    const lying = small.rotate([-90, 0, 0])
    const { positions, indices } = toArrays(lying)
    for (const x of [solid, small, lying]) x.delete()
    const raw = await parseStl(writeBinaryStl(positions, indices).buffer as ArrayBuffer, 'inches.stl')
    const { pot } = prepare(raw, 'y', 25.4)
    expect(pot.outline[pot.outline.length - 1][1]).toBeCloseTo(90, 1)
    expect(pot.outline[pot.outline.length - 1][0]).toBeCloseTo(42, 1)
  })

  it('reads a STEP file, in its own units', async () => {
    const { default: load } = await import('occt-import-js')
    const occt = await load({ locateFile: (file) => new URL(`../../node_modules/occt-import-js/dist/${file}`, import.meta.url).pathname })
    // Made for this test, in inches: 2 across the foot, 3 across the rim and 3.5 tall.
    const file = readFileSync(new URL('./fixtures/beaker.step', import.meta.url))
    const raw = parseStep(occt, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, 'beaker.step')
    expect(raw.knowsUnits).toBe(true)
    const { pot, notes } = prepare(raw)
    expect(notes).toEqual([])
    expect(pot.outline[0][0]).toBeCloseTo(25.4, 1)
    expect(pot.outline[pot.outline.length - 1]).toEqual([expect.closeTo(38.1, 1), expect.closeTo(88.9, 1)])
    expect(() => parseStep(occt, new ArrayBuffer(100), 'bad.step')).toThrow(/STEP file/)
  })

  it('closes a surface with no thickness and an open top', () => {
    const whole = api.Manifold.cylinder(90, 28, 42, 96)
    const { positions, indices } = toArrays(whole)
    whole.delete()
    const open: number[] = []
    for (let i = 0; i < indices.length; i += 3) if (![0, 1, 2].every((k) => positions[indices[i + k] * 3 + 2] > 89.9)) open.push(...indices.subarray(i, i + 3))
    const { mesh, notes } = prepare({ name: 'open.stl', bodies: [soup({ positions, indices: Uint32Array.from(open) })], knowsUnits: false })
    expect(measure(mesh).volume).toBeCloseTo((Math.PI * 90 * (28 * 28 + 28 * 42 + 42 * 42)) / 3, -4)
    expect(notes).toEqual([])
    // With triangles missing from its side too, it is measured and made again.
    const holed = prepare({ name: 'holed.stl', bodies: [soup({ positions, indices: Uint32Array.from(open.slice(30)) })], knowsUnits: false })
    expect(holed.notes.join()).toContain('has gaps')
    expect(measure(holed.mesh).volume / measure(mesh).volume).toBeCloseTo(1, 1)
  })

  it('makes a rounded rim square, and leaves the height alone', () => {
    // A half circle 4 mm across on the end of a straight wall.
    const wall: [number, number][] = [[36, 6], [36, 78], ...Array.from({ length: 11 }, (_, i): [number, number] => [38 - 2 * Math.cos((i * Math.PI) / 10), 78 + 2 * Math.sin((i * Math.PI) / 10)]), [40, 78], [40, 0], [0, 0], [0, 6]]
    const section = new api.CrossSection([[...wall].reverse()])
    const solid = section.revolve(96)
    const { mesh, pot, notes } = prepare({ name: 'round.stl', bodies: [soup(toArrays(solid))], knowsUnits: false })
    section.delete()
    solid.delete()
    expect(notes.join()).toContain('rounded rim')
    expect(measure(mesh).max[2]).toBeCloseTo(80, 1)
    expect(pot.outline[pot.outline.length - 1][0]).toBeCloseTo(40, 0)
  })

  it('says why it can’t use a shape', () => {
    const solid = api.Manifold.sphere(40, 64)
    const bodies = [soup(toArrays(solid))]
    solid.delete()
    expect(() => prepare({ name: 'ball.stl', bodies, knowsUnits: false })).toThrow(/opening/)
    expect(() => prepare(modelOf(api, 'jar'), 'z', 0.1)).toThrow(/units/)
    expect(() => prepare(modelOf(api, 'jar'), 'z', 25.4)).toThrow(/too big/)
  })
})

describe('a saved import', () => {
  it('comes back as it was, and a damaged one is left out', () => {
    const { pot } = prepare(modelOf(api, 'square'))
    const project = normalizeProject({ potSource: 'import', imported: pot })
    expect(project.imported).toEqual(pot)
    expect(project.potSource).toBe('import')
    const damaged = [null, {}, { ...pot, outline: [] }, { ...pot, mesh: { ...pot.mesh, vertices: 1e9 } }, { ...pot, mesh: { ...pot.mesh, triangles: pot.mesh.triangles + 1 } }, { ...pot, mesh: { ...pot.mesh, data: `${pot.mesh.data.slice(0, 200)}AAAA` } }, { ...pot, mesh: { ...pot.mesh, data: '!' } }]
    for (const imported of damaged) expect(normalizeProject({ potSource: 'import', imported }).potSource).toBe('profile')
    expect(sanitizeImported({ ...pot, scalePercent: 1e9, turnDegrees: -90 })).toMatchObject({ turnDegrees: 270 })
    expect(sanitizeImported({ ...pot, scalePercent: 1e9 })!.scalePercent).toBeLessThan(400)
  })
})
