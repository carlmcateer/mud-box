# Drawing the profile

The **Profile** view shows the pot from the side, cut down the middle. You draw the line on the right, and the pot is that
line turned round the middle. Everything is at its fired size, in mm.

The dashed grey outline is the pot's size in the mould. If you chose a fixed box size, the dashed red line is its plaster
block. In a one-piece mould, any part of the line that leans in is red: the plaster would hold the pot there. In a two-part mould you can also drag the
[seam](./mould#seam), and whatever would catch above or below it is red. A mould on a [base](./mould#base) has the same line, and only what is below it can catch.

<Clip id="tour.points" caption="Drag a point, add one, and type its exact place." wide />

The keyboard button at the end of the bottom bar lists every shortcut.

## Points {#points}

The line goes **through** its points, from the foot to the rim. Set a point's radius to 35 mm and the pot is 70 mm wide
there. There are three kinds:

- **Sharp**: a hard corner. Two in a row make a straight wall. Hard edges are weak spots in plaster and clay, so round them
  a little if you can.
- **Rounded**: a corner cut across with an arc. Type any radius, or pick a common one from the list beside the box.
- **Smooth**: the line flows through it. Where the points turn back, the line is upright, so your widest point is exactly
  as wide as you set it.

**Select** a point by clicking it. Hold Shift to add more, or drag a box round them. ⌘A or Ctrl+A selects them all.

What you can do with your selection appears beside it: change its kind, type its exact radius (R) and height (Z), line
several points up, space them evenly, or delete them. The Form tab has the same number fields. **Right-click** gives you
the options for whatever is under the pointer.

**Add a point** by double-clicking. On the line, the point lands on the line, at a step of the grid if it is on.

**Click the line** between two points to make that stretch straight or curved, or drag it to move both ends.

### Moving {#moving}

- **Drag** a point, or drag the red or blue arrow to move it one way only.
- **Click an arrow** to type how far to move.
- **Arrow keys** move by 0.5 mm, or 5 mm with Shift.
- With several points selected, the square moves them freely and the small boxes scale them. Shift scales both ways.

The line has to keep rising. If it folds back down on itself it turns red, and no mould is made until you move the points.

## Corners and curves {#curvature}

**Hold Alt** (Option on a Mac) to change the shape of the line where it is:

- **Alt-click a point** to go through sharp, rounded and smooth.
- **Alt-drag a corner** to pull out its radius. The size shows as you drag.
- **Alt-drag a smooth point** right or up for a fuller curve, left or down for a tighter one.
- **Alt-drag the line** to bend it.

<Clip id="tour.corners" caption="Round a corner, type its radius, then pull it out by hand." wide />

Without a keyboard, select a corner and drag the round handle inside it. If there isn't room for the radius you typed, the
biggest that fits is used, and the bar says so. With several corners selected, the radius you type goes to all of them.

A selected smooth point shows two **handles**, which set the direction of the line and how far it holds it. Hollow handles
are automatic and change with the points round them. Drag one to set it by hand. **Auto** puts them back.

## Snapping {#snapping}

- **Grid**: points land on whole steps of the grid. Type any step from 0.1 to 50 mm, or pick a common one from the list.
- **Align**: points catch when they are level with another point, or straight above or below one. A dashed line shows which.
- **Shift** while dragging keeps the point level with where it was, or straight above or below.
- **⌘ or Ctrl** while dragging turns snapping off for that drag.

## Rulers and guides {#guides}

A guide is a line to measure and draw by. Points and handles snap to guides, and to where two cross. Guides are saved with
your design and never change the mould.

<Clip id="tour.guides" caption="Pull a guide out of the ruler, type its distance, and snap a point to it." wide />

- **Drag from the top ruler** for a level guide, or **from the left ruler** for an upright one.
- **Click its label** to type an exact distance.
- Choose what it is measured **from**: the table or the rim for a height, the middle, the foot or the rim for a radius, or
  another guide. A guide 15 mm below the rim stays 15 mm below when the pot gets taller.
- **Ø** shows a radius from the middle as a diameter.
- **Double-click** where a guide crosses the line to add a point exactly there.
- **Delete** a guide by dragging it back onto its ruler.

**Guides** in the bottom bar can add an **angled guide**. It leans by the angle you set, from the edge of the foot or rim.
At 3° it shows the least slope for a [one-piece mould](./pot#draft).

A point that snapped to a guide isn't fixed to it: move the guide and the point stays.

## Zoom {#view}

**Scroll** or **pinch** to zoom in where the pointer is. Hold **Space** and drag to move the view. **Fit** shows the whole
pot again, and **Foot** zooms in on the [foot ring](./pot#foot-ring).
