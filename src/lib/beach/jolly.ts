import { sql, type Kysely } from "kysely";
import { z } from "zod";
import type { DB } from "@/db/types";
import { isBookingDate, venueToday } from "@/i18n/format";
import { writeEntry } from "@/lib/booking/audit";
import { MAX_SPOTS_PER_BOOKING } from "./limits";

const jollySchema = z.object({
  spotIds: z.array(z.number().int().positive()).min(1).max(MAX_SPOTS_PER_BOOKING),
  day: z.string().refine(isBookingDate),
  jolly: z.boolean(),
});

export type JollyResult =
  { ok: true; numbers: number[] } | { ok: false; error: "invalid" | "past" | "taken" };

/**
 * Sets or clears the jolly on umbrellas for one day (ADR 0037): any staff member, from the map,
 * today or later. Only a day with nothing on the umbrella can be a jolly: not booked, not given
 * back by a pass holder, not a no-show, so restoring one never lands on a jolly. Only the umbrellas that change are
 * written and logged; none changing is not an error (another tablet got there first).
 */
export async function setJolly(
  db: Kysely<DB>,
  userId: string,
  input: unknown,
  today: string = venueToday(),
): Promise<JollyResult> {
  const parsed = jollySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { spotIds, day, jolly } = parsed.data;
  if (day < today) return { ok: false, error: "past" };
  return db.transaction().execute(async (tx) => {
    // Bookings share-lock the same rows, so a booking and a jolly can't cross.
    const spots = await tx
      .selectFrom("spot")
      .innerJoin("area", "area.id", "spot.area_id")
      .select(["spot.id", "spot.kind", "spot.retired_at", "spot.area_id", "area.name as area"])
      .where("spot.id", "in", spotIds)
      .orderBy("spot.id")
      .forUpdate("spot")
      .execute();
    const usable = spots.filter((s) => s.kind === "umbrella" && !s.retired_at);
    if (usable.length !== new Set(spotIds).size || new Set(usable.map((s) => s.area_id)).size > 1)
      return { ok: false, error: "invalid" } as const;
    const changed = jolly ? await mark(tx, spotIds, day) : await clear(tx, spotIds, day);
    if (changed === "taken") return { ok: false, error: "taken" } as const;
    const numbers = await numbersOf(tx, changed);
    if (numbers.length > 0)
      await writeEntry(tx, {
        userId,
        action: "beach",
        detail: {
          what: "setJolly",
          to: jolly ? "on" : "off",
          area: usable[0].area,
          numbers: numbers.join(", "),
          day,
        },
      });
    return { ok: true, numbers } as const;
  });
}

async function mark(tx: Kysely<DB>, spotIds: number[], day: string) {
  const used = await tx
    .selectFrom("spot_day")
    .select("spot_id")
    .where("spot_id", "in", spotIds)
    .where("date", "=", day)
    .executeTakeFirst();
  if (used) return "taken" as const;
  const rows = await tx
    .insertInto("spot_jolly")
    .values(spotIds.map((spotId) => ({ spot_id: spotId, day })))
    .onConflict((oc) => oc.doNothing())
    .returning("spot_id")
    .execute();
  return rows.map((r) => r.spot_id);
}

async function clear(tx: Kysely<DB>, spotIds: number[], day: string) {
  const rows = await tx
    .deleteFrom("spot_jolly")
    .where("spot_id", "in", spotIds)
    .where("day", "=", day)
    .returning("spot_id")
    .execute();
  return rows.map((r) => r.spot_id);
}

async function numbersOf(tx: Kysely<DB>, spotIds: number[]): Promise<number[]> {
  if (spotIds.length === 0) return [];
  const rows = await tx.selectFrom("spot").select("number").where("id", "in", spotIds).execute();
  return rows.map((r) => r.number).sort((a, b) => a - b);
}

/** The umbrellas of a beach space that are a jolly on `date`. */
export async function loadJollies(
  db: Kysely<DB>,
  areaId: number,
  date: string,
): Promise<Set<number>> {
  const rows = await db
    .selectFrom("spot_jolly")
    .innerJoin("spot", "spot.id", "spot_jolly.spot_id")
    .select("spot_jolly.spot_id")
    .where("spot.area_id", "=", areaId)
    .where("spot_jolly.day", "=", date)
    .execute();
  return new Set(rows.map((r) => r.spot_id));
}

/** Whether any of these umbrella-day pairs is a jolly day: such days can't be booked. */
export async function onJollyDay(
  db: Kysely<DB>,
  days: { spotId: number; date: string }[],
): Promise<boolean> {
  if (days.length === 0) return false;
  const row = await sql<{ hit: boolean }>`
    select exists (
      select 1 from spot_jolly j
      join unnest(${days.map((d) => d.spotId)}::int[], ${days.map((d) => d.date)}::date[])
        as w(spot_id, day) on w.spot_id = j.spot_id and w.day = j.day
    ) as hit`.execute(db);
  return row.rows[0]?.hit ?? false;
}
