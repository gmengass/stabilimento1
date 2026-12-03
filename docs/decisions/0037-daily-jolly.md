# 0037. Jollies are set for one day

- Status: Accepted (owner, 2026-12-03)
- Date: 2026-12-03
- Amends: [ADR 0036](0036-jolly-umbrellas.md) (a jolly was per umbrella, for good)

## Context
The spares the desk keeps free change from day to day. A mark that stays until someone clears
it is easy to forget, and then an umbrella stays unsold for weeks.

## Decision
- A jolly is for **one day**: the day shown on the map. Table `spot_jolly` (umbrella, day) replaces
  `spot.jolly` (migration `0022`, with a rollback). Every other rule of ADR 0036 stays: any staff
  member, the switch in the panel, the greyed form, the jester's hat, the activity entry (now with
  the day).
- It can be set **today or later**; on a past day the switch is greyed (error `past`).
- Only a day with **nothing on the umbrella** can be a jolly (error `taken`): not booked, not a day
  a pass holder gave back, not a no-show. So restoring a given-back day or a no-show never lands on
  a jolly.
- A booking, a season pass, a move or a change of dates is refused (error `jolly`) when one of its
  booked days lands on a jolly day. Undo treats a jolly day like a taken one. Other days of the same umbrella are bookable as usual.
- Counts and quick book look at jollies on the days asked about only.
- **Upgrade:** umbrellas marked jolly before become **today's** jollies (Europe/Rome), unless booked
  today. The rollback marks again, for good, the umbrellas that are a jolly today or later; the
  other days are lost (the activity list keeps them), so dump `spot_jolly` before a rollback.

## Alternatives considered
- **A range of days** (from/to) in the panel: more to fill in; the desk picks the spares each
  morning. Staff can still set future days one by one. Owner confirmed: not needed (2026-12-03).
- **Keep both** (for good and per day): two kinds of jolly to explain for little gain.

## Consequences
- The live map also refreshes on `spot_jolly` changes.
