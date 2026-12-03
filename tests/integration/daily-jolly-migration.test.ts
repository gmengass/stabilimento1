import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, getDb } from "@/db/client";
import { createMigrator, runMigrations } from "@/db/migrator";
import type { DB } from "@/db/types";
import { setupBeach } from "@/lib/beach/layout";
import { testDatabaseUrl } from "./test-database";

// 0022 (ADR 0037): umbrellas marked jolly for good become today's jollies, and the rollback
// marks again those that are a jolly today or later.

const BEFORE_DAILY_JOLLY = "0021_jolly";
const TODAY = sql`(now() at time zone 'Europe/Rome')::date`;

let db: Kysely<DB>;
let migrated = false;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  const result = await runMigrations(db, "up");
  if (result.error) throw result.error;
  migrated = true;
});

afterAll(async () => {
  if (migrated) {
    const up = await runMigrations(db, "up");
    if (up.error) throw up.error;
  }
  await db.destroy();
  await getDb().destroy();
});

async function markedForGood(): Promise<number[]> {
  const { rows } = await sql<{ id: number }>`select id from spot where jolly order by id`.execute(
    db,
  );
  return rows.map((r) => r.id);
}

describe("0022_daily_jolly migration", () => {
  it("leaves out an umbrella booked today: a jolly day is an empty day", async () => {
    await sql`truncate venue, area, area_line, spot, walkway, season, booking, booking_spot,
      spot_day, audit_log, "user" restart identity cascade`.execute(db);
    await db
      .insertInto("user")
      .values({ id: "u-anna", name: "Anna", email: "a@example.invalid", username: "anna" })
      .execute();
    await setupBeach(db, { venueName: "Lido", areaName: "Main", lines: 1, umbrellasPerLine: 4 });
    const down = await createMigrator(db).migrateTo(BEFORE_DAILY_JOLLY);
    if (down.error) throw down.error;
    await sql`update spot set jolly = true where number in (101, 102)`.execute(db);
    const { rows } = await sql<{ id: number }>`
      insert into booking (kind, customer_name, start_date, end_date, created_by)
      values ('day', 'Rossi', ${TODAY}, ${TODAY}, 'u-anna') returning id`.execute(db);
    const [{ id: bookingSpot }] = (
      await sql<{ id: number }>`insert into booking_spot (booking_id, spot_id, sunbeds)
        select ${rows[0].id}, id, 2 from spot where number = 101 returning id`.execute(db)
    ).rows;
    await sql`insert into spot_day (booking_spot_id, spot_id, date, state)
      select ${bookingSpot}, id, ${TODAY}, 'booked' from spot where number = 101`.execute(db);

    const up = await runMigrations(db, "up");
    if (up.error) throw up.error;
    const jollies = await sql<{ number: number }>`
      select s.number from spot_jolly j join spot s on s.id = j.spot_id`.execute(db);
    expect(jollies.rows).toEqual([{ number: 102 }]);
  });

  it("turns jollies into today's jollies, and back", async () => {
    await sql`truncate venue, area, area_line, spot, walkway, season, booking, booking_spot,
      spot_day, audit_log, "user" restart identity cascade`.execute(db);
    await setupBeach(db, { venueName: "Lido", areaName: "Main", lines: 1, umbrellasPerLine: 4 });
    const down = await createMigrator(db).migrateTo(BEFORE_DAILY_JOLLY);
    if (down.error) throw down.error;
    await sql`update spot set jolly = true where number in (102, 104)`.execute(db);
    const ids = await markedForGood();

    const up = await runMigrations(db, "up");
    if (up.error) throw up.error;
    const { rows } = await sql<{ spot_id: number; today: boolean }>`
      select spot_id, day = ${TODAY} as today from spot_jolly order by spot_id`.execute(db);
    expect(rows).toEqual(ids.map((id) => ({ spot_id: id, today: true })));

    await sql`delete from spot_jolly where spot_id = ${ids[1]}`.execute(db);
    await sql`insert into spot_jolly (spot_id, day) values (${ids[1]}, ${TODAY} - 3)`.execute(db);
    const back = await createMigrator(db).migrateTo(BEFORE_DAILY_JOLLY);
    if (back.error) throw back.error;
    expect(await markedForGood()).toEqual([ids[0]]);
  });
});
