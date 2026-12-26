# Texture

The **Texture** tab puts a pattern on the outside of the pot. It becomes part of the mould, so every pot you cast has it.
Textures go on pots drawn as a profile. For a design that uses a built-in cup, press **Edit as a profile** first.

The starting sizes haven't been tested with a real cast yet. Fine detail softens in plaster and under glaze.

<Clip id="texture.type" caption="Waves, flutes, facets and bubbles." />

## Patterns {#patterns}

- **Waves** go softly in and out round the pot.
- **Flutes** are upright cuts, side by side, with a crisp ridge between them. **Scooped** ones are hollow. **Flat** ones are
  straight faces: 8 to 12 of them give a faceted pot.
- **Facets** are shallow scoops in staggered rows that meet at crisp edges. Turn up **Randomness** for a chiselled look.
- **Bubbles** are rounded bumps in staggered rows.
- **Image** uses your own picture.

<Clip id="tour.texture" caption="Choose a pattern, then set how far it stands out." wide />

**Amplitude** is how far the pattern stands out. Waves also go in by the same amount.
Flutes and facets only cut in, so they have a **depth** instead. Flat flutes set their own: the fewer there are, the deeper they go.

**Waves around** sets how many fit round the pot. **Cuts around** does the same for flutes. **Width** and **height**
set the size of each bubble or facet.

In a mould with sides, the pattern repeats exactly from one side to the next, so **all the sides are the same piece** and one board
makes them all. To do that, Mud Box rounds the number of waves, cuts, bubbles or facets to one that shares out evenly: in steps of two for a
three-part mould, three for a four-part and four for a five-part. The width you ask for is therefore close, not exact. Twist,
the Z gradient and random facets don't change this.

Two things can still make the sides differ, and then each side gets its own board: a picture that wraps once round the pot, and
an [attractor](#attractors) that is stronger on one side.

To turn the pattern round the pot as it rises, use [Twist](./pot#twist) in the Form tab.

## Smooth bands {#bands}

**Smooth below the rim** and **Smooth above the foot** leave part of the pot plain, with a clear edge where the texture stops. Flutes
end in a round tip there, and bubbles and facets stop at a whole row, so their height is adjusted slightly to fit. Waves and pictures
get a short slope.

A smooth band usually locks the pot into a one-piece mould. Choose one with sides.

## Pictures {#image}

Choose a PNG, JPG or BMP. Black stands out by the full amplitude and white stays smooth; **Invert** swaps them. Mud Box
keeps a small grey copy, up to 256 pixels across, inside your design.

- **Wrap** stretches the picture once round the pot and from foot to rim.
- **Tile** repeats it at about the width you set and keeps its proportions. Every side of the mould gets the same tiles.

Pictures with soft edges work best. Hard edges make steep walls, which lock into the plaster or need supports.

## Letting go of the mould {#release}

A texture can lock the pot into the plaster. Mud Box checks the whole surface. The parts that lock are **red** in the
Assembled view, and in the [Preview](./review-and-export#release) the whole part that catches turns red as it comes off.
There is a warning under **Review**. You can still download the mould.

<Clip id="texture.release" caption="Without a seam fade, the red parts lock into the plaster." />

**Between the sides**, the trouble is near the seams. In a three-part mould the wall there runs almost along the way the
sides pull. **Seam fade** smooths the texture away there. 45° suits waves up to about 1.5 mm, with 12 round a pot 66 mm wide.
For bolder patterns, lower the amplitude, use fewer waves, or widen the fade. **Flat flutes** need no seam fade: a ridge lies on every
seam, and each face turns away from it.

A **four-part** or **five-part** mould has more sides, so each one pulls away more squarely. Most textures let go with no seam
fade at all, and run right round the pot. Mud Box sets the seam fade to 0 when you choose one, unless you have changed it.

**In a one-piece or two-part mould** the pot has to slide straight up, so nothing on it may stick out below something narrower. Upright
**waves** and **flutes** work if the pot itself widens all the way up, like the Tumbler, and both fades below and both smooth bands are 0. Other textures nearly
always lock, and need a mould with sides. The seam fade does nothing here, because there is no upright seam. In a two-part mould
the pot may also narrow above the [seam](./mould#seam).

**Rim fade** and **foot fade** smooth the texture away over the height you set.

- **Rim fade** starts at 0: the texture runs right to the top and is cut off flat there.
- **Foot fade** (Advanced) starts at 0 in a one-piece or two-part mould. With a foot part it starts at 4 mm and can't go below 1 mm,
  because the foot part is round. On a [base](./mould#base) it starts at 0, because a fade there can lock the pot in.

## Z gradient {#gradient}

*Advanced.* Makes the texture strongest at one height. **Peak** is that height: 0 is the foot and 100 the rim. **Strength** is
how much the texture weakens away from it.

## Attractors {#attractors}

Attractors change the texture in part of the pot. Add a **point** or a **plane**, then drag it in the
[Profile view](./drawing). A plane is a line that runs straight through the pot, front to back. A [handle](./handles) is
drawn at the right of that view, but it lies on the seam, a quarter turn from where attractor angles start.

- **Grow** brings the texture out near it and leaves the rest smooth. **Away from grow attractors** puts some back.
- **Fade** smooths the texture away near it.
- **Reach** is how far its effect goes, and **strength** how strong it is close up.
- **Around the pot** (Advanced) turns it about the axis. 0° is the middle of side A, facing you in the Profile view.
