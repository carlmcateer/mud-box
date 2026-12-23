# Form: shape, foot, slip well

The **Form** tab sets the shape of the pot and the space for slip above it. All sizes are of the *outside* of the
finished pot, after firing.

## Size {#size}

**Height** is the whole height of the pot, and **max diameter** is its widest point. Changing one scales the shape that
way only. With **Lock proportions** on, they scale together.

You don't set how thick the wall is: that depends on how long the slip
stays in the mould.

<Clip id="pot.height" caption="The mould grows with the cup." />

## Presets {#presets}

Presets replace the shape with a ready-made one. **Tumbler** and **Bowl** widen all the way up, so they suit either kind
of mould. **Cup**, **Vase** and **Bottle** need a mould with sides.

<Clip id="form.presets" caption="The five presets." />

## Profile view {#profile}

The **Profile** view shows the pot from the side, cut down the middle. The points on the right shape the curve. It starts
on the first point, at the foot, and ends on the last, at the rim. The points between pull it towards them.

- **Drag** a point to move it, or select it and type its height and radius in the Form tab.
- **Double-click** an empty spot to add a point. **+** in the Form tab adds one in the longest gap.
- **Delete** or the bin removes the selected point.
- The teal points underneath shape the [foot ring](#foot-ring).
- **Weight** (Advanced) sets how hard a point pulls. Above 1 brings the curve closer to it.

Everything is drawn at its fired size. The dashed grey outline is the pot's size in the mould. If you chose a fixed box
size, the dashed red line is its plaster block.

The curve has to keep rising. If it folds back down on itself it turns red, and no mould is made until you move the points.

## Shrinkage {#shrinkage}

Clay shrinks as it dries and fires, so the mould has to be bigger than the finished cup. Enter the sizes you want
**after firing** and your clay's total shrinkage, and Mud Box makes the mould bigger to suit. An 80 mm cup with 12 %
shrinkage is 91 mm tall in the mould (80 ÷ 0.88). The size in the mould is shown under the height and the shrinkage.

Only the cup grows. The plaster thickness, keys, clearances, slip well and clips stay as you set them.

**To find your shrinkage:** draw a 100 mm line on a tile cast from the same slip, straight out of the mould. Fire it as
you would a pot, and measure the line again. If it is 88 mm long, your shrinkage is 12 %.

New designs start at 12 %. A design saved before Mud Box had this setting opens at 0 %, so its mould stays the same. If
you made it bigger yourself to allow for shrinkage, leave it at 0 %.

If the mould is one-piece, any part of the curve that leans in is red: the plaster would hold the pot there.

## Twist {#twist}

**Total twist** turns the [texture](./texture) round the pot as it rises. A plain round pot looks the same however far it
is turned, so twist only shows with a texture. **Build-up** (Advanced) sets where it turns most: evenly, or slowly at the
start, the end or both.

## Built-in cups {#edit}

Designs made before the Profile view use one of two built-in cups, and keep their own settings. **Edit as a profile**
turns the cup into a curve you can drag. The shape may change slightly. **Belly** and **foot edge radius** below are
only for these cups.

## Belly {#belly}

*Built-in cup.* In a mould with sides, the **belly** is the widest point. **Belly height** is how far up it sits. The curve runs
smoothly through the foot, the belly and the rim.

<Clip id="pot.belly" caption="A wider belly." />

## Taper {#draft}

A one-piece mould only lets go if the pot gets wider all the way up to the rim, with a slope of at least 3°. The least
slope is shown under the sizes, and Mud Box warns you if it is too small. The built-in cup is kept to at least 3°.

**Foot edge radius** (built-in cup, Advanced) rounds the edge between the wall and the foot.

## Foot part {#foot-part}

In a mould with sides, a separate part forms the underside of the pot. A one-piece mould has no foot part, so this setting
does nothing there.

<Clip id="pot.footStyle" caption="Outside and inset foot parts." />

- **Outside** is a slab under the sides, about the same size as them. To open the mould, take the foot off first, then
  pull the sides apart.
- **Inset** is a round plug inside the sides. A ridge in the sides locks into its groove, so it can't drop out. To
  open the mould, pull the sides apart first, then take the foot off the cup.

## Foot ring {#foot-ring}

The ring the pot stands on, with a hollow inside it. It is on for new designs, in every kind of mould. Turn **Foot ring**
off for a flat underside.

<Clip id="pot.footRing" caption="The underside of the cup, with a deeper foot ring." />

The hollow has its own curve, in teal in the [Profile view](#profile). **Foot close-up** zooms in on it.

- The first point is the inner edge of the ring, on the table. The last is where the flat middle starts.
- **Drag** the points, or select one and type its height and how far in from the edge of the foot it is.
- **Double-click** near the curve to add a point. **Delete** removes the selected one.
- **Depth** and **width** change the whole curve at once.

The points move with the edge of the foot, so the ring stays the same width when you change the pot. It is kept at least
3 mm wide. The hollow can't widen on the way up, because it would lock into the plaster.

The air valve needs a flat middle about 17 mm across or more in the mould. If you round the whole underside, the valve is left out.

The built-in cups have a straight-sided ring instead of a curve, and a flat foot in a one-piece mould.

## Slip well {#slip-well}

Plaster drinks water out of the slip, so the level drops while the cup thickens. The slip well holds spare slip above
the rim, so the level never falls below it.

<Clip id="pot.slipWell" caption="A taller well holds more spare slip." />

The **trimming ledge** (Advanced) is a flat step out from the rim. Run a knife along it to trim the spare clay off level.
