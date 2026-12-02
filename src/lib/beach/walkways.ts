import type { Kysely } from "kysely";
import { z } from "zod";
import type { DB } from "@/db/types";
import { edit, id, type EditError, type Tx } from "./edit";
import { defaultSpotNumber } from "./layout";
import { MAX_LINES, MAX_UMBRELLAS_PER_LINE, MAX_WALKWAYS } from "./limits";
import { cellsMinus, cellsOf, overlaps, type Cell, type WalkwaySpan } from "./walkway-cells";

export type WalkwayResult =
  | {
      ok: true;
      areaName: string;
      /** The walkway before the change; null when it was added. */
      from: WalkwaySpan | null;
      /** The walkway after the change; null when it was removed. */
      to: WalkwaySpan | null;
      /** Umbrellas taken away from the cells it now covers. */
      removed: number[];
      /** Umbrellas put back in the cells it freed. */
      restored: number[];
    }
  | { ok: false; error: EditError; blocked?: number[] };

type Failure = Extract<WalkwayResult, { ok: false }>;
type Change = { ok: true; removed: number[]; restored: number[] } | Failure;

const spanSchema = z
  .object({
    position: z.coerce.number().int().min(1).max(MAX_UMBRELLAS_PER_LINE),
    fromLine: z.coerce.number().int().min(1).max(MAX_LINES),
    toLine: z.coerce.number().int().min(1).max(MAX_LINES),
  })
  .refine((s) => s.fromLine <= s.toLine);

const addSchema = z.object({ areaId: id }).and(spanSchema);
const updateSchema = z.object({ areaId: id, walkwayId: id }).and(spanSchema);
const removeSchema = z.object({ areaId: id, walkwayId: id });

const failWith = (error: EditError, blocked?: number[]): Failure =>
  blocked ? { ok: false, error, blocked } : { ok: false, error };

async function areaName(tx: Tx, areaId: number): Promise<string> {
  const area = await tx
    .selectFrom("area")
    .select("name")
    .where("id", "=", areaId)
    .executeTakeFirstOrThrow();
  return area.name;
}

async function walkwaysOf(tx: Tx, areaId: number): Promise<(WalkwaySpan & { id: number })[]> {
  return tx
    .selectFrom("walkway")
    .select(["id", "position", "from_line as fromLine", "to_line as toLine"])
    .where("area_id", "=", areaId)
    .execute();
}

/** Why the span can't go in this space next to its other walkways, if it can't. */
async function refuseSpan(
  tx: Tx,
  areaId: number,
  span: WalkwaySpan,
  others: WalkwaySpan[],
): Promise<EditError | null> {
  const lines = await tx
    .selectFrom("area_line")
    .select("number")
    .where("area_id", "=", areaId)
    .execute();
  const numbers = new Set(lines.map((l) => l.number));
  if (!numbers.has(span.fromLine) || !numbers.has(span.toLine)) return "noSuchLine";
  if (others.some((o) => overlaps(o, span))) return "walkwayOverlap";
  return null;
}

/** The umbrellas in these cells of the space, with their numbers. */
async function spotsIn(tx: Tx, areaId: number, cells: Cell[]) {
  if (cells.length === 0) return [];
  return tx
    .selectFrom("spot")
    .innerJoin("area_line", "area_line.id", "spot.line_id")
    .select(["spot.id", "spot.number"])
    .where("spot.area_id", "=", areaId)
    .where((eb) =>
      eb.or(
        cells.map((c) =>
          eb.and([eb("area_line.number", "=", c.line), eb("spot.position", "=", c.position)]),
        ),
      ),
    )
    .forUpdate()
    .execute();
}

/**
 * Takes the umbrellas out of the cells a walkway now covers. Refused, naming them, if any was
 * ever booked: bookings keep their history (ADR 0034).
 */
async function cover(tx: Tx, areaId: number, cells: Cell[]): Promise<Change> {
  const spots = await spotsIn(tx, areaId, cells);
  if (spots.length === 0) return { ok: true, removed: [], restored: [] };
  const ids = spots.map((s) => s.id);
  const booked = await tx
    .selectFrom("booking_spot")
    .select("spot_id")
    .distinct()
    .where("spot_id", "in", ids)
    .execute();
  if (booked.length > 0) {
    const bookedIds = new Set(booked.map((b) => b.spot_id));
    const blocked = spots.filter((s) => bookedIds.has(s.id)).map((s) => s.number);
    return failWith(
      "hasBookings",
      blocked.sort((a, b) => a - b),
    );
  }
  await tx.deleteFrom("spot").where("id", "in", ids).execute();
  return { ok: true, removed: spots.map((s) => s.number).sort((a, b) => a - b), restored: [] };
}

/** Each line of the space: its id and its last umbrella's position (0 when it has none). */
async function lineEnds(
  tx: Tx,
  areaId: number,
): Promise<Map<number, { id: number; last: number }>> {
  const rows = await tx
    .selectFrom("area_line")
    .leftJoin("spot", "spot.line_id", "area_line.id")
    .select(["area_line.id", "area_line.number", (eb) => eb.fn.max("spot.position").as("last")])
    .where("area_line.area_id", "=", areaId)
    .groupBy(["area_line.id", "area_line.number"])
    .execute();
  return new Map(rows.map((r) => [r.number, { id: r.id, last: r.last ?? 0 }]));
}

