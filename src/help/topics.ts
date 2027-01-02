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
  'view.profile': { title: 'Profile view', body: 'The pot from the side, at its fired size. Drag its points, corners and curves to shape it. The dashed outline is the bigger size it has in the mould.', docs: 'drawing' },
  'view.preview': { title: 'Preview', body: 'The finished pot, the plaster mould on its own, or the mould coming off the pot, step by step.', clip: true, docs: 'review-and-export#preview' },
  'view.cube': { title: 'View cube', body: 'Click a side to look straight at it, flat, with no perspective. Click an edge or a corner for an angled view, or drag the cube to turn the model. Perspective comes back as soon as you turn a flat view.', docs: 'getting-started#turning-the-view' },
  'view.home': { title: 'Home', body: 'Back to the view it opened with, with everything in it.', docs: 'getting-started#turning-the-view' },
  'preview.piece': { title: 'Finished piece', body: 'The pot at its fired size, hollow, with the wall thickness you set.', docs: 'review-and-export#finished-piece' },
  'preview.wall': { title: 'Wall thickness', body: 'How thick the pot is in the preview, after firing. Slip builds up evenly on the plaster, so the inside follows the outside. It never changes the mould. In real life it depends on how long you leave the slip in.', docs: 'review-and-export#finished-piece' },
  'preview.rim': { title: 'Rim radius', body: 'Rounds the edges of the rim in the preview, as you would with a sponge. It never changes the mould, which leaves the rim square.', docs: 'review-and-export#finished-piece' },
  'preview.plaster': { title: 'Plaster only', body: 'The plaster parts without the pot, opened up so you can see inside.', docs: 'review-and-export#preview' },
  'preview.release': { title: 'Release', body: 'Plays the mould coming off the pot, in the order it comes apart. Drag the slider to look at any moment. A part that would catch turns red.', docs: 'review-and-export#release' },
  'pieces.layout': { title: 'One of each or print beds', body: 'Print beds shows every copy you need to print, laid out on beds of the printer size you chose. Red means too big for the bed.', docs: 'review-and-export#beds' },
  'export.threemf': { title: 'Bambu Studio project', body: 'One 3MF file with every piece already laid out on build plates, set up for the printer you pick here.', docs: 'review-and-export#threemf' },
  'view.closeUp': { title: 'Foot close-up', body: 'Zooms in on the foot, where the points of the foot ring are close together.', docs: 'pot#foot-ring' },
  'view.pieces': { title: 'Pieces view', body: 'One of each plastic piece, the way up it prints, with its name in front of it. A piece turns red if it is too big for your printer.', clip: true, docs: 'review-and-export#views' },
  'assembled.boxes': { title: 'Boxes', body: 'Every box clipped together with its plaster in, pulled apart so you can see each one.', docs: 'review-and-export#views' },
  'assembled.process': { title: 'Step by step', body: 'Plays the whole job with your own mould: clip the box, pour the plaster, take it out, close the mould, cast the slip, drain it and take out the pot. Drag the slider to look at any moment.', docs: 'review-and-export#step-by-step' },
  'view.assembled': { title: 'Assembled view', body: 'The plastic pieces clipped together with the plaster poured in. Use it to see how the parts go together.', clip: true, docs: 'review-and-export#views' },
  'export.download': { title: 'Download', body: 'One zip with an STL for every piece, a list of how many of each to print, the guide as a PDF, and your saved design.', docs: 'review-and-export#download' },
  'ui.mode': { title: 'Simple and Advanced', body: 'Simple shows what a first mould needs. Advanced shows every setting. Switching never changes your design, and a setting you have changed stays in view.', docs: 'advanced#modes' },

  // Start
  'start.design': { title: 'Your design', body: 'Mud Box remembers your design in this browser. Save it as a file to keep a copy, or to open it on another computer.', docs: 'getting-started#save' },
  'start.mouldType': { title: 'Kind of mould', body: 'One-piece is a single block of plaster, for a shape that widens all the way up and pulls straight out. Two-part is a top and a bottom, for a shape that gets wider and then narrower. The others split into two, three or four sides and a foot, so the pot can have a belly. More sides let bolder textures go.', clip: true, docs: 'getting-started#choose' },
  'start.suggest': { title: 'Suggested mould', body: 'The simplest kind of mould that lets your pot go, judged from its shape. For an imported pot it also turns the pot so that the seams run where they catch least.', docs: 'import#suggest' },
  'import.file': { title: 'Import a shape', body: 'Makes a mould of a pot from another program, saved as an STL or STEP file. It needs a level opening at the top and a flat foot. Handles, square pots and carved ones all work.', docs: 'import#file' },
  'import.up': { title: 'Which way is up', body: 'The axis that points up in the file. The button beside it turns the pot upside down. The opening goes at the top.', docs: 'import#up' },
  'import.units': { title: 'Units in the file', body: 'An STL file doesn’t say what its units are. Choose the one that makes the size below right.', docs: 'import#units' },
  'import.size': { title: 'Size', body: 'The size after firing. Height and width scale together, so the shape stays as it is in the file.', docs: 'import#size' },
  'import.turn': { title: 'Turn the pot', body: 'Moves where the upright seams of the mould fall on the pot. A handle must lie along a seam, and a square pot is best split at its corners.', docs: 'import#turn' },
  'start.printer': { title: 'Printer size', body: 'How big a piece your printer can make. It never changes the mould: it only warns you about pieces that will not fit.', docs: 'getting-started#printer' },

  // Form
  'form.diameter': { title: 'Max diameter', body: 'How wide the finished pot is at its widest, after firing. Changing it scales the whole shape sideways.', docs: 'pot#size' },
  'form.lock': { title: 'Lock proportions', body: 'With this on, changing the height or the diameter scales both together, so the shape stays the same.', docs: 'pot#size' },
  'form.presets': { title: 'What are you making?', body: 'The usual things to slip cast, ready to make or to change. Each replaces the shape you have now, and a mug brings a handle with it. Your texture, twist, foot ring and mould settings stay.', clip: true, docs: 'pot#presets' },
  'form.startSize': { title: 'Size', body: 'Usual sizes after firing, in each variation. Cups go by what they hold with room left at the top. Plates go by their width, and vases by their height.', docs: 'pot#presets' },
  'form.capacity': { title: 'Holds', body: 'What the finished pot holds with a tenth of its height left empty, which is how shop mugs are named. Type another amount, and the whole shape scales to hold it. It depends on how thick the clay is: set that with Wall thickness in the Preview.', docs: 'pot#capacity' },
  'form.points': { title: 'Points', body: 'The curve goes through every point, from the foot to the rim. Pick one to set its exact height and radius, or whether it is a corner or part of a smooth curve.', docs: 'drawing#points' },
  'draw.kind': { title: 'Sharp, rounded or smooth', body: 'Sharp is a hard corner, and two in a row make a straight wall. Rounded cuts the corner with a radius you set. Smooth flows through the point. Alt-click a point to go through all three.', docs: 'drawing#points' },
  'draw.corner': { title: 'Corner radius', body: 'The radius of the arc across a rounded corner. If there is no room for it, the biggest that fits is used. You can also drag the round handle inside the corner.', docs: 'drawing#curvature' },
  'draw.grid': { title: 'Grid', body: 'Points you drag land on whole steps of this size. Hold ⌘ or Ctrl while dragging to place one freely.', docs: 'drawing#snapping' },
  'draw.align': { title: 'Align', body: 'Points you drag catch when they are level with another point, or straight above or below one. A dashed line shows which. Shift keeps a drag level or upright.', docs: 'drawing#snapping' },
  'draw.guides': { title: 'Rulers and guides', body: 'Drag a guide out of a ruler: from the top for a height, from the left for a radius. Click its label to type an exact distance, and choose what it is measured from. Points snap to guides. Drag one back onto the ruler to delete it.', docs: 'drawing#guides' },
  'draw.zoom': { title: 'Zoom', body: 'Scroll or pinch to zoom in where the pointer is, and hold Space and drag to move about. Fit shows the whole pot again.', docs: 'drawing#view' },
  'form.footRingCurve': { title: 'Foot ring curve', body: 'The points shape the hollow under the foot, from the inner edge of the ring up to a flat middle. They move with the edge of the foot, so the ring keeps its width.', docs: 'pot#foot-ring' },
  'form.handle': { title: 'Handle', body: 'A handle cast in one with the cup. It lies on the seam between the two sides, so it needs a three-part mould. You draw its centre line in the Profile view, then choose its section and size.', clip: true, docs: 'handles#on' },
  'form.handleLine': { title: 'Centre line', body: 'The line down the middle of the handle. Its two ends slide up and down the wall, and the points between them shape the loop. Let it fall all the way from the upper join, so that no air is trapped.', docs: 'handles#centre-line' },
  'form.handleSection': { title: 'Section', body: 'What you would see if you cut the handle across. Start from one of these, or draw your own in Advanced. You draw one half and the other mirrors it. It is widest at the seam, so the mould always lets go.', docs: 'handles#section' },
  'form.handleSize': { title: 'Handle size', body: 'Width is from side to side, and thickness is from the outside to your fingers. Both are after firing. In Advanced, the two ends can have sizes of their own, and the handle blends between them.', docs: 'handles#size' },
  'form.handleFlare': { title: 'Flare', body: 'How much bigger the handle gets where it meets the pot. A flare makes a stronger, softer join. 0 leaves a sharp corner, which can crack as the clay dries.', docs: 'handles#joins' },
  'form.twist': { title: 'Twist', body: 'Turns the texture round the pot as it rises. A minus number turns it the other way. The fades at the seams stay where they are.', docs: 'pot#twist' },
  'form.twistBuildUp': { title: 'Build-up', body: 'Even turns at the same rate all the way up. In starts slowly, Out ends slowly, and In-out does both.', docs: 'pot#twist' },
  'form.edit': { title: 'Edit as a profile', body: 'Turns this built-in cup into a curve with points you can drag. The curve follows the cup closely, but the shape may change slightly.', docs: 'pot#edit' },
  'pot.height': { title: 'Height', body: 'How tall the finished cup is, after firing. The mould is made bigger to allow for the clay shrinking.', clip: true, docs: 'pot#size' },
  'pot.shrinkage': { title: 'Shrinkage', body: 'How much your clay shrinks from the mould to the fired pot. To find it, draw a 100 mm line on a cast tile straight out of the mould, fire it and measure again: 88 mm means 12%.', docs: 'pot#shrinkage' },
  'pot.diameters': { title: 'Diameters', body: 'How wide the finished cup is at each point, measured on the outside. The wall thickness comes from how long you leave the slip in the mould.', docs: 'pot#size' },
  'pot.belly': { title: 'Belly', body: 'The widest point of the cup and how high up it sits. The curve runs smoothly from the foot, through the belly, to the rim.', clip: true, docs: 'pot#belly' },
  'pot.draft': { title: 'Taper', body: 'The cup has to be widest at the rim to pull out of one block of plaster. The foot of this built-in cup is kept narrow enough for at least 3° of slope.', docs: 'pot#draft' },
  'pot.footEdge': { title: 'Foot edge radius', body: 'Rounds the edge between the wall and the foot. A rounder edge fills better with slip and chips less.', docs: 'pot#draft' },
  'pot.footRing': { title: 'Foot ring', body: 'The ring the cup stands on. Depth is how far the underside is hollowed out inside it, and width is how thick the ring is.', clip: true, docs: 'pot#foot-ring' },

  // Texture
  'texture.type': { title: 'Surface texture', body: 'A pattern on the outside of the pot. It is part of the mould, so every pot you cast has it.', clip: true, docs: 'texture' },
  'texture.amplitude': { title: 'Amplitude', body: 'How far the pattern stands out from the plain wall. Waves also go in by the same amount. For flutes and facets it is how deep they are cut. More is bolder, but locks into the plaster sooner.', docs: 'texture#patterns' },
  'texture.count': { title: 'How many round', body: 'Waves round the whole pot. It goes up in steps of the number of sides your mould has, so all the sides are the same and one board makes them all.', docs: 'texture#patterns' },
  'texture.flutes': { title: 'Flutes', body: 'Scooped cuts are hollow, as from a loop tool. Flat cuts are straight faces, and are as deep as their number makes them. A ridge lies on every seam, so the mould parts along it.', docs: 'texture#patterns' },
  'texture.facets': { title: 'Randomness', body: 'Moves each facet a little out of its row, so the edges between them are uneven. Every side of the mould gets the same ones, so one board still makes them all.', docs: 'texture#patterns' },
  'texture.band': { title: 'Smooth bands', body: 'Leaves the pot plain below the rim or above the foot. Flutes end in a round tip there and facets in whole scoops, with a clear edge instead of a fade.', docs: 'texture#bands' },
  'texture.bubbles': { title: 'Bubble or facet size', body: 'The space each bubble or facet takes up. The width is rounded so that whole bubbles fit round the widest part of the pot, with the same number on every side of the mould.', docs: 'texture#patterns' },
  'texture.image': { title: 'Picture', body: 'Black stands out by the full amplitude and white stays smooth. It is kept as a small grey copy inside your design. Soft edges release better than hard ones.', docs: 'texture#image' },
  'texture.imageFit': { title: 'Fit', body: 'Wrap stretches the picture round the pot and over its height. Tile repeats it at a set width, and keeps its proportions.', docs: 'texture#image' },
  'texture.imagePosition': { title: 'Position and repeats', body: 'Moves the picture round or up the pot. With a repeat off, the space beside or above the picture stays smooth.', docs: 'texture#image' },
  'texture.release': { title: 'Letting go of the mould', body: 'A texture can lock the pot into the plaster. Mud Box checks every part of it, and shows the parts that lock in red in the 3D views.', clip: true, docs: 'texture#release' },
  'texture.seamFade': { title: 'Seam fade', body: 'Smooths the texture away towards the seams between the sides. With two sides, the wall there runs almost along the pull, so even a small wave would lock.', docs: 'texture#release' },
  'texture.edgeFade': { title: 'Rim and foot fades', body: 'How gradually the texture smooths away at the top and the bottom. At 0 it runs right to the end and is cut off flat, which upright waves need to slide out of a one-piece mould.', docs: 'texture#release' },
  'texture.gradient': { title: 'Z gradient', body: 'Makes the texture strongest at one height and weaker away from it. Peak is that height, and strength is how much it weakens.', docs: 'texture#gradient' },
  'attractor.about': { title: 'Attractors', body: 'Points and planes that change the texture near them. Use them to keep a pattern to one part of the pot, or to clear a space in it.', docs: 'texture#attractors' },
  'attractor.effect': { title: 'Grow or fade', body: 'Grow brings the texture out near the attractor and leaves the rest smooth. Fade smooths it away near the attractor.', docs: 'texture#attractors' },
  'attractor.reach': { title: 'Reach and strength', body: 'Reach is how far away the attractor still has an effect; it eases off to nothing there. Strength is how much effect it has close up.', docs: 'texture#attractors' },
  'attractor.position': { title: 'Position', body: 'Drag it in the Profile view, or type exact values here. Around the pot turns it about the axis, from the middle of side A. A handle is a quarter turn from there, on the seam.', docs: 'texture#attractors' },
  'attractor.outside': { title: 'Away from grow attractors', body: 'How much texture is left where no grow attractor reaches. 0 is smooth, 100 is full strength everywhere.', docs: 'texture#attractors' },

  // Mould
  'mould.seam': { title: 'Seam', body: 'Where the upper and lower plaster meet. Two halves let go where the pot is widest. A base lets go anywhere below that. It follows the shape until you drag its line in the Profile view, or type its height.', clip: true, docs: 'mould#seam' },
  'mould.blockShape': { title: 'Block shape', body: 'The outside shape of the plaster. A box is easy to strap and stack; an octagon or round block uses less plaster and dries more evenly.', clip: true, docs: 'mould#block-shape' },
  'mould.boxSize': { title: 'Box size', body: 'Fit makes the smallest box for this design. S, M and L are fixed sizes, so the walls and clips you print can be used again for other designs.', clip: true, docs: 'mould#box-size' },
  'mould.plasterThickness': { title: 'Plaster thickness', body: 'Plaster beside the cup and under its foot. Thicker plaster takes in more water before it needs drying, but is heavier.', clip: true, docs: 'mould#thickness' },
  'mould.chamfer': { title: 'Edge chamfer', body: 'A 45° bevel on the outside edges of the plaster. Sharp plaster edges chip, and the chips can end up in your slip. Thicker plaster allows a bigger one.', clip: true, docs: 'mould#chamfer' },
  'mould.sanding': { title: 'Sanding allowance', body: 'Extra plaster above the chamfer. Sand it back until you reach the edge of the chamfer, and the back of the mould is flat.', docs: 'mould#sanding' },
  'mould.footStyle': { title: 'Foot part', body: 'Inset is a round plug that the sides close around. Outside is a slab under them. A base takes the whole lower part of the pot, up to a line you can drag.', clip: true, docs: 'mould#foot-part' },
  'mould.slipWell': { title: 'Slip well', body: 'Space above the rim for spare slip. The level drops as the plaster drinks water, and the well stops it falling below the rim.', clip: true, docs: 'mould#slip-well' },
  'mould.ledge': { title: 'Trimming ledge', body: 'A flat step out from the rim. Run a knife along it to trim off the clay left in the slip well.', docs: 'mould#slip-well' },
  'mould.keys': { title: 'Keys', body: 'Shallow bumps that sit in hollows, so the sides always line up. Each side has its bumps on the right and its hollows on the left, so they are all the same piece.', clip: true, docs: 'mould#keys' },
  'mould.keyLength': { title: 'Key length', body: 'How long each key is, along the height of the pot. A longer key has a bigger base, so it is much harder to snap off the plaster. Twice the radius makes a round one.', docs: 'mould#keys' },
  'mould.keyClearance': { title: 'Key clearance', body: 'The gap between a key and its hollow. More makes the sides easier to close; less lines them up more exactly.', docs: 'mould#keys' },
  'mould.keyInset': { title: 'Key inset', body: 'How far each key sits in from the outer edge of the plaster.', docs: 'mould#keys' },

  // Parts
  'parts.walls': { title: 'Wall thickness', body: 'Thickness of the plastic walls that hold the plaster. Thicker walls bow less; thinner ones print faster and flex off more easily.', clip: true, docs: 'parts#board-and-walls' },
  'parts.board': { title: 'Board thickness', body: 'Thickness of the plastic board that carries the shape of the cup. Some boards come out thicker, to hold the foot or the keys.', docs: 'parts#board-and-walls' },
  'parts.snaps': { title: 'Snap size', body: 'How far the ribs that click each wall onto the board stand out. Bigger ones hold harder, but the wall has to spring further to go on and come off.', docs: 'parts#snaps' },
  'parts.hollow': { title: 'Hollow boards', body: 'The pot on each side board is a hollow shell, with two bars and finger holes on its back, or slots for the clips. Squeeze them together and the shell pulls in from the plaster. Plaster can’t clog it, as it can a relief cut. Off gives a solid board with relief cuts.', clip: true, docs: 'parts#hollow-boards' },
  'parts.endPlugs': { title: 'End plugs', body: 'Two loose plugs that fill the ends of a hollow side board while you pour. They keep plaster out and stop the shell squeezing in. The walls hold them in place. Pull them out before you flex the board.', clip: true, docs: 'parts#end-plugs' },
  'parts.shell': { title: 'Shell thickness', body: 'How thick the hollow pot is. Thinner bends more easily, but gives a little under wet plaster.', docs: 'parts#shell-thickness' },
  'parts.trim': { title: 'Trim the boards', body: 'With three or four sides, the plaster never touches the lowest part of a side board. This leaves that part out, so the boards, walls and clips are less tall and use less plastic. The plaster is the same. Print them all together: trimmed and untrimmed pieces don’t fit each other.', docs: 'parts#trimmed-boards' },
  'parts.clipSlots': { title: 'Slots for the clips', body: 'In place of finger grips, a slot in each half of a side board’s back. Push the plain end of a clip’s grip into each one and squeeze the two clips together: they are levers, so it takes less force. The rest of the back is open, which saves more plastic.', docs: 'parts#clip-slots' },
  'parts.pryBars': { title: 'Pry bars', body: 'Two bars with long, rounded handles, one for each hand. They go into the slots in place of the clips, and take less force. The key on the other end spreads the walls. The same pair fits every mould with slots, so you only print them once.', docs: 'parts#pry-bars' },
  'parts.reliefCount': { title: 'Number of relief cuts', body: 'Slots in the back of each board, evenly spaced: one is in the middle, two are a third of the way in from each side, and so on. More of them make the board easier to flex, but less stiff under wet plaster. 0 leaves them out.', clip: true, docs: 'parts#relief-cuts' },
  'parts.relief': { title: 'Relief cuts', body: 'Slots in the back of the board, so you can flex it off the set plaster. The skin is the plastic left over each cut: thinner bends more easily, but may leak.', docs: 'parts#relief-cuts' },
  'parts.clips': { title: 'Clips', body: 'Each clip slides down a rail to hold the walls together. Once the plaster has set, pull them up by their handles.', clip: true, docs: 'parts#clips' },
  'parts.clipClearance': { title: 'Clip clearance', body: 'The gap between a clip and its rail. Printers differ: raise it if the clips are hard to slide on, lower it if they are loose.', docs: 'parts#clips' },
  'parts.boardClearance': { title: 'Board clearance', body: 'The gap between each board and the walls round it. Lower it if a board rattles in its walls, raise it if the walls will not close round it. Only the boards change, so you can keep the walls you have printed.', docs: 'parts#board-clearance' },
  'parts.brimEars': { title: 'Brim ears', body: 'Thin strips that hold tall, thin pieces to the print bed, so you need no brim in your slicer. Any piece that stands on little plastic gets them. Small tabs join them to it: snip each one flush after printing, and twist off any stubs inside a wall.', clip: true, docs: 'parts#brim-ears' },
  'parts.amounts': { title: 'Words on the box', body: 'Writes the design’s name and the weight of plaster and water on the outside of each box, so you have them when you pour. A fixed box has them on a label instead, so that its walls can be used for other designs.', clip: true, docs: 'parts#amounts' },
  'parts.airRelease': { title: 'Air release', body: 'A loose plug in the foot of the cup. Blow air in from under the board and it lifts the set plaster off.', clip: true, docs: 'parts#air-release' },
  'parts.airSocket': { title: 'Socket width', body: 'How wide the hole under the board is. Make it a little wider than the middle of your blow gun’s rubber tip.', docs: 'parts#air-release' },

  // Review
  'review.checks': { title: 'Checks', body: 'Problems Mud Box has found with this design. Each one links to what it means and what to do.', docs: 'troubleshooting#warnings' },
  'review.printList': { title: 'What to print', body: 'Every piece, how many to print, and its size. Print each one the way up it comes: the layers are lined up with the load.', docs: 'review-and-export#printing' },
  'review.prototype': { title: 'Plastic prototype', body: 'The finished pot as an STL, hollow and at its fired size, to print and hold before you make the mould. It uses the same wall and rim as the Preview.', docs: 'review-and-export#prototype' },
  'review.plaster': { title: 'Plaster and water', body: 'What to weigh out for each part of the mould, and in total. It fills the box to the top of its walls, including the part that gets sanded off.', docs: 'pouring-and-casting#amounts' },
  'review.waterRatio': { title: 'Water to plaster', body: 'Parts of water to 100 parts of plaster, by weight. 70 suits most pottery plaster, but go by the bag. More water makes a mould that soaks up more, but is weaker.', docs: 'pouring-and-casting#ratio' },
  'review.extraPlaster': { title: 'Extra to mix', body: 'Mixed on top of what fills the box, for what sticks to the bucket. Running short part way through a pour spoils the part.', docs: 'pouring-and-casting#amounts' },
  'review.units': { title: 'Units', body: 'Used for the weights here, on the box and in the guide. A gram of water is a millilitre, so you can measure water in a jug.', docs: 'pouring-and-casting#amounts' },
  'review.guide': { title: 'Guide (PDF)', body: 'A guide to print and keep by the bench, with pictures of your own mould. Preview it here, or download it: what to print, how much plaster to mix, how to put the box together, pour, take it apart and cast.', docs: 'review-and-export#guide' },
  'review.video': { title: 'Make a video', body: 'Records the step-by-step animation of your own mould as an upright video to post or send, with your design’s name and a small Mud Box credit. It is made in your browser, which can take a minute or two.', docs: 'review-and-export#video' },
  'review.videoSize': { title: 'Video size', body: 'Full is 1080 × 1920, best for social media, and often too big to email. Email stays under 10 MB and Small under 5 MB: the picture is smaller and a little softer.', docs: 'review-and-export#video-size' },
  'review.share': { title: 'Share', body: 'Sends the video through your device’s share sheet. Where a browser can’t share files, there are links for the main social sites instead.', docs: 'review-and-export#video' },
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
