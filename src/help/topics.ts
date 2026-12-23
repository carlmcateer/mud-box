/**
 * Help for the controls: the hover cards read it, and each topic links to a heading in the docs site (docs/*.md). A
 * topic with `clip` has a short looping clip in public/help/clips/<id>.mp4 (and a .jpg poster), made by the dev-only
 * clip page (clips.html). help.test.ts checks that every link and clip exists.
 */
export interface HelpTopic {
  title: string
  /** One to three plain sentences. */
  body: string
  clip?: boolean
  /** Docs page and heading anchor, e.g. 'mould#box-size'. */
  docs: string
}

export const HELP = {
  // Top bar
  'view.plaster': { title: 'Plaster view', body: 'The finished plaster mould, opened up so you can see inside. This is what you will cast your pots in.', clip: true, docs: 'review-and-export#views' },
  'view.pieces': { title: 'Pieces view', body: 'One of each plastic piece, the way up it prints. A piece turns red if it is too big for your printer.', clip: true, docs: 'review-and-export#views' },
  'view.assembled': { title: 'Assembled view', body: 'The plastic pieces clipped together with the plaster poured in. Use it to see how the parts go together.', clip: true, docs: 'review-and-export#views' },
  'export.download': { title: 'Download', body: 'One zip with an STL for every piece, a list of how many of each to print, and your saved design.', docs: 'review-and-export#download' },
  'ui.mode': { title: 'Simple and Advanced', body: 'Simple shows what a first mould needs. Advanced shows every setting. Switching never changes your design, and a setting you have changed stays in view.', docs: 'advanced#modes' },

  // Start
  'start.design': { title: 'Your design', body: 'Mud Box remembers your design in this browser. Save it as a file to keep a copy, or to open it on another computer.', docs: 'getting-started#save' },
  'start.mouldType': { title: 'Kind of mould', body: 'One-piece is a single block of plaster, for a cup with straight, tapered sides that pulls straight out. Three-part splits into two sides and a foot, so the cup can have a belly.', clip: true, docs: 'getting-started#choose' },
  'start.printer': { title: 'Printer size', body: 'How big a piece your printer can make. It never changes the mould: it only warns you about pieces that will not fit.', docs: 'getting-started#printer' },

  // Pot
  'pot.height': { title: 'Height', body: 'How tall the cup is in the mould. Clay shrinks as it dries and fires, so the finished cup is smaller: Mud Box does not allow for that yet.', clip: true, docs: 'pot#size' },
  'pot.diameters': { title: 'Diameters', body: 'How wide the cup is at each point, measured on the outside. The wall thickness comes from how long you leave the slip in the mould.', docs: 'pot#size' },
  'pot.belly': { title: 'Belly', body: 'The widest point of the cup and how high up it sits. The curve runs smoothly from the foot, through the belly, to the rim.', clip: true, docs: 'pot#belly' },
  'pot.draft': { title: 'Taper', body: 'The cup has to be widest at the rim to pull out of one block of plaster. The foot is kept narrow enough for at least 3° of slope.', docs: 'pot#draft' },
  'pot.footEdge': { title: 'Foot edge radius', body: 'Rounds the edge between the wall and the foot. A rounder edge fills better with slip and chips less.', docs: 'pot#draft' },
  'pot.footStyle': { title: 'Foot part', body: 'Outside is a slab under the two sides. Inset is a round plug that the sides close around, so it cannot drop out.', clip: true, docs: 'pot#foot-part' },
  'pot.footRing': { title: 'Foot ring', body: 'The ring the cup stands on. Depth is how far the underside is hollowed out inside it; 0 leaves it flat.', clip: true, docs: 'pot#foot-ring' },
  'pot.slipWell': { title: 'Slip well', body: 'Space above the rim for spare slip. The level drops as the plaster drinks water, and the well stops it falling below the rim.', clip: true, docs: 'pot#slip-well' },
  'pot.ledge': { title: 'Trimming ledge', body: 'A flat step out from the rim. Run a knife along it to trim off the clay left in the slip well.', docs: 'pot#slip-well' },

  // Mould
  'mould.blockShape': { title: 'Block shape', body: 'The outside shape of the plaster. A box is easy to strap and stack; an octagon or round block uses less plaster and dries more evenly.', clip: true, docs: 'mould#block-shape' },
  'mould.boxSize': { title: 'Box size', body: 'Fit makes the smallest box for this design. S, M and L are fixed sizes, so the walls and clips you print can be used again for other designs.', clip: true, docs: 'mould#box-size' },
  'mould.plasterThickness': { title: 'Plaster thickness', body: 'Plaster beside the cup and under its foot. Thicker plaster takes in more water before it needs drying, but is heavier.', clip: true, docs: 'mould#thickness' },
  'mould.chamfer': { title: 'Edge chamfer', body: 'A 45° bevel on the outside edges of the plaster. Sharp plaster edges chip, and the chips can end up in your slip.', docs: 'mould#chamfer' },
  'mould.sanding': { title: 'Sanding allowance', body: 'Extra plaster above the chamfer. Sand it back until you reach the edge of the chamfer, and the back of the mould is flat.', docs: 'mould#sanding' },
  'mould.keys': { title: 'Keys', body: 'Shallow bumps on one side that sit in hollows on the other, so the two sides always line up.', docs: 'mould#keys' },
  'mould.keyClearance': { title: 'Key clearance', body: 'The gap between a key and its hollow. More makes the sides easier to close; less lines them up more exactly.', docs: 'mould#keys' },
  'mould.keyInset': { title: 'Key inset', body: 'How far each key sits in from the outer edge of the plaster.', docs: 'mould#keys' },

  // Parts
  'parts.walls': { title: 'Wall thickness', body: 'Thickness of the plastic walls that hold the plaster. Thicker walls bow less; thinner ones print faster and flex off more easily.', docs: 'parts#board-and-walls' },
  'parts.board': { title: 'Board thickness', body: 'Thickness of the plastic board that carries the shape of the cup. Some boards come out thicker, to hold the foot or the keys.', docs: 'parts#board-and-walls' },
  'parts.relief': { title: 'Relief cuts', body: 'Slots in the back of the board, so you can flex it off the set plaster. The skin is the plastic left over each cut: thinner bends more easily, but may leak.', docs: 'parts#relief-cuts' },
  'parts.clips': { title: 'Clips', body: 'Each clip slides down a rail to hold the walls together. Once the plaster has set, pull them up by their handles.', clip: true, docs: 'parts#clips' },
  'parts.clipClearance': { title: 'Clip clearance', body: 'The gap between a clip and its rail. Printers differ: raise it if the clips are hard to slide on, lower it if they are loose.', docs: 'parts#clips' },
  'parts.brimEars': { title: 'Brim ears', body: 'Thin discs that hold the tall clip jaws to the print bed, so you need no brim in your slicer. Cut them off flush after printing.', docs: 'parts#brim-ears' },
  'parts.airRelease': { title: 'Air release', body: 'A loose plug in the foot of the cup. Blow air in from under the board and it lifts the set plaster off.', clip: true, docs: 'parts#air-release' },
  'parts.airSocket': { title: 'Socket width', body: 'How wide the hole under the board is. Make it a little wider than the middle of your blow gun’s rubber tip.', docs: 'parts#air-release' },

  // Review
  'review.checks': { title: 'Checks', body: 'Problems Mud Box has found with this design. Each one links to what it means and what to do.', docs: 'troubleshooting#warnings' },
  'review.printList': { title: 'What to print', body: 'Every piece, how many to print, and its size. Print each one the way up it comes: the layers are lined up with the load.', docs: 'review-and-export#printing' },
  'review.plaster': { title: 'Plaster to pour', body: 'The space to fill for each part, including the extra that gets sanded off. Mix a little more than this.', docs: 'pouring-and-casting#mixing' },
  'review.steps': { title: 'From print to pot', body: 'The steps after printing: put the box together, pour the plaster, take it apart, then cast.', docs: 'pouring-and-casting' },
  'welcome.overview': { title: 'From shape to mould', body: 'Choose a cup, print the pieces, clip them together, pour the plaster, and take the box apart.', clip: true, docs: 'getting-started' },
} as const satisfies Record<string, HelpTopic>

export type HelpId = keyof typeof HELP

/** The published docs. The dev server doesn't serve them, so links go there while developing. */
const DOCS_LIVE = 'https://carlmcateer.github.io/mud-box/docs/'

/** A page of the docs site, e.g. 'changelog#v0-2-0'. */
export function docsPageUrl(page = ''): string {
  return `${import.meta.env.DEV ? DOCS_LIVE : `${import.meta.env.BASE_URL}docs/`}${page}`
}
export const docsUrl = (id: HelpId) => docsPageUrl(HELP[id].docs)

/** Where a topic's clip and poster are served. */
export const clipUrl = (id: HelpId, ext: 'mp4' | 'jpg') => `${import.meta.env.BASE_URL}help/clips/${id}.${ext}`
