import type { BookingKind } from "@/db/types";
import { daysBetween } from "@/i18n/format";

/** How a spot looks on the map for the chosen date. */
export type SpotView =
  | "free"
  | "jolly"
  | "released"
  | "noShow"
  | "selected"
  | "booked"
  | "checkedIn"
  | "season"
  | "open";

/** The booking type a tile shows in its top-right corner (ADR 0035). */
export type KindBadge =
  | { type: "day" }
  | { type: "multiDay"; daysLeft: number }
  | { type: "season" }
  /** Not a booking: a spare umbrella kept free (ADR 0036). */
  | { type: "jolly" };

/** The day's status shown left of the badge (ADR 0035). */
export type TileStatus =
  { type: "checkedIn" } | { type: "noShow" } | { type: "hold"; time: string };

/** A multi-day booking counts its days left from `date`, the day shown: 1 is its last day. */
export function kindBadge(
  booking: { kind: BookingKind; endDate: string },
  date: string,
): KindBadge {
  if (booking.kind === "season") return { type: "season" };
  if (booking.kind === "day") return { type: "day" };
  return { type: "multiDay", daysLeft: Math.max(1, daysBetween(date, booking.endDate) + 1) };
}

/** What the map knows about a spot on the day shown: its booking, or one that left it free. */
type BookingOnTile = {
  kind: BookingKind;
  endDate: string;
  checkedIn: boolean;
  holdUntil: string | null;
};
export interface DayTiles<B extends BookingOnTile = BookingOnTile> {
  occupancy: Record<number, B>;
  released: Record<number, B>;
  noShows: Record<number, B>;
  /** Spots marked jolly (ADR 0036). */
  jolly: ReadonlySet<number>;
}

/**
 * The badge of the booking on the tile, or, faded on a free tile, of the booking that left it: a
 * day the pass holder gave back, a no-show nobody rebooked. A free jolly shows the joker
 * (ADR 0036). `occupied` says which.
 */
export function tileKind(
  spotId: number,
  tiles: DayTiles,
  date: string,
): { badge: KindBadge; occupied: boolean } | undefined {
  const occupant = tiles.occupancy[spotId];
  if (!occupant && tiles.jolly.has(spotId)) return { badge: { type: "jolly" }, occupied: false };
  const booking = occupant ?? tiles.released[spotId] ?? tiles.noShows[spotId];
  return booking && { badge: kindBadge(booking, date), occupied: Boolean(occupant) };
}

/**
 * The day's status: a no-show first (also on a rebooked tile), then the check-in, then a booking's
 * own hold time from today on. Season passes are never held.
 */
export function tileStatus(
  spotId: number,
  tiles: DayTiles,
  date: string,
  today: string,
): { status: TileStatus; occupied: boolean } | undefined {
  const occupant = tiles.occupancy[spotId];
  const occupied = Boolean(occupant);
  // A free jolly shows only the joker: whoever left it free no longer matters (ADR 0036).
  if (!occupant && tiles.jolly.has(spotId)) return undefined;
  if (tiles.noShows[spotId]) return { status: { type: "noShow" }, occupied };
  if (!occupant) return undefined;
  if (occupant.checkedIn) return { status: { type: "checkedIn" }, occupied };
  if (occupant.holdUntil && occupant.kind !== "season" && date >= today)
    return { status: { type: "hold", time: occupant.holdUntil }, occupied };
  return undefined;
}

/** Umbrellas per badge and status for the line under the day counts, as the tiles draw them. */
export interface LegendCounts {
  day: number;
  multiDay: number;
  season: number;
  released: number;
  checkedIn: number;
  noShow: number;
  jolly: number;
}

export function legendCounts(tiles: DayTiles, date: string, today: string): LegendCounts {
  const counts: LegendCounts = {
    day: 0,
    multiDay: 0,
    season: 0,
    released: 0,
    checkedIn: 0,
    noShow: 0,
    jolly: 0,
  };
  const ids = new Set([
    ...[tiles.occupancy, tiles.released, tiles.noShows].flatMap((m) => Object.keys(m).map(Number)),
    ...tiles.jolly,
  ]);
  for (const id of ids) {
    const kind = tileKind(id, tiles, date);
    if (kind?.occupied || kind?.badge.type === "jolly") counts[kind.badge.type] += 1;
    else if (tiles.released[id]) counts.released += 1;
    const status = tileStatus(id, tiles, date, today)?.status.type;
    if (status === "checkedIn" || status === "noShow") counts[status] += 1;
  }
  return counts;
}
