# 0035. Booking-type badges on the map tiles, free counts only

- Status: Accepted (owner, 2026-12-03)
- Date: 2026-12-03
- Amends: [ADR 0031](0031-arturo-sera-themes.md) (status marks) and the day counts of
  [ADR 0016](0016-day-counts-and-search.md)
- Amended 2026-12-03 (owner): the line under the counts no longer counts check-ins; the key still
  names the arrived icon.
- Amended 2026-12-03 (owner): new places on the tile, see "Amendment: tile corners".
- Amended 2026-12-04 (owner): the one-day badge shows "G" (giornaliero), the season badge "S"
  (stagionale), instead of the sun and the star.

## Context
One-day and multi-day bookings looked the same on the map (P / B), so the desk could not see
who leaves today. The day counts showed "free / total" and the line under them used words
("Prenotati: 23"), which is slow to read in the sun.

## Decision
- Every occupied tile, in every theme, shows its **booking type** in the top-right corner, as a
  white badge with a near-black outline and icon, so it reads on any tile colour:
  - sun: one-day booking;
  - calendar with the **days left** counting the day shown (1 = last day): multi-day booking;
  - star: season pass. A day the holder gave back shows the star faded; a no-show nobody
    rebooked shows its booking's badge faded.
- The day's **status** sits left of the badge, in the tile's text colour: a person with a tick
  (checked in), a clock with a cross (no-show), or the booking's own hold time.
- Extras (ADR 0023) stay in the top-left corner. The number and name move down to make room.
- These replace the sun themes' letters P/B, S, ?, ✓ (ADR 0031). Tile colours do not change.
- The day counts show **free only** (an icon and a number). Screen readers and the tooltip keep
  "free / total"; stock over its limit keeps its amber warning.
- The line under the counts uses the same badges and icons with a number, counted as the tiles
  draw them (a rebooked tile with a no-show counts as a no-show, not a check-in). Tapping it opens a
  key that names each one (tablets have no hover, so a tooltip is not enough).

## Alternatives considered
- **Letters (G, S, a number)**: shorter to build, but the owner preferred icons.
- **A colour per booking type**: clashes with the tile colours (a rust badge on a red tile).
- **Dots that empty each day**: do not fit past four days.

## Consequences
- No data change: the badge comes from the booking's kind and end date.
- New staff learn the icons from the key under the counts.

## Amendment: tile corners (owner, 2026-12-03)
With the type, the status and the extras in one top row, the extras were cut to nothing on most
booked tiles. The marks now sit apart:
- The **booking type** sits above the top-right corner, over the empty right end of the line's
  label row, overlapping the tile by a few pixels. It takes nothing from inside the tile.
- **Checked in** and **no-show** sit on the right edge, halfway down, beside the number. The number
  and the name do not move. On sun tiles the icon is 12px, as on the plain tiles (was 16px), so
  it does not touch a three-digit number on a 64px tile.
- The **extras** (ADR 0023) keep the top edge on the left; a **hold time** sits on its right. A
  booking shows a hold time or a check-in, never both. A time on the hour is written short
  ("11h"); other times stay as they are ("10:30"). Screen readers still hear the full time.
- In Arturo and Sera, "+2L +2S" with a hold time still does not fit: the extras are cut ("+2…").
- On a map at its narrowest, a wide badge on a line's first tile can cover the end of a long
  label ("Fila 10"). Screen readers keep the line's name.

## Amendment: letters for one-day and season bookings (owner, 2026-12-04)
The one-day badge shows the letter "G" (giornaliero) in place of the sun icon, and the season
badge "S" (stagionale) in place of the star, on the tiles and in the key. Multi-day and jolly keep
their icons. The badge "S" sits over the corner; deckchair extras ("+S") sit on the top edge with
a sign and a count. Screen readers still hear the type in words.

