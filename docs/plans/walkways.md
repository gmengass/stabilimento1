# Plan: walkways (ADR 0034)

Branch `feat/walkways`. Owner request 2026-12-01: a walkway takes one umbrella's place in lines 2
onwards (209, walkway, 211); walkways can be changed, and more than one added.

## Steps
1. Migration `0020_walkways`: table `walkway` (id, area_id → area, position 1–99, from_line,
   to_line, 1 ≤ from ≤ to ≤ 30, timestamps). Rollback drops it. Regenerate `src/db/types.ts`.
2. `src/lib/beach/walkways.ts`: `addWalkway`, `updateWalkway`, `removeWalkway` inside the venue
   lock (`edit()` in `edit.ts`); cover/free cells as in ADR 0034. `appendUmbrellas` skips covered
   positions; `removeArea` deletes the space's walkways.
3. `loadBeach` returns `walkways`; `BeachMap` draws path cells (columns include them).
4. Admin: `WalkwaysForm` under Numerazione; server actions log `addWalkway`, `updateWalkway`,
   `removeWalkway`; activity list text. Italian and English messages.
5. Tests: integration (add, refused when booked or overlapping, numbers skip, change frees and
   restores, remove restores, add umbrellas skips, numbered from right, invalid input, other
   space); unit (map column of path cells); e2e (admin adds a walkway, staff map shows it).

## Acceptance
- Admin adds "position 10, lines 2–4": umbrellas 210, 310, 410 disappear, the map shows a path
  cell there in lines 2–4, line 1 unchanged, 209 and 211 keep their numbers.
- Admin moves it to position 12: 210, 310, 410 come back, 212, 312, 412 go.
- Admin adds a second walkway; removes one; each change shows in the activity list.
- Adding over an umbrella that was ever booked is refused and names it.
