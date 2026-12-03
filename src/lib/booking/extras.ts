import type { Kysely } from "kysely";
import { z } from "zod";
import type { DB } from "@/db/types";
import { venueToday } from "@/i18n/format";
import { MAX_DECKCHAIRS_PER_UMBRELLA, MAX_SPOTS_PER_BOOKING } from "@/lib/beach/limits";
import { writeEntry, type BookingState, type SpotFlag } from "./audit";
import { checkStock, isConflict, OverStock } from "./bookings";
import type { OverStockDay } from "./stock";

const umbrellaSunbeds = z
  .array(
    z.object({ spotId: z.number().int().positive(), sunbeds: z.number().int().min(0).max(10) }),
  )
  .min(1)
  .max(MAX_SPOTS_PER_BOOKING)
  .refine((spots) => new Set(spots.map((s) => s.spotId)).size === spots.length);

const extras = { sunbeds: umbrellaSunbeds, deckchairs: z.number().int().min(0) };

const fitsDeckchairs = (e: { sunbeds: unknown[]; deckchairs: number }) =>
  e.deckchairs <= e.sunbeds.length * MAX_DECKCHAIRS_PER_UMBRELLA;

export const editExtrasSchema = z
  .object({
    bookingId: z.number().int().positive(),
    ...extras,
    /** The values the form opened with: a save over someone else's change is refused. */
    expected: z.object(extras),
    /** Staff saw the stock warning and save anyway (ADR 0021). */
    allowOverStock: z.boolean().default(false),
  })
  .refine(fitsDeckchairs);

export type EditExtrasInput = z.input<typeof editExtrasSchema>;
type EditExtras = z.output<typeof editExtrasSchema>;

export type EditExtrasResult =
  | { ok: true }
  | {
      ok: false;
      error: "invalid" | "notFound" | "ended" | "changed" | "sunbeds" | "unchanged";
    }
  | { ok: false; error: "stock"; days: OverStockDay[] };

type Refusal = Exclude<EditExtrasResult, { ok: true }>;

/** Thrown inside the transaction so nothing is written. */
class Refused extends Error {
  constructor(readonly result: Refusal) {
    super(result.error);
  }
}

const refuse = (error: Exclude<Refusal["error"], "stock">): never => {
  throw new Refused({ ok: false, error });
};

interface UmbrellaRow {
  id: number;
  spotId: number;
  sunbeds: number;
}

type SpotSunbeds = { spotId: number; sunbeds: number }[];

/** True when both lists name the same umbrellas with the same sunbeds. */
function sameSunbeds(a: SpotSunbeds, b: SpotSunbeds): boolean {
  const byId = new Map(a.map((s) => [s.spotId, s.sunbeds]));
  return a.length === b.length && b.every((s) => byId.get(s.spotId) === s.sunbeds);
}

/** True when both lists name the same umbrellas. */
function sameUmbrellas(a: SpotSunbeds, b: SpotSunbeds): boolean {
  const ids = new Set(a.map((s) => s.spotId));
  return a.length === b.length && b.every((s) => ids.has(s.spotId));
}

/** Share-locks the umbrellas so an admin can't lower a limit between this check and the write. */
async function checkLimits(tx: Kysely<DB>, wanted: SpotSunbeds): Promise<void> {
  const spots = await tx
    .selectFrom("spot")
    .select(["id", "max_sunbeds"])
    .where(
      "id",
      "in",
      wanted.map((s) => s.spotId),
    )
    .orderBy("id")
    .forShare()
    .execute();
  const max = new Map(spots.map((s) => [s.id, s.max_sunbeds]));
  if (wanted.some((s) => s.sunbeds > (max.get(s.spotId) ?? -1))) refuse("sunbeds");
}

function flagsFor(rows: UmbrellaRow[], wanted: SpotSunbeds): SpotFlag[] {
  const sunbedsOf = new Map(wanted.map((s) => [s.spotId, s.sunbeds]));
  return rows
    .filter((row) => sunbedsOf.get(row.spotId) !== row.sunbeds)
    .map((row) => ({
      bookingSpotId: row.id,
      before: { current: true, sunbeds: row.sunbeds },
      after: { current: true, sunbeds: sunbedsOf.get(row.spotId)! },
    }));
}

