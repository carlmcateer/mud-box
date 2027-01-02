# Your first mould

This walk-through makes a small one-piece mould in **Simple** mode, which shows only the settings a first mould needs.
(The switch is in the top bar; see [Simple and Advanced](./advanced).)

## 1. Open Mud Box {#open}

Go to **[carlmcateer.github.io/mud-box](https://carlmcateer.github.io/mud-box/)**. Chrome and Edge can *install* it
from the address bar, so it opens like an app. After the first visit it also works offline.

A welcome screen opens first. The app behind it has three parts:

- the **top bar**: four [views](./review-and-export#views) (Profile, Preview, Pieces, Assembled) and **Download**;
- the **sidebar**: six tabs, Start → Form → Texture → Mould → Parts → Review, in the order you use them;
- the **view** itself. In Profile you draw the pot. In the others, drag to turn it, and scroll or pinch to zoom. A
  [cube](#turning-the-view) in the corner does more.

<Clip id="tour.interface" caption="The four views and the six tabs." wide />

Hover over any control for a moment to see what it does. On a touch screen, tap the ⓘ beside it.

### Turning the 3D view {#turning-the-view}

Every view but Profile has a **cube** in its top right corner, which turns with the model.

- Click a **side**, such as Top or Front, to look straight at it. The view goes flat, with no perspective, so things the
  same size look the same size however far back they are. You can still zoom and move it. Turn it, and the perspective comes back.
- Click an **edge** or a **corner** for an angled view.
- **Drag** the cube to turn the model.
- The **house** beside it takes you home: back to the view it opened with, with everything in it.

## 2. Choose the kind of mould {#choose}

In **Start**, pick **One-piece**. For now, ignore a warning about the shape: you choose one that suits in step 4.

<Clip id="tour.start" caption="Choose the kind of mould, then your printer size." wide />

<Clip id="start.mouldType" caption="One-piece, two-part, three-part, four-part and five-part moulds." />

- **One-piece** is a single block of plaster. The pot widens all the way up to the rim, so it pulls straight
  out. There is less to print and nothing to line up, so it makes a good first test.
- **Two-part** splits across the pot, into a top and a bottom. It suits round shapes that get wider and then narrower once. You can move the
  [seam](./mould#seam).
- **Three-part** splits into two sides and a foot. The cup can be wider in the middle than at the rim.
- **Four-part** and **five-part** have three or four sides and a foot. They let bolder [textures](./texture#release) go,
  but there is more to print and pour. The sides are all the same piece, on a bigger board. Their walls and clips are the same as a
  three-part mould's.

## 3. Set your printer size {#printer}

Still in **Start**, pick the size of your printer's bed. Mud Box checks every piece against it and warns you if one
won't fit. It never changes the mould.

A size in mm means a square bed and the same height. **Bambu H2D** has its own entry: its bed is 350 × 320 mm, but each
of its two nozzles reaches 325 mm across, so that is the most one piece can be. Pieces are laid out where both nozzles
reach, so you can print with either.

## 4. Shape the cup {#shape}

Open **Form**. Under **What are you making?**, choose **Tumbler**, which suits a one-piece mould, then pick a size. Drag the points in the [Profile view](./drawing)
to change the shape. Set the height and diameter to the size you want **after firing**. Then set your clay's
[shrinkage](./pot#shrinkage), and Mud Box makes the mould bigger to suit.

<Clip id="tour.shape" caption="Choose what to make and its size, then drag a point." wide />

## 5. Check the mould and parts {#check}

The settings in **Mould** and **Parts** are ready to use. If you plan to make several moulds, choose a fixed
[box size](./mould#box-size) so you can use the walls and clips again.

<Clip id="tour.box" caption="Choose a fixed box size in Mould. The clips and plaster amounts are in Parts." wide />

To see how the mould works before you print it, open **Assembled** and play it [step by step](./review-and-export#step-by-step).

## 6. Download and print {#download}

Open **Review**. If there is anything under *Checks*, follow its link. Then press **Download everything** and print the
pieces. See [Review and print](./review-and-export).

<Clip id="tour.review" caption="Look at the checks, download everything, and see how much plaster to mix." wide />

The download has a [guide](./review-and-export#guide) to your own mould. Press **Preview** in the Review tab to read it first.

## 7. Pour {#pour}

Coat the plastic with mould release, put the box together and pour. [Pouring and casting](./pouring-and-casting) has every step.

<Clip id="make.box" caption="Put the box together." />

<Clip id="make.pour" caption="Pour the plaster up to the top of the walls." />

<Clip id="make.air" caption="When it has set and cooled, take the box apart and lift the plaster off." />

## Saving your work {#save}

Mud Box remembers your design in this browser. **Save** makes a `.mudbox` file: use it to keep a copy, or to move a
design to another computer. **Open** it from the Start tab, or drop it onto the window.

**Undo** is ⌘Z or Ctrl+Z, and **redo** is ⇧⌘Z or Ctrl+Y. They also bring back a design you replaced by opening another or
starting a new one. The undo history is lost when you close the page.
