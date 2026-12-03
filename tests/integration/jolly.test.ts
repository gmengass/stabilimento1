import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, getDb } from "@/db/client";
import { runMigrations } from "@/db/migrator";
import type { DB } from "@/db/types";
import { addWalkway } from "@/lib/beach/walkways";
import { setJolly } from "@/lib/beach/jolly";
import { addArea } from "@/lib/beach/edit";
import { loadBeach, setupBeach } from "@/lib/beach/layout";
import { createBooking } from "@/lib/booking/bookings";
import { loadDayCounts } from "@/lib/booking/counts";
import { moveBooking } from "@/lib/booking/move";
import { createSeasonPass } from "@/lib/booking/passes";
import { suggestQuickBook } from "@/lib/booking/quick-book";
import { createSeason, listSeasons } from "@/lib/booking/seasons";
import { testDatabaseUrl } from "./test-database";

// Jolly umbrellas (ADR 0036): kept free for emergencies, set by any staff member.

let db: Kysely<DB>;
let migrated = false;
const USER = "u-anna";
const TODAY = "2027-07-01";
const DAY = "2027-07-10";
let areaId: number;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  const result = await runMigrations(db, "up");
  if (result.error) throw result.error;
  migrated = true;
});

/** Two lines of 6 umbrellas: 101–106, 201–206. */
beforeEach(async () => {
  if (!migrated) throw new Error("migrations did not run; refusing to truncate");
  await sql`truncate venue, area, area_line, spot, walkway, season, booking, booking_spot,
    spot_day, audit_log, "user" restart identity cascade`.execute(db);
  await db
    .insertInto("user")
    .values({ id: USER, name: "Anna", email: "a@example.invalid", username: "anna" })
    .execute();
  await setupBeach(db, { venueName: "Lido", areaName: "Main", lines: 2, umbrellasPerLine: 6 });
  areaId = (await loadBeach(db))?.areaId ?? 0;
});

afterAll(async () => {
  await db.destroy();
  await getDb().destroy();
});

async function spotId(number: number, area = areaId): Promise<number> {
  const row = await db
    .selectFrom("spot")
    .select("id")
    .where("area_id", "=", area)
    .where("number", "=", number)
    .executeTakeFirstOrThrow();
  return row.id;
}

async function jollyNumbers(): Promise<number[]> {
  const beach = await loadBeach(db, areaId);
  return (beach?.lines ?? []).flatMap((l) => l.spots.filter((s) => s.jolly).map((s) => s.number));
}

const bookOn = async (number: number, startDate = DAY, endDate = DAY) =>
  createBooking(
    db,
    USER,
    {
      customerName: "Rossi",
      startDate,
      endDate,
      spots: [{ spotId: await spotId(number), sunbeds: 2 }],
    },
    TODAY,
  );

describe("setJolly", () => {
  it("marks umbrellas as jolly and clears them, and the map shows it", async () => {
    const ids = [await spotId(106), await spotId(206)];
    expect(await setJolly(db, USER, { spotIds: ids, jolly: true })).toEqual({
      ok: true,
      numbers: [106, 206],
    });
    expect(await jollyNumbers()).toEqual([106, 206]);
    expect(await setJolly(db, USER, { spotIds: [ids[0]], jolly: false })).toEqual({
      ok: true,
      numbers: [106],
    });
    expect(await jollyNumbers()).toEqual([206]);
  });

  it("logs each change in the activity list, once, naming the umbrellas", async () => {
    const id = await spotId(104);
    await setJolly(db, USER, { spotIds: [id], jolly: true });
    await setJolly(db, USER, { spotIds: [id], jolly: true });
    await setJolly(db, USER, { spotIds: [id], jolly: false });
    const entries = await db
      .selectFrom("audit_log")
      .select(["user_id", "action", "detail", "change"])
      .orderBy("id")
      .execute();
    expect(entries).toEqual([
      {
        user_id: USER,
        action: "beach",
        detail: { what: "setJolly", to: "on", area: "Main", numbers: "104" },
        change: null,
      },
      {
        user_id: USER,
        action: "beach",
        detail: { what: "setJolly", to: "off", area: "Main", numbers: "104" },
        change: null,
      },
    ]);
  });

  it("refuses an umbrella that doesn't exist, is retired, or is in another space", async () => {
    const other = await addArea(db, { areaName: "Pier", lines: 1, umbrellasPerLine: 3 });
    if (!other.ok) throw new Error("area");
    const pier = await spotId(101, other.areaId);
    await addWalkway(db, { areaId, position: 3, fromLine: 2, toLine: 2 });
    const retired = await spotId(203);
    for (const spotIds of [[999_999], [retired], [await spotId(101), pier]])
      expect(await setJolly(db, USER, { spotIds, jolly: true })).toEqual({
        ok: false,
        error: "invalid",
      });
    expect(await setJolly(db, USER, { spotIds: [], jolly: true })).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await jollyNumbers()).toEqual([]);
  });

  it("keeps the bookings already on an umbrella made jolly", async () => {
    const booked = await bookOn(105);
    if (!booked.ok) throw new Error("booking");
    await setJolly(db, USER, { spotIds: [await spotId(105)], jolly: true });
    const days = await db.selectFrom("spot_day").select("state").execute();
    expect(days).toEqual([{ state: "booked" }]);
  });
});

