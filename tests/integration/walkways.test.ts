import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, getDb } from "@/db/client";
import { runMigrations } from "@/db/migrator";
import type { DB } from "@/db/types";
import {
  addArea,
  addUmbrellas,
  removeArea,
  removeLastLine,
  setNumbering,
  updateSpot,
} from "@/lib/beach/edit";
import { loadBeach, setupBeach } from "@/lib/beach/layout";
import { addWalkway, removeWalkway, updateWalkway } from "@/lib/beach/walkways";
import { cancelBooking, createBooking } from "@/lib/booking/bookings";
import { loadDayCounts } from "@/lib/booking/counts";
import { moveBooking } from "@/lib/booking/move";
import { createSeasonPass, releaseDays } from "@/lib/booking/passes";
import { createSeason, listSeasons } from "@/lib/booking/seasons";
import { suggestQuickBook } from "@/lib/booking/quick-book";
import { undoEntry } from "@/lib/booking/undo";
import { testDatabaseUrl } from "./test-database";

let db: Kysely<DB>;
let migrated = false;
const USER = "u-admin";
let areaId: number;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  const result = await runMigrations(db, "up");
  if (result.error) throw result.error;
  migrated = true;
});

/** Four lines of 12 umbrellas: 101–112 … 401–412. */
beforeEach(async () => {
  if (!migrated) throw new Error("migrations did not run; refusing to truncate");
  await sql`truncate venue, area, area_line, spot, walkway, booking, booking_spot, spot_day,
    "user" restart identity cascade`.execute(db);
  await db
    .insertInto("user")
    .values({ id: USER, name: "Owner", email: "o@example.invalid", username: "owner" })
    .execute();
  await setupBeach(db, { venueName: "Lido", areaName: "Main", lines: 4, umbrellasPerLine: 12 });
  areaId = (await loadBeach(db))?.areaId ?? 0;
});

afterAll(async () => {
  await db.destroy();
  await getDb().destroy();
});

async function line(number: number, area = areaId): Promise<number[]> {
  const beach = await loadBeach(db, area);
  return beach?.lines.find((l) => l.number === number)?.spots.map((s) => s.number) ?? [];
}

async function walkways(area = areaId) {
  return (await loadBeach(db, area))?.walkways.map(({ id, ...span }) => ({ id, ...span })) ?? [];
}

async function spotId(number: number): Promise<number> {
  const row = await db
    .selectFrom("spot")
    .select("id")
    .where("area_id", "=", areaId)
    .where("number", "=", number)
    .executeTakeFirstOrThrow();
  return row.id;
}

async function book(number: number): Promise<number> {
  const result = await createBooking(db, USER, {
    customerName: "Rossi",
    customerPhone: "333 1234567",
    startDate: "2027-07-10",
    endDate: "2027-07-10",
    spots: [{ spotId: await spotId(number), sunbeds: 2 }],
  });
  if (!result.ok) throw new Error("booking failed");
  return result.bookingId;
}

/** Before the booking in `book`: it is in the future. After it: in the past. */
const BEFORE = "2027-07-01";
const AFTER = "2027-08-01";

async function retired(number: number): Promise<boolean> {
  const row = await db
    .selectFrom("spot")
    .select("retired_at")
    .where("area_id", "=", areaId)
    .where("number", "=", number)
    .executeTakeFirstOrThrow();
  return row.retired_at !== null;
}

const range = (from: number, to: number, skip: number[] = []) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((n) => !skip.includes(n));

