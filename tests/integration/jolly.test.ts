import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, getDb } from "@/db/client";
import { runMigrations } from "@/db/migrator";
import type { DB } from "@/db/types";
import { addWalkway } from "@/lib/beach/walkways";
import { loadJollies, setJolly } from "@/lib/beach/jolly";
import { addArea } from "@/lib/beach/edit";
import { loadBeach, setupBeach } from "@/lib/beach/layout";
import { addDays, venueToday } from "@/i18n/format";
import { cancelBooking, createBooking } from "@/lib/booking/bookings";
import { loadDayCounts } from "@/lib/booking/counts";
import { moveBooking } from "@/lib/booking/move";
import { createSeasonPass, releaseDays } from "@/lib/booking/passes";
import { suggestQuickBook } from "@/lib/booking/quick-book";
import { createSeason, listSeasons } from "@/lib/booking/seasons";
import { undoEntry } from "@/lib/booking/undo";
import { testDatabaseUrl } from "./test-database";

// Daily jolly umbrellas (ADR 0036, 0037): kept free for one day, set by any staff member.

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

async function jollyNumbers(day = DAY): Promise<number[]> {
  const ids = await loadJollies(db, areaId, day);
  const beach = await loadBeach(db, areaId);
  return (beach?.lines ?? []).flatMap((l) =>
    l.spots.filter((s) => ids.has(s.id)).map((s) => s.number),
  );
}

const jollyOn = async (numbers: number[], day = DAY, jolly = true) =>
  setJolly(
    db,
    USER,
    { spotIds: await Promise.all(numbers.map((n) => spotId(n))), day, jolly },
    TODAY,
  );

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
  it("marks umbrellas as jolly for one day and clears them", async () => {
    expect(await jollyOn([106, 206])).toEqual({ ok: true, numbers: [106, 206] });
    expect(await jollyNumbers()).toEqual([106, 206]);
    expect(await jollyNumbers("2027-07-11")).toEqual([]);
    expect(await jollyOn([106], DAY, false)).toEqual({ ok: true, numbers: [106] });
    expect(await jollyNumbers()).toEqual([206]);
  });

  it("logs each change in the activity list, once, naming the umbrellas and the day", async () => {
    await jollyOn([104]);
    await jollyOn([104]);
    await jollyOn([104], DAY, false);
    const entries = await db
      .selectFrom("audit_log")
      .select(["user_id", "action", "detail", "change"])
      .orderBy("id")
      .execute();
    const detail = (to: string) => ({
      what: "setJolly",
      to,
      area: "Main",
      numbers: "104",
      day: DAY,
    });
    expect(entries).toEqual([
      { user_id: USER, action: "beach", detail: detail("on"), change: null },
      { user_id: USER, action: "beach", detail: detail("off"), change: null },
    ]);
  });

  it("can be set today but not on a past day", async () => {
    expect((await jollyOn([101], TODAY)).ok).toBe(true);
    expect(await jollyOn([102], "2027-06-30")).toEqual({ ok: false, error: "past" });
  });

  it("refuses an umbrella booked that day, and leaves the others alone", async () => {
    await bookOn(105);
    expect(await jollyOn([104, 105])).toEqual({ ok: false, error: "taken" });
    expect(await jollyNumbers()).toEqual([]);
    expect((await jollyOn([105], "2027-07-11")).ok).toBe(true);
  });

  it("refuses an umbrella that doesn't exist, is retired, or is in another space", async () => {
    const other = await addArea(db, { areaName: "Pier", lines: 1, umbrellasPerLine: 3 });
    if (!other.ok) throw new Error("area");
    const pier = await spotId(101, other.areaId);
    await addWalkway(db, { areaId, position: 3, fromLine: 2, toLine: 2 });
    const retired = await spotId(203);
    for (const spotIds of [[999_999], [retired], [await spotId(101), pier], []])
      expect(await setJolly(db, USER, { spotIds, day: DAY, jolly: true }, TODAY)).toEqual({
        ok: false,
        error: "invalid",
      });
    expect(await jollyNumbers()).toEqual([]);
  });
});

