// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../messages/en.json";
import { BeachMap } from "@/components/beach-map";
import type { WalkwaySpan } from "@/lib/beach/walkway-cells";

// Walkways (ADR 0034): a sand cell in the column of the position it takes, in its lines only.

const spot = (line: number, position: number) => ({
  id: line * 100 + position,
  number: line * 100 + position,
  position,
  kind: "umbrella" as const,
  includedSunbeds: 2,
  maxSunbeds: 4,
  jolly: false,
});

/** Line 1 has positions 1–4; lines 2 and 3 skip position 3 for the walkway. */
const lines = [
  { number: 1, spots: [1, 2, 3, 4].map((p) => spot(1, p)) },
  { number: 2, spots: [1, 2, 4].map((p) => spot(2, p)) },
  { number: 3, spots: [1, 2, 4].map((p) => spot(3, p)) },
];

function renderMap(walkways: WalkwaySpan[], numberedFromRight = false) {
  const map = createElement(BeachMap, {
    areaName: "Main",
    lines,
    walkways,
    numberedFromRight,
    viewOf: () => "free" as const,
    captionOf: () => undefined,
    onSpotClick: () => {},
  });
  render(createElement(NextIntlClientProvider, { locale: "en", messages } as never, map));
}

afterEach(cleanup);

const cells = () =>
  screen.queryAllByTestId("walkway").map((el) => ({
    line: el.closest("section")?.getAttribute("aria-label"),
    column: el.style.gridColumn,
  }));

describe("BeachMap walkways", () => {
  it("draws a cell in the walkway's column for each of its lines", () => {
    renderMap([{ position: 3, fromLine: 2, toLine: 3 }]);
    expect(cells()).toEqual([
      { line: "Line 2", column: "3" },
      { line: "Line 3", column: "3" },
    ]);
  });

  it("mirrors the column when the space is numbered from the right", () => {
    renderMap([{ position: 3, fromLine: 2, toLine: 2 }], true);
    expect(cells()).toEqual([{ line: "Line 2", column: "2" }]);
  });

  it("widens the map for a walkway past the last umbrella", () => {
    renderMap([{ position: 6, fromLine: 1, toLine: 1 }], true);
    expect(cells()).toEqual([{ line: "Line 1", column: "1" }]);
  });

  it("hides the cells from screen readers and the keyboard", () => {
    renderMap([{ position: 3, fromLine: 2, toLine: 3 }]);
    for (const cell of screen.getAllByTestId("walkway")) {
      expect(cell.getAttribute("aria-hidden")).toBe("true");
      expect(cell.querySelector("button, a, [tabindex]")).toBeNull();
    }
  });

  it("draws nothing without walkways", () => {
    renderMap([]);
    expect(cells()).toEqual([]);
  });
});