describe("addWalkway (ADR 0034)", () => {
  it("takes one umbrella's place in each line it covers, and the numbers skip it", async () => {
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 })).toEqual({
      ok: true,
      areaName: "Main",
      from: null,
      to: { position: 10, fromLine: 2, toLine: 4 },
      removed: [210, 310, 410],
      restored: [],
    });
    expect(await line(1)).toEqual(range(101, 112));
    expect(await line(2)).toEqual(range(201, 212, [210]));
    expect(await line(4)).toEqual(range(401, 412, [410]));
    expect(await walkways()).toEqual([
      { id: expect.any(Number), position: 10, fromLine: 2, toLine: 4 },
    ]);
  });

  it("can sit past the end of a line, where there is nothing to remove", async () => {
    const result = await addWalkway(db, { areaId, position: 14, fromLine: 1, toLine: 1 });
    expect(result).toMatchObject({ ok: true, removed: [] });
    expect(await line(1)).toEqual(range(101, 112));
  });

  it("is refused, listing them, while an umbrella has a booking from today on", async () => {
    await book(310);
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 }, BEFORE)).toEqual({
      ok: false,
      error: "futureBookings",
      blocked: [
        { number: 310, customerName: "Rossi", startDate: "2027-07-10", endDate: "2027-07-10" },
      ],
    });
    expect(await line(2)).toEqual(range(201, 212));
    expect(await walkways()).toEqual([]);
  });

  it("retires an umbrella with past bookings: off the map, its booking kept", async () => {
    const bookingId = await book(310);
    expect(
      await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 }, AFTER),
    ).toMatchObject({ ok: true, removed: [210, 310, 410] });
    expect(await line(3)).toEqual(range(301, 312, [310]));
    expect(await retired(310)).toBe(true);
    const kept = await db
      .selectFrom("booking_spot")
      .innerJoin("spot", "spot.id", "booking_spot.spot_id")
      .select("spot.number")
      .where("booking_spot.booking_id", "=", bookingId)
      .execute();
    expect(kept).toEqual([{ number: 310 }]);
  });

  it("a cancelled booking doesn't block", async () => {
    const bookingId = await book(310);
    expect((await cancelBooking(db, USER, { bookingId })).ok).toBe(true);
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 })).toMatchObject({
      ok: true,
      removed: [210, 310, 410],
    });
  });

  it("refuses a second walkway on a cell already covered, but not beside it", async () => {
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 3 });
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 3, toLine: 4 })).toEqual({
      ok: false,
      error: "walkwayOverlap",
    });
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 4, toLine: 4 })).toMatchObject({
      ok: true,
      removed: [410],
    });
    expect(await addWalkway(db, { areaId, position: 5, fromLine: 2, toLine: 4 })).toMatchObject({
      ok: true,
      removed: [205, 305, 405],
    });
    expect(await walkways()).toHaveLength(3);
  });

  it("refuses lines the space doesn't have", async () => {
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 5 })).toEqual({
      ok: false,
      error: "noSuchLine",
    });
  });

  it("refuses an 11th walkway in one space", async () => {
    for (const position of range(1, 10)) {
      await addWalkway(db, { areaId, position, fromLine: 4, toLine: 4 });
    }
    expect(await addWalkway(db, { areaId, position: 11, fromLine: 4, toLine: 4 })).toEqual({
      ok: false,
      error: "tooManyWalkways",
    });
  });

  it.each([
    { position: 0, fromLine: 2, toLine: 4 },
    { position: 100, fromLine: 2, toLine: 4 },
    { position: 10, fromLine: 3, toLine: 2 },
    { position: 10, fromLine: 0, toLine: 2 },
    { position: "x", fromLine: 2, toLine: 4 },
    {},
  ])("refuses malformed input %o", async (span) => {
    expect(await addWalkway(db, { areaId, ...span })).toEqual({ ok: false, error: "invalid" });
  });

  it("refuses a space that doesn't exist", async () => {
    expect(await addWalkway(db, { areaId: 999, position: 10, fromLine: 2, toLine: 4 })).toEqual({
      ok: false,
      error: "notFound",
    });
  });

  it("leaves other beach spaces alone", async () => {
    const other = await addArea(db, { areaName: "North", lines: 4, umbrellasPerLine: 12 });
    if (!other.ok) throw new Error("addArea failed");
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    expect(await line(2, other.areaId)).toEqual(range(201, 212));
    expect(await walkways(other.areaId)).toEqual([]);
  });
});

describe("updateWalkway (ADR 0034)", () => {
  let walkwayId: number;

  beforeEach(async () => {
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    walkwayId = (await walkways())[0].id;
  });

  it("moves: umbrellas come back where it was and leave where it goes", async () => {
    expect(
      await updateWalkway(db, { areaId, walkwayId, position: 12, fromLine: 2, toLine: 4 }),
    ).toEqual({
      ok: true,
      areaName: "Main",
      from: { position: 10, fromLine: 2, toLine: 4 },
      to: { position: 12, fromLine: 2, toLine: 4 },
      removed: [212, 312, 412],
      restored: [210, 310, 410],
    });
    expect(await line(2)).toEqual(range(201, 211));
    expect(await walkways()).toEqual([{ id: walkwayId, position: 12, fromLine: 2, toLine: 4 }]);
  });

  it("moves at the end of a line without losing the last umbrella", async () => {
    await updateWalkway(db, { areaId, walkwayId, position: 11, fromLine: 2, toLine: 4 });
    expect(
      await updateWalkway(db, { areaId, walkwayId, position: 12, fromLine: 2, toLine: 4 }),
    ).toMatchObject({ ok: true, removed: [212, 312, 412], restored: [211, 311, 411] });
    expect(await line(2)).toEqual(range(201, 211));
  });

  it("narrows and widens by lines", async () => {
    expect(
      await updateWalkway(db, { areaId, walkwayId, position: 10, fromLine: 3, toLine: 4 }),
    ).toMatchObject({ ok: true, removed: [], restored: [210] });
    expect(
      await updateWalkway(db, { areaId, walkwayId, position: 10, fromLine: 1, toLine: 4 }),
    ).toMatchObject({ ok: true, removed: [110, 210], restored: [] });
  });

  it("is refused without a change when the new cells hold a future booking", async () => {
    await book(312);
    expect(
      await updateWalkway(db, { areaId, walkwayId, position: 12, fromLine: 2, toLine: 4 }, BEFORE),
    ).toMatchObject({ ok: false, error: "futureBookings", blocked: [{ number: 312 }] });
    expect(await line(3)).toEqual(range(301, 312, [310]));
    expect(await walkways()).toEqual([{ id: walkwayId, position: 10, fromLine: 2, toLine: 4 }]);
  });

  it("refuses overlapping another walkway", async () => {
    await addWalkway(db, { areaId, position: 5, fromLine: 2, toLine: 2 });
    expect(
      await updateWalkway(db, { areaId, walkwayId, position: 5, fromLine: 2, toLine: 4 }),
    ).toEqual({ ok: false, error: "walkwayOverlap" });
  });

  it("refuses a walkway of another space", async () => {
    const other = await addArea(db, { areaName: "North", lines: 2, umbrellasPerLine: 3 });
    if (!other.ok) throw new Error("addArea failed");
    expect(
      await updateWalkway(db, {
        areaId: other.areaId,
        walkwayId,
        position: 2,
        fromLine: 1,
        toLine: 1,
      }),
    ).toEqual({ ok: false, error: "notFound" });
  });
});

