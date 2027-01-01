import type { Manifold } from 'manifold-3d'
import { Box3, Vector3 } from 'three'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { defaultProject, normalizeProject } from '../core/defaults'
import { buildMould } from '../core/mould'
import { castPiece } from '../core/piece'
import type { FootStyle, MeshArrays, MouldType } from '../core/types'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { COLORS, releaseLayout } from './layout'
import { bandRound, processLayout, type Actor, type Process } from './process'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
/**
 * Solids live in wasm memory, which isn't garbage-collected and runs out if this whole file leaks them. So what a test
 * keeps goes through `keep` and is freed after it, and what it only looks at once is freed there and then.
 */
const kept = new Set<Manifold>()
const keep = (m: Manifold) => (kept.add(m), m)
const free = (m: Manifold) => {
  kept.delete(m)
  m.delete()
}
afterEach(() => [...kept].forEach(free))
const solid = (m: MeshArrays) => keep(new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices })))
/** The volume two solids share. */
const shared = (a: Manifold, b: Manifold) => {
  const both = a.intersect(b)
  const volume = both.volume()
  both.delete()
  return volume
}
/** An actor as a solid, where it is. */
function placed(a: Actor): Manifold {
  const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => a.position.clone().set(v[0], v[1], v[2]).applyQuaternion(a.turn))
  const p = a.position
  const from = solid(a.mesh)
  const to = keep(from.transform([x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, p.x, p.y, p.z, 1]))
  free(from)
  return to
}
const overlap = (a: Actor, b: Actor) => {
  const [x, y] = [placed(a), placed(b)]
  const volume = shared(x, y)
  free(x)
  free(y)
  return volume
}
/** How low an actor reaches, where it is. */
const lowest = (a: Actor, as = placed) => {
  const m = as(a)
  const z = m.boundingBox().min[2]
  free(m)
  return z
}
type More = { pryBars?: boolean; airRelease?: boolean; amplitude?: number; endPlugs?: boolean; handle?: boolean }
/** Each mould is built once, however many tests look at it: more than half of this file's time was building the same few again. Don't change what it gives you. */
const made = new Map<string, ReturnType<typeof build>>()
function make(mouldType: MouldType, footStyle: FootStyle = 'outside', more: More = {}) {
  const key = JSON.stringify([mouldType, footStyle, more])
  if (!made.has(key)) made.set(key, build(mouldType, footStyle, more))
  return made.get(key)!
}
function build(mouldType: MouldType, footStyle: FootStyle, more: More) {
  const d = defaultProject()
  const pot = { ...d.pot, handle: { ...d.pot.handle, enabled: !!more.handle }, texture: { ...d.pot.texture, ...(more.amplitude ? { type: 'waves' as const, amplitude: more.amplitude, seamFadeAngle: 0 } : {}) } }
  const project = normalizeProject({ ...d, mouldType, pot, mould: { ...d.mould, footStyle, endPlugs: more.endPlugs ?? false, pryBars: more.pryBars ?? false, airRelease: more.airRelease ?? (mouldType === 'one-piece' || mouldType === 'two-part'), ...(mouldType === 'two-part' ? { reliefCutCount: 0 } : {}) } })
  const result = buildMould(api, project)
  const cast = castPiece(api, project, 5, 2, result.cavity)
  return { result, cast, process: processLayout(result, cast, footStyle === 'inset') }
}
/** What an actor's cutting planes leave of it: a strip of a flexed board, say. */
const trimmed = (a: Actor) => a.cuts.reduce((m, { normal, constant }) => {
  const rest = keep(m.trimByPlane(normal, -constant))
  free(m)
  return rest
}, placed(a))
/** The moment part way through the step whose label says this. */
const moment = (p: Process, label: RegExp, u: number) => {
  const s = p.steps.find((x) => label.test(x.label))!
  return p.at(s.from + (s.to - s.from) * u)
}
const seen = (x: { actors: Actor[] }, what: Actor['what'], part?: string) => x.actors.filter((a) => a.what === what && a.opacity > 0 && (!part || a.part === part))

