import { describe, expect, it } from "vitest";
import { gridColumnOf } from "@/lib/beach/columns";

describe("gridColumnOf (ADR 0033)", () => {
  it("puts a position in its own column when numbered from the left", () => {
    expect([1, 2, 18].map((p) => gridColumnOf(p, 18, false))).toEqual([1, 2, 18]);
  });

  it("mirrors positions when numbered from the right, so position 1 is the last column", () => {
    expect([1, 2, 18].map((p) => gridColumnOf(p, 18, true))).toEqual([18, 17, 1]);
  });

  it("keeps a gap visible on a shorter line, measured from the right", () => {
    // A line with positions 1, 2 and 5 in a 6-column map: 1 and 2 hug the right edge.
    expect([1, 2, 5].map((p) => gridColumnOf(p, 6, true))).toEqual([6, 5, 2]);
  });

  it("handles a single column", () => {
    expect(gridColumnOf(1, 1, true)).toBe(1);
  });
});