describe("removeWalkway (ADR 0034)", () => {
  it("puts the umbrellas back", async () => {
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    const walkwayId = (await walkways())[0].id;
    expect(await removeWalkway(db, { areaId, walkwayId })).toEqual({
      ok: true,
      areaName: "Main",
      from: { position: 10, fromLine: 2, toLine: 4 },
      to: null,
      removed: [],
      restored: [210, 310, 410],
    });
    expect(await line(3)).toEqual(range(301, 312));
    expect(await walkways()).toEqual([]);
  });

  it("puts back the same umbrella, with its id and past bookings", async () => {
    await book(310);
    const before = await spotId(310);
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 }, AFTER);
    const walkwayId = (await walkways())[0].id;
    expect(await removeWalkway(db, { areaId, walkwayId })).toMatchObject({
      ok: true,
      restored: [210, 310, 410],
    });
    expect(await spotId(310)).toBe(before);
    expect(await retired(310)).toBe(false);
  });

  it("keeps a retired umbrella's number: no other umbrella can take it", async () => {
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    expect(
      await updateSpot(db, {
        areaId,
        spotId: await spotId(211),
        number: 210,
        includedSunbeds: 2,
        maxSunbeds: 4,
      }),
    ).toEqual({ ok: false, error: "numberTaken" });
  });

  it("puts nothing back past the end of a line", async () => {
    await addWalkway(db, { areaId, position: 14, fromLine: 1, toLine: 2 });
    const walkwayId = (await walkways())[0].id;
    expect(await removeWalkway(db, { areaId, walkwayId })).toMatchObject({
      ok: true,
      restored: [],
    });
    expect(await line(1)).toEqual(range(101, 112));
  });

  it("refuses an unknown walkway", async () => {
    expect(await removeWalkway(db, { areaId, walkwayId: 999 })).toEqual({
      ok: false,
      error: "notFound",
    });
  });
});