/**
 * Puts a default umbrella back in each freed cell that lies inside its line, or right after its
 * last umbrella (a walkway at the end of a line took that one), when that number is still free in
 * the space. `ends` is measured before the change. Answers the numbers put back (ADR 0034).
 */
async function restore(
  tx: Tx,
  areaId: number,
  cells: Cell[],
  ends: Map<number, { id: number; last: number }>,
): Promise<number[]> {
  const restored: number[] = [];
  for (const cell of cells) {
    const line = ends.get(cell.line);
    if (!line || line.last === 0 || cell.position > line.last + 1) continue;
    const number = defaultSpotNumber(cell.line, cell.position);
    const taken = await tx
      .selectFrom("spot")
      .select("id")
      .where("area_id", "=", areaId)
      .where((eb) =>
        eb.or([
          eb("number", "=", number),
          eb.and([eb("line_id", "=", line.id), eb("position", "=", cell.position)]),
        ]),
      )
      .executeTakeFirst();
    if (taken) continue;
    await tx
      .insertInto("spot")
      .values({ area_id: areaId, line_id: line.id, position: cell.position, number })
      .execute();
    restored.push(number);
  }
  return restored;
}

type Changed = Omit<Extract<WalkwayResult, { ok: true }>, "areaName">;

/**
 * Runs one walkway change inside the venue lock (`edit`). Every refusal comes before the first
 * write, so a refused change has written nothing.
 */
async function walkwayEdit(
  db: Kysely<DB>,
  areaId: number,
  change: (tx: Tx, areaId: number) => Promise<Changed | Failure>,
): Promise<WalkwayResult> {
  let result: WalkwayResult | undefined;
  const outcome = await edit(db, areaId, async (tx, area) => {
    const changed = await change(tx, area);
    result = changed.ok ? { ...changed, areaName: await areaName(tx, area) } : changed;
    return changed.ok ? { ok: true } : { ok: false, error: changed.error };
  });
  if (outcome.ok) return result!;
  return result && !result.ok ? result : failWith(outcome.error);
}

/** Adds a walkway to a beach space, taking the umbrellas out of the cells it covers. */
export async function addWalkway(db: Kysely<DB>, input: unknown): Promise<WalkwayResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return failWith("invalid");
  const { areaId, ...span } = parsed.data;
  return walkwayEdit(db, areaId, async (tx, area) => {
    const others = await walkwaysOf(tx, area);
    if (others.length >= MAX_WALKWAYS) return failWith("tooManyWalkways");
    const refused = await refuseSpan(tx, area, span, others);
    if (refused) return failWith(refused);
    const covered = await cover(tx, area, cellsOf(span));
    if (!covered.ok) return covered;
    await tx
      .insertInto("walkway")
      .values({
        area_id: area,
        position: span.position,
        from_line: span.fromLine,
        to_line: span.toLine,
      })
      .execute();
    return { ok: true, from: null, to: span, removed: covered.removed, restored: [] };
  });
}

/**
 * Moves, widens or narrows a walkway: umbrellas leave the cells it now covers and come back in the
 * cells it frees (ADR 0034).
 */
export async function updateWalkway(db: Kysely<DB>, input: unknown): Promise<WalkwayResult> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return failWith("invalid");
  const { areaId, walkwayId, ...span } = parsed.data;
  return walkwayEdit(db, areaId, async (tx, area) => {
    const all = await walkwaysOf(tx, area);
    const current = all.find((w) => w.id === walkwayId);
    if (!current) return failWith("notFound");
    const from: WalkwaySpan = {
      position: current.position,
      fromLine: current.fromLine,
      toLine: current.toLine,
    };
    const others = all.filter((w) => w.id !== walkwayId);
    const refused = await refuseSpan(tx, area, span, others);
    if (refused) return failWith(refused);
    const ends = await lineEnds(tx, area);
    const covered = await cover(tx, area, cellsMinus(cellsOf(span), cellsOf(from)));
    if (!covered.ok) return covered;
    await tx
      .updateTable("walkway")
      .set({ position: span.position, from_line: span.fromLine, to_line: span.toLine })
      .where("id", "=", walkwayId)
      .execute();
    const restored = await restore(tx, area, cellsMinus(cellsOf(from), cellsOf(span)), ends);
    return { ok: true, from, to: span, removed: covered.removed, restored };
  });
}

/** Removes a walkway, putting umbrellas back in the cells it covered where they fit. */
export async function removeWalkway(db: Kysely<DB>, input: unknown): Promise<WalkwayResult> {
  const parsed = removeSchema.safeParse(input);
  if (!parsed.success) return failWith("invalid");
  const { areaId, walkwayId } = parsed.data;
  return walkwayEdit(db, areaId, async (tx, area) => {
    const removed = await tx
      .deleteFrom("walkway")
      .where("id", "=", walkwayId)
      .where("area_id", "=", area)
      .returning(["position", "from_line as fromLine", "to_line as toLine"])
      .executeTakeFirst();
    if (!removed) return failWith("notFound");
    const restored = await restore(tx, area, cellsOf(removed), await lineEnds(tx, area));
    return { ok: true, from: removed, to: null, removed: [], restored };
  });
}
