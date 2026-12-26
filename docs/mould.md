# Mould: the plaster

The **Mould** tab sets the size and shape of the plaster.

## Block shape {#block-shape}

<Clip id="mould.blockShape" caption="Box, octagon and round." />

- **Box** has square corners. It is the easiest to strap and stack, and uses the most plaster.
- **Octagon** uses less plaster and is more even in thickness, so it dries more evenly.
- **Round** uses the least. In a mould with sides, each side has a flat back, because that is where the plaster is poured. With four sides it comes out eight-sided.

A cup with a [handle](./handles#mould) is always made in a **Box**, wider on the handle's side.

## Box size {#box-size}

<Clip id="mould.boxSize" caption="The same cup in the three fixed sizes." />

**Fit** makes the smallest box for this design. Its walls and clips may not fit another one.

**S**, **M** and **L** are fixed sizes. Walls and clips printed for one design fit any other design in the same size, as
long as the other settings in Mould and Parts, and the kind of mould, stay the same. You then print only new boards.

| | Across | With sides, tall | One-piece, deep |
|---|---|---|---|
| S | 125 mm | 125 mm | 100 mm |
| M | 160 mm | 160 mm | 130 mm |
| L | 200 mm | 200 mm | 170 mm |

- In a fixed box, the plaster beside the cup can be up to a third thinner than you set.
- Spare height makes the slip well taller. You only need to fill it as far as usual. In a one-piece mould, spare depth
  goes into the plaster under the foot.
- An inset foot has its own round walls, which follow the foot diameter.
- A design that is too big moves up a size, with a [warning](./troubleshooting#too-big-for-box).

## Plaster thickness {#thickness}

The plaster beside the cup and under its foot. Thicker plaster can take in more water before it needs drying, but it is
heavier and slower to dry out.

<Clip id="mould.plasterThickness" caption="20, 30 and 45 mm." />

## Edge chamfer {#chamfer}

*Advanced.* A 45° bevel on the outside edges. Sharp plaster edges chip, and chips of plaster in your slip can spoil a
pot. In a mould with sides, the edges across the ends of the seam stay square, because a bevel there would cut into the
slip well and the foot.

It can only go so far. In a mould with sides it must stay clear of the [keys](#keys), so smaller keys or thicker plaster allow
more. A one-piece mould has no keys: it only has to leave 5 mm of flat plaster round the slip well.

<Clip id="mould.chamfer" caption="Chamfers of 2, 6 and 12 mm." />

## Sanding allowance {#sanding}

*Advanced.* The poured surface is never quite flat. This is extra plaster above the chamfer: sand it back until you
reach the edge of the chamfer, and the back of the mould is flat.

<Clip id="make.sand" caption="Taking the back down to the chamfer." />

## Foot part {#foot-part}

In a mould with sides, a separate part forms the underside of the pot. A one-piece mould has no foot part, so this setting
does nothing there.

<Clip id="mould.footStyle" caption="Inset and outside foot parts." />

- **Inset**, to begin with, is a round plug inside the sides. A ridge in the sides locks into its groove, so it can't drop out. To
  open the mould, pull the sides apart first, then take the foot off the cup.
- **Outside** is a slab under the sides, about the same size as them. To open the mould, take the foot off first, then
  pull the sides apart.

## Slip well {#slip-well}

Plaster drinks water out of the slip, so the level drops while the cup thickens. The slip well holds spare slip above
the rim, so the level never falls below it.

<Clip id="mould.slipWell" caption="A taller well holds more spare slip." />

The **trimming ledge** (Advanced) is a flat step out from the rim. Run a knife along it to trim the spare clay off level.

## Keys {#keys}

*Advanced, moulds with sides only.* Shallow bumps that sit in hollows, so the sides always line up. Looking at the inside
face, each side has its bumps on the right and its hollows on the left. That makes both sides the same piece, so one
board can make them both.

<Clip id="mould.keys" caption="The keys line the sides up as they close." />

- **Radius** is half a key's width, and **length** is how far it runs along the height of the pot. A long key has a bigger base, so it is much
  harder to snap off the plaster. A length of twice the radius makes a round key.
- **Depth** is how far it stands out. Keys stay shallow, with rounded tops, so the boards print without supports and there is no sharp
  corner for the plaster to crack from.
- **Clearance** is the gap between a key and its hollow. Raise it if the sides won't close; lower it if they shift.
- **Inset** is how far each key sits in from the edge of the plaster.

A design saved before version 0.5.7 keeps its round keys, so that a new side still fits the ones you have cast. To get the long ones, set
**Key radius** to 7.5, **Key length** to 28 and **Key depth** to 3.1, then cast every side again.
