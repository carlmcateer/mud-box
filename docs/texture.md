# Texture

The **Texture** tab puts a pattern on the outside of the pot. It becomes part of the mould, so every pot you cast has it.
Textures go on pots drawn as a profile. For a design that uses a built-in cup, press **Edit as a profile** first.

The starting sizes haven't been tested with a real cast yet. Fine detail softens in plaster and under glaze.

<Clip id="texture.type" caption="Waves and bubbles." />

## Patterns {#patterns}

- **Waves** are upright flutes.
- **Bubbles** are rounded bumps in staggered rows.
- **Image** uses your own picture.

**Amplitude** is how far the pattern stands out. Waves also go in by the same amount.

**Waves around** sets how many fit round the pot. **Bubble width** and **height** set the size of each bubble.

In a mould with sides, the pattern repeats exactly from one side to the next, so **all the sides are the same piece** and one board
makes them all. To do that, Mud Box rounds the number of waves or bubbles to one that shares out evenly: in steps of two for a
three-part mould, three for a four-part and four for a five-part. The width you ask for is therefore close, not exact. Twist
and the Z gradient don't change this.

Two things can still make the sides differ, and then each side gets its own board: a picture that wraps once round the pot, and
an [attractor](#attractors) that is stronger on one side.

To turn the pattern round the pot as it rises, use [Twist](./pot#twist) in the Form tab.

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
For bolder patterns, lower the amplitude, use fewer waves, or widen the fade.

A **four-part** or **five-part** mould has more sides, so each one pulls away more squarely. Most textures let go with no seam
fade at all, and run right round the pot. Mud Box sets the seam fade to 0 when you choose one, unless you have changed it.

**In a one-piece mould** the pot has to slide straight up, so nothing on it may stick out below something narrower. Upright
**waves** work if the pot itself widens all the way up, like the Tumbler, and both fades below are 0. Other textures nearly
always lock, and need a mould with sides. The seam fade does nothing here, because there is no seam.

**Rim fade** and **foot fade** smooth the texture away over the height you set.

- **Rim fade** starts at 0: the texture runs right to the top and is cut off flat there.
- **Foot fade** (Advanced) starts at 0 in a one-piece mould. With a foot part it starts at 4 mm and can't go below 1 mm,
  because the foot part is round.

## Z gradient {#gradient}

*Advanced.* Makes the texture strongest at one height. **Peak** is that height: 0 is the foot and 100 the rim. **Strength** is
how much the texture weakens away from it.

## Attractors {#attractors}

Attractors change the texture in part of the pot. Add a **point** or a **plane**, then drag it in the
[Profile view](./pot#profile). A plane is a line that runs straight through the pot, front to back.

- **Grow** brings the texture out near it and leaves the rest smooth. **Away from grow attractors** puts some back.
- **Fade** smooths the texture away near it.
- **Reach** is how far its effect goes, and **strength** how strong it is close up.
- **Around the pot** (Advanced) turns it about the axis. 0° is the middle of side A, facing you in the Profile view.
