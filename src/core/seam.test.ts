import { describe, expect, it } from 'vitest'
import { defaultProject, normalizeProject } from './defaults'
import { castPot, castScale, firedOutline, seamOf } from './pot'
import { aboveSeam, belowSeam, catches, holdsOn, restingSeam, seamAt, SEAM_MARGIN, straightIn, widestHeight, withPointAt } from './seam'
import type { Profile } from './shape'

const ball: Profile = Array.from({ length: 61 }, (_, i): [number, number] => {
  const q = (-60 + 2 * i) * (Math.PI / 180)
  return [50 * Math.cos(q), 50 * (Math.sin(q) + Math.sin(Math.PI / 3))]
})
const top = ball[ball.length - 1][1]

describe('the seam of a two-part mould', () => {
  it('starts at the widest place, half way up a straight stretch, and clear of the foot and rim', () => {
    expect(restingSeam(ball)).toBeCloseTo(top / 2, 3)
    expect(widestHeight([[20, 0], [30, 10], [30, 70], [25, 80]])).toBe(40)
    // The first place that wide, when there are two.
    expect(widestHeight([[20, 0], [30, 20], [22, 40], [30, 60], [25, 80]])).toBe(20)
    expect(restingSeam([[20, 0], [40, 80]])).toBe(80 - SEAM_MARGIN)
    expect(restingSeam([[40, 0], [20, 80]])).toBe(SEAM_MARGIN)
  })
  it('stays where it is put, within the pot', () => {
    expect(seamAt(30, ball)).toBe(30)
    expect(seamAt(0, ball)).toBe(SEAM_MARGIN)
    expect(seamAt(500, ball)).toBeCloseTo(top - SEAM_MARGIN, 6)
    expect(seamAt(null, ball)).toBe(restingSeam(ball))
  })
  it('splits the outline exactly there, giving a ledge to the half that lets go of it', () => {
    expect(withPointAt([[10, 0], [20, 10]], 5)).toEqual([[10, 0], [15, 5], [20, 10]])
    const stepped: Profile = [[20, 0], [20, 30], [30, 30], [25, 60]]
    expect(belowSeam(stepped, 30)).toEqual([[20, 0], [20, 30], [30, 30]])
    expect(aboveSeam(stepped, 30)).toEqual([[30, 30], [25, 60]])
    expect(holdsOn(catches(stepped, 30))).toBe(false)
  })
  it('finds what holds each half on', () => {
    expect(holdsOn(catches(ball, top / 2))).toBe(false)
    const high = catches(ball, top / 2 + 15)
    expect([high.bottom.length > 0, high.top.length]).toEqual([true, 0])
    const low = catches(ball, top / 2 - 15)
    expect([low.bottom.length, low.top.length > 0]).toEqual([0, true])
    // Every bit of it is between the widest place and the seam.
    for (const [[, a], [, b]] of low.top) expect(a >= top / 2 - 15 - 1e-6 && b <= top / 2 + 2).toBe(true)
  })
  it('measures how much of each half is nearly straight', () => {
    const { bottom, top: above } = straightIn([[20, 0], [30, 10], [30, 70], [25, 80]], 40)
    expect([bottom, above]).toEqual([30, 30])
    expect(straightIn(ball, top / 2).bottom).toBeLessThan(5)
  })
})

describe('the seam of a design', () => {
  const two = (patch: object = {}) => normalizeProject({ ...defaultProject(), mouldType: 'two-part', ...patch })
  it('follows the widest place until it is moved, and a design saved without one is unchanged', () => {
    const { seamHeight: _, ...old } = defaultProject()
    expect(normalizeProject(old).seamHeight).toBeNull()
    expect(normalizeProject({ ...old, seamHeight: 'x' }).seamHeight).toBeNull()
    expect(two({ seamHeight: 33 }).seamHeight).toBe(33)
    expect(seamOf(two())).toBeCloseTo(widestHeight(firedOutline(two()).curve), 6)
  })
  it('has a row of the cast wall on it, for a plain, a textured and a built-in cup', () => {
    const d = defaultProject()
    for (const p of [two(), two({ seamHeight: 31.7 }), two({ pot: { ...d.pot, texture: { ...d.pot.texture, type: 'waves' } } }), two({ potSource: 'test-cup' })]) {
      const { wall, seam } = castPot(p)
      expect(seam).toBeCloseTo(seamOf(p) * castScale(p.shrinkagePercent), 6)
      expect(wall.inner.some(([, z]) => Math.abs(z - seam!) < 1e-6)).toBe(true)
    }
  })
  it('lets the default cup go at both sides of it', () => {
    const p = two()
    expect(holdsOn(catches(firedOutline(p).curve, seamOf(p)))).toBe(false)
  })
})
