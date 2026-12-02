import { describe, expect, it } from "vitest";
import {
  cellsMinus,
  cellsOf,
  covers,
  nextFreePositions,
  overlaps,
} from "@/lib/beach/walkway-cells";

const span = (position: number, fromLine: number, toLine: number) => ({
  position,
  fromLine,
  toLine,
});

describe("walkway cells (ADR 0034)", () => {
  it("covers one position in each of its lines", () => {
    expect(cellsOf(span(10, 2, 4))).toEqual([
      { line: 2, position: 10 },
      { line: 3, position: 10 },
      { line: 4, position: 10 },
    ]);
  });

  it("finds the cells a change frees and the cells it takes", () => {
    const before = cellsOf(span(10, 2, 4));
    const after = cellsOf(span(10, 3, 5));
    expect(cellsMinus(before, after)).toEqual([{ line: 2, position: 10 }]);
    expect(cellsMinus(after, before)).toEqual([{ line: 5, position: 10 }]);
  });

  it("overlaps only on the same position with shared lines", () => {
    expect(overlaps(span(10, 2, 3), span(10, 3, 4))).toBe(true);
    expect(overlaps(span(10, 2, 3), span(10, 4, 5))).toBe(false);
    expect(overlaps(span(10, 2, 4), span(11, 2, 4))).toBe(false);
  });

  it("tells whether a cell is covered", () => {
    const walkways = [span(10, 2, 4), span(5, 1, 1)];
    expect(covers(walkways, 3, 10)).toBe(true);
    expect(covers(walkways, 1, 10)).toBe(false);
    expect(covers(walkways, 1, 5)).toBe(true);
  });

  it("hands out the next positions, skipping covered ones", () => {
    expect(nextFreePositions(12, 2, new Set([13]))).toEqual([14, 15]);
    expect(nextFreePositions(0, 3, new Set())).toEqual([1, 2, 3]);
  });
});
