import { sql, type Kysely, type Transaction } from "kysely";
import { z } from "zod";
import type { DB } from "@/db/types";
import { venueToday } from "@/i18n/format";
import { areaSchema, createArea, defaultSpotNumber } from "./layout";
import { MAX_AREAS, MAX_LINES, MAX_STOCK, MAX_SUNBEDS, MAX_UMBRELLAS_PER_LINE } from "./limits";
import { singleLine } from "@/lib/text";
import { coveredPositions, nextFreePositions } from "./walkway-cells";

export type EditError =
  | "invalid"
  | "noBeach"
  | "notFound"
  | "numberTaken"
  | "lineFull"
  | "tooManyLines"
  | "hasBookings"
  | "sunbedsInUse"
  | "lastArea"
  | "tooManyAreas"
  | "noSuchLine"
  | "walkwayOverlap"
  | "tooManyWalkways"
  | "futureBookings";

export type EditResult = { ok: true } | { ok: false; error: EditError };

export type Tx = Transaction<DB>;

const fail = (error: EditError): EditResult => ({ ok: false, error });
const done: EditResult = { ok: true };

/** A database id: positive and within Postgres `integer`. */
export const id = z.coerce.number().int().positive().max(2_147_483_647);

const PG_UNIQUE_VIOLATION = "23505";
const PG_FOREIGN_KEY_VIOLATION = "23503";

function pgCode(error: unknown): string {
  return String((error as { code?: unknown } | null)?.code);
}

/**
 * Runs one layout change in a transaction with the venue row locked, so two admins editing at
 * once apply their changes one after the other. Number clashes and booked umbrellas become results.
 */
async function inVenue(
  db: Kysely<DB>,
  change: (tx: Tx, venueId: number) => Promise<EditResult>,
): Promise<EditResult> {
  try {
    return await db.transaction().execute(async (tx) => {
      const venue = await tx
        .selectFrom("venue")
        .select("id")
        .orderBy("id")
        .forUpdate()
        .executeTakeFirst();
      if (!venue) return fail("noBeach");
      return change(tx, venue.id);
    });
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) return fail("numberTaken");
    if (pgCode(error) === PG_FOREIGN_KEY_VIOLATION) return fail("hasBookings");
    throw error;
  }
}

/** A change to one beach space (area) of the venue. */
export async function edit(
  db: Kysely<DB>,
  areaId: number,
  change: (tx: Tx, areaId: number) => Promise<EditResult>,
): Promise<EditResult> {
  return inVenue(db, async (tx, venueId) => {
    const area = await tx
      .selectFrom("area")
      .select("id")
      .where("id", "=", areaId)
      .where("venue_id", "=", venueId)
      .executeTakeFirst();
    return area ? change(tx, area.id) : fail("notFound");
  });
}

export type AddAreaResult = { ok: true; areaId: number } | { ok: false; error: EditError };

/** Adds a beach space with its own lines and umbrellas; numbers may repeat across spaces. */
export async function addArea(db: Kysely<DB>, input: unknown): Promise<AddAreaResult> {
  const parsed = areaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  let areaId = 0;
  const result = await inVenue(db, async (tx, venueId) => {
    const { n } = await tx
      .selectFrom("area")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .where("venue_id", "=", venueId)
      .executeTakeFirstOrThrow();
    if (Number(n) >= MAX_AREAS) return fail("tooManyAreas");
    areaId = await createArea(tx, venueId, parsed.data);
    return done;
  });
  return result.ok ? { ok: true, areaId } : result;
}

const renameAreaSchema = z.object({
  areaId: id,
  areaName: singleLine(100),
});

export async function renameArea(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = renameAreaSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return edit(db, parsed.data.areaId, async (tx, areaId) => {
    await tx
      .updateTable("area")
      .set({ name: parsed.data.areaName })
      .where("id", "=", areaId)
      .execute();
    return done;
  });
}

const removeAreaSchema = z.object({ areaId: id });

