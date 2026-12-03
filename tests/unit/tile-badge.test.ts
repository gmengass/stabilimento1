import { describe, expect, it } from "vitest";
import {
  kindBadge,
  legendCounts,
  tileKind,
  tileStatus,
  type DayTiles,
} from "@/lib/beach/tile-badge";

// Booking-type badges (ADR 0035).

describe("kindBadge", () => {
  it("shows a sun for a one-day booking", () => {
    expect(kindBadge({ kind: "day", endDate: "2093-07-10" }, "2093-07-10")).toEqual({
      type: "day",
    });
  });

  it("shows a star for a season pass", () => {
    expect(kindBadge({ kind: "season", endDate: "2093-09-30" }, "2093-07-10")).toEqual({
      type: "season",
    });
  });

  it.each([
    ["2093-07-08", 5],
    ["2093-07-11", 2],
    ["2093-07-12", 1],
  ])("on %s a multi-day booking ending 12 July has %i days left", (date, daysLeft) => {
    expect(kindBadge({ kind: "multi_day", endDate: "2093-07-12" }, date)).toEqual({
      type: "multiDay",
      daysLeft,
    });
  });

  it("counts across a month end", () => {
    expect(kindBadge({ kind: "multi_day", endDate: "2093-08-02" }, "2093-07-30")).toEqual({
      type: "multiDay",
      daysLeft: 4,
    });
  });

  it("never shows fewer than 1 day left (a day shown after the booking's end)", () => {
    expect(kindBadge({ kind: "multi_day", endDate: "2093-07-12" }, "2093-07-14")).toEqual({
      type: "multiDay",
      daysLeft: 1,
    });
  });
});

const DATE = "2093-07-10";
const TODAY = "2093-07-01";
const booking = (kind: "day" | "multi_day" | "season", more = {}) => ({
  kind,
  endDate: kind === "season" ? "2093-09-30" : "2093-07-12",
  checkedIn: false,
  holdUntil: null as string | null,
  ...more,
});
const tiles = (more: Partial<DayTiles>): DayTiles => ({
  occupancy: {},
  released: {},
  noShows: {},
  jolly: new Set(),
  ...more,
});

describe("tileKind", () => {
  it("shows the booking on the tile", () => {
    expect(tileKind(1, tiles({ occupancy: { 1: booking("multi_day") } }), DATE)).toEqual({
      badge: { type: "multiDay", daysLeft: 3 },
      occupied: true,
    });
  });

  it("shows the season star of a day the holder gave back, on a free tile", () => {
    expect(tileKind(1, tiles({ released: { 1: booking("season") } }), DATE)).toEqual({
      badge: { type: "season" },
      occupied: false,
    });
  });

  it("shows a no-show's own badge on a free tile", () => {
    expect(tileKind(1, tiles({ noShows: { 1: booking("day") } }), DATE)).toEqual({
      badge: { type: "day" },
      occupied: false,
    });
  });

  it("shows the new booking when a released or no-show day was rebooked", () => {
    const rebooked = tiles({
      occupancy: { 1: booking("day") },
      released: { 1: booking("season") },
      noShows: { 2: booking("day") },
    });
    expect(tileKind(1, rebooked, DATE)?.badge).toEqual({ type: "day" });
  });

  it("shows the joker on a free jolly, and the booking on one that still holds it", () => {
    const shown = tiles({ occupancy: { 2: booking("day") }, jolly: new Set([1, 2]) });
    expect(tileKind(1, shown, DATE)).toEqual({ badge: { type: "jolly" }, occupied: false });
    expect(tileKind(2, shown, DATE)?.badge).toEqual({ type: "day" });
  });

  it("shows nothing on a free tile", () => {
    expect(tileKind(1, tiles({}), DATE)).toBeUndefined();
  });
});

describe("tileStatus", () => {
  it("puts a no-show before the check-in of the booking that took its place", () => {
    const shown = tiles({
      occupancy: { 1: booking("day", { checkedIn: true }) },
      noShows: { 1: booking("day") },
    });
    expect(tileStatus(1, shown, DATE, TODAY)).toEqual({
      status: { type: "noShow" },
      occupied: true,
    });
  });

  it("shows a no-show on a free tile", () => {
    expect(tileStatus(1, tiles({ noShows: { 1: booking("day") } }), DATE, TODAY)).toEqual({
      status: { type: "noShow" },
      occupied: false,
    });
  });

  it("shows nothing but the joker on a free jolly, even after a no-show", () => {
    const shown = tiles({ noShows: { 1: booking("day") }, jolly: new Set([1]) });
    expect(tileStatus(1, shown, DATE, TODAY)).toBeUndefined();
    expect(legendCounts(shown, DATE, TODAY)).toMatchObject({ jolly: 1, noShow: 0 });
  });

  it("shows a check-in", () => {
    const shown = tiles({ occupancy: { 1: booking("day", { checkedIn: true }) } });
    expect(tileStatus(1, shown, DATE, TODAY)?.status).toEqual({ type: "checkedIn" });
  });

  it("shows a booking's own hold time from today on, never for a season pass", () => {
    const held = (kind: "day" | "season") =>
      tiles({ occupancy: { 1: booking(kind, { holdUntil: "10:30" }) } });
    expect(tileStatus(1, held("day"), DATE, TODAY)?.status).toEqual({
      type: "hold",
      time: "10:30",
    });
    expect(tileStatus(1, held("day"), TODAY, TODAY)?.status.type).toBe("hold");
    expect(tileStatus(1, held("day"), "2093-06-30", TODAY)).toBeUndefined();
    expect(tileStatus(1, held("season"), DATE, TODAY)).toBeUndefined();
  });
});

describe("legendCounts", () => {
  it("counts umbrellas as the tiles draw them", () => {
    const day = tiles({
      occupancy: {
        1: booking("day", { checkedIn: true }),
        2: booking("day"),
        3: booking("multi_day", { checkedIn: true }),
        4: booking("season"),
        5: booking("day", { checkedIn: true }),
      },
      released: { 6: booking("season"), 7: booking("season"), 4: booking("season") },
      noShows: { 5: booking("day"), 8: booking("multi_day") },
    });
    expect(legendCounts(day, DATE, TODAY)).toEqual({
      day: 3,
      multiDay: 1,
      season: 1,
      released: 2,
      checkedIn: 2,
      noShow: 2,
      jolly: 0,
    });
  });

  it("counts a free jolly, not one that still holds a booking", () => {
    const day = tiles({ occupancy: { 1: booking("day") }, jolly: new Set([1, 2, 3]) });
    expect(legendCounts(day, DATE, TODAY)).toMatchObject({ day: 1, jolly: 2 });
  });
});
