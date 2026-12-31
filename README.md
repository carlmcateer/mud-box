# Mud Box

**Turn a pot into a plaster slip-casting mould, with a 3D printer.**

Draw a pot in your browser. Mud Box makes the plastic box to pour plaster into: print it, clip it together, pour, and take it apart. The plaster that comes out is a mould for that pot.

### [Open Mud Box](https://carlmcateer.github.io/mud-box/) · [Read the docs](https://carlmcateer.github.io/mud-box/docs/)

![A pot, its plastic box, the plaster, and the mould coming apart](docs/images/welcome.overview.gif)

It runs in your browser, with nothing to install. Nothing you design is uploaded.

> [!WARNING]
> **Still being tested.** The sizes and gaps Mud Box starts with are sensible guesses until enough moulds have been printed and poured. Make a small mould first.

## Your first mould

The [full walk-through](https://carlmcateer.github.io/mud-box/docs/getting-started) explains each step.

**1. Choose the kind of mould and your printer size.** A one-piece mould is the easiest first test.

![Choosing a one-piece mould and a printer size](docs/images/tour.start.gif)

**2. Shape the pot.** Choose what to make and its size, then drag its points. Sizes are for the finished pot, after firing.

![Choosing a tumbler and its size, then dragging a point](docs/images/tour.shape.gif)

**3. Check the mould.** The starting settings are ready to use. A fixed box size lets you use the walls and clips again for other pots.

![Choosing a fixed box size](docs/images/tour.box.gif)

**4. Download and print.** You get an STL for every piece, a print list and a guide. No piece should need supports unless Mud Box warns you.

![Looking at the checks and downloading everything](docs/images/tour.review.gif)

**5. Read the guide, then pour.** The PDF has pictures of your own mould and says how much plaster and water to weigh out.

![Previewing the PDF guide in the app](docs/images/tour.guide.gif)

| Pour the plaster | Take the box apart |
| --- | --- |
| ![Plaster filling the boxes](docs/images/make.pour.gif) | ![Clips up, walls off, then the boards flex to free the plaster](docs/images/make.release.gif) |
| **Fill it with slip** | **Take the pot out** |
| ![Slip building up a wall inside the mould](docs/images/make.slip.gif) | ![The mould opening round the pot](docs/images/make.open.gif) |

## What it does

- **Start from the usual things** to slip cast, in their usual sizes: mugs in oz and ml, bowls, plates, vases, moon jars and more.
- **Draw the profile** with sharp, rounded and smooth points, exact sizes, snapping, rulers and guides.
- **Allow for shrinkage.** Type the fired size, and the mould is made bigger for your clay.
- **One-piece, two-part, three-part, four-part and five-part moulds**, with a foot ring, a slip well and keys. The sides can stand on a base that ends wherever you put its seam.
- **Handles** cast in one with the cup, in a three-part mould: draw the centre line, then choose a section, a size and flares.
- **Textures**: waves, flutes, facets, bubbles or your own picture. Unless the texture has to differ from side to side, one side board makes them all.
- **Check that it lets go.** Anything that would lock into the plaster turns red before you print it.
- **Boxes that come apart**: walls that click onto the board, strong clips, hollow side boards that you squeeze to free the plaster, and an air valve for a blow gun.
- **Plaster and water** worked out for each pour, and written on the box with your design's name.
- **Watch the whole job** with your own mould, from the box to the finished pot, and make a video of it to share.
- **Import**: a pot from another program, as an STL or STEP file. Mud Box finds the simplest mould that lets it go.
- **Bambu Studio plates**: one 3MF with every piece laid out. STL files work with any slicer.

![Playing the whole job step by step](docs/images/tour.steps.gif)

## Running it yourself

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/carlmcateer/mud-box.git
cd mud-box
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests, which build real moulds and check that they fit and come apart |
| `npm run typecheck` | Checks the types |
| `npm run build` | Builds the app and the docs into `dist/` |
| `npm run docs:dev` | Runs the docs on their own |

The app is React and TypeScript, with [Manifold](https://github.com/elalish/manifold) for the solid shapes and three.js for the 3D views. Videos are encoded with [Mediabunny](https://mediabunny.dev) (MPL-2.0, unmodified, loaded only when a video is made). STEP files are read with [occt-import-js](https://github.com/kovacsv/occt-import-js) and [Open CASCADE](https://dev.opencascade.org) (LGPL-2.1, unmodified, loaded only when a STEP file is opened). [CLAUDE.md](CLAUDE.md) explains how the code fits together, and [docs/plan.md](docs/plan.md) has the design notes.

Pushing `main` publishes the [live site](https://carlmcateer.github.io/mud-box/). Pushing `preview` publishes the [preview](https://carlmcateer.github.io/mud-box/preview/), where new features go first.

Found a problem, or poured a mould with it? [Open an issue](https://github.com/carlmcateer/mud-box/issues) with your `.mudbox` file, and say how it went.

## Acknowledgements

- *[The Essential Guide to Mold Making & Slip Casting](https://www.hachettebookgroup.com/titles/andrew-martin/the-essential-guide-to-mold-making-slip-casting/9781600590771)* by **Andrew Martin**, for the ratios of water to plaster, and the times for soaking, mixing and setting.
- **[Old Forge Creations](https://www.oldforgecreations.co.uk)**, **[Turn Studio](https://www.tiktok.com/@turn.studio)** and **Hammerly Ceramics**, whose moulds inspired these boxes.

None of them made Mud Box or is linked with it. Any mistakes are ours. The [full list](https://carlmcateer.github.io/mud-box/docs/acknowledgements) is in the docs.
