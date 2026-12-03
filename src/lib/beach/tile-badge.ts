import type { BookingKind } from "@/db/types";
import { daysBetween } from "@/i18n/format";

/** How a spot looks on the map for the chosen date. */
export type SpotView =
  "free" | "released" | "noShow" | "selected" | "booked" | "checkedIn" | "season" | "open";

/** The booking type a tile shows in its top-right corner (ADR 0035). */
export type KindBadge =
  { type: "day" } | { type: "multiDay"; daysLeft: number } | { type: "season" };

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

/** Umbrellas per badge for the line under the day counts. */
export interface LegendCounts {
  day: number;
  multiDay: number;
  season: number;
  released: number;
  checkedIn: number;
  noShow: number;
}

export function legendCounts(
  occupants: { kind: BookingKind; checkedIn: boolean }[],
  freeReleased: number,
  freeNoShows: number,
): LegendCounts {
  const of = (kind: BookingKind) => occupants.filter((o) => o.kind === kind).length;
  return {
    day: of("day"),
    multiDay: of("multi_day"),
    season: of("season"),
    released: freeReleased,
    checkedIn: occupants.filter((o) => o.checkedIn).length,
    noShow: freeNoShows,
  };
}
