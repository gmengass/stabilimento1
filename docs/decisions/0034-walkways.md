# 0034. Walkways: a path one umbrella wide, per beach space

- Status: Proposed
- Date: 2026-12-02
- Amends: [ADR 0004](0004-booking-model.md) (positions in a line), [ADR 0033](0033-numbering-direction.md)
  ("positions stay contiguous")

## Context
- At the club, umbrellas are left out of lines 2 onwards to make walkways down to the sea. A
  walkway takes the place of one umbrella, and the numbers skip it: 209, walkway, 211 (owner,
  2026-12-01).
- Removing an umbrella already leaves an empty cell on the map, but it reads as a missing
  umbrella, not a path. The owner wants to add walkways, move them and add more than one.

## Decision
- A beach space has a list of **walkways**, table `walkway` (`area_id`, `position`, `from_line`,
  `to_line`). A walkway covers that position in every line from `from_line` to `to_line`. At most
  10 per space; two walkways may not cover the same cell.
- Positions and numbers don't change: a walkway at position 10 leaves position 10 empty, so the
  default numbers skip it by themselves (`line × 100 + position`, ADR 0004).
- **Adding or widening** a walkway removes the umbrellas in the cells it now covers, in the same
  transaction. It is refused, naming the umbrellas, if any of them was ever booked: umbrellas with
  bookings keep their history (no cascading deletes, as for "remove umbrella").
- **Narrowing, moving or removing** a walkway puts an umbrella back in each cell it frees, with the
  default number and sunbeds, when the cell is inside its line or right after its last umbrella
  (measured before the change, so a walkway on a line's last umbrella gives it back), and that
  number is free in the space. Cells it can't fill stay empty. Trade-off: a walkway placed exactly
  one past a line's end adds an umbrella there when it goes.
- Removing a space's last line shortens the walkways that reached it, and removes any left with
  no line.
- "Add umbrellas" skips positions covered by a walkway.
- The map (staff map and admin layout editor) draws a covered cell as a sand-coloured path cell,
  in the grid column of its position, mirrored when the space is numbered from the right (ADR
  0033). It is decoration only: hidden from screen readers and not focusable.
- Quick book needs no change: positions either side of a walkway are not consecutive, so they are
  not offered as "side by side" ([ADR 0012](0012-quick-book.md)).
- Admin › Impostazioni spiaggia lists each space's walkways (position, from line, to line) with
  change and remove, and a form to add one. Every change is logged in the activity list with the
  space and the walkway, as other beach changes are (ADR 0013).

## Alternatives considered
- **Leave cells empty by removing umbrellas** (today): no visible path, numbers right only if the
  owner removes the right umbrella in every line, and nothing to move later.
- **A walkway between two umbrellas** (no position of its own): the numbers would not skip, which
  is not how the club numbers its umbrellas.
- **Hide booked umbrellas under a walkway instead of refusing**: every query that reads spots
  (counts, quick book, search, moves, passes) would have to skip them. Not worth it before the
  season; revisit if the owner hits it.
