# Importing a shape

You can make a mould of a pot from another program: Fusion, Rhino, Blender, a 3D scan you have cleaned up, or anything else that saves an
**STL** or **STEP** file. The drawing tools then don't apply, and Mud Box works out which kind of mould suits the shape.

## Bring in a file {#file}

Press **Import an STL or STEP…** in the **Start** tab, or drop the file onto the window. A STEP file is better when you have the choice: its curves are
exact, and it knows its own units. The first STEP file needs an internet connection, because its reader is fetched then.

It can be hollow or solid. Only the outside is used, because slip builds the inside. The hollow under the foot is kept.

Your drawn pot is replaced, and undo brings it back. **Draw instead**, in the **Form** tab, goes back to it too. A saved `.mudbox` design carries the shape
inside it, so you don't need the file again.

## What works {#what-works}

The pot needs:

- **a level opening at the top**, at least 16 mm across, for the slip to go in;
- **one flat foot** under the middle of that opening. A pot on three separate feet won't work;
- **a closed outside**.

It doesn't have to be round. Square, oval, carved and textured pots all work, and so do mugs with a handle. A figure with no opening does not.

## Which way is up {#up}

Files don't say which way up a pot stands. Choose the axis that points up in the file, and use the button beside it to turn the pot upside down. The
opening goes at the top.

## Units {#units}

An STL file doesn't say whether its sizes are in mm, cm or inches. Mud Box guesses from the size, so check it before you import. A STEP file says, so there
is nothing to choose.

## Size {#size}

The size in the file is taken as the size **after firing**. The mould is made bigger by the [shrinkage](./pot#shrinkage), as for a drawn pot. If the shape
already has shrinkage added, set the shrinkage to 0.

**Height** and **Width** in the **Form** tab scale the whole shape together. To change its proportions, change it in the program it came from.

## What is tidied up {#tidied}

Mud Box says so when it does any of these:

- **A rounded rim is made square.** The plaster would lock over a round one. Sponge it round again in the clay.
- **A rim that isn't level is cut off flat**, at the highest place where the pot still closes all the way round. That takes off a pouring lip, and a handle that rises above the rim.
- **A very round foot is cut flat**, so that the pot can stand.
- **A hole through the foot is filled in.** Make drainage holes in the clay.
- **A surface with gaps is measured and made again.** Sharp edges come out a little softer, and handles are lost, so it is better to export the shape again as a closed solid.
- **Very fine detail is simplified**, when it changes the surface by more than 0.1 mm.

## The suggested mould {#suggest}

As soon as a shape is imported, Mud Box tries every kind of mould on it, and sets the simplest one that lets it go. The order is one-piece, two-part, three-part,
three-part on a [base](./mould#base), four-part and five-part. It also finds the height of a level seam, and which way the upright seams should run.

The **Start** tab shows how every kind does, and why:

- **Works**: every part pulls off without catching.
- **May stick**: nothing catches, but part of the pot is nearly straight along the pull, so the plaster may rub.
- **Locks**: part of the pot holds on to the plaster. Choose that kind to see where, in red.
- **No handle**: this kind has to leave out the handle of a pot you drew.

You can choose any of them. **Use the suggestion** goes back to the best. A pot you draw is judged in the same way, but its mould is never changed unless you press the button.

The check looks at the shape only. It can't tell how your plaster and slip will behave, so make a small test before you rely on it.

## Seam direction {#turn}

In a mould with sides, **Turn the pot** in the **Form** tab changes where the upright seams fall. A handle must lie along a seam, or the plaster closes round it.
A square pot is best split at its corners, because its flat sides would rub if it were split through them.

## Handles {#handles}

An imported handle is part of the side boards, not a piece of its own as it is for [a handle you draw](./handles). So:

- the side boards **need supports** under the handle. Take them off cleanly, because the plaster copies what is left;
- the two side boards are different, so you print both;
- the block takes more plaster, because the pot stays in the middle of it.

## Limits {#limits}

- On oval and square pots, the hollow in the back of a side board stays round. The board is thicker there, and bends less.
- No imported pot has been cast yet. Print one side board first, and check that it is right.
