# 0033. Umbrella numbering from the right, per beach space

- Status: Proposed (owner request, 2026-12-01)
- Date: 2026-12-01
- Amends: [ADR 0004](0004-booking-model.md) (position counts from the left)

## Context
- ADR 0004 counts positions from the left when facing the sea, and the map draws position 1 in
  the leftmost column. At the club, numbers in a line run from right to left: umbrella 101 is the
  rightmost one facing the sea.
- Umbrella numbers are stored per spot and bookings point at spots, so renumbering existing
  umbrellas would rewrite every booking's meaning. Only where position 1 sits needs to change.

## Decision
- Each beach space has a numbering direction, `area.numbered_from_right` (boolean, default
  `false`, so existing spaces keep drawing as today). Admin › Impostazioni spiaggia sets it per
  space; the change is logged in the activity list with the space and the old and new direction.
- When it is on, position 1 is the **rightmost** spot facing the sea, and the map (staff map and
  admin layout editor) draws position *p* in column `columns − p + 1`. Gaps stay visible.
- Nothing else changes: stored positions and numbers, quick-book suggestions, adjacency and
  "first free" all keep working on positions, which stay contiguous in either direction. "Add
  umbrellas" adds them at the far end of the line: on the left when numbered from the right.
- Keyboard and screen-reader order follow the numbers (position 1 first), not the screen side:
  on a space numbered from the right, Tab moves right to left. Accepted trade-off, as staff read
  the line in number order.
- Quick-book "leftmost" ([ADR 0012](0012-quick-book.md)) means lowest position, so on such a
  space suggestions start from the right.

## Alternatives considered
- **Renumber the umbrellas** (swap positions or numbers): changes what existing bookings mean.
- **One setting for the whole venue**: simpler, but the club has two spaces and they need not
  run the same way; per space costs one column.
- **CSS `direction: rtl` on the grid**: mirrors columns for free, but also flips text direction
  inside tiles (names, ellipsis), so the column is computed instead.
