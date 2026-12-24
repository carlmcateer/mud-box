import type { PlasterSettings, WeightUnits } from './types'

/** Limits for the plaster settings. The ratio is parts of water, by weight, to 100 parts of plaster. */
export const WATER_RATIO = { min: 30, max: 120, usual: 70, easy: 66 }
export const EXTRA_PLASTER = { min: 0, max: 50 }

/** 70 is what makers of pottery plaster usually give. 10% is for what stays in the bucket. Both still to be tested. */
export const defaultPlaster = (): PlasterSettings => ({ waterRatio: WATER_RATIO.usual, extraPercent: 10, units: 'g' })

/** Density of the powder's own grains, g/cm³. Wet plaster fills the space of its water and its grains together. */
const GRAINS = 2.7

/** What to weigh out, in grams (so also ml of water). */
export interface Mix {
  plaster: number
  water: number
}

/** The mix that fills `volume` mm³, with the extra, before any rounding. */
export function exactMix(volume: number, { waterRatio, extraPercent }: PlasterSettings): Mix {
  const plaster = ((volume / 1000) * (1 + extraPercent / 100)) / (waterRatio / 100 + 1 / GRAINS)
  return { plaster, water: (plaster * waterRatio) / 100 }
}

const OUNCE = 28.349523125
/** Rounded to what is easy to weigh, in the units it will be shown in. Still in grams. */
export function easyWeight(grams: number, units: WeightUnits): number {
  if (units === 'lb') {
    const step = grams / OUNCE < 8 ? 0.1 : 0.5
    return Math.round(grams / OUNCE / step) * step * OUNCE
  }
  const step = grams < 50 ? 1 : grams < 500 ? 5 : 10
  return Math.round(grams / step) * step
}

/** The mix to weigh out for a volume. */
export function mixFor(volume: number, settings: PlasterSettings): Mix {
  const { plaster, water } = exactMix(volume, settings)
  return { plaster: easyWeight(plaster, settings.units), water: easyWeight(water, settings.units) }
}

/** The mix for every pour, and the total of what is weighed out. */
export function mixes<T extends { pouredVolume: number }>(parts: T[], settings: PlasterSettings): { each: { part: T; mix: Mix }[]; total: Mix } {
  const each = parts.map((part) => ({ part, mix: mixFor(part.pouredVolume, settings) }))
  return { each, total: { plaster: each.reduce((sum, x) => sum + x.mix.plaster, 0), water: each.reduce((sum, x) => sum + x.mix.water, 0) } }
}

/** e.g. `1060 g`, `1.06 kg` or `2 lb 5.5 oz`. */
export function formatWeight(grams: number, units: WeightUnits): string {
  if (units === 'g') return `${Math.round(grams)} g`
  if (units === 'kg') return `${(grams / 1000).toFixed(grams < 100 ? 3 : 2)} kg`
  const tenths = Math.round((grams / OUNCE) * 10)
  const [pounds, ounces] = [Math.floor(tenths / 160), (tenths % 160) / 10]
  return [...(pounds ? [`${pounds} lb`] : []), ...(ounces || !pounds ? [`${ounces} oz`] : [])].join(' ')
}

export const formatRatio = (waterRatio: number) => `${Math.round(waterRatio * 10) / 10} : 100`

/** Least size of bucket for a batch, litres: twice its water, up to the next half litre. */
export const bucketLitres = (water: number) => Math.max(0.5, Math.ceil((2 * water) / 500) / 2)

/** The lines that go on the outside of a box: the design's name if it has one, which part it is, and the mix. The ratio is water to plaster. */
export function boxWords(name: string | null, volume: number, settings: PlasterSettings, design = ''): { design: string; name: string | null; amounts: string[]; ratio: string } {
  const mix = mixFor(volume, settings)
  const weight = (g: number) => formatWeight(g, settings.units).replace(/lb|oz/g, (x) => x.toUpperCase())
  return { design, name, amounts: [`PLASTER ${weight(mix.plaster)}`, `WATER ${weight(mix.water)}`], ratio: formatRatio(settings.waterRatio) }
}

/** A bucket's size, in quarts for people who weigh in pounds. */
export const formatBucket = (litres: number, units: WeightUnits) => (units === 'lb' ? `${(litres * 1.0567).toFixed(1)} US quarts` : `${litres} litres`)