/** Days from `from` on that the booking holds: given-back and no-show days take no stock. */
async function bookedDays(tx: Kysely<DB>, bookingId: number, from: string): Promise<string[]> {
  const rows = await tx
    .selectFrom("spot_day")
    .innerJoin("booking_spot", "booking_spot.id", "spot_day.booking_spot_id")
    .select("spot_day.date")
    .distinct()
    .where("booking_spot.booking_id", "=", bookingId)
    .where("spot_day.state", "=", "booked")
    .where("spot_day.date", ">=", from)
    .execute();
  return rows.map((row) => row.date);
}

const total = (spots: { sunbeds: number }[]) => spots.reduce((sum, s) => sum + s.sunbeds, 0);

async function editIn(tx: Kysely<DB>, userId: string, edit: EditExtras, today: string) {
  const booking = await tx
    .selectFrom("booking")
    .select(["start_date as startDate", "end_date as endDate", "deckchairs"])
    .where("id", "=", edit.bookingId)
    .where("status", "=", "active")
    .forUpdate()
    .executeTakeFirst();
  if (!booking) return refuse("notFound");
  if (booking.endDate < today) refuse("ended");

  const rows: UmbrellaRow[] = await tx
    .selectFrom("booking_spot")
    .select(["id", "spot_id as spotId", "sunbeds"])
    .where("booking_id", "=", edit.bookingId)
    .where("current", "=", true)
    .orderBy("id")
    .execute();
  const stored = { sunbeds: rows, deckchairs: booking.deckchairs };
  const asOpened =
    sameSunbeds(stored.sunbeds, edit.expected.sunbeds) &&
    stored.deckchairs === edit.expected.deckchairs &&
    sameUmbrellas(stored.sunbeds, edit.sunbeds);
  if (!asOpened) refuse("changed");
  const flags = flagsFor(rows, edit.sunbeds);
  if (flags.length === 0 && edit.deckchairs === booking.deckchairs) refuse("unchanged");
  await checkLimits(tx, edit.sunbeds);

  for (const flag of flags) {
    await tx
      .updateTable("booking_spot")
      .set({ sunbeds: flag.after.sunbeds })
      .where("id", "=", flag.bookingSpotId)
      .execute();
  }
  if (edit.deckchairs !== booking.deckchairs) {
    await tx
      .updateTable("booking")
      .set({ deckchairs: edit.deckchairs })
      .where("id", "=", edit.bookingId)
      .execute();
  }
  // Only what goes up can take a stock past its number; lowering never warns (ADR 0021).
  const uses = {
    sunbeds: total(edit.sunbeds) > total(rows),
    deckchairs: edit.deckchairs > booking.deckchairs,
  };
  const from = booking.startDate > today ? booking.startDate : today;
  const overStockDays =
    uses.sunbeds || uses.deckchairs
      ? await checkStock(
          tx,
          edit.bookingId,
          from,
          booking.endDate,
          uses,
          edit.allowOverStock,
          await bookedDays(tx, edit.bookingId, from),
        )
      : 0;

  const state = { status: "active" as const, endDate: booking.endDate };
  const before: BookingState = { ...state, deckchairs: booking.deckchairs };
  const after: BookingState = { ...state, deckchairs: edit.deckchairs };
  await writeEntry(tx, {
    userId,
    action: "extras",
    bookingId: edit.bookingId,
    detail: {
      fromSunbeds: total(rows),
      toSunbeds: total(edit.sunbeds),
      fromDeckchairs: booking.deckchairs,
      toDeckchairs: edit.deckchairs,
      ...(overStockDays > 0 && { overStockDays }),
    },
    change: { before, after, added: [], removed: [], moved: [], spots: flags },
  });
}

/**
 * Changes a booking's sunbeds (per umbrella) and deckchairs in place, for the whole booking
 * (ADR 0038), logged as one `extras` entry that can be undone (ADR 0013). Refused when the
 * booking changed since the form opened, is over, or a limit or stock would be passed.
 */
export async function editExtras(
  db: Kysely<DB>,
  userId: string,
  input: unknown,
  today: string = venueToday(),
): Promise<EditExtrasResult> {
  const parsed = editExtrasSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    await db.transaction().execute((tx) => editIn(tx, userId, parsed.data, today));
    return { ok: true };
  } catch (error) {
    if (error instanceof Refused) return error.result;
    if (error instanceof OverStock) return { ok: false, error: "stock", days: error.days };
    // A concurrent writer won a lock race (deadlock): the booking changed meanwhile.
    if (isConflict(error)) return { ok: false, error: "changed" };
    throw error;
  }
}
