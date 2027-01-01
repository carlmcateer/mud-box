# Troubleshooting

## Warnings in the app {#warnings}

Mud Box checks every design. Warnings are listed under **Review**, and on a computer in the corner of the 3D view.

### The side boards will need supports {#supports}

*"The cup spreads out steeply below its rim, so the side boards will need supports."*

*"The texture has ledges steeper than 45°, so the side boards will need supports."*

*"The cup spreads out steeply below its rim, so its board will need supports."*

The boards print with the pot standing on its rim. Where it spreads out faster than 45°, there is an overhang. Make the belly
narrower, the rim wider, or the belly lower. If it is the texture, lower the amplitude or make its bubbles
taller. Or turn on supports in your slicer, and expect a rougher surface there.

*"The handle overhangs by more than 45° as its side boards print, so they will need supports."*

An [imported](./import#handles) handle is part of the side boards, so they always need supports under it. The same warning names the shape if something else on it overhangs.

### An imported shape locks {#import-locks}

*"This shape locks into the mould where it is shown in red. The Start tab says which kind of mould lets go of it."*

Part of the shape faces back towards the plaster, so that part of the mould can't pull away. Open **Start**: every kind of mould says whether it works, and
**Use the suggestion** sets the best one. If they all lock, change the shape where it is red, or turn it with **Turn the pot** in the **Form** tab.

### The hollow under an imported foot {#import-foot}

*"The hollow under this foot comes too close to its edge for a round foot part, so the outer part of it has been filled in. Choose a base to keep all of it."*

An inset or outside foot part is round, and has to fit inside the foot. On a square pot it can't reach into the corners of the hollow. A [base](./mould#base) takes in the whole foot.

### Won't come out of a one-piece mould {#wont-release}

*"This shape gets narrower on the way up, so it won't lift out of a one-piece mould."*

The plaster above a wide part would trap the pot. Change to a **three-part** mould under **Start**, or make the shape
widen all the way to the rim.

### Not much taper {#little-taper}

*"This shape tapers by only 1.5° in places, so it may stick in a one-piece mould."*

The pot has to slide out of the plaster without rubbing. Make the rim wider or the foot narrower, or change to a
**three-part** mould.

*"This texture leaves a taper of only 1.0° in places, so it may stick in a one-piece mould."*

Here the texture is the cause: lower its amplitude, or use upright waves with the rim and foot fades at 0.

### A half of the mould catches {#seam-catches}

*"The pot gets wider above the seam, so the top half holds on to it. Move the seam to 34.3 mm, where the pot is widest."*

*"The pot gets narrower below the seam, so the bottom half holds on to it. No level seam will let this shape out, so change to a three-part mould."*

In a [two-part mould](./mould#seam), the pot must be widest at the seam. If moving the seam is enough, press **Move the seam**. A pot that gets wide, narrow and wide
again has no such place: use a **three-part** mould. One that widens all the way up needs only a **one-piece** mould.

*"The pot gets narrower below the seam, so the base holds on to it. Move the seam down to 46.5 mm or lower."*

*"The pot gets narrower below the seam, so the base holds on to it. It is narrower right from the foot, so use an inset or outside foot."*

A [base](./mould#base) comes off downwards, so below the seam the pot may only get wider on the way up. **Move the seam** puts it back where it follows the shape.

### Nearly straight walls {#nearly-straight}

*"The pot is nearly straight for 40 mm of the top half, so it may stick there. Give it a taper of at least 3°, or change to a three-part mould."*

Each half of a two-part mould has to slide off along the wall. A short upright stretch, as at the widest place of a ball, is fine. Over a longer one the plaster rubs. The limit is
15 mm in each half, which is a guess until it has been tested.

*"The pot is nearly straight for 40 mm of the base, so it may stick there. Lower the seam, or give it a taper of at least 3°."*

The same goes for a [base](./mould#base), with the same limit.

*"About 60 mm of this shape runs straight along the way the mould comes off, so it may stick there. The Start tab says which kind of mould suits it best."*

This is for an [imported](./import) shape. It also covers flat sides that a side of the mould slides along.

### A texture in a two-part mould {#texture-two-part}

*"The texture holds on to the mould above or below the seam. Change to a three-part mould, or use upright waves or flutes with no fades."*

Each half moves straight up or down, so nothing may stick out past something narrower on its way. Upright **waves** and **flutes** work, with the **rim fade**, the **foot fade** and
both smooth bands at 0.

### A texture on a base {#texture-base}

*"The texture holds on to the base below the seam. Lower the seam, or use upright waves or flutes with no foot fade."*

The [base](./mould#base) slides straight down off the pot, so below the seam nothing may stick out above something narrower. Upright **waves** and **flutes** work there with the
**foot fade** at 0. Above the seam, the sides pull away as in any other mould.

### No room for a base {#no-room-for-base}

*"The handle starts too close to the foot to leave room for a base under it, so the mould has an inset foot. Move its lower join up."*

A handle lies on the upright seams, so a [base](./mould#base) has to end below it. Drag the handle's lower join up in the Profile view, or choose **Inset** or **Outside**.

### The texture locks near the seam {#texture-locks}

*"The texture locks into the mould near the seam. Lower the amplitude, use fewer waves, or widen the seam fade."*

The red parts of the pot in the 3D views would catch on the plaster as the sides pull apart. Any of the three fixes
helps. So does a **four-part** or **five-part** mould under **Start**, whose sides pull away more squarely. See [Letting go of the mould](./texture#release).

<Clip id="texture.release" caption="Red parts lock. A seam fade lets the pot go." />

### A texture in a one-piece mould {#texture-one-piece}

*"The texture stops this pot lifting out of a one-piece mould."*

The pot has to slide straight up, and the red parts would catch. Change to a **three-part** mould under **Start**. Or
use upright **waves**, on a pot that widens all the way up, with the **rim fade** and **foot fade** both at 0.

### Foot ring straightened {#foot-ring-widens}

*"The foot ring's curve widens on the way up, which would lock into the plaster, so it has been straightened there."*

Each point of the [foot ring's curve](./pot#foot-ring) should be further in from the edge than the one before it. Move the
one that sticks out, or leave it: the mould is safe to use as it is.

### Foot ring made smaller {#foot-ring-cut}

*"The foot ring is too big for this foot, so it has been made smaller."*

The hollow under the pot has to leave clay round it and above it. Make the ring shallower or narrower, or the foot wider.

### The outline folds back {#folded}

*"The outline folds back down on itself. Move the points so that it keeps rising."*

Somewhere the line goes down before it goes up again, so no mould can be made from it. In the Profile view, move the
points so that each is higher than the one before, or undo your last change. A handle pulled too far can fold it too: select its
point and press **Auto**.

### The handle is left out {#handle-left-out}

*"A handle can only be cast in one with the cup in a three-part mould, so it has been left out. Change to a three-part mould to include it."*

The [handle](./handles) lies on the seam, and only two sides can pull straight away from it. Choose **Three-part** in **Start**, or turn the handle off in **Form**.

### The handle traps air {#handle-traps-air}

*"The handle rises again before it reaches the pot, so it will trap air as it fills. Make it fall all the way from its upper join, or rise all the way to it."*

Slip pushes the air up ahead of it. In a hump, the air has no way out. Lower the points near the upper join, or raise the join itself.

### Little room in the handle {#handle-room}

*"There is only 15 mm between the handle and the pot, which is tight for a finger."*

*"The handle runs into the pot between its two joins. Move its points further out."*

Drag the points between the two joins further from the wall. A thinner handle leaves more room too. A small espresso cup may be meant to be held with a pinch:
then the first warning doesn't matter.

### The handle is cut off {#handle-cut}

*"The handle runs past the rim of the pot, so part of it has been cut off. Move that join down, or make its flare smaller."* (It says the same of the foot.)

The mould can only make a handle between the foot and the rim. Slide the join along the wall, and look at the violet band in the Profile view.

### The handle has a crease {#handle-crease}

*"The handle bends more tightly than it is thick, which leaves a crease inside the bend where the clay could crack. Make the bend wider."*

Give the point at the bend a bigger corner radius, or make it smooth. A thinner handle can bend more tightly.

### A box-shaped block {#handle-box}

*"A cup with a handle needs a box-shaped plaster block, so that is what has been made."*

An octagon or a round block has no room for the half handles. Set **Block shape** to **Box** in **Mould** and the message goes away.

### No air release {#no-air-release}

*"The flat in the middle of the foot is too small for the air release, so it has been left out."*

The valve needs a flat space in the middle of the foot. Make the foot wider or the foot ring narrower, or carry on
without it: flex the board to free the plaster.

### No end plug {#no-end-plug}

*"The pot is too narrow or too short for an end plug at both ends, so at least one has been left out."*

An [end plug](./parts#end-plugs) needs an opening about 50 mm wide in the end of the side board, for the two bars and the pockets you pull it out
by. The mould works without it. Print any plug that is in the list, or turn **End plugs** off.

### Too big for the box {#too-big-for-box}

*"This design is too big for the small box, so it uses the medium one."*

The cup doesn't fit the fixed box you chose, so Mud Box used the next size that does. Make the cup smaller, or use a
thinner plaster. If it doesn't fit any fixed size, the box is made to fit and its walls and clips can't be shared.

### Too big for your printer {#too-big-for-printer}

*"One piece is too big for your printer (256 mm): Side board."*

The piece is longer than the printer size chosen under **Start**. It is red in the Pieces view. Make the cup smaller,
use a thinner plaster or a smaller fixed box, or pick your real printer size if it is set wrong. Don't lay a board down to
make it fit: its layers would leave steps in your pots.

### No room for the plaster amounts {#no-amounts}

*"Some walls are too small to write the plaster amounts on, so they have been left off."*

The box works as normal. Find the amounts in the **Review** tab or the [guide](./review-and-export#guide). Grams take up less room than pounds
and ounces.

### Not a valid solid {#bad-solid}

*"The side board is not a valid solid (…)."*

Something went wrong making that piece, so don't print it. Change a size slightly to get round it, and please
[report it](https://github.com/carlmcateer/mud-box/issues) with your `.mudbox` file.

### In more than one piece {#loose-bits}

*"The side board came out in more than one piece."*

Part of that piece isn't joined to the rest. Usually two settings are fighting each other. Undo your last change, or use
**Reset mould and parts**.

## Printing {#printing}

**A wall won't click onto the board.** Clean any strings or blobs out of the notches in the board's edge and the groove in the wall.
A light rub with sandpaper on the wall's small ribs makes it easier.

**A board won't sit down in its walls.** Look along the inside of the walls, at the bottom, for bits of [brim ear](./parts#brim-ears) tab
still standing out, and twist them off.

**A board rattles in its walls, or they won't close round it.** Change the [board clearance](./parts#board-clearance) by 0.05 mm and print
the foot board to test it. If it is only tight along the bottom edge, the first layer has spread: scrape that edge, or turn up elephant foot
compensation in your slicer.

**The clips won't slide on, or are loose.** Change the [clip clearance](./parts#clips) by 0.05 mm and print one jaw to
test it.

**A piece came off the bed.** Turn on [brim ears](./parts#brim-ears). Wash the plate with washing-up liquid and hot water, dry it, and keep your
fingers off it. Then try a slower first layer. If it still comes loose, add a brim in your slicer as well.

## Plaster {#plaster}

<Clip id="make.release" caption="How the box comes apart: clips up, a key turned in each seam, walls sideways, then flex the boards to free the plaster." />

**Plaster leaks at the seams.** Check that the clips are pushed right down and the V round the board is seated in the walls on every side. Seal
small gaps with a little petroleum jelly or soft clay.

**The plaster won't come off.** Pull the walls sideways, not up. Squeeze the [grips](./parts#hollow-boards) on the back of a side board, or the clips in its [slots](./parts#clip-slots), a little at a time. [Pry bars](./parts#pry-bars) take less force. Use the
[air release](./parts#air-release) on the others. A one-piece mould has no [relief cuts](./parts#relief-cuts) unless you add them. Next time, use more
mould release.

**A key snapped off the plaster.** Make the keys longer: see [Keys](./mould#keys). Round ones 12 mm across, which Mud Box made before
0.5.7, were too small. All the sides must be cast with the same keys.

**The halves of a two-part mould won't close.** Turn the top half round: it only fits one way, because one of its four keys is the other way up from the rest.

**The reservoir plug won't come out.** Pull straight up on the web between its two pockets, with pliers if you need to. Don't twist it. Do it before you
take the walls off. Next time, put more mould release on it.

**The sides won't close.** Look for plaster crumbs in the key hollows. If they are clean, raise the
[key clearance](./mould#keys).
