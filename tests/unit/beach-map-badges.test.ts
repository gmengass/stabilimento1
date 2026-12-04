// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../messages/en.json";
import { BeachMap, type SpotView } from "@/components/beach-map";
import { shortTime } from "@/components/tile-badges";
import type { KindBadge, TileStatus } from "@/lib/beach/tile-badge";

// Extras and a hold time on the top edge, the type over the top-right corner, check-in and
// no-show on the right edge (ADR 0035).

const spot = (position: number) => ({
  id: 100 + position,
  number: 100 + position,
  position,
  kind: "umbrella" as const,
  includedSunbeds: 2,
  maxSunbeds: 4,
  jolly: false,
});

interface Tile {
  view: SpotView;
  kind?: KindBadge;
  status?: TileStatus;
}

function renderMap(tiles: Tile[]) {
  const lines = [{ number: 1, spots: tiles.map((_, i) => spot(i + 1)) }];
  const of = (s: { position: number }) => tiles[s.position - 1];
  const map = createElement(BeachMap, {
    areaName: "Main",
    lines,
    viewOf: (s) => of(s).view,
    captionOf: () => "Rossi",
    kindOf: (s) => {
      const kind = of(s).kind;
      return kind && { badge: kind, label: `kind ${kind.type}` };
    },
    statusOf: (s) => {
      const status = of(s).status;
      return status && { status, label: `status ${status.type}` };
    },
    extrasOf: () => ({ text: "+L", label: "1 more sunbed" }),
    onSpotClick: () => {},
  });
  render(createElement(NextIntlClientProvider, { locale: "en", messages } as never, map));
  return screen.getAllByRole("button");
}

afterEach(cleanup);

describe("BeachMap booking-type badges", () => {
  it("shows the type of each booking, with the days left on a multi-day one", () => {
    const [day, multi, season] = renderMap([
      { view: "booked", kind: { type: "day" } },
      { view: "booked", kind: { type: "multiDay", daysLeft: 3 } },
      { view: "season", kind: { type: "season" } },
    ]);
    expect(day.querySelector("[data-testid=tile-kind]")?.getAttribute("data-kind")).toBe("day");
    expect(day.querySelector("[data-testid=tile-kind]")?.textContent).toBe("G");
    expect(multi.querySelector("[data-testid=days-left]")?.textContent).toBe("3");
    expect(season.querySelector("[data-testid=tile-kind]")?.getAttribute("data-kind")).toBe(
      "season",
    );
    expect(season.querySelector("[data-testid=tile-kind]")?.textContent).toBe("S");
  });

  it("puts the extras and a hold time on the top edge, the type above the corner", () => {
    const [tile] = renderMap([
      { view: "booked", kind: { type: "day" }, status: { type: "hold", time: "11:00" } },
    ]);
    const top = tile.querySelector("[data-testid=tile-extras]")!.parentElement!;
    const marks = [...top.querySelectorAll("[data-testid^=tile-]")].map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(marks).toEqual(["tile-extras", "tile-status"]);
    const corner = tile.querySelector("[data-testid=tile-kind]")!.parentElement!;
    expect(corner.className).toContain("bottom-[calc(100%-4px)]");
    expect(corner.className).toContain("-right-0.5");
  });

  it.each(["checkedIn", "noShow"] as const)(
    "keeps a %s mark off the top edge, on the right edge beside the number",
    (type) => {
      const [tile] = renderMap([{ view: "booked", kind: { type: "day" }, status: { type } }]);
      const top = tile.querySelector("[data-testid=tile-extras]")!.parentElement!;
      const status = tile.querySelector("[data-testid=tile-status]")!;
      expect(top.contains(status)).toBe(false);
      expect(status.parentElement?.className).toContain("top-1/2");
      expect(status.parentElement?.className).toContain("right-0.5");
    },
  );

  it("writes a hold time on the hour short", () => {
    const [tile] = renderMap([
      { view: "booked", kind: { type: "day" }, status: { type: "hold", time: "11:00" } },
    ]);
    expect(tile.querySelector("[data-testid=tile-status]")?.textContent).toBe("11h");
    expect(tile.querySelector(".sr-only")?.textContent).toContain("status hold");
  });

  it.each([
    ["09:00", "9h"],
    ["10:30", "10:30"],
    ["12:05", "12:05"],
  ])("shortTime(%s) is %s", (time, short) => {
    expect(shortTime(time)).toBe(short);
  });

  it("shows a booking's own hold time as text", () => {
    const [tile] = renderMap([
      { view: "booked", kind: { type: "day" }, status: { type: "hold", time: "10:30" } },
    ]);
    expect(tile.querySelector("[data-testid=tile-status]")?.textContent).toBe("10:30");
  });

  it.each(["free", "released", "noShow", "selected"] as const)(
    "fades the badge on a %s tile: its booking left it",
    (view) => {
      const [tile] = renderMap([{ view, kind: { type: "season" } }]);
      expect(tile.querySelector("[data-testid=tile-kind]")?.className).toContain("opacity-50");
    },
  );

  it.each(["booked", "checkedIn", "season", "open"] as const)(
    "does not fade the badge on a %s tile",
    (view) => {
      const [tile] = renderMap([{ view, kind: { type: "day" } }]);
      expect(tile.querySelector("[data-testid=tile-kind]")?.className).not.toContain("opacity");
    },
  );

  it("hides the marks from screen readers and says them in words", () => {
    const [tile] = renderMap([
      { view: "booked", kind: { type: "day" }, status: { type: "checkedIn" } },
    ]);
    for (const mark of tile.querySelectorAll("[data-testid^=tile-]"))
      expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(tile.querySelector(".sr-only")?.textContent).toContain("kind day");
    expect(tile.querySelector(".sr-only")?.textContent).toContain("status checkedIn");
  });

  it("draws a free jolly's hat large in the name's place, not in the corner", () => {
    const [tile] = renderMap([{ view: "jolly", kind: { type: "jolly" } }]);
    const marks = tile.querySelectorAll("[data-testid=tile-kind]");
    expect(marks).toHaveLength(1);
    expect(marks[0].getAttribute("data-kind")).toBe("jolly");
    expect(marks[0].closest(".absolute")).toBeNull();
  });

  it("draws nothing for a free tile", () => {
    const [tile] = renderMap([{ view: "free" }]);
    expect(tile.querySelector("[data-testid=tile-kind]")).toBeNull();
    expect(tile.querySelector("[data-testid=tile-status]")).toBeNull();
  });
});
