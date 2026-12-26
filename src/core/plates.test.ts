import { strFromU8, unzipSync } from 'fflate'
import type { CrossSection } from 'manifold-3d'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { write3mf } from '../io/threemf'
import { bedsLayout, plasterLayout, releaseLayout } from '../ui/layout'
import { defaultPot, defaultProject, normalizeProject } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids } from './mould'
import { finishedPiece, prototypeMesh } from './piece'
import { KEEP_CLEAR, packPlates, plateOrigin } from './plates'
import { bedOf, bedWarning, fitsBed, printerFor, printersFor, type PrintBed } from './printBed'
import type { MouldType, PieceResult, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const make = (mouldType: MouldType, more: Partial<Project> = {}) => normalizeProject({ ...defaultProject(), ...more, mouldType })

/** The pieces as they are exported, and the outline of each seen from above. */
function printed(project: Project) {
  const solids = buildMouldSolids(api, project)
  const pieces = solids.print.map(({ name, kind, count, solid }): PieceResult => {
    const { min, max } = solid.boundingBox()
    return { name, kind, count, print: toArrays(solid), size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] }
  })
  const outlines = solids.print.map(({ solid }) => solid.project())
  deleteSolids(solids)
  return { pieces, outlines }
}

describe('print beds', () => {
  const kinds: [MouldType, PrintBed][] = [['one-piece', 180], ['one-piece', 256], ['three-part', 180], ['three-part', 256], ['four-part', 256], ['five-part', 220], ['five-part', 350], ['three-part', 'h2d'], ['five-part', 'h2d']]
  it.each(kinds)('a %s mould on %s beds: every copy, on the bed and clear of the others', (kind, bed) => {
    const { pieces, outlines } = printed(make(kind))
    const plates = packPlates(pieces, bed)
    const placed = plates.flatMap((p) => p.items)
    const wanted = pieces.flatMap((p, piece) => Array.from({ length: p.count }, (_, copy) => `${piece}/${copy}`))
    expect(placed.map((x) => `${x.piece}/${x.copy}`).sort()).toEqual(wanted.sort())
    for (const plate of plates) {
      expect(plate.tooBig).toBe(plate.items.some((x) => !fitsBed(pieces[x.piece].size, bed)))
      const at: CrossSection[] = plate.items.map((x) => {
        const turned = outlines[x.piece].rotate(x.turn)
        const moved = turned.translate([x.x, x.y])
        turned.delete()
        return moved
      })
      const corner = api.CrossSection.square([KEEP_CLEAR.x, KEEP_CLEAR.y])
      at.forEach((a, i) => {
        const { min, max } = a.bounds()
        if (!plate.tooBig) {
          const { layout } = bedOf(bed)
          ;[layout.x, layout.y].forEach(([from, to], k) => {
            expect(min[k]).toBeGreaterThanOrEqual(from - 0.01)
            expect(max[k]).toBeLessThanOrEqual(to + 0.01)
          })
        }
        if (bed === KEEP_CLEAR.bed && plate.items.length > 1) expect(a.intersect(corner).area()).toBeLessThan(0.01)
        const roomy = a.offset(1.9, 'Round')
        for (const b of at.slice(i + 1)) expect(roomy.intersect(b).area()).toBeLessThan(0.01)
        roomy.delete()
      })
      for (const a of [...at, corner]) a.delete()
    }
    for (const o of outlines) o.delete()
  })
  it('uses few beds, because clips stand inside the walls', () => {
    expect(packPlates(printed(make('three-part')).pieces, 256).length).toBeLessThanOrEqual(3)
  })
  it.each([[180, 5], [256, 2]] as [PrintBed, number][])('needs few beds for a new mug, brim ears and all: %s mm', (bed, most) => {
    expect(packPlates(printed(make('three-part', { mould: { ...defaultProject().mould, footStyle: 'inset' } })).pieces, bed).length).toBeLessThanOrEqual(most)
  })
  it('gives a piece that is too big a bed of its own', () => {
    const { pieces } = printed(make('three-part', { mould: { ...defaultProject().mould, boxSize: 'large' } }))
    const plates = packPlates(pieces, 180)
    const big = plates.filter((p) => p.tooBig)
    expect(big.length).toBeGreaterThan(0)
    expect(big.every((p) => p.items.length === 1)).toBe(true)
  })
  it('lays the plates out as Bambu Studio does', () => {
    expect([0, 1, 2].map((i) => plateOrigin(i, 3, 100))).toEqual([[0, -0], [120, -0], [0, -120]])
    expect(plateOrigin(3, 5, 100)).toEqual([0, -120])
  })
  it('shows every copy in the beds layout', () => {
    const r = buildMould(api, make('three-part'))
    const { items, beds } = bedsLayout(r, 256)
    expect(items).toHaveLength(r.pieces.reduce((n, p) => n + p.count, 0))
    expect(new Set(items.map((x) => x.key)).size).toBe(items.length)
    expect(beds.length).toBe(packPlates(r.pieces, 256).length)
  })
})

