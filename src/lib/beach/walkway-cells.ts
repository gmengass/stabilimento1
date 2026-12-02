import type { Kysely } from "kysely";
import type { DB } from "@/db/types";

/** A walkway: one position, from one line to another, both included (ADR 0034). */
export interface WalkwaySpan {
  position: number;
  fromLine: number;
  toLine: number;
}

/** One cell of a beach space's grid: a line and a position in it. */
export interface Cell {
  line: number;
  position: number;
}

/** The cells a walkway covers, line by line. */
export function cellsOf(span: WalkwaySpan): Cell[] {
  return Array.from({ length: span.toLine - span.fromLine + 1 }, (_, i) => ({
    line: span.fromLine + i,
    position: span.position,
  }));
}

/** Cells in `a` that are not in `b`. */
export function cellsMinus(a: Cell[], b: Cell[]): Cell[] {
  const inB = new Set(b.map((c) => `${c.line}:${c.position}`));
  return a.filter((c) => !inB.has(`${c.line}:${c.position}`));
}

/** True when the two walkways share a cell. */
export function overlaps(a: WalkwaySpan, b: WalkwaySpan): boolean {
  return a.position === b.position && a.fromLine <= b.toLine && b.fromLine <= a.toLine;
}

/** True when a walkway covers this line at this position. */
export function covers(walkways: WalkwaySpan[], line: number, position: number): boolean {
  return walkways.some((w) => w.position === position && w.fromLine <= line && line <= w.toLine);
}

/** The next `count` positions after `last` that no walkway covers. */
export function nextFreePositions(last: number, count: number, covered: Set<number>): number[] {
  const positions: number[] = [];
  for (let p = last + 1; positions.length < count; p++) {
    if (!covered.has(p)) positions.push(p);
  }
  return positions;
}

/** Positions covered by a walkway in one line of a beach space. */
export async function coveredPositions(
  db: Kysely<DB>,
  areaId: number,
  line: number,
): Promise<Set<number>> {
  const rows = await db
    .selectFrom("walkway")
    .select("position")
    .where("area_id", "=", areaId)
    .where("from_line", "<=", line)
    .where("to_line", ">=", line)
    .execute();
  return new Set(rows.map((r) => r.position));
}
