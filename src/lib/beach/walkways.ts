import type { Kysely } from "kysely";
import { z } from "zod";
import type { DB } from "@/db/types";
import { venueToday } from "@/i18n/format";
import { edit, id, type EditError, type Tx } from "./edit";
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
      /** Umbrellas retired from the cells it now covers. */
      removed: number[];
      /** Umbrellas back on the map in the cells it freed. */
      restored: number[];
    }
  | { ok: false; error: EditError; blocked?: BlockingBooking[] };

/** A booking with days from today on, on an umbrella a walkway would cover. */
export interface BlockingBooking {
  number: number;
  customerName: string;
  startDate: string;
  endDate: string;
}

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

const failWith = (error: EditError, blocked?: BlockingBooking[]): Failure =>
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

/** The umbrellas on the map in these cells of the space, locked against new bookings. */
async function spotsIn(tx: Tx, areaId: number, cells: Cell[]) {
  if (cells.length === 0) return [];
  return tx
    .selectFrom("spot")
    .innerJoin("area_line", "area_line.id", "spot.line_id")
    .select(["spot.id", "spot.number"])
    .where("spot.area_id", "=", areaId)
    .where("spot.retired_at", "is", null)
    .where((eb) =>
      eb.or(
        cells.map((c) =>
          eb.and([eb("area_line.number", "=", c.line), eb("spot.position", "=", c.position)]),
        ),
      ),
    )
    .orderBy("spot.id")
    .forUpdate()
    .execute();
}

/** Bookings holding days from `today` on these umbrellas, by umbrella and start. */
async function bookingsFrom(tx: Tx, spotIds: number[], today: string): Promise<BlockingBooking[]> {
  return tx
    .selectFrom("spot_day")
    .innerJoin("spot", "spot.id", "spot_day.spot_id")
    .innerJoin("booking_spot", "booking_spot.id", "spot_day.booking_spot_id")
    .innerJoin("booking", "booking.id", "booking_spot.booking_id")
    .select([
      "spot.number",
      "booking.customer_name as customerName",
      "booking.start_date as startDate",
      "booking.end_date as endDate",
    ])
    .distinct()
    .where("spot_day.spot_id", "in", spotIds)
    .where("spot_day.date", ">=", today)
    .orderBy("spot.number")
    .orderBy("booking.start_date")
    .execute();
}

/**
 * Retires the umbrellas in the cells a walkway now covers: off the map, their past bookings kept.
 * Refused, listing them, while any has a booking with days from today on (ADR 0034).
 */
async function cover(tx: Tx, areaId: number, cells: Cell[], today: string): Promise<Change> {
  const spots = await spotsIn(tx, areaId, cells);
  if (spots.length === 0) return { ok: true, removed: [], restored: [] };
  const ids = spots.map((s) => s.id);
  const blocking = await bookingsFrom(tx, ids, today);
  if (blocking.length > 0) return failWith("futureBookings", blocking);
  await tx.updateTable("spot").set({ retired_at: new Date() }).where("id", "in", ids).execute();
  return { ok: true, removed: spots.map((s) => s.number).sort((a, b) => a - b), restored: [] };
}

/** Puts back on the map the umbrellas a walkway retired in the cells it frees. */
async function restore(tx: Tx, areaId: number, cells: Cell[]): Promise<number[]> {
  if (cells.length === 0) return [];
  const rows = await tx
    .updateTable("spot")
    .set({ retired_at: null })
    .from("area_line")
    .whereRef("area_line.id", "=", "spot.line_id")
    .where("spot.area_id", "=", areaId)
    .where("spot.retired_at", "is not", null)
    .where((eb) =>
      eb.or(
        cells.map((c) =>
          eb.and([eb("area_line.number", "=", c.line), eb("spot.position", "=", c.position)]),
        ),
      ),
    )
    .returning("spot.number")
    .execute();
  return rows.map((r) => r.number).sort((a, b) => a - b);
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

/** Adds a walkway to a beach space, retiring the umbrellas in the cells it covers. */
export async function addWalkway(
  db: Kysely<DB>,
  input: unknown,
  today: string = venueToday(),
): Promise<WalkwayResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return failWith("invalid");
  const { areaId, ...span } = parsed.data;
  return walkwayEdit(db, areaId, async (tx, area) => {
    const others = await walkwaysOf(tx, area);
    if (others.length >= MAX_WALKWAYS) return failWith("tooManyWalkways");
    const refused = await refuseSpan(tx, area, span, others);
    if (refused) return failWith(refused);
    const covered = await cover(tx, area, cellsOf(span), today);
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
 * Moves, widens or narrows a walkway: umbrellas are retired in the cells it now covers and come
 * back in the cells it frees (ADR 0034).
 */
export async function updateWalkway(
  db: Kysely<DB>,
  input: unknown,
  today: string = venueToday(),
): Promise<WalkwayResult> {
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
    const covered = await cover(tx, area, cellsMinus(cellsOf(span), cellsOf(from)), today);
    if (!covered.ok) return covered;
    await tx
      .updateTable("walkway")
      .set({ position: span.position, from_line: span.fromLine, to_line: span.toLine })
      .where("id", "=", walkwayId)
      .execute();
    const restored = await restore(tx, area, cellsMinus(cellsOf(from), cellsOf(span)));
    return { ok: true, from, to: span, removed: covered.removed, restored };
  });
}

/** Removes a walkway, putting back the umbrellas it retired. */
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
    const restored = await restore(tx, area, cellsOf(removed));
    return { ok: true, from: removed, to: null, removed: [], restored };
  });
}
