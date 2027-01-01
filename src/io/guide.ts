import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { rubberBands } from '../core/bands'
import { sideCount } from '../core/defaults'
import { bucketLitres, formatBucket, formatWeight, mixes } from '../core/plaster'
import { castScale, firedOutline } from '../core/pot'
import { BOOK } from '../help/credits'
import type { MouldResult, MouldType, Project } from '../core/types'
import { PART_LABEL, pieceLabel, sharingNote, footIsInset, hasBasePart } from '../ui/labels'

/** What each picture shows. A guide is still made if some, or all, are missing. */
export type GuideShot = 'pot' | 'walls' | 'clips' | 'pour' | 'strip' | 'lift' | 'close' | 'slip' | 'drain' | 'trim'
export type GuidePictures = Partial<Record<GuideShot, Uint8Array>>

const PAGE = { width: 595.28, height: 841.89, margin: 48, foot: 44 }
const WIDE = PAGE.width - 2 * PAGE.margin
const INK = rgb(0.11, 0.1, 0.09)
const MUTED = rgb(0.42, 0.39, 0.36)
const NAVY = rgb(0.008, 0.188, 0.278)
const LINE = rgb(0.87, 0.85, 0.82)
const PALE = rgb(0.95, 0.96, 0.97)
const WARM = rgb(0.996, 0.957, 0.914)

const KIND: Record<MouldType, string> = { 'one-piece': 'One-piece', 'two-part': 'Two-part: a bottom half and a top half', 'three-part': 'Three-part: two sides and a foot', 'four-part': 'Four-part: three sides and a foot', 'five-part': 'Five-part: four sides and a foot' }

/** How long after the plaster goes in each stage ends, minutes. Roughly: it depends on the plaster, the water and the mixing. */
const TIMELINE: { label: string; until: number }[] = [
  { label: 'Add', until: 1 },
  { label: 'Soak', until: 4 },
  { label: 'Mix', until: 7 },
  { label: 'Pour', until: 10 },
  { label: 'Thickens', until: 15 },
  { label: 'Hardens', until: 20 },
  { label: 'Gets hot', until: 30 },
]