describe('casting', () => {
  it.each([['three-part', 0, false], ['one-piece', 0, false], ['four-part', 2, false], ['three-part', 0, true], ['two-part', 0, false]] as const)('fills a %s mould with the pot, the spare clay and the liquid, and nothing twice (texture %s, handle %s)', (kind, amplitude, handle) => {
    const { result, cast } = make(kind, 'outside', { amplitude, handle })
    const [cavity, piece, slip] = [result.cavity, cast.piece, cast.slip!].map(solid)
    expect(cast.spare).toHaveLength(24)
    const spare = cast.spare.map(solid)
    for (const x of spare) {
      expect(x.status()).toBe('NoError')
      expect(shared(x, piece) + shared(x, slip)).toBeLessThan(0.5)
      // It is the slip well's lining, so nothing of the pot goes with it.
      expect(x.boundingBox().min[2]).toBeGreaterThan(piece.boundingBox().max[2] - 3)
    }
    expect(shared(piece, slip)).toBeLessThan(1)
    const left = cavity.volume() - piece.volume() - slip.volume() - spare.reduce((sum, x) => sum + x.volume(), 0)
    expect(Math.abs(left) / cavity.volume()).toBeLessThan(0.002)
  })
})

describe.each([['one-piece', 'outside'], ['two-part', 'outside'], ['three-part', 'outside'], ['three-part', 'inset'], ['five-part', 'outside'], ['three-part', 'seam'], ['five-part', 'seam'], ['three-part', 'inset', 'with a handle'], ['three-part', 'outside', 'with a handle']] as const)('step by step: %s, %s foot %s', (kind, foot, more?: string) => {
  it('goes through every step with the same cast of things, and never jumps', () => {
    const { process } = make(kind, foot, { handle: !!more })
    expect(process.steps[0].from).toBe(0)
    expect(process.steps[process.steps.length - 1].to).toBeCloseTo(1)
    process.steps.slice(1).forEach((s, i) => expect(s.from).toBe(process.steps[i].to))
    const keys = process.at(0).actors.map((a) => a.key)
    expect(new Set(keys).size).toBe(keys.length)
    let last = process.at(0)
    // What is seen to move is the middle of a thing: a mesh's own origin may be far off to one side of it.
    const middles = last.actors.map((a) => {
      const box = new Box3().setFromArray(a.mesh.positions)
      return box.getCenter(new Vector3())
    })
    // Every 80 ms or so of playing it.
    const n = Math.round(process.duration / 80)
    for (let i = 1; i <= n; i++) {
      const now = process.at(i / n)
      expect(now.actors.map((a) => a.key)).toEqual(keys)
      now.actors.forEach((a, k) => {
        const b = last.actors[k]
        expect(Number.isFinite(a.position.length() + a.opacity)).toBe(true)
        if (a.opacity > 0.05 && b.opacity > 0.05) expect(middles[k].clone().applyQuaternion(a.turn).add(a.position).distanceTo(middles[k].clone().applyQuaternion(b.turn).add(b.position)), `${a.key} at ${i / n}`).toBeLessThan(32)
      })
      last = now
    }
  })

  it('stands the boxes on the bench with the plaster in them', () => {
    const { result, process } = make(kind, foot, { handle: !!more })
    const now = moment(process, /^Let it set/, 0.5)
    expect(seen(now, 'plaster')).toHaveLength(result.parts.length)
    for (const { name } of result.parts) {
      const [board] = seen(now, 'board', name)
      const [plaster] = seen(now, 'plaster', name)
      expect(lowest(board)).toBeCloseTo(0, 2)
      expect(lowest(plaster)).toBeGreaterThan(0)
      expect(overlap(board, plaster)).toBeLessThan(5)
      for (const x of [...seen(now, 'wall', name), ...seen(now, 'clip', name)]) expect(overlap(x, plaster)).toBeLessThan(5)
    }
    // Boxes don't run into each other, even with their walls off to the sides.
    const apart = moment(process, /^Clip/, 0.2).actors.filter((a) => a.what === 'wall')
    apart.forEach((a, i) => apart.slice(i + 1).forEach((b) => a.part !== b.part && expect(overlap(a, b)).toBe(0)))
  })

  it('parts the walls with a real key in each seam: it fits the slot, and turning it is what moves them', () => {
    const { result, process } = make(kind, foot, { handle: !!more })
    let [widest, tight] = [0, Infinity]
    for (const u of [0.05, 0.12, 0.18, 0.25, 0.3, 0.36, 0.43, 0.47, 0.52, 0.6, 0.68, 0.75, 0.8, 0.86, 0.9, 0.95]) {
      const now = moment(process, /^Part the walls/, u)
      const all = now.actors.filter((a) => a.opacity > 0.05 && ['clip', 'handle', 'wall', 'plaster', 'board'].includes(a.what)).map((actor) => ({ actor, at: placed(actor) }))
      for (const { actor, at } of all.filter((x) => x.actor.what === 'clip' || x.actor.what === 'handle')) {
        expect(at.boundingBox().min[2]).toBeGreaterThan(0)
        // Nor does it reach into the box behind or in front.
        for (const x of all) if (x.actor.what === 'wall' || x.actor.part !== actor.part) expect(shared(at, x.at), `${actor.key} in ${x.actor.key} at ${u}`).toBeLessThan(0.5)
      }
      const [a, b] = all.filter((x) => x.actor.what === 'wall' && x.actor.part === result.parts[0].name).map((x) => x.at)
      const handles = all.filter((x) => x.actor.what === 'handle' && x.actor.part === result.parts[0].name).map((x) => x.at)
      widest = Math.max(widest, a.minGap(b, 20))
      // Turned as far as it goes, the key is up against both walls.
      if (u === 0.43) tight = Math.min(...handles.map((h) => Math.max(h.minGap(a, 5), h.minGap(b, 5))))
      all.forEach((x) => free(x.at))
    }
    expect(widest).toBeGreaterThan(2)
    expect(tight).toBeLessThan(0.6)
  })

  it('flexes the boards that bend, in strips that make up the board and move clear of the plaster', () => {
    const { result, process } = make(kind, foot, { handle: !!more })
    // A board with an air valve is blown off instead.
    const blown = (name: string) => result.assembly.some((x) => x.side === name && x.kind === 'plug')
    const cut = result.parts.filter((p) => p.bends.length > 0 && !blown(p.name))
    expect(process.steps.some((s) => s.id === 'flex')).toBe(cut.length > 0)
    expect(cut.length).toBe(result.parts.filter((p) => p.name.startsWith('side-') || p.name === 'base').length)
    if (cut.length === 0) return
    const [part] = cut
    const strips = (u: number) => moment(process, /^Flex/, u).actors.filter((a) => a.key.startsWith(`${part.name}-strip`))
    expect(strips(0.2).every((a) => a.opacity === 0)).toBe(true)
    const board = result.assembly.find((x) => x.side === part.name && x.kind === 'board')!
    const whole = solid(board.mesh).volume()
    for (const u of [0.4, 0.5, 0.6, 0.78]) {
      const now = moment(process, /^Flex/, u)
      const bent = strips(u)
      expect(bent).toHaveLength(part.bends.length + 1)
      expect(bent.every((a) => a.opacity === 1)).toBe(true)
      expect(seen(now, 'board', part.name)).toHaveLength(bent.length)
      const solids = bent.map(trimmed)
      expect(solids.reduce((sum, m) => sum + m.volume(), 0) / whole).toBeCloseTo(1, 3)
      const [plaster] = seen(now, 'plaster', part.name).map(placed)
      for (const m of solids) expect(shared(m, plaster) / whole, `at ${u}`).toBeLessThan(0.0005)
    }
    // Its edges bend down evenly on both sides, unless a handle makes one side longer.
    const [first, last] = [strips(0.5)[0], strips(0.5)[part.bends.length]].map((a) => lowest(a, trimmed))
    if (!more) expect(first).toBeCloseTo(last, 1)
    expect(first).toBeLessThan(lowest(strips(0.25)[0]) - 2)
  })

  it('levers a board with slots by two clips, which fit them and clear everything', () => {
    const { result, process } = make(kind, foot, { handle: !!more })
    const slotted = result.parts.filter((p) => p.slots.length > 0)
    expect(slotted.length).toBe(kind === 'five-part' ? 4 : 0)
    const levers = (u: number, step = /^Flex/) => moment(process, step, u).actors.filter((a) => a.key.startsWith('side-a-lever'))
    if (slotted.length === 0) return expect(process.at(0).actors.some((a) => a.key.includes('-lever-'))).toBe(false)
    expect(levers(0.1).every((a) => a.opacity === 0)).toBe(true)
    for (const u of [0.315, 0.5, 0.78]) {
      const now = levers(u)
      // A jaw and a handle on each side.
      expect(now.filter((a) => a.opacity === 1)).toHaveLength(4)
      const clips = now.map((a) => placed(a))
      const board = moment(process, /^Flex/, u).actors.filter((a) => a.part === 'side-a' && a.what === 'board' && a.opacity > 0).map(trimmed)
      for (const c of clips) {
        for (const b of board) expect(shared(c, b), `at ${u}`).toBeLessThan(0.5)
        expect(c.boundingBox().min[2]).toBeGreaterThan(0)
      }
      // The two sides of it stay clear of each other.
      const [left, right] = [0, 1].map((k) => clips.filter((_, i) => now[i].key.endsWith(`-${k}`)))
      for (const a of left) for (const b of right) expect(shared(a, b)).toBe(0)
      // Pushed well in: a little further and the grip would be in the plastic at the end of its slot.
      const handle = clips[now.findIndex((a) => a.key === 'side-a-lever-handle-1')]
      if (u < 0.32) expect(shared(keep(handle.translate([0, 0, 1])), board[0])).toBeGreaterThan(20)
    }
    // Their free ends come together as they are squeezed.
    const apart = (u: number) => {
      const [l, r] = [0, 1].map((k) => placed(levers(u).find((a) => a.key === `side-a-lever-handle-${k}`)!).boundingBox())
      return r.min[0] - l.max[0]
    }
    expect(apart(0.5)).toBeLessThan(apart(0.315) - 4)
    expect(levers(0.99, /^Lift/).every((a) => a.opacity === 0)).toBe(true)
  })

  it('swaps the poured plaster for the finished part without moving it', () => {
    const { result, process } = make(kind, foot, { handle: !!more })
    const [before, after] = [moment(process, /^Rasp/, 0.99), moment(process, /^(Close|Turn)/, 0)]
    for (const { name } of result.parts) {
      const [a, b] = [before, after].map((x) => placed(seen(x, 'plaster', name)[0]))
      expect(keep(b.subtract(a)).volume()).toBeLessThan(5)
    }
  })

  it('closes with nothing overlapping, and leaves the pot on the bench by itself', () => {
    const { process } = make(kind, foot, { handle: !!more })
    const closed = moment(process, /^Wait/, 1)
    const parts = [...seen(closed, 'plaster'), ...seen(closed, 'shape'), ...seen(closed, 'slip')]
    const floor = Math.min(...parts.map((a) => lowest(a)))
    // Two halves stand on the bands that go under them.
    expect(floor).toBeCloseTo(kind === 'two-part' ? 7 : 0, 2)
    for (const a of seen(closed, 'band')) if (kind === 'two-part') expect(lowest(a)).toBeGreaterThan(0)
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(60)))
    const end = process.at(1)
    expect(end.actors.filter((a) => a.opacity > 0).map((a) => a.key)).toEqual(['pot'])
    expect(lowest(seen(end, 'shape')[0])).toBeCloseTo(0, 2)
    expect(end.extras).toEqual([])
  })

  it('pours the slip out over the edge without going through the plaster', () => {
    const { process } = make(kind, foot, { handle: !!more })
    let ran = 0
    for (let u = 0; u <= 1; u += 0.01) {
      const now = moment(process, /^Pour out/, u)
      const stream = now.extras.find((x) => x.kind === 'stream')
      if (stream?.kind !== 'stream') continue
      ran++
      const parts = seen(now, 'plaster').map(placed)
      const ball = keep(api.Manifold.sphere(1, 8))
      // The middle of the stream, from just past the lip on, is out in the open all the way down.
      const lip = stream.path[0]
      for (const [x, y, z] of stream.path) {
        if (Math.hypot(x - lip[0], y - lip[1], z - lip[2]) < 6) continue
        const drop = ball.translate([x, y, z])
        for (const p of parts) expect(shared(p, drop), `at ${u.toFixed(2)}`).toBeLessThan(0.01)
        drop.delete()
      }
      const tub = now.extras.find((x) => x.kind === 'tub')
      const end = stream.path[stream.path.length - 1]
      // Once it has come that far, it lands in the tub.
      if (tub?.kind === 'tub' && end[2] < 30) expect(Math.hypot(end[0] - tub.at[0], end[1] - tub.at[1]), `lands at ${u.toFixed(2)}`).toBeLessThan(tub.radius)
    }
    expect(ran).toBeGreaterThan(15)
  })

  it('stays above the bench while it is tipped out', () => {
    const { process } = make(kind, foot, { handle: !!more })
    for (let u = 0; u <= 1; u += 0.05) for (const a of seen(moment(process, /^Pour out/, u), 'plaster')) expect(lowest(a)).toBeGreaterThan(-0.5)
    // Upside down, it is empty.
    expect(seen(moment(process, /^Pour out/, 0.6), 'slip')).toEqual([])
    // Trimming takes the spare clay and nothing else.
    expect(seen(moment(process, /^Trim/, 0.1), 'spare')).toHaveLength(24)
    expect(seen(moment(process, /^Trim/, 1), 'spare')).toEqual([])
    expect(seen(moment(process, /^Trim/, 1), 'shape')).toHaveLength(1)
  })
})