describe('the 3MF', () => {
  const unpack = (bed: PrintBed, id: string) => {
    const { pieces } = printed(make('three-part'))
    const plates = packPlates(pieces, bed)
    const files = unzipSync(write3mf({ title: 'A & "B"', pieces, plates, bed, printer: printerFor(id, bed)!, label: (n) => n }))
    const text = Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]))
    return { pieces, plates, model: text['3D/3dmodel.model'], settings: text['Metadata/model_settings.config'], project: JSON.parse(text['Metadata/project_settings.config']) }
  }
  it('has each mesh once, an object per copy, and a plate for each bed', () => {
    const { pieces, plates, model, settings } = unpack(256, 'p1s')
    const copies = pieces.reduce((n, p) => n + p.count, 0)
    expect(model.match(/<mesh>/g)).toHaveLength(pieces.length)
    expect(model.match(/<item /g)).toHaveLength(copies)
    expect(model).toContain('unit="millimeter"')
    expect(model).toContain('A &amp; &quot;B&quot;')
    expect(settings.match(/<plate>/g)).toHaveLength(plates.length)
    expect(settings.match(/<model_instance>/g)).toHaveLength(copies)
  })
  it('sets an H2D up with its own bed', () => {
    const { project, plates, model } = unpack('h2d', 'h2d')
    expect(project).toMatchObject({ printer_settings_id: 'Bambu Lab H2D 0.4 nozzle', printable_area: ['0x0', '350x0', '350x320', '0x320'], nozzle_diameter: ['0.4'] })
    expect(plates.length).toBeLessThanOrEqual(2)
    expect(model).toContain('<item ')
    // Neither nozzle reaches more than 325 mm across.
    expect([fitsBed([324, 319, 100], 'h2d'), fitsBed([319, 324, 100], 'h2d'), fitsBed([330, 100, 100], 'h2d'), fitsBed([324, 324, 100], 'h2d'), fitsBed([100, 100, 324], 'h2d')]).toEqual([true, true, false, false, false])
    expect(bedWarning([{ name: 'x', size: [340, 10, 10] }], 'h2d', (n) => n)).toContain('(H2D)')
  })
  it('keeps the size of every piece', () => {
    const { pieces, model } = unpack(256, 'p1s')
    const meshes = [...model.matchAll(/<mesh>.*?<\/mesh>/g)].map(([m]) => [...m.matchAll(/x="([-\d.e]+)" y="([-\d.e]+)" z="([-\d.e]+)"/g)].map((v) => v.slice(1).map(Number)))
    meshes.forEach((v, i) => [0, 1, 2].forEach((k) => expect(v.reduce((a, p) => Math.max(a, p[k]), -Infinity) - v.reduce((a, p) => Math.min(a, p[k]), Infinity)).toBeCloseTo(pieces[i].size[k], 2)))
  })
  it('names the printer and its presets', () => {
    expect(unpack(256, 'p1s').project.printer_settings_id).toBe('Bambu Lab P1S 0.4 nozzle')
    const mini = unpack(180, '').project
    expect(mini.printer_settings_id).toBe('Bambu Lab A1 mini 0.4 nozzle')
    expect(mini.printable_area).toEqual(['0x0', '180x0', '180x180', '0x180'])
  })
  it('only offers printers with that bed', () => {
    expect(printersFor(180).map((p) => p.id)).toEqual(['a1-mini'])
    expect(printerFor('a1-mini', 256)?.bed).toBe(256)
    expect(printerFor('', 350)).toBeUndefined()
  })
})