/** Lays text, tables and pictures down the pages. */
class Sheet {
  private page!: PDFPage
  private y = 0
  private doc: PDFDocument
  private fonts: { plain: PDFFont; bold: PDFFont }
  private known: Set<number>
  constructor(doc: PDFDocument, fonts: { plain: PDFFont; bold: PDFFont }) {
    this.doc = doc
    this.fonts = fonts
    this.known = new Set(fonts.plain.getCharacterSet())
    this.newPage()
  }
  newPage() {
    this.page = this.doc.addPage([PAGE.width, PAGE.height])
    this.y = PAGE.height - PAGE.margin
  }
  /** Starts a page if there isn't this much left on it. */
  room(height: number) {
    if (this.y - height < PAGE.margin + PAGE.foot - 20) this.newPage()
  }
  space(h: number) {
    this.y -= h
  }
  /** A design's name can hold characters these fonts don't have. */
  clean = (text: string) => [...text.replace(/\s+/g, ' ')].map((c) => (this.known.has(c.codePointAt(0)!) ? c : '?')).join('')
  private wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const lines: string[] = []
    let line = ''
    for (const word of this.clean(text).split(' ')) {
      const longer = line ? `${line} ${word}` : word
      if (line && font.widthOfTextAtSize(longer, size) > width) {
        lines.push(line)
        line = word
      } else line = longer
    }
    return [...lines, line]
  }
  private write(lines: string[], x: number, font: PDFFont, size: number, leading: number, color = INK) {
    for (const line of lines) {
      this.y -= leading
      this.page.drawText(line, { x, y: this.y + (leading - size) * 0.75, size, font, color })
    }
  }
  text(text: string, o: { size?: number; bold?: boolean; muted?: boolean; x?: number; width?: number } = {}) {
    const { size = 10.5, bold = false, muted = false, x = PAGE.margin, width = WIDE } = o
    const font = bold ? this.fonts.bold : this.fonts.plain
    const lines = this.wrap(text, font, size, width)
    this.room(lines.length * size * 1.42)
    this.write(lines, x, font, size, size * 1.42, muted ? MUTED : INK)
  }
  title(text: string, under: string) {
    const lines = this.wrap(text, this.fonts.bold, 24, WIDE).slice(0, 2)
    this.write(lines, PAGE.margin, this.fonts.bold, 24, 30, NAVY)
    this.text(under, { muted: true, size: 11 })
    this.space(10)
  }
  heading(text: string, needs = 70) {
    this.room(needs)
    this.space(12)
    this.write([this.clean(text)], PAGE.margin, this.fonts.bold, 15, 22, NAVY)
    this.space(4)
  }
  /** `needs` is how much must fit on the page with it. */
  subheading(text: string, needs = 60) {
    this.room(needs)
    this.space(8)
    this.write([this.clean(text)], PAGE.margin, this.fonts.bold, 11.5, 17)
    this.space(2)
  }
  /** Numbered, each with a box to tick. A step's first sentence may be in bold, before a `|`. */
  steps(list: string[]) {
    const [size, leading, x] = [10.5, 14.8, PAGE.margin + 36]
    list.forEach((step, i) => {
      const [lead, rest] = step.includes('|') ? step.split('|') : ['', step]
      const width = WIDE - 36
      const head = lead ? this.wrap(lead, this.fonts.bold, size, width) : []
      const body = this.wrap(rest.trim(), this.fonts.plain, size, width)
      this.room((head.length + body.length) * leading + 6)
      this.page.drawRectangle({ x: PAGE.margin, y: this.y - 12.5, width: 10, height: 10, borderColor: MUTED, borderWidth: 0.8 })
      this.page.drawText(`${i + 1}`, { x: PAGE.margin + 18, y: this.y - 11.4, size, font: this.fonts.bold, color: NAVY })
      if (head.length) this.write(head, x, this.fonts.bold, size, leading)
      this.write(body, x, this.fonts.plain, size, leading)
      this.space(6)
    })
  }
  bullets(list: string[]) {
    for (const item of list) {
      const lines = this.wrap(item, this.fonts.plain, 10.5, WIDE - 14)
      this.room(lines.length * 14.8 + 2)
      this.page.drawCircle({ x: PAGE.margin + 4, y: this.y - 8, size: 1.6, color: NAVY })
      this.write(lines, PAGE.margin + 14, this.fonts.plain, 10.5, 14.8)
      this.space(2)
    }
  }
  note(text: string, warm = false) {
    const lines = this.wrap(text, this.fonts.plain, 10, WIDE - 24)
    const tall = lines.length * 14.2 + 16
    this.room(tall + 10)
    this.space(4)
    this.page.drawRectangle({ x: PAGE.margin, y: this.y - tall, width: WIDE, height: tall, color: warm ? WARM : PALE })
    this.space(8)
    this.write(lines, PAGE.margin + 12, this.fonts.plain, 10, 14.2)
    this.space(14)
  }
  /** The first column is as wide as what's left; the others are lined up on their right. */
  table(head: string[], rows: string[][], o: { widths: number[]; total?: boolean; tick?: boolean }) {
    const tall = 20
    const from = PAGE.margin + (o.tick ? 18 : 0)
    const row = (cells: string[], bold: boolean, tick: boolean) => {
      this.room(tall)
      const base = this.y - 14
      if (tick) this.page.drawRectangle({ x: PAGE.margin, y: base - 1.5, width: 10, height: 10, borderColor: MUTED, borderWidth: 0.8 })
      let right = PAGE.margin + WIDE
      for (let i = cells.length - 1; i >= 0; i--) {
        const font = bold ? this.fonts.bold : this.fonts.plain
        const text = this.clean(cells[i])
        this.page.drawText(text, { x: i === 0 ? from : right - font.widthOfTextAtSize(text, 10.5), y: base, size: 10.5, font, color: INK })
        if (i > 0) right -= o.widths[i - 1]
      }
      this.space(tall)
      this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: PAGE.margin + WIDE, y: this.y }, thickness: 0.6, color: LINE })
    }
    this.room(tall * Math.min(rows.length + 1, 6))
    row(head, true, false)
    rows.forEach((r, i) => row(r, !!o.total && i === rows.length - 1, !!o.tick))
    this.space(8)
  }
  /** Pictures side by side, each with a line under it. */
  pictures(list: { image?: PDFImage; caption: string }[], most = 260) {
    const shown = list.filter((x): x is { image: PDFImage; caption: string } => !!x.image)
    if (!shown.length) return
    const gap = 14
    const width = Math.min(most, (WIDE - gap * (shown.length - 1)) / shown.length)
    const tall = (width * shown[0].image.height) / shown[0].image.width
    this.room(tall + 28)
    this.space(4)
    shown.forEach(({ image, caption }, i) => {
      const x = PAGE.margin + i * (width + gap)
      this.page.drawImage(image, { x, y: this.y - tall, width, height: tall })
      this.page.drawRectangle({ x, y: this.y - tall, width, height: tall, borderColor: LINE, borderWidth: 0.8 })
      this.page.drawText(this.clean(caption), { x, y: this.y - tall - 13, size: 9, font: this.fonts.plain, color: MUTED })
    })
    this.space(tall + 24)
  }
  /** A bar in proportion to time, with the minutes under it. */
  timeline() {
    const tall = 24
    this.room(tall + 34)
    this.space(6)
    const end = TIMELINE[TIMELINE.length - 1].until
    // Short stages get enough width for their name.
    const widths = TIMELINE.map(({ until }, i) => 32 + ((until - (TIMELINE[i - 1]?.until ?? 0)) / end) * (WIDE - 32 * TIMELINE.length))
    let x = PAGE.margin
    this.page.drawText('0', { x, y: this.y - tall - 12, size: 9, font: this.fonts.plain, color: MUTED })
    TIMELINE.forEach(({ label, until }, i) => {
      const hot = i === TIMELINE.length - 1
      const u = i / (TIMELINE.length - 1)
      this.page.drawRectangle({ x, y: this.y - tall, width: widths[i] - 1.5, height: tall, color: hot ? rgb(0.98, 0.52, 0) : rgb(0.76 - 0.6 * u, 0.87 - 0.45 * u, 0.93 - 0.35 * u) })
      const size = 8.5
      this.page.drawText(label, { x: x + (widths[i] - 1.5 - this.fonts.bold.widthOfTextAtSize(label, size)) / 2, y: this.y - tall / 2 - 3, size, font: this.fonts.bold, color: hot || u < 0.6 ? INK : rgb(1, 1, 1) })
      x += widths[i]
      const mins = i === TIMELINE.length - 1 ? `${until} min` : `${until}`
      this.page.drawText(mins, { x: x - this.fonts.plain.widthOfTextAtSize(mins, 9) - (hot ? 1.5 : -2), y: this.y - tall - 12, size: 9, font: this.fonts.plain, color: MUTED })
    })
    this.space(tall + 22)
  }
}

