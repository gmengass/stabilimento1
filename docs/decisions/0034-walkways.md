# 0034. Walkways: a path one umbrella wide, per beach space

- Status: Accepted (owner, 2026-12-02)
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
- **Adding or widening** a walkway **retires** the umbrellas in the cells it now covers
  (`spot.retired_at`), in the same transaction. A retired umbrella is off the map and out of quick
  book, bookings, moves and the day counts; its past bookings keep it, with its number, so history
  stays right. Its number stays taken in the space.
- It is refused, listing them (umbrella, customer, dates), while any of those umbrellas has a
  booking with days from today on: staff move those bookings first ([ADR 0014](0014-moving-a-booking.md)). Past and
  cancelled bookings don't block. Days a pass holder gave back still block (they can take them
  again), and so does today's no-show: the walkway can wait until tomorrow. Undoing a change that would book a retired umbrella again is
  refused like a clash.
- **Narrowing, moving or removing** a walkway puts back on the map the same umbrellas it retired in
  the cells it frees (same id, same number, history intact). It never creates umbrellas.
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
- **Delete the umbrellas, refusing any ever booked** (first draft): a single past or cancelled
  booking would block a walkway for good, as bookings can't be deleted. The owner chose retiring
  (2026-12-02).
- **Let future bookings ride under a walkway**: a customer would be booked on an umbrella that is
  no longer on the beach.
