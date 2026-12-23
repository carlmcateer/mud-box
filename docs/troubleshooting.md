# Troubleshooting

## Warnings in the app {#warnings}

Mud Box checks every design. Warnings are listed under **Review**, and on a computer in the corner of the 3D view.

### The side boards will need supports {#supports}

*"The cup spreads out steeply below its rim, so the side boards will need supports."*

The side boards print standing up. Where the cup spreads out faster than 45°, they have an overhang. Make the belly
narrower, the rim wider, or the belly lower. Or turn on supports in your slicer, and expect a rougher surface there.

### No air release {#no-air-release}

*"The foot is too small for the air release, so it has been left out."*

The valve needs a flat space in the middle of the foot. Make the foot wider or the foot ring narrower, or carry on
without it: flex the board to free the plaster.

### Too big for the box {#too-big-for-box}

*"This design is too big for the small box, so it uses the medium one."*

The cup doesn't fit the fixed box you chose, so Mud Box used the next size that does. Make the cup smaller, or use a
thinner plaster. If it doesn't fit any fixed size, the box is made to fit and its walls and clips can't be shared.

### Too big for your printer {#too-big-for-printer}

*"One piece is too big for your printer (256 mm): Side A board."*

The piece is longer than the printer size chosen under **Start**. It is red in the Pieces view. Make the cup smaller,
use a thinner plaster or a smaller fixed box, or pick your real printer size if it is set wrong. Don't lay a board down to
make it fit: its layers would leave steps in your pots.

### Not a valid solid {#bad-solid}

*"The side A board is not a valid solid (…)."*

Something went wrong making that piece, so don't print it. Change a size slightly to get round it, and please
[report it](https://github.com/carlmcateer/mud-box/issues) with your `.mudbox` file.

### In more than one piece {#loose-bits}

*"The side A board came out in more than one piece."*

Part of that piece isn't joined to the rest. Usually two settings are fighting each other. Undo your last change, or use
**Reset mould and parts**.

## Printing {#printing}

**The clips won't slide on, or are loose.** Change the [clip clearance](./parts#clips) by 0.05 mm and print one jaw to
test it.

**A clip jaw came off the bed.** Turn on [brim ears](./parts#brim-ears), and clean the bed.

## Plaster {#plaster}

**Plaster leaks at the seams.** Check that the clips are pushed right down and the board's bead is in its groove. Seal
small gaps with a little petroleum jelly or soft clay.

**The plaster won't come off.** Pull the walls sideways, not up. Flex the board along its relief cuts. Next time, use more
mould release.

**The two sides won't close.** Look for plaster crumbs in the key hollows. If they are clean, raise the
[key clearance](./mould#keys).