/** A printable guide to making this mould and casting with it, as a PDF. */
export async function makeGuide(project: Project, result: MouldResult, pictures: GuidePictures = {}, now = new Date()): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const fonts = { plain: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) }
  const images: Partial<Record<GuideShot, PDFImage>> = {}
  for (const [name, jpg] of Object.entries(pictures) as [GuideShot, Uint8Array][]) images[name] = await doc.embedJpg(jpg)
  const s = new Sheet(doc, fonts)

  const { mould, plaster: settings, shrinkagePercent } = project
  const { units, extraPercent, waterRatio } = settings
  const onePiece = project.mouldType === 'one-piece'
  const twoPart = project.mouldType === 'two-part'
  const base = hasBasePart(result)
  const inset = footIsInset(result, project)
  const bottom = base ? 'base' : 'foot'
  const many = ['', '', 'two', 'three', 'four'][sideCount(project.mouldType)] ?? ''
  const air = result.pieces.some((p) => p.kind === 'plug')
  const label = result.pieces.some((p) => p.kind === 'label')
  const endPlugs = result.pieces.some((p) => p.kind === 'end-plug')
  const handled = result.handled
  const bars = result.pieces.some((p) => p.kind === 'pry-bar')
  const { each, total } = mixes(result.parts, settings)
  const weight = (g: number) => formatWeight(g, units)
  const most = Math.max(...each.map((x) => x.mix.water))
  const degrees = (c: number, f: number) => (units === 'lb' ? `${f} °F` : `${c} °C`)
  const litres = (l: number) => formatBucket(l, units)
  const name = project.name.trim() || 'Untitled mould'
  const bands = rubberBands(result)
  const length = (mm: number) => (units === 'lb' ? `${(mm / 25.4).toFixed(1)} in` : `${mm.toFixed(0)} mm`)
  const outline = firedOutline(project)
  const k = castScale(shrinkagePercent)
  const size = (by: number) => `${(2 * outline.maxRadius * by).toFixed(0)} mm wide, ${(outline.height * by).toFixed(0)} mm tall`
  doc.setTitle(s.clean(`${name}: mould guide`))
  doc.setCreator('Mud Box')
  doc.setProducer('Mud Box')
  doc.setCreationDate(now)

  // --- What it is, and what it takes.
  s.title(name, 'Mould guide: print, pour, take apart and cast')
  s.pictures([{ image: images.pot, caption: 'The finished pot' }, { image: images[onePiece ? 'lift' : 'close'], caption: onePiece ? 'The mould' : 'The mould it comes from' }])
  s.table(['Your mould', ''], [['Kind', base ? KIND[project.mouldType].replace('a foot', 'a base') : KIND[project.mouldType]], ['Size after firing', size(1)], ...(k > 1 ? [['Size in the mould', `${size(k)} (${shrinkagePercent}% shrinkage)`]] : [])], { widths: [300] })
  for (const warning of result.warnings) s.note(`Check this first: ${warning}`, true)
  s.subheading('Plaster and water', 90 + 20 * each.length)
  s.table(['Pour', 'Plaster', 'Water'], [...each.map(({ part, mix }) => [PART_LABEL[part.name], weight(mix.plaster), weight(mix.water)]), ...(each.length > 1 ? [['Total', weight(total.plaster), weight(total.water)]] : [])], { widths: [100, 100], total: each.length > 1 })
  s.text(`The mix is ${Math.round(waterRatio * 10) / 10} parts of water to 100 parts of plaster, by weight.${extraPercent > 0 ? ` This includes ${extraPercent}% extra for what stays in the bucket.` : ''} If the bag gives another ratio, use that.`, { muted: true, size: 9.5 })
  s.subheading('What to print', 100)
  s.table(['Piece', 'Size', 'Print'], result.pieces.map((p) => [pieceLabel(p.name), `${p.size.map((n) => n.toFixed(0)).join(' × ')} mm`, `${p.count}×`]), { widths: [60, 170], tick: true })
  const supported = result.warnings.filter((w) => w.includes('need supports'))
  s.text(`Print every piece the way up it comes in its file, ${supported.length > 0 ? 'without supports unless it says so here' : 'without supports'}. ${supported.map((w) => `${w} `).join('')}${sharingNote(project.mouldType, result)}`, { muted: true, size: 9.5 })
  s.subheading('You will also need', 120)
  s.bullets([
    `Pottery plaster: ${weight(total.plaster)} for the whole mould`,
    'Mould release',
    ...(air ? ['Petroleum jelly, and a blow gun with a tapered rubber tip and a regulator'] : []),
    `Scales, and a clean bucket that holds at least ${litres(bucketLitres(most))}${each.length > 1 ? ` (${litres(bucketLitres(total.water))} to mix it all at once)` : ''}`,
    'A stick blender, or a drill with a mixing paddle',
    'A dust mask and gloves',
    'A rasp or coarse sandpaper',
    ...(bands ? [`${bands.count} strong rubber bands, diameter ${length(bands.diameter)} before stretching. Anything from ${length(bands.range[0])} to ${length(bands.range[1])} will do. If they are sold by length, look for ${length(Math.round((bands.diameter * Math.PI) / 10) * 5)}, laid flat`] : []),
    'Casting slip',
  ])

  // --- 1. The box.
  s.heading('1. Put the box together', 420)
  s.pictures([{ image: images.walls, caption: 'The walls push on from either side' }, { image: images.clips, caption: 'The clips slide down the rails' }])
  s.steps([
    `Make the clips.|Push a handle down through each clip jaw until it snaps.${mould.brimEars ? ' First snip the tabs of the thin brim ears flush with every piece.' : ''}`,
    ...(endPlugs ? ['Push in the end plugs.|Slide one into each end of the shell on a side board, until it is level with the end. The two ends are different sizes. The walls will hold them in.'] : []),
    ...(handled ? ['Press in the half handles.|Each one goes onto the pegs of its own side board, flat side down, until its edge is level with the board. The letters on two of the walls say HANDLE SIDE: those go beside the handle.'] : []),
    'Fit the walls.|Push two walls onto the board, one from each side, until they click. The V round the board fits into the walls on every side, and the tongue on the end of each wall goes into the groove in the other.',
    'Add the clips.|Slide a clip down each rail until its top rests on the wall.',
    ...(label ? ['Add the label.|Drop it into the holder on the outside of a wall. It says how much plaster and water that box takes.'] : []),
    ...(air ? [`Seal the air valve.|Smear the loose plug and its seat ${onePiece ? 'in the board' : twoPart ? 'in the bottom half’s board' : `in the ${bottom} board`} with petroleum jelly and press it in flush. It should stay put when you tip the board.`] : []),
    ...(twoPart ? ['Put in the reservoir plug.|Push its stem into the hole in the rim on the top half’s board, until it sits flat on the rim all round. It should stay put when you tip the board.'] : []),
    'Apply mould release.|Coat every face the plaster will touch: the board, the shape on it, any plug and the inside of the walls. Without it, the plaster grips the plastic.',
    'Set it level.|Stand the box on a flat, level bench that you can tap, with something under it to catch drips.',
  ])

  // --- 2. Plaster.
  s.newPage()
  s.heading('2. Mix and pour the plaster')
  s.pictures([{ image: images.pour, caption: 'Fill each box to the top of its walls' }], 120)
  s.table(['Pour', 'Plaster', 'Water', 'Bucket, at least'], each.map(({ part, mix }) => [PART_LABEL[part.name], weight(mix.plaster), weight(mix.water), litres(bucketLitres(mix.water))]), { widths: [110, 100, 100] })
  if (each.length > 1) s.text(`To pour every part at once, mix ${weight(total.plaster)} of plaster with ${weight(total.water)} of water. If the parts share a box, mix one row at a time.`, { muted: true, size: 9.5 })
  s.note('Plaster dust harms your lungs, so wear a mask. Never put a hand in plaster that is setting: it gets hot enough to burn. Never pour plaster down a sink.', true)
  s.steps([
    `Weigh the water and the plaster.|Use clean water at about ${degrees(21, 70)}. Warmer water sets faster. The plaster must be fresh and dry.`,
    'Sift the plaster into the water.|Let it fall through your fingers a handful at a time, all over the surface, for about a minute. Always add plaster to water, not water to plaster.',
    'Let it soak for 3 minutes.|Don’t stir yet. Tap the bucket to bring up air. It is ready when no dry plaster is left on top.',
    'Mix for 2 to 3 minutes.|Keep the blender or paddle under the surface so that it doesn’t draw in air. Mixing starts it setting, so have your box ready.',
    'Skim off the bubbles.|Finish by stirring slowly, then lift off any froth.',
    'Pour when it turns creamy.|Pour slowly into one corner and let it rise round the shape, up to the top of the walls.' + (twoPart ? ' The top of the reservoir plug stays clear of it.' : ''),
    'Tap the bench.|This levels the plaster and brings up the last bubbles. Then leave it alone.',
    'Clean up.|Let what is left set in the bucket, then flex it out into the bin.',
  ])
  s.subheading('Minutes after the plaster goes in', 90)
  s.timeline()
  s.text('These times are a rough guide. They change with the plaster, how warm the water is and how long you mix.', { muted: true, size: 9.5 })

  // --- 3. Out of the box.
  s.heading('3. Take the box apart', 480)
  s.pictures([{ image: images.strip, caption: 'Clips up first, then the walls sideways' }, { image: images.lift, caption: 'The plaster comes off its board' }])
  s.note('Wait until the plaster has got hot and then cooled until it is barely warm. Don’t move it while it is heating up, because it can crack. The plastic also goes soft when it is hot.')
  s.steps([
    ...(twoPart ? ['Pull out the reservoir plug.|Pull it straight up out of the top half, before you touch the walls. Don’t twist it.'] : []),
    'Pull the clips up.|Use both hands on the handle.',
    `Spread the walls.|Push the key on the end of a ${bars ? 'pry bar' : 'clip handle'} into the slots in each seam and turn it gently.`,
    'Pull the walls off sideways.|They hook over the bevelled edge of the plaster, so they won’t lift.',
    ...(endPlugs ? ['Take the end plugs out.|Pinch the web in the middle of each one and pull it straight out. The boards can’t flex until you do.'] : []),
    `Lift the plaster off its board.|${twoPart ? `For the top half, turn it over and push the shape and its board out with your thumbs, through the opening the plug left. ${air ? 'If the bottom half grips, use the air valve.' : 'If the bottom half grips, tap the board and ease it off a little at a time.'}` : result.parts.some((p) => p.slots.length > 0) ? `Turn it over. Push ${bars ? 'the blade of a pry bar' : 'the plain end of a clip’s grip'} into each slot in the back of a side board, and gently push the two ${bars ? 'bars' : 'clips'} together until the gap closes.` : !onePiece && mould.hollowBoards ? 'Turn it over, put your fingers in the holes in the back of a side board, and squeeze the two bars together.' : mould.reliefCutCount > 0 ? 'If it grips, flex the board along the cuts in its back.' : air ? 'If it grips, use the air valve.' : 'If it grips, tap the board and ease it off a little at a time.'}`,
    ...(handled ? ['Take out the half handles.|They stay in the plaster when the boards come off. Lift each one straight out by its base. Don’t twist it.'] : []),
    `Sand the back flat.|Take the raised part down to the edge of the bevel${onePiece ? '' : ' on every piece'}. Round any sharp edges a little, but not where the plaster meets the pot.`,
    'Let it dry.|Stand it on edge with air all round it for several days, until it stops getting lighter. Don’t use strong heat, which weakens plaster. A damp mould won’t draw water out of the slip.',
  ])
  if (air) s.note(`Using the air valve: take the walls off first and wear eye protection. Lay the block on something soft, facing away from everyone. Press the rubber tip into the socket under ${onePiece ? 'the board' : twoPart ? 'the bottom half’s board' : `the ${bottom} board`} and give short bursts. Start at 5 psi and never go above 15 psi.`, true)

  // --- 4. The first pot.
  s.heading(onePiece ? '4. Cast your first pot' : '4. Close the mould and cast', 480)
  s.pictures([...(onePiece ? [] : [{ image: images.close, caption: twoPart ? 'The top half goes on the bottom half' : base ? 'The sides go on the base' : 'The mould closes round the foot' }]), { image: images.slip, caption: 'Fill it past the rim, into the slip well' }])
  s.steps([
    ...(onePiece
      ? ['Turn the mould over.|The opening goes at the top.']
      : twoPart
      ? ['Close the mould.|Stand the bottom half on the bench with its opening up, and lower the top half onto it. One of the four keys is the other way up from the rest, so it only fits one way round.', `Strap it tightly.|Put two rubber bands${bands ? ` (diameter ${length(bands.diameter)})` : ''} over the top and under the bottom, one on each side of the opening.`]
      : [inset ? `Close the mould.|Close the ${many} sides round the foot, so that their ridge sits in its groove. The raised keys fit the hollows in the next side.` : base ? `Close the mould.|Stand the base on the bench with its opening up. Put the ${many} sides together, raised keys into hollows, and lower them onto the keys of the base.` : `Close the mould.|Stand the ${many} sides on the foot. The raised keys fit the hollows in the next side.`, `Strap it tightly.|Put a rubber band${bands ? ` (diameter ${length(bands.diameter)})` : ''} round ${base ? 'the sides' : 'it'} near the top, the middle and the bottom.`]),
    'Pour in the slip.|Fill the mould without stopping, past the rim and into the slip well.',
    'Wait for the wall to build up.|Look at the edge of the slip to see how thick it is. Top it up if the level drops near the rim.',
    `Pour the slip out.|Tip it slowly${base ? ', with a hand on the base to hold it on' : ''}, then leave the mould upside down to drain.`,
    `Trim the rim.|When the clay has firmed up, cut the spare clay away along the ledge.${twoPart ? ' Do this before you open the mould, or the spare clay will hold the top half on.' : ''}`,
    `Take the pot out.|${result.hasHandle ? 'Do this as soon as the cup holds its shape. The clay shrinks onto the plaster inside the loop of the handle, and can crack if it waits.' : 'Wait until it has shrunk away from the plaster.'}${onePiece ? ' Turn the mould over and let the pot slide out into your hand.' : twoPart ? ' Take the straps off and lift the top half straight up. Then put a flat bat on the rim, turn it all over, and lift the bottom half off the pot.' : inset ? ' Take the straps off and pull the sides away, then lift the pot off the foot.' : base ? ' Take the straps off, put a flat bat on the rim and turn it all over. Lift the base straight off, then pull the sides apart.' : ' Take the straps off, take the foot away, then pull the sides apart.'}`,
    'Dry the mould again.|Let it dry out before the next pot.',
  ])
  s.pictures([{ image: images.drain, caption: 'Pour out the rest' }, { image: images.trim, caption: 'Trim the spare clay off the rim' }])

  const pages = doc.getPages()
  pages.forEach((page, i) => {
    const count = `${i + 1} / ${pages.length}`
    const y = PAGE.foot - 14
    page.drawText(`Made with Mud Box · ${now.toISOString().slice(0, 10)}`, { x: PAGE.margin, y, size: 8.5, font: fonts.plain, color: MUTED })
    // Under the last page's words, where it can't push anything onto a page of its own.
    if (i === pages.length - 1) page.drawText(`The plaster ratios and times come from ${BOOK.name} by ${BOOK.by}.`, { x: PAGE.margin, y: y + 12, size: 8.5, font: fonts.plain, color: MUTED })
    page.drawText(count, { x: PAGE.width - PAGE.margin - fonts.plain.widthOfTextAtSize(count, 8.5), y, size: 8.5, font: fonts.plain, color: MUTED })
  })
  return doc.save()
}