describe("a jolly is kept free", () => {
  beforeEach(async () => {
    await setJolly(db, USER, { spotIds: [await spotId(106)], jolly: true });
  });

  it("can't be booked until the mark is cleared", async () => {
    expect(await bookOn(106)).toEqual({ ok: false, error: "jolly" });
    await setJolly(db, USER, { spotIds: [await spotId(106)], jolly: false });
    expect((await bookOn(106)).ok).toBe(true);
  });

  it("can't take a season pass", async () => {
    await createSeason(db, { name: "Estate 2027", startDate: "2027-06-01", endDate: "2027-09-15" });
    const [season] = await listSeasons(db);
    const result = await createSeasonPass(
      db,
      USER,
      {
        customerName: "Bianchi",
        seasonId: season.id,
        startDate: DAY,
        spots: [{ spotId: await spotId(106), sunbeds: 2 }],
      },
      TODAY,
    );
    expect(result).toEqual({ ok: false, error: "jolly" });
  });

  it("can't be moved onto, but its own umbrellas can still swap", async () => {
    const booked = await bookOn(101);
    if (!booked.ok) throw new Error("booking");
    expect(
      await moveBooking(
        db,
        USER,
        {
          bookingId: booked.bookingId,
          spots: [{ fromSpotId: await spotId(101), toSpotId: await spotId(106) }],
        },
        TODAY,
      ),
    ).toEqual({ ok: false, error: "jolly" });
  });

  it("lets two umbrellas of one booking swap when one of them is a jolly", async () => {
    await setJolly(db, USER, { spotIds: [await spotId(106)], jolly: false });
    const [a, b] = [await spotId(105), await spotId(106)];
    const booked = await createBooking(
      db,
      USER,
      {
        customerName: "Verdi",
        startDate: DAY,
        endDate: DAY,
        spots: [
          { spotId: a, sunbeds: 2 },
          { spotId: b, sunbeds: 1 },
        ],
      },
      TODAY,
    );
    if (!booked.ok) throw new Error("booking");
    await setJolly(db, USER, { spotIds: [b], jolly: true });
    const swap = [
      { fromSpotId: a, toSpotId: b },
      { fromSpotId: b, toSpotId: a },
    ];
    expect(
      (await moveBooking(db, USER, { bookingId: booked.bookingId, spots: swap }, TODAY)).ok,
    ).toBe(true);
  });

  it("is not counted as free, and is never suggested by quick book", async () => {
    const counts = await loadDayCounts(db, areaId, DAY);
    expect(counts.umbrellas).toEqual({ free: 11, total: 12 });
    expect(counts.sunbeds).toEqual({ free: 22, total: 24 });
    const suggested = await suggestQuickBook(
      db,
      { areaId, umbrellas: 11, sunbeds: 22, deckchairs: 0, startDate: DAY, endDate: DAY },
      TODAY,
    );
    const numbers = suggested.ok
      ? suggested.suggestions.flatMap((s) => s.spots.map((x) => x.number))
      : [];
    expect(numbers).not.toContain(106);
    expect(
      (
        await suggestQuickBook(
          db,
          { areaId, umbrellas: 12, sunbeds: 24, deckchairs: 0, startDate: DAY, endDate: DAY },
          TODAY,
        )
      ).ok,
    ).toBe(false);
  });

  it("a jolly that still holds a booking counts once, as taken", async () => {
    await setJolly(db, USER, { spotIds: [await spotId(106)], jolly: false });
    await bookOn(106);
    await setJolly(db, USER, { spotIds: [await spotId(106)], jolly: true });
    expect((await loadDayCounts(db, areaId, DAY)).umbrellas).toEqual({ free: 11, total: 12 });
  });
});