describe("a jolly day is kept free", () => {
  beforeEach(async () => {
    await jollyOn([106]);
  });

  it("can't be booked that day, but can on other days", async () => {
    expect(await bookOn(106)).toEqual({ ok: false, error: "jolly" });
    expect((await bookOn(106, "2027-07-11", "2027-07-12")).ok).toBe(true);
    expect(await bookOn(106, "2027-07-09", "2027-07-10")).toEqual({ ok: false, error: "jolly" });
    await jollyOn([106], DAY, false);
    expect((await bookOn(106)).ok).toBe(true);
  });

  it("can't take a season pass that covers it", async () => {
    await createSeason(db, { name: "Estate 2027", startDate: "2027-06-01", endDate: "2027-09-15" });
    const [season] = await listSeasons(db);
    const pass = async (startDate: string) =>
      createSeasonPass(
        db,
        USER,
        {
          customerName: "Bianchi",
          seasonId: season.id,
          startDate,
          spots: [{ spotId: await spotId(106), sunbeds: 2 }],
        },
        TODAY,
      );
    expect(await pass("2027-07-05")).toEqual({ ok: false, error: "jolly" });
    expect((await pass("2027-07-11")).ok).toBe(true);
  });

  it("can't be moved onto that day, but can on a day after it", async () => {
    const onDay = await bookOn(101);
    const later = await bookOn(102, "2027-07-11", "2027-07-11");
    if (!onDay.ok || !later.ok) throw new Error("booking");
    const to106 = async (bookingId: number, from: number) =>
      moveBooking(
        db,
        USER,
        { bookingId, spots: [{ fromSpotId: await spotId(from), toSpotId: await spotId(106) }] },
        TODAY,
      );
    expect(await to106(onDay.bookingId, 101)).toEqual({ ok: false, error: "jolly" });
    expect((await to106(later.bookingId, 102)).ok).toBe(true);
  });

  it("can't be reached by stretching a booking's dates over it", async () => {
    const booked = await bookOn(106, "2027-07-11", "2027-07-11");
    if (!booked.ok) throw new Error("booking");
    const id = await spotId(106);
    expect(
      await moveBooking(
        db,
        USER,
        {
          bookingId: booked.bookingId,
          spots: [{ fromSpotId: id, toSpotId: id }],
          startDate: DAY,
          endDate: "2027-07-11",
        },
        TODAY,
      ),
    ).toEqual({ ok: false, error: "jolly" });
  });

  it("is not counted as free that day, and quick book skips it for that day", async () => {
    expect((await loadDayCounts(db, areaId, DAY)).umbrellas).toEqual({ free: 11, total: 12 });
    expect((await loadDayCounts(db, areaId, "2027-07-11")).umbrellas).toEqual({
      free: 12,
      total: 12,
    });
    const quick = (startDate: string, endDate: string) =>
      suggestQuickBook(
        db,
        { areaId, umbrellas: 12, sunbeds: 24, deckchairs: 0, startDate, endDate },
        TODAY,
      );
    expect((await quick(DAY, DAY)).ok).toBe(false);
    expect((await quick("2027-07-11", "2027-07-12")).ok).toBe(true);
  });
});

describe("a jolly day stays empty", () => {
  it("can't go on a day a pass holder gave back, or on a no-show", async () => {
    await createSeason(db, { name: "Estate 2027", startDate: "2027-06-01", endDate: "2027-09-15" });
    const [season] = await listSeasons(db);
    const pass = await createSeasonPass(
      db,
      USER,
      {
        customerName: "Bianchi",
        seasonId: season.id,
        startDate: TODAY,
        spots: [{ spotId: await spotId(104), sunbeds: 2 }],
      },
      TODAY,
    );
    if (!pass.ok) throw new Error("pass");
    const range = { bookingId: pass.bookingId, startDate: DAY, endDate: DAY };
    expect((await releaseDays(db, USER, range, TODAY)).ok).toBe(true);
    expect(await jollyOn([104])).toEqual({ ok: false, error: "taken" });
    await bookOn(105);
    await sql`update spot_day set state = 'no_show'
      where spot_id = ${await spotId(105)} and date = ${DAY}`.execute(db);
    expect(await jollyOn([105])).toEqual({ ok: false, error: "taken" });
  });

  it("undoing a cancel is refused when the day became a jolly since", async () => {
    const today = venueToday();
    const day = addDays(today, 5);
    const booked = await createBooking(db, USER, {
      customerName: "Rossi",
      startDate: day,
      endDate: day,
      spots: [{ spotId: await spotId(103), sunbeds: 2 }],
    });
    if (!booked.ok) throw new Error("booking");
    expect((await cancelBooking(db, USER, { bookingId: booked.bookingId })).ok).toBe(true);
    const cancelEntry = await db
      .selectFrom("audit_log")
      .select("id")
      .orderBy("id", "desc")
      .executeTakeFirstOrThrow();
    expect((await setJolly(db, USER, { spotIds: [await spotId(103)], day, jolly: true })).ok).toBe(
      true,
    );
    const undone = await undoEntry(db, { id: USER, role: "admin" }, { entryId: cancelEntry.id });
    expect(undone).toMatchObject({
      ok: false,
      error: "taken",
      clashes: [{ spotNumber: 103, date: day }],
    });
  });

  it("of a booking and a jolly at the same moment, exactly one wins", async () => {
    for (let round = 0; round < 5; round++) {
      const day = addDays(DAY, round + 1);
      const [booked, jolly] = await Promise.all([bookOn(102, day, day), jollyOn([102], day)]);
      expect(booked.ok !== jolly.ok).toBe(true);
    }
  });
});
