// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../messages/en.json";
import { BeachMap } from "@/components/beach-map";

// ADR 0033: numbered from the right, tiles come in descending columns. Each sits in row 1 of its
// line's grid, or auto-placement wraps every tile onto a new row.

const spot = (position: number) => ({
  id: position,
  number: 100 + position,
  position,
  kind: "umbrella" as const,
  includedSunbeds: 2,
  maxSunbeds: 4,
  jolly: false,
});

afterEach(cleanup);

describe("BeachMap rows", () => {
  it.each([false, true])(
    "keeps a line, walkway included, on one grid row (numbered from right: %s)",
    (fromRight) => {
      const map = createElement(BeachMap, {
        areaName: "Main",
        lines: [{ number: 1, spots: [1, 2, 3].map(spot) }],
        numberedFromRight: fromRight,
        walkways: [{ position: 4, fromLine: 1, toLine: 1 }],
        viewOf: () => "free" as const,
        captionOf: () => undefined,
        onSpotClick: () => {},
      });
      render(createElement(NextIntlClientProvider, { locale: "en", messages } as never, map));
      const items = screen.getByTestId("beach-map").querySelectorAll("ol > li");
      expect([...items].map((li) => (li as HTMLElement).style.gridRow)).toEqual([
        "1",
        "1",
        "1",
        "1",
      ]);
    },
  );
});
