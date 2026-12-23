import type { MouldSettings, Project, TestCupParams } from './types'

/** A small, plain cup about 80 mm tall: quick and cheap to print and pour (design decision 3). */
export function defaultShape(): TestCupParams {
  return { height: 80, footDiameter: 50, bellyDiameter: 66, bellyHeight: 32, rimDiameter: 60 }
}

/** Starting values from the design doc, section 3. Most still need a real print or pour to confirm. */
export function defaultMould(): MouldSettings {
  return {
    plasterThickness: 30,
    boxWallThickness: 1.2,
    boxFloorThickness: 3,
    keyRadius: 6,
    keyDepth: 3,
    keyClearance: 0.3,
    keyInset: 15,
  }
}

export function defaultProject(): Project {
  return { shape: defaultShape(), mould: defaultMould() }
}

/** Gap kept between a key and the piece, and the least floor left under a key dip, mm. */
export const KEY_MARGIN = 2
export const MIN_FLOOR_UNDER_KEY = 1.2

const num = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.min(Math.max(n, min), max)
}

export function sanitizeShape(raw: Partial<TestCupParams> | undefined): TestCupParams {
  const d = defaultShape()
  const s = raw ?? {}
  const height = num(s.height, d.height, 20, 300)
  return {
    height,
    footDiameter: num(s.footDiameter, d.footDiameter, 10, 250),
    bellyDiameter: num(s.bellyDiameter, d.bellyDiameter, 10, 250),
    bellyHeight: num(s.bellyHeight, d.bellyHeight, height * 0.1, height * 0.9),
    rimDiameter: num(s.rimDiameter, d.rimDiameter, 10, 250),
  }
}

export function sanitizeMould(raw: Partial<MouldSettings> | undefined): MouldSettings {
  const d = defaultMould()
  const m = raw ?? {}
  const plasterThickness = num(m.plasterThickness, d.plasterThickness, 15, 80)
  // A key must fit in the plaster beside the piece, with a margin on both sides.
  const keyRadius = num(m.keyRadius, d.keyRadius, 2, (plasterThickness - 2 * KEY_MARGIN) / 2)
  const keyClearance = num(m.keyClearance, d.keyClearance, 0, 1.5)
  return {
    plasterThickness,
    boxWallThickness: num(m.boxWallThickness, d.boxWallThickness, 0.6, 5),
    boxFloorThickness: num(m.boxFloorThickness, d.boxFloorThickness, 1, 10),
    keyRadius,
    keyDepth: num(m.keyDepth, d.keyDepth, Math.max(1, keyClearance + 0.5), keyRadius),
    keyClearance,
    keyInset: num(m.keyInset, d.keyInset, keyRadius + KEY_MARGIN, plasterThickness - keyRadius - KEY_MARGIN),
  }
}

/** Clamp every field of anything loaded (storage, files) into a valid project. */
export function normalizeProject(raw: unknown): Project {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Project>
  return { shape: sanitizeShape(r.shape), mould: sanitizeMould(r.mould) }
}
