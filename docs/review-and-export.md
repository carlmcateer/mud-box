# Review and print

## The views {#views}

- **Profile**: the pot from the side, where you [draw it](./pot#profile).
- **Preview**: the finished pot, the plaster mould, or the mould coming off the pot. See below.
- **Pieces**: the plastic pieces, the way up they print. A piece turns red if it is too big for the printer size you chose.
- **Assembled**: the pieces clipped together with the plaster poured in.

<Clip id="view.assembled" caption="The Assembled view." />

On a computer, the corner of the view shows the key numbers and any warnings.

## Preview {#preview}

<Clip id="view.preview" caption="The finished plaster mould." />

The buttons at the bottom switch between the finished piece, the plaster only, and the release.

### Finished piece {#finished-piece}

The pot at its fired size, hollow and open at the rim. **Wall thickness** starts at 5 mm. Slip builds up evenly
on the plaster, so the inside follows the texture and the foot ring, softened by the thickness of the clay. It only changes the picture: your real pot's wall depends on how long you leave
the slip in the mould.

**Rim radius** rounds the edges of the rim, 2 mm to start with, or half the wall if that is less. This is only in the picture too:
the pot comes out with a square rim, for you to round with a sponge or a knife.

### Release {#release}

Press **play** to watch the mould come off in the order it really comes apart, or drag the slider to look at any moment.

If a part would catch on the pot, the **whole part turns red** as soon as it moves, and the line under the slider names it. The red
patches on the pot show where it catches. In a one-piece mould it is the pot that moves, so the pot turns red. See
[Letting go of the mould](./texture#release) for what to change.

This checks the shape only. Plaster can still hold on if it is wet, or if the pot hasn't dried enough to shrink away.

## Print beds {#beds}

In the **Pieces** view, **Print beds** shows every copy you need to print, laid out on beds of your
[printer size](./getting-started#printer). Small pieces may stand inside bigger ones to save room. On a 256 mm bed, the
front left corner stays empty, because some Bambu Lab printers can't print there.

## Checks {#checks}

The **Review** tab lists anything Mud Box is not happy with, and its tab shows a dot. Each one links to
[Troubleshooting](./troubleshooting).

## Download {#download}

**Download everything** saves one zip with:

- an STL for every different piece. `x2` in a name means print two;
- `print-list.txt`, with the number and size of each piece and how much plaster to pour;
- your design, as a `.mudbox` file you can open again.

You can also download one piece at a time from the list.

### Bambu Studio plates {#threemf}

**Download plates (3MF)** saves one project for Bambu Studio, with every piece already laid out on build plates as in
**Print beds**, at its real size. Pick your printer above the button first. It needs a printer with a 180 or 256 mm bed: the A1 mini,
P1S, P1P, P2S, A1 or X1 Carbon.

Bambu Studio uses its own standard settings for that printer: 0.4 mm nozzle, 0.20 mm layers and PLA. Check them, and
the filament, before you print. If it asks how to open the file, open it as a project, or the plates are lost.

### Plastic prototype {#prototype}

**Download prototype (STL)** saves the finished pot itself, to print in plastic and hold before you make the mould. It is at its
**fired** size, with the wall thickness and rim radius you see in the [Preview](#finished-piece). Changing them in either place changes both.

Print it standing on its foot. The hollow inside a [foot ring](./pot#foot-ring) is a ceiling that the printer has to bridge, so turn
on supports there or turn the foot ring off. Bold textures may need supports too.

It is only a model to look at: don't eat or drink from it, and don't cast plaster round it, because it is smaller than the mould
needs.

## Printing {#printing}

<Clip id="view.pieces" caption="Every piece comes the right way up." />

- **Print every piece the way up it comes.** Cups always stand upright, so their layers run round the pot and leave no
  steps down its sides. Clip jaws stand up and handles lie flat, so their layers run along the load.
- **No supports** are needed, unless Mud Box [warns you](./troubleshooting#supports).
- The sides of a mould are all the same, unless a texture makes them differ, so they can share one board, walls and clips if you pour them one at a time. Then print
  half as many. The foot has its own set.
- If you use the air release, print its board with at least 4 perimeters.
- The surface of the board becomes the surface of your pots. Fine layers there are worth the time.