describe('two halves, step by step', () => {
  it('hold the reservoir plug while the plaster is poured, and let it out before the walls', () => {
    const { process } = make('two-part')
    const plug = (label: RegExp, u: number) => seen(moment(process, label, u), 'well-plug')
    const poured = moment(process, /^Let it set/, 0.5)
    for (const x of [...seen(poured, 'plaster', 'top-half'), ...seen(poured, 'wall', 'top-half')]) expect(overlap(plug(/^Let it set/, 0.5)[0], x)).toBeLessThan(0.5)
    for (const u of [0.2, 0.4, 0.6]) for (const x of [...seen(moment(process, /^Pull the reservoir/, u), 'plaster', 'top-half'), ...seen(moment(process, /^Pull the reservoir/, u), 'wall', 'top-half')]) expect(overlap(plug(/^Pull the reservoir/, u)[0], x)).toBeLessThan(0.5)
    expect(plug(/^Pull the clips/, 0.1)).toEqual([])
  })
  it('close and open without going through each other, the pot or the bands', () => {
    const { process } = make('two-part')
    for (const u of [0.1, 0.2, 0.28, 0.36, 0.44, 0.5, 0.6, 0.7, 0.78, 0.85, 0.95]) {
      const [low, high] = ['bottom-half', 'top-half'].map((part) => seen(moment(process, /^Close/, u), 'plaster', part)[0])
      expect(overlap(low, high), `closing at ${u}`).toBeLessThan(1)
    }
    for (const u of [0.3, 0.4, 0.5, 0.58, 0.64, 0.72, 0.8, 0.88]) {
      const now = moment(process, /open the mould/, u)
      const all = [...seen(now, 'plaster'), ...seen(now, 'shape')]
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.key} in ${b.key}, opening at ${u}`).toBeLessThan(60)))
    }
    const banded = moment(process, /^Put rubber/, 1)
    expect(seen(banded, 'band')).toHaveLength(2)
    for (const b of seen(banded, 'band')) for (const p of seen(banded, 'plaster')) expect(overlap(b, p)).toBeLessThan(1)
  })
  it('turn red where they would catch', () => {
    const d = defaultProject()
    const result = buildMould(api, normalizeProject({ ...d, mouldType: 'two-part', seamHeight: 20 }))
    const process = processLayout(result, null, false)
    const red = (u: number) => moment(process, /open the mould/, u).actors.filter((a) => a.color === COLORS.locking && a.opacity > 0).map((a) => a.key)
    expect(red(0.2)).toEqual([])
    expect(red(0.5)).toEqual(['top-half-plaster'])
  })
})

describe('a base, step by step', () => {
  it.each([['three-part', 'seam'], ['four-part', 'seam'], ['five-part', 'seam'], ['five-part', 'outside']] as const)('closes and opens without a %s mould (%s) going through itself, the pot or the bands', (kind, foot) => {
    const { process } = make(kind, foot, { airRelease: true })
    for (const u of [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.62, 0.68, 0.74, 0.8, 0.86, 0.9, 0.95]) {
      const all = seen(moment(process, /^Close/, u), 'plaster')
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.key} in ${b.key}, closing at ${u}`).toBeLessThan(1)))
    }
    for (const u of [0.3, 0.4, 0.5, 0.58, 0.64, 0.72, 0.8, 0.88]) {
      const now = moment(process, /open the mould/, u)
      const all = [...seen(now, 'plaster'), ...seen(now, 'shape')]
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.key} in ${b.key}, opening at ${u}`).toBeLessThan(60)))
    }
    const banded = moment(process, /^(Put|Hold it with) rubber/, 1)
    expect(seen(banded, 'band')).toHaveLength(3)
    for (const b of seen(banded, 'band')) for (const p of seen(banded, 'plaster')) expect(overlap(b, p)).toBeLessThan(1)
  })
  it('comes off first in the Preview, straight down, and turns red if it would catch', () => {
    const { result } = make('three-part', 'seam')
    const release = releaseLayout(result, null, false)
    const part = (t: number, key: string) => release.at(t).find((x) => x.key.startsWith(key))!
    const gap = (t: number) => part(t, 'side-a').position[2] - part(t, 'base').position[2]
    expect(gap(1) - gap(0)).toBeGreaterThan(result.seam!)
    // By the time the sides part, the pot is out of it.
    const parting = [...Array(101)].map((_, i) => i / 100).find((t) => Math.hypot(...part(t, 'side-a').position.slice(0, 2)) > 0.5)!
    expect(gap(parting) - gap(0)).toBeGreaterThan(result.seam!)
    const d = defaultProject()
    const caught = buildMould(api, normalizeProject({ ...d, seamHeight: 62, mould: { ...d.mould, footStyle: 'seam' } }))
    expect(caught.lockedParts).toEqual(['base'])
  })
})

describe('step by step', () => {
  it('uses air only where there is a valve, and bands only on a mould with sides', () => {
    const gun = (p: Process) => moment(p, /plaster off/, 0.4).extras.map((x) => x.key).filter((k) => k.endsWith('-gun'))
    const banded = (p: Process) => p.at(0).actors.filter((a) => a.what === 'band').length
    const [one, three, blown] = [make('one-piece').process, make('three-part').process, make('three-part', 'outside', { airRelease: true }).process]
    expect([gun(one), gun(three), gun(blown)]).toEqual([['one-piece-gun'], [], ['foot-gun']])
    expect([banded(one), banded(three)]).toEqual([0, 3])
  })
  it('turns a part red when it would catch as the mould opens', () => {
    const { process } = make('three-part', 'outside', { amplitude: 3 })
    const red = (label: RegExp, u: number) => moment(process, label, u).actors.filter((a) => a.color === COLORS.locking && a.opacity > 0).map((a) => a.part)
    expect(red(/^Close/, 0.5)).toEqual([])
    expect(red(/open the mould/, 0.7)).toEqual(['side-a', 'side-b'])
  })
  it('stretches a sound band round the outside of the sides', () => {
    const { result } = make('four-part')
    const sides = result.parts.filter((p) => p.name !== 'foot')
    const band = solid(bandRound(sides.map((p) => p.plaster)))
    expect(band.status()).toBe('NoError')
    expect(band.volume()).toBeGreaterThan(0)
    expect(band.genus()).toBe(1)
    const round = keep(band.translate([0, 0, 40]))
    for (const p of sides) expect(shared(round, solid(p.plaster))).toBeLessThan(0.01)
  })
})

describe('half handles, step by step', () => {
  it('go on before the walls, and come out of the plaster once their board is off it', () => {
    const { process } = make('three-part', 'inset', { handle: true })
    const now = (label: RegExp, u: number) => moment(process, label, u)
    const clash = (label: RegExp, u: number, what: Actor['what'][], most: number) => {
      const at = now(label, u)
      for (const half of seen(at, 'cup-handle')) for (const w of what) for (const other of seen(at, w, half.part ?? undefined)) expect(shared(placed(half), trimmed(other)), `${w} at ${label} ${u}`).toBeLessThan(most)
    }
    for (const u of [0.1, 0.19, 0.3, 0.45, 0.6]) clash(/^Clip/, u, ['board', 'wall'], 1)
    expect(seen(now(/^Pour the plaster/, 0.5), 'cup-handle')).toHaveLength(2)
    clash(/^Let it set/, 0.5, ['board', 'wall', 'plaster'], 1)
    // It moves with the plaster while the board is taken off, then drops clear of it.
    for (const u of [0.3, 0.5, 0.6, 0.66, 0.7]) clash(/^Lift/, u, ['plaster'], 1)
    for (const u of [0.3, 0.45, 0.55]) clash(/^Lift/, u, ['board'], 1)
    expect(seen(now(/^Lift/, 0.7), 'cup-handle')).toHaveLength(2)
    expect(seen(now(/^Lift/, 0.81), 'cup-handle')).toEqual([])
  })
})

describe('end plugs, step by step', () => {
  it('go in before the walls, and come out before the boards are flexed', () => {
    const { process } = make('three-part', 'inset', { endPlugs: true })
    const plugs = (label: RegExp, u: number) => moment(process, label, u).actors.filter((a) => a.what === 'end-plug')
    expect(plugs(/^Clip/, 0.2)).toHaveLength(4)
    // In place while it is poured: clear of the board and the walls.
    const poured = moment(process, /^Pour/, 0.5)
    for (const plug of seen(poured, 'end-plug')) for (const what of ['board', 'wall'] as const) for (const other of seen(poured, what, plug.part ?? undefined)) expect(overlap(plug, other)).toBeLessThan(0.05)
    expect(seen(poured, 'end-plug')).toHaveLength(4)
    // On the way in and out they never pass through the board, and they are gone before it bends.
    for (const [label, u] of [[/^Clip/, 0.08], [/^Clip/, 0.14], [/^Flex/, 0.1], [/^Flex/, 0.18]] as const) {
      const now = moment(process, label, u)
      for (const plug of seen(now, 'end-plug')) for (const board of seen(now, 'board', plug.part ?? undefined)) expect(overlap(plug, board), `${label} ${u}`).toBeLessThan(0.05)
    }
    expect(plugs(/^Flex/, 0.31).every((a) => a.opacity === 0)).toBe(true)
  })
})

describe('pry bars, step by step', () => {
  it.each(['five-part', 'four-part'] as const)('do both jobs in place of the clips, and clear everything: %s', (kind) => {
    const { result, process } = make(kind, 'inset', { pryBars: true })
    const now = (label: RegExp, u: number) => moment(process, label, u)
    expect(process.steps.find((s) => s.id === 'pry')!.label).toContain('pry bar')
    expect(process.steps.find((s) => s.id === 'flex')!.label).toContain('pry bar')
    const names = result.parts.map((p) => p.name)
    for (const u of [0.18, 0.25, 0.3, 0.43, 0.47, 0.6, 0.68, 0.86, 0.95]) {
      const at = now(/^Part the walls/, u)
      // The clips are put down before a bar comes near.
      expect(at.actors.filter((a) => a.key.includes('lever')).every((a) => a.opacity === 0)).toBe(true)
      const walls = at.actors.filter((a) => ['wall', 'plaster', 'board'].includes(a.what) && a.opacity > 0.05).map((a) => ({ a, m: placed(a) }))
      for (const bar of seen(at, 'pry-bar').filter((a) => a.opacity > 0.05)) {
        const m = placed(bar)
        expect(m.boundingBox().min[2]).toBeGreaterThan(0)
        for (const w of walls) if (w.a.what === 'wall' || w.a.part !== bar.part) expect(shared(m, w.m), `${bar.key} in ${w.a.key} at ${u}`).toBeLessThan(0.5)
      }
    }
    for (const name of names) expect(seen(now(/^Part the walls/, 0.43), 'pry-bar', name)).not.toHaveLength(0)
    for (const u of [0.315, 0.5, 0.78]) {
      const at = now(/^Flex/, u)
      const bars = seen(at, 'pry-bar', 'side-a')
      expect(bars.map((a) => a.opacity)).toEqual([1, 1])
      const [l, r] = bars.map(placed)
      expect(shared(l, r)).toBe(0)
      for (const m of [l, r]) {
        expect(m.boundingBox().min[2]).toBeGreaterThan(0)
        for (const board of at.actors.filter((a) => a.part === 'side-a' && a.what === 'board' && a.opacity > 0).map(trimmed)) expect(shared(m, board), `at ${u}`).toBeLessThan(0.5)
      }
    }
    // Nothing jumps, and they are gone once the board is off.
    const middle = (a: Actor) => a.position
    for (let i = 1; i <= 400; i++) {
      const [a, b] = [process.at((i - 1) / 400), process.at(i / 400)].map((x) => x.actors.filter((q) => q.what === 'pry-bar'))
      a.forEach((x, k) => x.opacity > 0.05 && b[k].opacity > 0.05 && expect(middle(x).distanceTo(middle(b[k])), `${x.key} at ${i / 400}`).toBeLessThan(32))
    }
    expect(seen(now(/^Lift/, 0.99), 'pry-bar')).toEqual([])
  }, 60_000)
})
