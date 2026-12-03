# 0038. Change sunbeds and deckchairs on a booking

- Status: Accepted (owner, 2026-12-03)
- Date: 2026-12-03
- Adds to: [ADR 0020](0020-deckchairs.md) (closes its follow-up), [ADR 0021](0021-sunbed-deckchair-stock.md), [ADR 0013](0013-activity-and-undo.md)

## Context
Customers ask for one more sunbed or a deckchair after booking. Until now staff had to cancel
and book again, losing the history and retyping the name and phone.

## Decision
- **"Modifica lettini/sdraio"** in the booking panel, for an active booking with a day from today
  on. Sunbeds per umbrella (`booking_spot.sunbeds`) and the booking's deckchairs
  (`booking.deckchairs`) are changed in place; there is still **one number per booking**, so it
  covers every day, season passes and past days included.
- **Limits as at creation**: each umbrella's `max_sunbeds`; at most 2 deckchairs per umbrella.
  Refused (nothing written) when over.
- **Stock** (ADR 0021/0026): an item that goes up is checked on every booked day from today on;
  over stock warns with the days and "Salva comunque" saves. Only days the booking holds count
  (not given-back or no-show days). Lowering never warns.
- **Concurrency**: the form sends the values it opened with; if the booking was changed, moved or
  cancelled meanwhile the save is refused (`changed`). The booking row is locked as for cancel and move.
- **Audit and undo**: activity entry `extras` ("Rossi: lettini 2→3, sdraio 0→1"), undone by the
  usual rules (own 30 minutes, admin any); refused if the booking changed since. While a later
  change stands, an earlier change or move can't be undone either (even a deckchairs-only change
  blocks an older move): undo the later one first. Undo does not
  re-check limits or stock, like other undos. Migration `0023` adds `extras` to the allowed audit
  actions (rollback removes it; it fails while `extras` entries exist).

## Alternatives considered
- **Per-day numbers** (more sunbeds on one day only): needs per-day storage and a heavier form;
  the desk asked for one number per booking.
- **Cancel and rebook**: what staff did; loses the booking's history.

## Consequences
- Past days' counts and the suggested price follow the edit. A paid booking then shows the
  existing "price changed since paid" warning.
