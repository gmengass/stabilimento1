import { describe, expect, it } from "vitest";
import { kindBadge, legendCounts } from "@/lib/beach/tile-badge";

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

describe("legendCounts", () => {
  it("counts umbrellas per booking type, check-ins and the free released and no-show days", () => {
    const occupants = [
      { kind: "day" as const, checkedIn: true },
      { kind: "day" as const, checkedIn: false },
      { kind: "multi_day" as const, checkedIn: true },
      { kind: "season" as const, checkedIn: false },
    ];
    expect(legendCounts(occupants, 3, 1)).toEqual({
      day: 2,
      multiDay: 1,
      season: 1,
      released: 3,
      checkedIn: 2,
      noShow: 1,
    });
  });
});
