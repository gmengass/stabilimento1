# 0036. Jolly umbrellas: spares kept free for emergencies

- Status: Accepted (owner, 2026-12-03)
- Date: 2026-12-03
- Builds on: [ADR 0035](0035-tile-badges.md) (badges and the key under the counts)
- Amended 2026-12-03 by [ADR 0037](0037-daily-jolly.md): a jolly is set for one day.
- Amended 2026-12-03 (owner): the jolly switch and "check in now" swap places, see below.

## Context
The club keeps a few umbrellas free so the desk can solve a problem on the spot: a broken
umbrella, a double booking, a family that needs to move. Nothing in the app said which ones, so
quick book offered them and they counted as free.

## Decision
- An umbrella can be a **jolly** (`spot.jolly`, migration `0021`, with a rollback). The mark is
  per umbrella, for every day, until someone clears it.
- **Any staff member** sets or clears it from the map: a free umbrella's panel has a "Jolly"
  switch with the hat badge above the booking form, and no other text (owner, 2026-12-03). Turning it on saves at once and greys out the whole form;
  turning it off saves at once and the form works again. With several umbrellas selected, the
  switch is on when any of them is a jolly and applies to all of them.
- A jolly **can't be booked or moved onto** (error `jolly`), including as a season pass. Two
  umbrellas of the same booking may still swap. Bookings it already had stay.
- It **is not counted as free** and quick book never suggests it.
- A free jolly tile is grey with a dashed outline and shows a **jester's hat** (three points
  with bells over a zigzag band) large, where a booking's name would be. The key under the counts
  shows it in a badge, names it and counts free jollies.
- Each change shows in the activity list ("made 106 a jolly"). It isn't undone from there: the
  switch is the undo.

## Alternatives considered
- **Admin-only, in Impostazioni spiaggia**: the owner wants any staff member to set it from the
  map.
- **Booking a jolly with a warning**: makes "kept free" a suggestion; the owner chose a greyed
  form instead.
- **A jolly per day**: more to set every morning; the spares are the same all season.

## Consequences
- Undoing a change (a cancel, a move) can put a booking back on an umbrella made jolly since; it
  is allowed, as the booking was there first. (Superseded by ADR 0037: undo now refuses a jolly day.)
- A free jolly shows only the joker, even on a day someone didn't arrive or a pass holder gave
  back; the key counts it as a jolly.

## Amendment: switch below the fields (owner, 2026-12-03)
The jolly switch and "check in now" swap places in a free umbrella's panel. "Check in now" (only
when the booking starts today) sits above the booking fields; the jolly switch sits below them,
after the dates and the season-pass box, before the notes and the book button. The switch stays
outside the form's fieldsets, so it works while the rest greys out; "check in now" greys out with
the form.