describe("walkways and the rest of the layout", () => {
  it("adding umbrellas skips a covered position", async () => {
    await addWalkway(db, { areaId, position: 13, fromLine: 2, toLine: 2 });
    expect(await addUmbrellas(db, { areaId, lineNumber: 2, umbrellas: 2 })).toEqual({ ok: true });
    expect(await line(2)).toEqual([...range(201, 212), 214, 215]);
  });

  it("removing the last line shortens walkways, and drops one left with no lines", async () => {
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    await addWalkway(db, { areaId, position: 5, fromLine: 4, toLine: 4 });
    expect(await removeLastLine(db, { areaId, lineNumber: 4 })).toEqual({ ok: true });
    expect(await walkways()).toEqual([
      { id: expect.any(Number), position: 10, fromLine: 2, toLine: 3 },
    ]);
  });

  it("works the same on a space numbered from the right (ADR 0033)", async () => {
    await setNumbering(db, { areaId, numberedFromRight: true });
    expect(await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 })).toMatchObject({
      ok: true,
      removed: [210, 310, 410],
    });
    expect(await line(2)).toEqual(range(201, 212, [210]));
  });

  it("a booking racing a walkway: one of them wins, never both", async () => {
    const [booking, walkway] = await Promise.allSettled([
      book(310),
      addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 }),
    ]);
    const booked = booking.status === "fulfilled";
    const covered = walkway.status === "fulfilled" && walkway.value.ok;
    expect(booked !== covered).toBe(true);
    const spots = await line(3);
    expect(spots.includes(310)).toBe(booked);
  });

  it("a retired umbrella can't be booked, suggested or counted", async () => {
    const id310 = await spotId(310);
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    const result = await createBooking(db, USER, {
      customerName: "Rossi",
      customerPhone: null,
      startDate: "2027-07-10",
      endDate: "2027-07-10",
      spots: [{ spotId: id310, sunbeds: 2 }],
    });
    expect(result.ok).toBe(false);
    const counts = await loadDayCounts(db, areaId, "2027-07-10");
    expect(counts.umbrellas.total).toBe(45);
    const suggested = await suggestQuickBook(
      db,
      {
        areaId,
        umbrellas: 12,
        sunbeds: 24,
        deckchairs: 0,
        startDate: "2027-07-10",
        endDate: "2027-07-10",
      },
      BEFORE,
    );
    const numbers = suggested.ok
      ? suggested.suggestions.flatMap((s) => s.spots.map((x) => x.number))
      : [];
    expect(numbers).not.toContain(310);
  });

  it("a booking can't be moved onto a retired umbrella", async () => {
    const bookingId = await book(305);
    const to310 = await spotId(310);
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    expect(
      await moveBooking(db, USER, {
        bookingId,
        spots: [{ fromSpotId: await spotId(305), toSpotId: to310 }],
      }),
    ).toEqual({ ok: false, error: "invalid" });
  });

  it("a season pass with days given back still blocks: the holder can take them again", async () => {
    await createSeason(db, { name: "Estate 2027", startDate: "2027-06-01", endDate: "2027-09-15" });
    const seasonId = (await listSeasons(db))[0].id;
    const pass = await createSeasonPass(
      db,
      USER,
      {
        seasonId,
        startDate: "2027-06-01",
        customerName: "Bianchi",
        spots: [{ spotId: await spotId(310), sunbeds: 2 }],
      },
      "2027-05-01",
    );
    if (!pass.ok) throw new Error(`pass failed: ${pass.error}`);
    const released = await releaseDays(
      db,
      USER,
      { bookingId: pass.bookingId, startDate: "2027-07-01", endDate: "2027-09-15" },
      "2027-05-01",
    );
    expect(released.ok).toBe(true);
    // From 1 July every day left on 310 is one the holder gave back.
    expect(
      await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 }, "2027-07-01"),
    ).toMatchObject({ ok: false, error: "futureBookings", blocked: [{ number: 310 }] });
  });

  it("an undo racing a walkway: never a booking on a retired umbrella", async () => {
    const bookingId = await book(310);
    expect((await cancelBooking(db, USER, { bookingId })).ok).toBe(true);
    const cancelEntry = await db
      .selectFrom("audit_log")
      .select("id")
      .orderBy("id", "desc")
      .executeTakeFirstOrThrow();
    const [undone, walkway] = await Promise.all([
      undoEntry(db, { id: USER, role: "admin" }, { entryId: cancelEntry.id }),
      addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 }),
    ]);
    expect(undone.ok !== walkway.ok).toBe(true);
    const days = await db
      .selectFrom("spot_day")
      .innerJoin("spot", "spot.id", "spot_day.spot_id")
      .select("spot.retired_at")
      .where("spot.number", "=", 310)
      .execute();
    expect(days.every((d) => d.retired_at === null)).toBe(true);
  });

  it("undoing a cancel is refused when a walkway has retired its umbrella since", async () => {
    const bookingId = await book(310);
    expect((await cancelBooking(db, USER, { bookingId })).ok).toBe(true);
    const cancelEntry = await db
      .selectFrom("audit_log")
      .select("id")
      .orderBy("id", "desc")
      .executeTakeFirstOrThrow();
    await addWalkway(db, { areaId, position: 10, fromLine: 2, toLine: 4 });
    // Today, as the cancel was: only today's entries can be undone (ADR 0024).
    const undone = await undoEntry(db, { id: USER, role: "admin" }, { entryId: cancelEntry.id });
    expect(undone).toMatchObject({ ok: false, error: "taken" });
    expect(await retired(310)).toBe(true);
  });

  it("removing the space removes its walkways", async () => {
    const other = await addArea(db, { areaName: "North", lines: 2, umbrellasPerLine: 3 });
    if (!other.ok) throw new Error("addArea failed");
    await addWalkway(db, { areaId: other.areaId, position: 2, fromLine: 1, toLine: 2 });
    expect(await removeArea(db, { areaId: other.areaId })).toEqual({ ok: true });
    expect(await db.selectFrom("walkway").selectAll().execute()).toEqual([]);
  });
});
