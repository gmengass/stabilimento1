import type { Kysely } from "kysely";
import { z } from "zod";
import type { DB } from "@/db/types";
import { writeEntry } from "@/lib/booking/audit";
import { MAX_SPOTS_PER_BOOKING } from "./limits";

const jollySchema = z.object({
  spotIds: z.array(z.number().int().positive()).min(1).max(MAX_SPOTS_PER_BOOKING),
  jolly: z.boolean(),
});

export type JollyResult = { ok: true; numbers: number[] } | { ok: false; error: "invalid" };

/**
 * Sets or clears the jolly mark on umbrellas (ADR 0036): any staff member, from the map. Only the
 * umbrellas that change are written and logged; none changing is not an error (another tablet got
 * there first). Bookings already on an umbrella stay.
 */
export async function setJolly(
  db: Kysely<DB>,
  userId: string,
  input: unknown,
): Promise<JollyResult> {
  const parsed = jollySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { spotIds, jolly } = parsed.data;
  return db.transaction().execute(async (tx) => {
    const spots = await tx
      .selectFrom("spot")
      .innerJoin("area", "area.id", "spot.area_id")
      .select(["spot.id", "spot.kind", "spot.retired_at", "spot.area_id", "area.name as area"])
      .where("spot.id", "in", spotIds)
      // Same order as every other spot lock, so two tablets can't deadlock.
      .orderBy("spot.id")
      .forUpdate("spot")
      .execute();
    const usable = spots.filter((s) => s.kind === "umbrella" && !s.retired_at);
    if (usable.length !== new Set(spotIds).size || new Set(usable.map((s) => s.area_id)).size > 1)
      return { ok: false, error: "invalid" } as const;
    const changed = await tx
      .updateTable("spot")
      .set({ jolly })
      .where("id", "in", spotIds)
      .where("jolly", "=", !jolly)
      .returning("number")
      .execute();
    const numbers = changed.map((row) => row.number).sort((a, b) => a - b);
    if (numbers.length > 0)
      await writeEntry(tx, {
        userId,
        action: "beach",
        detail: {
          what: "setJolly",
          to: jolly ? "on" : "off",
          area: usable[0].area,
          numbers: numbers.join(", "),
        },
      });
    return { ok: true, numbers } as const;
  });
}