/** Removes a beach space with its lines and umbrellas. Refused if it is the last space, or if
 * any of its umbrellas was ever booked. */
export async function removeArea(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = removeAreaSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return inVenue(db, async (tx, venueId) => {
    const areas = await tx
      .selectFrom("area")
      .select("id")
      .where("venue_id", "=", venueId)
      .execute();
    if (!areas.some((a) => a.id === parsed.data.areaId)) return fail("notFound");
    if (areas.length === 1) return fail("lastArea");
    const { areaId } = parsed.data;
    await tx.deleteFrom("spot").where("area_id", "=", areaId).execute();
    await tx.deleteFrom("area_line").where("area_id", "=", areaId).execute();
    await tx.deleteFrom("area").where("id", "=", areaId).execute();
    return done;
  });
}

const count = z.coerce.number().int().min(1).max(MAX_UMBRELLAS_PER_LINE);

const renameSchema = z.object({ venueName: singleLine(100) });

export async function renameVenue(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = renameSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return inVenue(db, async (tx, venueId) => {
    await tx
      .updateTable("venue")
      .set({ name: parsed.data.venueName })
      .where("id", "=", venueId)
      .execute();
    return done;
  });
}

/** A stock: a whole number up to 9999, or blank / null for "not tracked" (ADR 0021). */
const stockCount = z
  .union([z.literal(""), z.null(), z.number().int().min(0).max(MAX_STOCK)])
  .transform((n) => (n === "" ? null : n));

const stockSchema = z.object({
  areaId: z.number().int().positive(),
  sunbedStock: stockCount,
  deckchairStock: stockCount,
});

export interface Stock {
  sunbedStock: number | null;
  deckchairStock: number | null;
}

export type SetStockResult =
  { ok: true; areaName: string; from: Stock; to: Stock } | { ok: false; error: EditError };

/**
 * Sets one beach space's sunbed and deckchair stock (ADR 0026). Bookings already made stay; the
 * counts and the next booking's warning use the new numbers. Answers the space's name and old and
 * new numbers for the log.
 */
