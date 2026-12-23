# Texture

The **Texture** tab puts a pattern on the outside of the pot. It becomes part of the mould, so every pot you cast has it.
Textures go on pots drawn as a profile. For a design that uses a built-in cup, press **Edit as a profile** first.

The starting sizes haven't been tested with a real cast yet. Fine detail softens in plaster and under glaze.

<Clip id="texture.type" caption="Waves, vertical waves and bubbles." />

## Patterns {#patterns}

- **Waves** are upright flutes.
- **Vertical waves** are waves that swap over in each band, for a woven look.
- **Alternative** has raised and sunken cells, like a checkerboard. Its sides are steep, so use fewer cells than waves.
- **Bubbles** are rounded bumps in staggered rows.
- **Image** uses your own picture.

**Amplitude** is how far the pattern stands out. Waves and cells also go in by the same amount.

**Waves around** and **cells around** set how many fit round the pot. With an even number, both sides of a three-part mould
are the same and one board makes them both. With an odd number, or an attractor on one side only, each side gets its own
board.

**Band height** sets how tall each band is. **Bubble width** is rounded so that whole bubbles fit round the pot.

To turn the pattern round the pot as it rises, use [Twist](./pot#twist) in the Form tab.

## Pictures {#image}

Choose a PNG, JPG or BMP. Black stands out by the full amplitude and white stays smooth; **Invert** swaps them. Mud Box
keeps a small grey copy, up to 256 pixels across, inside your design.

- **Wrap** stretches the picture once round the pot and from foot to rim.
- **Tile** repeats it at the width you set and keeps its proportions.

Pictures with soft edges work best. Hard edges make steep walls, which lock into the plaster or need supports.

## Letting go of the mould {#release}

A texture can lock the pot into the plaster. Mud Box checks the whole surface. The parts that lock are **red** in the
Plaster view (press **Pot only** to see all of it), and there is a warning under **Review**. You can still download the mould.

<Clip id="texture.release" caption="Without a seam fade, the red parts lock into the plaster." />

**In a three-part mould** the trouble is near the seams, where the wall runs almost along the way the sides pull. **Seam
fade** smooths the texture away there. 45° suits waves up to about 1.5 mm, with 12 round a pot 66 mm wide. For bolder
patterns, lower the amplitude, use fewer waves, or widen the fade.

**In a one-piece mould** the pot has to slide straight up, so nothing on it may stick out below something narrower. Most
textures do, and Mud Box suggests a three-part mould. What can work is a low amplitude, a tall edge fade and a pot that
widens a lot, such as the Bowl. The seam fade does nothing here, because there is no seam.

**Edge fade** (Advanced) smooths the texture away at the foot and the rim, where the pot meets the round foot part and
slip well.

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
