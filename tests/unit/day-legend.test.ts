// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DayLegend } from "@/app/(app)/day-legend";
import type { LegendCounts } from "@/lib/beach/tile-badge";

vi.mock("next-intl/server", () => ({
  getTranslations:
    async () =>
    (key: string, values: Record<string, number> = {}) =>
      `${key} ${Object.values(values).join(" ")}`.trim(),
}));

const NONE: LegendCounts = {
  day: 0,
  multiDay: 0,
  season: 0,
  released: 0,
  noShow: 0,
  jolly: 0,
};

async function show(counts: Partial<LegendCounts>) {
  return render(await DayLegend({ counts: { ...NONE, ...counts } }));
}

afterEach(cleanup);

describe("DayLegend", () => {
  it("shows a badge and a number for each kind on the day, in the tiles' order", async () => {
    await show({ day: 12, season: 8, noShow: 2 });
    const items = screen.getAllByTestId(/^legend-/);
    expect(items.map((el) => el.dataset.testid)).toEqual([
      "legend-day",
      "legend-season",
      "legend-noShow",
    ]);
    expect(items[0].querySelector("[aria-hidden]")?.textContent).toBe("G12");
    expect(items[0].querySelector("[data-kind=day]")).not.toBeNull();
  });

  it("does not count check-ins, but the key still names the arrived icon", async () => {
    await show({ day: 2 });
    expect(screen.queryByTestId("legend-checkedIn")).toBeNull();
    const names = [...screen.getByTestId("day-legend").querySelectorAll("li")].map(
      (li) => li.lastChild?.textContent,
    );
    expect(names).toContain("legendCheckedInName");
  });

  it("says each count in words for screen readers", async () => {
    await show({ multiDay: 4 });
    expect(screen.getByTestId("legend-multiDay").querySelector(".sr-only")?.textContent).toBe(
      "legendMultiDay 4",
    );
  });

  it("opens a key naming every badge, so tablets without hover can learn them", async () => {
    await show({ day: 1 });
    const legend = screen.getByTestId("day-legend");
    expect(legend.tagName).toBe("DETAILS");
    const names = [...legend.querySelectorAll("li")].map((li) => li.lastChild?.textContent);
    expect(names).toEqual([
      "legendDayName",
      "legendMultiDayName",
      "legendSeasonName",
      "legendReleasedName",
      "legendCheckedInName",
      "legendNoShowName",
      "legendJollyName",
    ]);
  });

  it("shows nothing on an empty day", async () => {
    const { container } = await show({});
    expect(container.innerHTML).toBe("");
  });
});
