import type { CrossSection, Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import type { Vec3 } from './casting'
import { CLIP, CLIP_SLOT, END_PLUG, HOLLOW, SEAL, TRIM } from './defaults'
import { REVOLVE_SEGMENTS, type Profile } from './shape'

/** Height between rows of the hollow's profile, mm. */
const STEP = 0.5
/** The most its inside narrows on the way up as it prints, a little inside 45°. */
const LEAN = 0.98

/** Where the finger holes go: across from the axis, and along it. */
export interface Grips {
  gap: number
  bar: number
  hole: [number, number]
  along: [number, number]
}

/** How far a cross-section, drawn on both sides of the axis, reaches at each height. Where it steps, the least of the two. */
function reachOf(section: CrossSection, heights: number[]): number[] {
  const loops = section.toPolygons()
  const at = (z: number) => {
    let r = 0
    for (const loop of loops)
      loop.forEach(([x0, z0], i) => {
        const [x1, z1] = loop[(i + 1) % loop.length]
        if (z0 > z !== z1 > z) r = Math.max(r, x0 + ((x1 - x0) * (z - z0)) / (z1 - z0))
      })
    return r
  }
  return heights.map((z) => Math.min(at(z - 0.01), at(z), at(z + 0.01)))
}

/** Drops the rows that lie on a line between their neighbours, so the solid has fewer faces. */
function tidy(rows: Profile): Profile {
  const kept: Profile = [rows[0]]
  let from = 0
  for (let i = 2; i < rows.length; i++) {
    const [[r0, z0], [r1, z1]] = [rows[from], rows[i]]
    if (rows.slice(from + 1, i).every(([r, z]) => Math.abs(r - (r0 + ((r1 - r0) * (z - z0)) / (z1 - z0))) < 0.02)) continue
    from = i - 1
    kept.push(rows[from])
  }
  return [...kept, rows[rows.length - 1]]
}

/**
 * Where two bars down the middle of the back leave room for finger holes behind them: the longest place where the hollow
 * is wide enough, nearest the middle. Null if the pot is too narrow for a finger. `lift` is how far the plate's top is above the pot's axis.
 */
export function gripsFor(heights: number[], radii: number[], lift = 0): Grips | null {
  /** How wide the hollow is at the plate's top, and how far in a fingertip goes there, `x` from the axis. */
  const wide = radii.map((r) => Math.sqrt(Math.max(0, r * r - lift * lift)))
  const deep = (r: number, x: number) => Math.sqrt(Math.max(0, r * r - x * x)) - lift
  const [low, high] = [heights[0] + HOLLOW.ends, heights[heights.length - 1] - HOLLOW.ends]
  // A raised plate leaves less room: holes long enough for three fingers come before wide ones.
  for (const shortest of lift > 0 ? [TRIM.fingers, HOLLOW.finger.shortest] : [HOLLOW.finger.shortest])
    for (const least of HOLLOW.finger.least)
      for (let long = HOLLOW.finger.length; long >= shortest; long -= 5)
        for (const { gap, bar } of HOLLOW.grips) {
          let best: { room: number; from: number } | null = null
          for (let from = low; from + long <= high + 1e-6; from += 2) {
            const within = (_: number, i: number) => heights[i] >= from && heights[i] <= from + long
            const room = Math.min(...wide.filter(within)) - gap / 2 - bar - 1
            if (deep(Math.min(...radii.filter(within)), gap / 2 + bar + least / 2) < HOLLOW.finger.deep) continue
            const off = (at: number) => Math.abs(at + long / 2 - (low + high) / 2)
            if (room >= least && (!best || off(from) < off(best.from))) best = { room, from }
          }
          if (best) return { gap, bar, hole: [gap / 2 + bar, gap / 2 + bar + Math.min(best.room, HOLLOW.finger.width)], along: [best.from, best.from + long] }
        }
  return null
}

/** Never closes in faster than 45° from one row to the next: on the way up from the rim. */
const leaning = (radii: number[], heights: number[]) => radii.reduce<number[]>((out, r, i) => [...out, i === 0 ? r : Math.min(r, out[i - 1] + LEAN * (heights[i] - heights[i - 1]))], [])
/** The same, for what is already within 45° but where a sloping pot meets the thicker end of its shell. */
const eased = (radii: number[], heights: number[]) => radii.reduce<number[]>((out, r, i) => [...out, i > 0 && r > out[i - 1] + LEAN * (heights[i] - heights[i - 1]) + 1e-6 ? out[i - 1] + LEAN * (heights[i] - heights[i - 1]) : r], [])

/** The pot of a side board: its outside edge, running on past both ends, where the board ends, and how thick its shell is. */
export interface ShellShape {
  profile: Profile
  shell: number
  zMin: number
  zMax: number
}

/** The inside of a side board's shell: how far it is from the axis at each height. `inside` gives it for another thickness. */
export function shellInside(api: ManifoldApi, { profile, shell, zMin, zMax }: ShellShape): { heights: number[]; radii: number[]; inside: (skin: number) => number[] } {
  const count = Math.ceil((zMax - zMin + 2) / STEP)
  const heights = Array.from({ length: count + 1 }, (_, i) => zMin - 1 + ((zMax - zMin + 2) * i) / count)
  const inside = (skin: number) => {
    const section = new api.CrossSection([[...profile, ...[...profile].reverse().map(([r, z]): [number, number] => [-r, z])]])
    const smaller = section.offset(-skin, 'Round', 2, 64)
    const radii = leaning(reachOf(smaller, heights), heights)
    section.delete()
    smaller.delete()
    return radii
  }
  // Thicker at both ends, for the bead's groove, and back to the shell at 45°.
  const rims = inside(Math.max(shell, 2 * SEAL.in))
  const radii = eased(inside(shell).map((r, i) => Math.min(r, rims[i] + LEAN * Math.max(0, Math.min(heights[i] - zMin, zMax - heights[i]) - SEAL.along))), heights)
  return { heights, radii, inside }
}

/**
 * How far up a side board's plate can go, to leave out what no plaster touches: up to `most`, but for a hollow board only
 * as far as its finger holes still have room for three fingers, or for as many as they had.
 */
export function trimLift(most: number, hollow: { heights: number[]; radii: number[] } | null): number {
  const length = (grips: Grips | null) => (grips ? grips.along[1] - grips.along[0] : 0)
  const wanted = hollow ? Math.min(TRIM.fingers, length(gripsFor(hollow.heights, hollow.radii))) : 0
  for (let lift = Math.floor(most / TRIM.step) * TRIM.step; lift >= TRIM.least; lift -= TRIM.step)
    if (wanted === 0 || length(gripsFor(hollow!.heights, hollow!.radii, lift)) >= wanted) return lift
  return 0
}

/** Two slots for clips in the back of a board: how far from the pot's axis their middles are, where along it, and how deep they go. */
export interface ClipSlots {
  x: number
  z: number
  deep: number
}

/** Half a slot's width, across the board, and half its length along it. */
const SLOT = { half: CLIP.gripThickness / 2 + CLIP_SLOT.gap, long: CLIP.gripHeight / 2 + CLIP_SLOT.gap }

/**
 * Where the slots for the clips go in a board whose top is `lift` above the pot's axis: in the solid wedges, as near the
 * middle of the board as they fit, and close to the shell. Null if the wedges are too small. `outside` says whether a point
 * (across, up from the axis) is inside the board's outer edge, and `keys` is where there are dips in its parting faces.
 */
export function clipSlotsFor({ heights, radii }: { heights: number[]; radii: number[] }, { lift, floor, slope, within, keys }: { lift: number; floor: number; slope: number; within: (x: number, y: number) => boolean; keys: { depth: number; spans: [number, number][] } }): ClipSlots | null {
  const { wall, skin, strip } = CLIP_SLOT
  const [low, high] = [heights[0] + 1 + strip, heights[heights.length - 1] - 1 - strip]
  const mid = (low + high) / 2
  for (const deep of CLIP_SLOT.deep)
    for (let off = 0; off <= (high - low) / 2; off += 2)
      for (const z of off ? [mid - off, mid + off] : [mid]) {
        // Its upper end, as it prints, is pointed.
        const [from, to] = [z - SLOT.long - SLOT.half, z + SLOT.long]
        if (from < low || to > high) continue
        const r = Math.max(...radii.filter((_, i) => heights[i] >= from - 1 && heights[i] <= to + 1))
        const dip = keys.spans.some(([a, b]) => a < to + 1 && b > from - 1) ? keys.depth : 0
        const end = lift - floor + deep
        const inner = Math.max(Math.sqrt(Math.max(0, r * r - lift * lift)) + wall, (end + (skin + dip) / Math.cos(slope)) / Math.tan(slope))
        const outer = inner + 2 * SLOT.half + wall
        if (within(outer, lift - floor) && within(outer, end)) return { x: inner + SLOT.half, z, deep }
      }
  return null
}

/**
 * What to cut out of a side board to leave its pot as a shell `shell` thick that bends, all in cast space: the pot's axis
 * is z, and the board's top y = `lift` (0 unless it is trimmed). The inside follows the pot, but never closes in faster than 45° on the way up from the
 * rim, which it prints standing on. The plate stays right across its back but for a gap down the middle, with a raised
 * bar on each side and finger holes behind them: squeezed together, they draw the shell in from the plaster. Shallow
 * notches along the inside of the shell let it bend. They stop short of its ends, where the bead's groove is.
 * `slope` is how far up the parting faces rise.
 *
 * With `plugGap` it also makes a plug for each end (null where the pot is too narrow), that far clear of the board all round.
 * The ends of the bars then slope back at 45° for the plugs to land on, so they can't fall in. A trimmed board has no room for them.
 *
 * With `slots` for the clips it has no bars or finger holes, and its back is open but for a strip at each end.
 */
export function hollowOut(api: ManifoldApi, { floor, slope, plugGap, lift = 0, slots, ...pot }: ShellShape & { floor: number; slope: number; plugGap?: number; lift?: number; slots?: ClipSlots | null }): { cut: Manifold; grips: Grips | null; plugs: { foot: Manifold | null; rim: Manifold | null } | null } {
  const { Manifold, CrossSection } = api
  const { shell, zMin, zMax } = pot
  const held: { delete(): void }[] = []
  const tmp = <T extends { delete(): void }>(x: T): T => (held.push(x), x)
  const { heights, radii, inside } = shellInside(api, pot)
  const count = heights.length - 1
  /** Turned about the axis, in as many pieces as there are stretches wide enough to be worth hollowing. */
  const turned = (rs: number[]) => {
    const runs: Profile[] = []
    rs.forEach((r, i) => {
      if (r < HOLLOW.narrowest) return
      if (i === 0 || rs[i - 1] < HOLLOW.narrowest) runs.push([])
      runs[runs.length - 1].push([r, heights[i]])
    })
    return runs.filter((run) => run.length > 1).map((run) => {
      const rows = tidy(run)
      return tmp(Manifold.revolve(tmp(new CrossSection([[[0, rows[0][1]], ...rows, [0, rows[rows.length - 1][1]]]])), REVOLVE_SEGMENTS))
    })
  }
  const box = (a: Vec3, b: Vec3) => tmp(tmp(Manifold.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]])).translate(a))
  const far = 500
  const above = box([-far, lift, zMin - 2], [far, far, zMax + 2])
  const core = turned(radii).map((x) => tmp(x.intersect(above)))

  const { depth, width, clear } = HOLLOW.notch
  // Each notch deepens from nothing at both ends, at 45°.
  const deeper = eased(inside(shell - Math.min(depth, shell - HOLLOW.notch.leaves)).map((r, i) => Math.min(r, radii[i] + LEAN * Math.max(0, Math.min(heights[i] - zMin - clear, zMax - clear - heights[i])))), heights)
  const open = Math.PI / 2 - slope
  const angles = slope > 0 ? [0, 0.6, -0.6] : [0, 1 / 3, -1 / 3, 2 / 3, -2 / 3]
  const deep = tmp(Manifold.union(turned(deeper)))
  const notches = angles.map((a) => tmp((lift > 0 ? tmp(deep.intersect(above)) : deep).intersect(tmp(box([-width / 2, 0, zMin - 1], [width / 2, far, zMax + 1]).rotate([0, 0, (a * open * 180) / Math.PI])))))

  const grips = slots ? null : gripsFor(heights, radii, lift)
  const { gap, bar } = slots ? { gap: CLIP_SLOT.between, bar: 0 } : (grips ?? HOLLOW.grips[HOLLOW.grips.length - 1])
  const [g, ease] = [gap / 2, HOLLOW.ease]
  /** The two bars, grown by `more` all round. Where there are plugs, their ends slope back from the board's own. */
  const barsGrown = (more: number) => [1, -1].map((side) => {
    const [top, e] = [HOLLOW.rise, 2.5]
    const k = more * (Math.SQRT2 - 1)
    const [x0, x1, y1] = [g - more, g + bar + more, top + more]
    const outline = ([[x0, -1], [x0, top - e + k], [g + e - k, y1], [g + bar - e + k, y1], [x1, top - e + k], [x1, -1]] as const).map(([x, y]) => [x, y + lift])
    const lean = more * Math.SQRT2
    const ring = (end: number, way: number) => outline.map(([x, y]): Vec3 => [side * x, y, plugGap === undefined ? end - 3 * way : end + way * (y - lean)])
    return tmp(Manifold.hull([...ring(zMin, 1), ...ring(zMax, -1)]))
  })
  /** Up to where a trimmed board's bars may reach: clear of the shell, or they would stop it bending where the pot is narrow. */
  const barRoom = (() => {
    const less = leaning(radii.map((r) => r - HOLLOW.barClear), heights)
    const down = heights.map((z) => -z).reverse()
    return lift > 0 ? tmp(Manifold.union(turned(leaning([...less].reverse(), down).reverse()))) : null
  })()
  const bars = (slots ? [] : barsGrown(0)).map((bar) => (barRoom ? tmp(bar.intersect(barRoom)) : bar))
  const cuts = [tmp(Manifold.difference([tmp(Manifold.union([...core, ...notches])), ...bars])), box([-g, lift - floor - 1, zMin - 2], [g, lift + 0.5, zMax + 2])]
  if (grips) {
    const [z0, z1] = grips.along
    const [y0, y1] = [lift - floor - 1, lift - floor + ease]
    /** An outline in (x, z) pointed at both ends, so it closes at 45° as it prints, and wider at the back. */
    const flared = (outline: (more: number) => [number, number][], y: number) => {
      const at = (more: number, h: number) => outline(more).map(([x, z]): Vec3 => [x, h, z])
      return [tmp(Manifold.hull([...at(0, y0), ...at(0, y)])), tmp(Manifold.hull([...at(ease + 1, y0), ...at(0, y1)]))]
    }
    for (const side of [1, -1]) {
      const [a, b] = grips.hole
      const hole = (more: number): [number, number][] => {
        const [x0, x1] = [a - more, b + more]
        const half = (x1 - x0) / 2
        const mid = side * (x0 + half)
        return [[mid, z0 - more], [side * x1, z0 - more + half], [side * x1, z1 + more - half], [mid, z1 + more], [side * x0, z1 + more - half], [side * x0, z0 - more + half]]
      }
      cuts.push(...flared(hole, lift + 0.5))
    }
    const lip = (more: number): [number, number][] => [[-g, z0], [g, z0], [g + more, z0 + more], [g + more, z1 - more], [g, z1], [-g, z1], [-g - more, z1 - more], [-g - more, z0 + more]]
    cuts.push(flared(lip, y1)[1])
  }
  if (slots) {
    const back = lift - floor
    /** An outline in (x, z), from one height to another. */
    const prism = (outline: [number, number][], y0: number, y1: number, top = outline) => tmp(Manifold.hull([...outline.map(([x, z]): Vec3 => [x, y0, z]), ...top.map(([x, z]): Vec3 => [x, y1, z])]))
    // The back, out to the inside of the shell. It opens out at 45° from the strip at the top, as it prints.
    const open = leaning(heights.map((z, i) => (z < zMin + CLIP_SLOT.strip || z > zMax - CLIP_SLOT.strip ? g : Math.max(g, Math.min(g + LEAN * (z - zMin - CLIP_SLOT.strip), Math.sqrt(Math.max(0, radii[i] ** 2 - lift ** 2)))))), heights)
    const edge = tidy(heights.map((z, i): [number, number] => [open[i], z]))
    const window = tmp(new CrossSection([[...edge, ...[...edge].reverse().map(([x, z]): [number, number] => [-x, z])]]))
    cuts.push(tmp(tmp(tmp(Manifold.extrude(window, floor + 1.5)).rotate([90, 0, 0])).translate([0, lift + 0.5, 0])))
    for (const side of [1, -1]) {
      const at = (more: number): [number, number][] => {
        const [h, l] = [SLOT.half + more, SLOT.long + more]
        return ([[-h, l], [h, l], [h, -l], [0, -l - h], [-h, -l]] as const).map(([x, z]) => [side * slots.x + x, slots.z + z])
      }
      cuts.push(prism(at(0), back - 1, back + slots.deep), prism(at(CLIP_SLOT.lead + 1), back - 1, back + CLIP_SLOT.lead, at(0)))
    }
  }
  const cut = Manifold.union(cuts)
  const plugFor = (foot: boolean) => {
    const gap = plugGap!
    const [end, way] = foot ? [zMin, 1] : [zMax, -1]
    const steps = Math.ceil(END_PLUG.depth / STEP)
    const mouthAt = (deep: number) => {
      const i = ((end + way * deep - heights[0]) / (heights[heights.length - 1] - heights[0])) * count
      return Math.min(radii[Math.floor(i)], radii[Math.ceil(i)])
    }
    // It slides in from the end, so nowhere is it wider than the way in. It prints on its inner face, so it widens at 45° at most.
    const deeps = Array.from({ length: steps + 1 }, (_, i) => (END_PLUG.depth * i) / steps)
    const wayIn = deeps.reduce<number[]>((out, deep, i) => [...out, Math.min(mouthAt(deep), out[i - 1] ?? Infinity)], [])
    const rs = [...wayIn]
    for (let i = steps - 1; i >= 0; i--) rs[i] = Math.min(rs[i], rs[i + 1] + LEAN * (deeps[i + 1] - deeps[i]))
    const fits = rs.map((r) => r - gap)
    if (fits[0] < END_PLUG.narrowest || END_PLUG.depth * 2 + 10 > zMax - zMin) return null
    const rows = tidy(deeps.map((deep, i): [number, number] => [Math.min(fits[i], fits[0] - END_PLUG.bevel + deep), deep]))
    // Made with the end of the board at z = 0 and its inside up, then put in place.
    const half = tmp(tmp(Manifold.revolve(tmp(new CrossSection([[[0, 0], ...rows, [0, END_PLUG.depth]]])), REVOLVE_SEGMENTS)).trimByPlane([0, 1, 0], gap))
    const tongue = box([-g + gap, 0.5 - floor, 0], [g - gap, HOLLOW.rise + 1, END_PLUG.depth])
    const within = Math.min(...fits) - END_PLUG.skin
    const round = tmp(Manifold.cylinder(END_PLUG.depth, within, within, REVOLVE_SEGMENTS))
    const pockets = [1, -1].map((side) => {
      const [a, b] = [END_PLUG.web / 2, END_PLUG.web / 2 + END_PLUG.pocket].map((x) => side * x)
      return tmp(tmp(round.intersect(box([Math.min(a, b), HOLLOW.rise + END_PLUG.skin, -1], [Math.max(a, b), far, END_PLUG.depth - END_PLUG.skin]))).translate([0, 0, -0.01]))
    })
    const whole = tmp(tmp(half.add(tongue)).subtract(tmp(Manifold.union(pockets))))
    const placed = foot ? tmp(whole.translate([0, 0, zMin])) : tmp(tmp(whole.mirror([0, 0, 1])).translate([0, 0, zMax]))
    return Manifold.difference([placed, ...barsGrown(gap)])
  }
  const plugs = plugGap === undefined ? null : { foot: plugFor(true), rim: plugFor(false) }
  held.forEach((x) => x.delete())
  return { cut, grips, plugs }
}