export async function setStock(db: Kysely<DB>, input: unknown): Promise<SetStockResult> {
  const parsed = stockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { areaId, ...to } = parsed.data;
  let from: Stock = { sunbedStock: null, deckchairStock: null };
  let areaName = "";
  const result = await edit(db, areaId, async (tx, id) => {
    const area = await tx
      .selectFrom("area")
      .select(["name", "sunbed_stock as sunbedStock", "deckchair_stock as deckchairStock"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    areaName = area.name;
    from = { sunbedStock: area.sunbedStock, deckchairStock: area.deckchairStock };
    await tx
      .updateTable("area")
      .set({ sunbed_stock: to.sunbedStock, deckchair_stock: to.deckchairStock })
      .where("id", "=", id)
      .execute();
    return done;
  });
  return result.ok ? { ok: true, areaName, from, to } : result;
}

const numberingSchema = z.object({ areaId: id, numberedFromRight: z.boolean() });

export type SetNumberingResult =
  { ok: true; areaName: string; from: boolean; to: boolean } | { ok: false; error: EditError };

/** Which end of each line position 1 is on, for one beach space (ADR 0033). */
export async function setNumbering(db: Kysely<DB>, input: unknown): Promise<SetNumberingResult> {
  const parsed = numberingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { areaId, numberedFromRight: to } = parsed.data;
  let from = false;
  let areaName = "";
  const result = await edit(db, areaId, async (tx, id) => {
    const area = await tx
      .selectFrom("area")
      .select(["name", "numbered_from_right"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    areaName = area.name;
    from = area.numbered_from_right;
    if (from === to) return done;
    await tx.updateTable("area").set({ numbered_from_right: to }).where("id", "=", id).execute();
    return done;
  });
  return result.ok ? { ok: true, areaName, from, to } : result;
}

const defaultHoldSchema = z.object({
  defaultHoldUntil: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

export type SetDefaultHoldResult =
  { ok: true; from: string; to: string } | { ok: false; error: EditError };

/**
 * Sets the venue's check-in time for day and multi-day bookings (ADR 0018). Bookings with a
 * hold time of their own keep it; days already flagged as no-shows stay flagged. Answers the
 * old and new time ("HH:MM") for the activity entry.
 */
export async function setDefaultHold(
  db: Kysely<DB>,
  input: unknown,
): Promise<SetDefaultHoldResult> {
  const parsed = defaultHoldSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const to = parsed.data.defaultHoldUntil;
  let from = "";
  const result = await inVenue(db, async (tx, venueId) => {
    const venue = await tx
      .selectFrom("venue")
      .select(sql<string>`to_char(default_hold_until, 'HH24:MI')`.as("time"))
      .where("id", "=", venueId)
      .executeTakeFirstOrThrow();
    from = venue.time;
    await tx
      .updateTable("venue")
      .set({ default_hold_until: to })
      .where("id", "=", venueId)
      .execute();
    return done;
  });
  return result.ok ? { ok: true, from, to } : result;
}

/** Inserts `umbrellas` default umbrellas after the line's last position, skipping walkways. */
async function appendUmbrellas(
  tx: Tx,
  areaId: number,
  line: { id: number; number: number },
  umbrellas: number,
): Promise<EditResult> {
  const { last } = await tx
    .selectFrom("spot")
    .select((eb) => eb.fn.coalesce(eb.fn.max("position"), sql<number>`0`).as("last"))
    .where("line_id", "=", line.id)
    .executeTakeFirstOrThrow();
  const covered = await coveredPositions(tx, areaId, line.number);
  const positions = nextFreePositions(last, umbrellas, covered);
  if (positions.at(-1)! > MAX_UMBRELLAS_PER_LINE) return fail("lineFull");
  await tx
    .insertInto("spot")
    .values(
      positions.map((position) => ({
        area_id: areaId,
        line_id: line.id,
        position,
        number: defaultSpotNumber(line.number, position),
      })),
    )
    .execute();
  return done;
}

const addLineSchema = z.object({ areaId: id, umbrellas: count });

/** Adds a line behind the last one (furthest from the sea). */
export async function addLine(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = addLineSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return edit(db, parsed.data.areaId, async (tx, areaId) => {
    const { last } = await tx
      .selectFrom("area_line")
      .select((eb) => eb.fn.coalesce(eb.fn.max("number"), sql<number>`0`).as("last"))
      .where("area_id", "=", areaId)
      .executeTakeFirstOrThrow();
    if (last >= MAX_LINES) return fail("tooManyLines");
    const line = await tx
      .insertInto("area_line")
      .values({ area_id: areaId, number: last + 1 })
      .returning(["id", "number"])
      .executeTakeFirstOrThrow();
    return appendUmbrellas(tx, areaId, line, parsed.data.umbrellas);
  });
}

const addUmbrellasSchema = z.object({ areaId: id, lineNumber: id, umbrellas: count });

/** Adds umbrellas at the right-hand end of a line (facing the sea). */
export async function addUmbrellas(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = addUmbrellasSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return edit(db, parsed.data.areaId, async (tx, areaId) => {
    const line = await tx
      .selectFrom("area_line")
      .select(["id", "number"])
      .where("area_id", "=", areaId)
      .where("number", "=", parsed.data.lineNumber)
      .executeTakeFirst();
    if (!line) return fail("notFound");
    return appendUmbrellas(tx, areaId, line, parsed.data.umbrellas);
  });
}

const removeLineSchema = z.object({ areaId: id, lineNumber: id });

/** Walkways end at the space's last line: shortened, or removed if nothing is left (ADR 0034). */
async function trimWalkways(tx: Tx, areaId: number, lastLine: number): Promise<void> {
  await tx
    .deleteFrom("walkway")
    .where("area_id", "=", areaId)
    .where("from_line", ">", lastLine)
    .execute();
  await tx
    .updateTable("walkway")
    .set({ to_line: lastLine })
    .where("area_id", "=", areaId)
    .where("to_line", ">", lastLine)
    .execute();
}

/**
 * Removes the line furthest from the sea with all its umbrellas, and shortens walkways that
 * reached it. Refused if any of them was ever booked: bookings keep their history (no cascading
 * deletes).
 */
export async function removeLastLine(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = removeLineSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return edit(db, parsed.data.areaId, async (tx, areaId) => {
    const line = await tx
      .selectFrom("area_line")
      .select(["id", "number"])
      .where("area_id", "=", areaId)
      .orderBy("number", "desc")
      .executeTakeFirst();
    if (!line || line.number !== parsed.data.lineNumber) return fail("notFound");
    await tx.deleteFrom("spot").where("line_id", "=", line.id).execute();
    await tx.deleteFrom("area_line").where("id", "=", line.id).execute();
    await trimWalkways(tx, areaId, line.number - 1);
    return done;
  });
}

const updateSpotSchema = z
  .object({
    areaId: id,
    spotId: id,
    number: z.coerce.number().int().min(1).max(99_999),
    includedSunbeds: z.coerce.number().int().min(0).max(MAX_SUNBEDS),
    maxSunbeds: z.coerce.number().int().min(1).max(MAX_SUNBEDS),
  })
  .refine((s) => s.includedSunbeds <= s.maxSunbeds);

/**
 * Changes an umbrella's number (unique on the beach) and its sunbeds. The limit can't go below
 * the sunbeds of a current or future booking on it; past bookings keep theirs.
 */
export async function updateSpot(
  db: Kysely<DB>,
  input: unknown,
  today: string = venueToday(),
): Promise<EditResult> {
  const parsed = updateSpotSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { areaId: area, spotId, number, includedSunbeds, maxSunbeds } = parsed.data;
  return edit(db, area, async (tx, areaId) => {
    // Locks the spot first: a booking being made for it waits, then sees the new limit.
    const spot = await tx
      .selectFrom("spot")
      .select("id")
      .where("id", "=", spotId)
      .where("area_id", "=", areaId)
      .where("kind", "=", "umbrella")
      .where("retired_at", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!spot) return fail("notFound");
    const overLimit = await tx
      .selectFrom("booking_spot")
      .innerJoin("booking", "booking.id", "booking_spot.booking_id")
      .select("booking_spot.id")
      .where("booking_spot.spot_id", "=", spotId)
      .where("booking.status", "=", "active")
      .where("booking.end_date", ">=", today)
      .where("booking_spot.current", "=", true)
      .where("booking_spot.sunbeds", ">", maxSunbeds)
      .executeTakeFirst();
    if (overLimit) return fail("sunbedsInUse");
    const updated = await tx
      .updateTable("spot")
      .set({ number, included_sunbeds: includedSunbeds, max_sunbeds: maxSunbeds })
      .where("id", "=", spotId)
      .where("area_id", "=", areaId)
      .where("kind", "=", "umbrella")
      .returning("id")
      .executeTakeFirst();
    return updated ? done : fail("notFound");
  });
}

const removeSpotSchema = z.object({ areaId: id, spotId: id });

/** Removes one umbrella; the gap stays on the map. Refused if it was ever booked. */
export async function removeSpot(db: Kysely<DB>, input: unknown): Promise<EditResult> {
  const parsed = removeSpotSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  return edit(db, parsed.data.areaId, async (tx, areaId) => {
    const removed = await tx
      .deleteFrom("spot")
      .where("id", "=", parsed.data.spotId)
      .where("area_id", "=", areaId)
      .where("kind", "=", "umbrella")
      .where("retired_at", "is", null)
      .returning("id")
      .executeTakeFirst();
    return removed ? done : fail("notFound");
  });
}