describe('the finished piece', () => {
  /** Radii where a level cut through the pot crosses its outline, outermost first. */
  const cut = (project: Project, wall: number, z: number) => {
    const m = finishedPiece(api, project, wall)
    const solid = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }))
    expect(solid.status()).toBe('NoError')
    const rings = solid.slice(z).toPolygons().map((ring) => ring.reduce((a, [x, y]) => Math.max(a, Math.hypot(x, y)), 0))
    solid.delete()
    return rings.sort((a, b) => b - a)
  }
  it.each([2, 5, 8])('is %i mm thick, after firing', (wall) => {
    const project = make('three-part')
    const k = 1 / (1 - project.shrinkagePercent / 100)
    const height = Math.max(...project.pot.points.map((p) => p.height)) * k
    const rings = cut(project, wall, height - 0.5)
    expect(rings).toHaveLength(2)
    expect((rings[0] - rings[1]) / k).toBeCloseTo(wall, 0)
    // The middle of the floor is that thick too, above the foot ring's hollow. An odd number of rings means solid there.
    expect(cut(project, wall, (3 + wall - 0.4) * k).length % 2).toBe(1)
    expect(cut(project, wall, (3 + wall + 0.4) * k).length % 2).toBe(0)
  })
  it.each([0, 1.5])('has a rim rounded by 2 mm, also with a %i mm texture running up to it', (amplitude) => {
    const base = make('four-part')
    const project = normalizeProject({ ...base, shrinkagePercent: 0, pot: { ...base.pot, texture: { ...base.pot.texture, type: amplitude ? 'waves' : 'none', amplitude } } })
    const height = Math.max(...project.pot.points.map((p) => p.height))
    const areaAt = (rim: number, below: number) => {
      const m = finishedPiece(api, project, 5, rim)
      const solid = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }))
      expect(solid.status()).toBe('NoError')
      expect(solid.boundingBox().max[2]).toBeCloseTo(height, 3)
      const area = solid.slice(height - below).area()
      solid.delete()
      return area
    }
    // Nothing changes below the rounding. Half way up it, both edges are 2 - √3 = 0.27 mm in, and 1.13 mm near the top.
    expect(areaAt(2, 2.2)).toBeCloseTo(areaAt(0, 2.2), 0)
    const [half, high] = [areaAt(0, 1) - areaAt(2, 1), areaAt(0, 0.2) - areaAt(2, 0.2)]
    expect(high / half).toBeGreaterThan(3.7)
    expect(high / half).toBeLessThan(4.7)
  })
  it.each(['waves', 'bubbles'] as const)('is as thick everywhere as slip on the mould would be: %s', (type) => {
    const base = make('four-part')
    const project = normalizeProject({ ...base, shrinkagePercent: 0, pot: { ...base.pot, texture: { ...base.pot.texture, type, amplitude: 2.5 } } })
    const m = finishedPiece(api, project, 4)
    const outer = buildMould(api, project).shape
    const height = Math.max(...project.pot.points.map((p) => p.height))
    // Corners of the outside, and points half way along its edges, sorted by height to search quickly.
    const near: [number, number, number][] = []
    const at = (i: number) => [outer.positions[i * 3], outer.positions[i * 3 + 1], outer.positions[i * 3 + 2]]
    for (let i = 0; i < outer.indices.length; i += 3) {
      const tri = [0, 1, 2].map((k) => at(outer.indices[i + k]))
      tri.forEach((a, k) => {
        const b = tri[(k + 1) % 3]
        const steps = Math.min(40, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 0.8))
        for (let s = 0; s < steps; s++) near.push([0, 1, 2].map((c) => a[c] + ((b[c] - a[c]) * s) / steps) as [number, number, number])
      })
    }
    const bins = new Map<number, [number, number, number][]>()
    for (const p of near) bins.has(Math.floor(p[2])) ? bins.get(Math.floor(p[2]))!.push(p) : bins.set(Math.floor(p[2]), [p])
    let [checked, least, most, widest, narrowest] = [0, Infinity, 0, 0, Infinity]
    for (let i = 0; i < m.positions.length; i += 3 * 7) {
      const [x, y, z] = [m.positions[i], m.positions[i + 1], m.positions[i + 2]]
      if (z < 15 || z > height - 8) continue
      let nearest = Infinity
      for (let b = Math.floor(z) - 6; b <= Math.floor(z) + 6; b++) for (const p of bins.get(b) ?? []) nearest = Math.min(nearest, Math.hypot(x - p[0], y - p[1], z - p[2]))
      // On the outside itself.
      if (nearest < 1) continue
      checked++
      least = Math.min(least, nearest)
      most = Math.max(most, nearest)
      if (Math.abs(z - 40) < 2) [widest, narrowest] = [Math.max(widest, Math.hypot(x, y)), Math.min(narrowest, Math.hypot(x, y))]
    }
    expect(checked).toBeGreaterThan(200)
    expect(least).toBeGreaterThan(3.8)
    expect(most).toBeLessThan(4.25)
    // So the inside isn't round where the outside isn't.
    if (type === 'waves') expect(widest - narrowest).toBeGreaterThan(1)
  }, 30_000)
  it.each([['three-part', 5], ['one-piece', 5], ['four-part', 15], ['four-part', 1]] as const)('makes one sound solid to print at the fired size: %s, %i mm', (kind, wall) => {
    const base = make(kind)
    const project = normalizeProject({ ...base, pot: { ...base.pot, texture: { ...base.pot.texture, type: 'waves', amplitude: 1.5 } } })
    const m = prototypeMesh(finishedPiece(api, project, wall, 2), project)
    const solid = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }))
    expect(solid.status()).toBe('NoError')
    expect(solid.decompose()).toHaveLength(1)
    expect(solid.genus()).toBe(0)
    const { min, max } = solid.boundingBox()
    expect(min[2]).toBeCloseTo(0, 2)
    expect(max[2]).toBeCloseTo(Math.max(...project.pot.points.map((p) => p.height)), 1)
  })
  it('never rounds away more than half the wall', () => {
    expect(cut(make('three-part'), 1, 30)).toHaveLength(2)
    const m = finishedPiece(api, make('three-part'), 1, 6)
    expect(new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices })).decompose()).toHaveLength(1)
  })
  it('is solid when the wall leaves no room inside', () => {
    const pot = { ...defaultPot(), points: defaultPot().points.map((p) => ({ ...p, radius: 11, height: p.height / 2 })) }
    expect(cut(make('three-part', { pot }), 15, 30)).toHaveLength(1)
  })
})

