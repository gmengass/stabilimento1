// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../messages/en.json";
import { BeachMap, type SpotView } from "@/components/beach-map";
import type { KindBadge, TileStatus } from "@/lib/beach/tile-badge";

// Booking type top right, the day's status left of it, extras top left (ADR 0035).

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
    expect(multi.querySelector("[data-testid=days-left]")?.textContent).toBe("3");
    expect(season.querySelector("[data-testid=tile-kind]")?.getAttribute("data-kind")).toBe(
      "season",
    );
  });

  it("puts the status left of the type and the extras on the other side", () => {
    const [tile] = renderMap([
      { view: "checkedIn", kind: { type: "day" }, status: { type: "checkedIn" } },
    ]);
    const marks = [...tile.querySelectorAll("[data-testid^=tile-]")].map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(marks).toEqual(["tile-extras", "tile-status", "tile-kind"]);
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