describe('the release preview', () => {
  const wavy = (kind: MouldType, amplitude: number) => {
    const p = make(kind)
    return buildMould(api, normalizeProject({ ...p, pot: { ...p.pot, texture: { ...p.pot.texture, type: 'waves', amplitude, seamFadeAngle: 0 } } }), 0.5)
  }
  const red = (r: ReturnType<typeof wavy>, t: number) => releaseLayout(r, null, false).at(t).filter((x) => x.color === '#dc2626' && x.what !== 'locking').map((x) => x.key)
  it('turns a part that catches red once it moves, and only that part', () => {
    const r = wavy('three-part', 3)
    expect(r.lockedParts).toEqual(['side-a', 'side-b'])
    expect(red(r, 0)).toEqual([])
    expect(red(r, 0.3)).toEqual([])
    expect(red(r, 0.6)).toEqual(['side-a', 'side-b'])
  })
  it('turns the pot red in a one-piece mould', () => {
    const r = buildMould(api, make('one-piece'))
    expect(r.lockedParts).toEqual(['one-piece'])
    expect(red(r, 0.5)).toEqual(['cup'])
  })
  it('leaves a mould that lets go alone', () => {
    const r = buildMould(api, make('four-part'))
    expect(r.lockedParts).toEqual([])
    expect(red(r, 1)).toEqual([])
    expect(plasterLayout(r).items.every((x) => x.what === 'plaster')).toBe(true)
  })
  it.each(['three-part', 'five-part'] as const)('moves the parts of a %s mould clear of each other and the pot', (kind) => {
    for (const footStyle of ['outside', 'inset'] as const) {
      const p = make(kind)
      const project = normalizeProject({ ...p, mould: { ...p.mould, footStyle } })
      const r = buildMould(api, project)
      const release = releaseLayout(r, null, footStyle === 'inset')
      for (const t of [0.2, 0.35, 0.5, 0.75, 1]) {
        const solids = release.at(t).map((x) => {
          const m = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: x.mesh.positions, triVerts: x.mesh.indices }))
          return m.translate(x.position)
        })
        solids.forEach((a, i) => solids.slice(i + 1).forEach((b) => expect(a.intersect(b).volume()).toBeLessThan(60)))
        for (const m of solids) m.delete()
      }
    }
  })
})
