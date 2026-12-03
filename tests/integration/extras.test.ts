import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, getDb } from "@/db/client";
import { createMigrator, runMigrations } from "@/db/migrator";
import type { DB } from "@/db/types";
import { addDays } from "@/i18n/format";
import { setStock } from "@/lib/beach/edit";
import { loadBeach, setupBeach } from "@/lib/beach/layout";
import { listActivity, type Viewer } from "@/lib/booking/audit";
import { cancelBooking, createBooking, type CreateBookingInput } from "@/lib/booking/bookings";
import { editExtras } from "@/lib/booking/extras";
import { moveBooking } from "@/lib/booking/move";
import { createSeasonPass, releaseDays } from "@/lib/booking/passes";
import { createSeason, listSeasons } from "@/lib/booking/seasons";
import { undoEntry } from "@/lib/booking/undo";
import { stampToday } from "./audit-clock";
import { testDatabaseUrl } from "./test-database";

// Changing sunbeds and deckchairs on a booking (ADR 0038, docs/plans/edit-extras.md).

let db: Kysely<DB>;
let migrated = false;
let areaId: number;
/** Spot id by umbrella number. */
let spot: Record<number, number>;
let seasonId: number;
const TODAY = "2027-06-20";
const TOMORROW = addDays(TODAY, 1);
const ANNA: Viewer = { id: "u-anna", role: "staff" };
const BRUNO: Viewer = { id: "u-bruno", role: "staff" };
const ADMIN: Viewer = { id: "u-admin", role: "admin" };

/** A day in July 2027, well after TODAY. */
const jul = (day: number) => `2027-07-${String(day).padStart(2, "0")}`;

const TRUNCATE = sql`truncate venue, area, area_line, spot, season, booking, booking_spot,
  spot_day, check_in, audit_log, "user" restart identity cascade`;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  const result = await runMigrations(db, "up");
  if (result.error) throw result.error;
  migrated = true;
});

beforeEach(async () => {
  if (!migrated) throw new Error("migrations did not run; refusing to truncate");
  await TRUNCATE.execute(db);
  await db
    .insertInto("user")
    .values(
      [
        [ANNA, "Anna"],
        [BRUNO, "Bruno"],
        [ADMIN, "Carla"],
      ].map(([viewer, name]) => {
        const { id } = viewer as Viewer;
        return { id, name: name as string, email: `${id}@x.invalid`, username: id.slice(2) };
      }),
    )
    .execute();
  await setupBeach(db, { venueName: "Lido", areaName: "Main", lines: 2, umbrellasPerLine: 5 });
  const beach = await loadBeach(db);
  if (!beach) throw new Error("no beach");
  areaId = beach.areaId;
  spot = Object.fromEntries(beach.lines.flatMap((l) => l.spots.map((s) => [s.number, s.id])));
  await createSeason(db, { name: "Estate 2027", startDate: "2027-06-01", endDate: "2027-09-15" });
  seasonId = (await listSeasons(db))[0].id;
});

afterAll(async () => {
  // Leave no extras entries behind: other files roll the audit actions back.
  if (migrated) await TRUNCATE.execute(db);
  await db.destroy();
  await getDb().destroy();
});

function booking(overrides: Partial<CreateBookingInput> = {}): CreateBookingInput {
  return {
    customerName: "Rossi",
    customerPhone: "",
    startDate: jul(10),
    endDate: jul(12),
    spots: [{ spotId: spot[101], sunbeds: 2 }],
    allowOverStock: true,
    ...overrides,
  };
}

async function book(overrides: Partial<CreateBookingInput> = {}, by = ANNA, today = TODAY) {
  const result = await createBooking(db, by.id, booking(overrides), today);
  if (!result.ok) throw new Error(`booking failed: ${result.error}`);
  return result.bookingId;
}

/** 101 with 2 sunbeds and 102 with 1, for jul 10–12. */
function twoUmbrellas(overrides: Partial<CreateBookingInput> = {}) {
  return book({
    spots: [
      { spotId: spot[101], sunbeds: 2 },
      { spotId: spot[102], sunbeds: 1 },
    ],
    ...overrides,
  });
}

async function sellPass(startDate = TODAY) {
  const result = await createSeasonPass(
    db,
    ANNA.id,
    { seasonId, startDate, customerName: "Bianchi", spots: [{ spotId: spot[201], sunbeds: 2 }] },
    TODAY,
  );
  if (!result.ok) throw new Error(`pass failed: ${result.error}`);
  return result.bookingId;
}

async function stock(sunbedStock: number | null, deckchairStock: number | null = null) {
  const result = await setStock(db, { areaId, sunbedStock, deckchairStock });
  if (!result.ok) throw new Error(`stock failed: ${result.error}`);
}

type Sunbeds = [number, number][];

/** [umbrella number, sunbeds] pairs as the form sends them. */
const beds = (pairs: Sunbeds) => pairs.map(([n, sunbeds]) => ({ spotId: spot[n], sunbeds }));

interface Edit {
  sunbeds: Sunbeds;
  deckchairs: number;
  /** What the form opened with. */
  from: { sunbeds: Sunbeds; deckchairs: number };
  allowOverStock?: boolean;
}

function editInput(bookingId: number, e: Edit) {
  return {
    bookingId,
    sunbeds: beds(e.sunbeds),
    deckchairs: e.deckchairs,
    expected: { sunbeds: beds(e.from.sunbeds), deckchairs: e.from.deckchairs },
    ...(e.allowOverStock !== undefined && { allowOverStock: e.allowOverStock }),
  };
}

function edit(bookingId: number, e: Edit, by = ANNA, today = TODAY) {
  return editExtras(db, by.id, editInput(bookingId, e), today);
}

/** The default booking (101 with 2 sunbeds, no deckchairs) to 3 sunbeds and 1 deckchair. */
const UP: Edit = {
  sunbeds: [[101, 3]],
  deckchairs: 1,
  from: { sunbeds: [[101, 2]], deckchairs: 0 },
};

async function latestId(): Promise<number> {
  const [entry] = await listActivity(db, new Date(0), 1);
  return entry.id;
}

async function undo(entryId: number, by = ANNA, today = TODAY) {
  await stampToday(db, entryId, today);
  return undoEntry(db, by, { entryId }, today, new Date());
}

/** The booking's own umbrellas now (booking_spot.current) and their sunbeds. */
async function currentSpots(bookingId: number) {
  const { rows } = await sql<{ number: number; sunbeds: number }>`
    select s.number, bs.sunbeds from booking_spot bs join spot s on s.id = bs.spot_id
    where bs.booking_id = ${bookingId} and bs.current order by s.number`.execute(db);
  return rows;
}

async function deckchairsOf(bookingId: number): Promise<number> {
  const row = await db
    .selectFrom("booking")
    .select("deckchairs")
    .where("id", "=", bookingId)
    .executeTakeFirstOrThrow();
  return row.deckchairs;
}

async function statusOf(bookingId: number): Promise<string> {
  const row = await db
    .selectFrom("booking")
    .select("status")
    .where("id", "=", bookingId)
    .executeTakeFirstOrThrow();
  return row.status;
}

async function actions(): Promise<string[]> {
  const { rows } = await sql<{ action: string }>`
    select action from audit_log order by id`.execute(db);
  return rows.map((r) => r.action);
}

async function storedEntry(action: string) {
  return db
    .selectFrom("audit_log")
    .select(["user_id", "booking_id", "detail", "change"])
    .where("action", "=", action as never)
    .orderBy("id", "desc")
    .executeTakeFirstOrThrow();
}

async function bookingSpotId(bookingId: number, number: number): Promise<number> {
  const row = await db
    .selectFrom("booking_spot")
    .select("id")
    .where("booking_id", "=", bookingId)
    .where("spot_id", "=", spot[number])
    .executeTakeFirstOrThrow();
  return row.id;
}

/** Every booking, booking_spot, spot_day and audit_log row, to prove a refused edit wrote nothing. */
async function snapshot() {
  const dump = async (table: string) =>
    (
      await sql<{ row: unknown }>`select to_jsonb(t) as row from ${sql.table(table)} t
        order by t.id`.execute(db)
    ).rows.map((r) => r.row);
  return {
    booking: await dump("booking"),
    bookingSpot: await dump("booking_spot"),
    spotDay: await dump("spot_day"),
    auditLog: await dump("audit_log"),
  };
}

/** Expects the edit to be refused with `result` and to leave every row as it was. */
async function expectRefused(run: () => Promise<unknown>, result: unknown) {
  const before = await snapshot();
  expect(await run()).toEqual(result);
  expect(await snapshot()).toEqual(before);
}

describe("editExtras: changes the whole booking (AC 2)", () => {
  it("sets an umbrella's sunbeds and the booking's deckchairs", async () => {
    const id = await book();
    expect(await edit(id, UP)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
    expect(await deckchairsOf(id)).toBe(1);
    expect(await actions()).toEqual(["book", "extras"]);
  });

  it("sets each umbrella of a booking on its own, and can lower as well as raise", async () => {
    const id = await twoUmbrellas({ deckchairs: 3 });
    expect(
      await edit(id, {
        sunbeds: [
          [101, 0],
          [102, 3],
        ],
        deckchairs: 1,
        from: {
          sunbeds: [
            [101, 2],
            [102, 1],
          ],
          deckchairs: 3,
        },
      }),
    ).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([
      { number: 101, sunbeds: 0 },
      { number: 102, sunbeds: 3 },
    ]);
    expect(await deckchairsOf(id)).toBe(1);
  });

  it("accepts the umbrellas in any order", async () => {
    const id = await twoUmbrellas();
    expect(
      await edit(id, {
        sunbeds: [
          [102, 2],
          [101, 2],
        ],
        deckchairs: 0,
        from: {
          sunbeds: [
            [102, 1],
            [101, 2],
          ],
          deckchairs: 0,
        },
      }),
    ).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([
      { number: 101, sunbeds: 2 },
      { number: 102, sunbeds: 2 },
    ]);
  });

  it("changes a season pass, including one that started before today", async () => {
    const pass = await sellPass();
    const later = addDays(TODAY, 5);
    expect(
      await edit(
        pass,
        { sunbeds: [[201, 3]], deckchairs: 2, from: { sunbeds: [[201, 2]], deckchairs: 0 } },
        ANNA,
        later,
      ),
    ).toEqual({ ok: true });
    expect(await currentSpots(pass)).toEqual([{ number: 201, sunbeds: 3 }]);
    expect(await deckchairsOf(pass)).toBe(2);
  });

  it("changes a booking whose last day is today", async () => {
    const id = await book(
      { startDate: addDays(TODAY, -2), endDate: TODAY },
      ANNA,
      addDays(TODAY, -2),
    );
    expect(await edit(id, UP)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
  });

  it("leaves the booking's days and dates alone", async () => {
    const id = await book();
    const days = async () =>
      (
        await sql<{ row: unknown }>`select to_jsonb(sd) as row from spot_day sd
          order by sd.id`.execute(db)
      ).rows;
    const before = await days();
    await edit(id, UP);
    expect(await days()).toEqual(before);
    expect(
      await db
        .selectFrom("booking")
        .select(["start_date", "end_date", "kind", "status"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ start_date: jul(10), end_date: jul(12), kind: "multi_day", status: "active" });
  });

  it("writes the umbrella, the booking and the entry in one transaction", async () => {
    const id = await book();
    await edit(id, UP);
    const { rows } = await sql<{ x: string }>`
      select xmin::text as x from booking_spot where booking_id = ${id}
      union select xmin::text from booking where id = ${id}
      union select xmin::text from audit_log where action = 'extras'`.execute(db);
    expect(rows).toHaveLength(1);
  });
});

describe("editExtras: the activity entry (AC 5)", () => {
  it("logs who changed which booking, from and to (total sunbeds), without customer data", async () => {
    const id = await twoUmbrellas();
    await edit(
      id,
      {
        sunbeds: [
          [101, 3],
          [102, 1],
        ],
        deckchairs: 1,
        from: {
          sunbeds: [
            [101, 2],
            [102, 1],
          ],
          deckchairs: 0,
        },
      },
      BRUNO,
    );
    const [entry] = await listActivity(db, new Date(0), 500);
    expect(entry).toMatchObject({
      action: "extras",
      userId: BRUNO.id,
      bookingId: id,
      customerName: "Rossi",
      spots: [101, 102],
      undoable: true,
      undone: false,
      detail: { fromSunbeds: 3, toSunbeds: 4, fromDeckchairs: 0, toDeckchairs: 1 },
    });
    expect(entry.detail).not.toHaveProperty("overStockDays");
    expect(JSON.stringify(await storedEntry("extras"))).not.toContain("Rossi");
  });

  it("records deckchairs and the changed umbrellas' sunbeds as the change, as a move does", async () => {
    const id = await twoUmbrellas();
    await edit(id, {
      sunbeds: [
        [101, 3],
        [102, 1],
      ],
      deckchairs: 2,
      from: {
        sunbeds: [
          [101, 2],
          [102, 1],
        ],
        deckchairs: 0,
      },
    });
    const { change } = await storedEntry("extras");
    expect(change).toEqual({
      before: { status: "active", endDate: jul(12), deckchairs: 0 },
      after: { status: "active", endDate: jul(12), deckchairs: 2 },
      added: [],
      removed: [],
      moved: [],
      spots: [
        {
          bookingSpotId: await bookingSpotId(id, 101),
          before: { current: true, sunbeds: 2 },
          after: { current: true, sunbeds: 3 },
        },
      ],
    });
  });

  it("records deckchairs even when only sunbeds change", async () => {
    const id = await book({ deckchairs: 1 });
    await edit(id, {
      sunbeds: [[101, 1]],
      deckchairs: 1,
      from: { sunbeds: [[101, 2]], deckchairs: 1 },
    });
    const { change, detail } = await storedEntry("extras");
    expect(change).toMatchObject({ before: { deckchairs: 1 }, after: { deckchairs: 1 } });
    expect(detail).toEqual({ fromSunbeds: 2, toSunbeds: 1, fromDeckchairs: 1, toDeckchairs: 1 });
  });
});

describe("editExtras: refused, nothing written (AC 3, AC 7)", () => {
  it("answers unchanged for the values the booking already has", async () => {
    const id = await book({ deckchairs: 1 });
    await expectRefused(
      () =>
        edit(id, {
          sunbeds: [[101, 2]],
          deckchairs: 1,
          from: { sunbeds: [[101, 2]], deckchairs: 1 },
        }),
      { ok: false, error: "unchanged" },
    );
  });

  it("answers notFound for a cancelled or unknown booking", async () => {
    const id = await book();
    await cancelBooking(db, ANNA.id, { bookingId: id }, TODAY);
    await expectRefused(() => edit(id, UP), { ok: false, error: "notFound" });
    await expectRefused(() => edit(999, UP), { ok: false, error: "notFound" });
  });

  it("answers ended for a booking whose last day was yesterday", async () => {
    const earlier = addDays(TODAY, -5);
    const id = await book({ startDate: earlier, endDate: addDays(TODAY, -1) }, ANNA, earlier);
    await expectRefused(() => edit(id, UP), { ok: false, error: "ended" });
  });

  it("answers changed when the opening sunbeds are not the stored ones", async () => {
    const id = await book();
    await expectRefused(() => edit(id, { ...UP, from: { sunbeds: [[101, 1]], deckchairs: 0 } }), {
      ok: false,
      error: "changed",
    });
  });

  it("answers changed when the opening deckchairs are not the stored ones", async () => {
    const id = await book({ deckchairs: 2 });
    await expectRefused(() => edit(id, UP), { ok: false, error: "changed" });
  });

  it("answers changed when the umbrellas are not the booking's (moved meanwhile)", async () => {
    const id = await book({ spots: [{ spotId: spot[105], sunbeds: 2 }] });
    await expectRefused(() => edit(id, UP), { ok: false, error: "changed" });
  });

  it("answers changed when the form leaves out one of the booking's umbrellas", async () => {
    const id = await twoUmbrellas();
    await expectRefused(() => edit(id, UP), { ok: false, error: "changed" });
  });

  it("refuses more sunbeds than an umbrella holds (max_sunbeds, per umbrella)", async () => {
    const id = await twoUmbrellas();
    await sql`update spot set max_sunbeds = 2 where id = ${spot[102]}`.execute(db);
    const from = {
      sunbeds: [
        [101, 2],
        [102, 1],
      ] as Sunbeds,
      deckchairs: 0,
    };
    await expectRefused(
      () =>
        edit(id, {
          sunbeds: [
            [101, 3],
            [102, 3],
          ],
          deckchairs: 0,
          from,
        }),
      { ok: false, error: "sunbeds" },
    );
    await expectRefused(
      () =>
        edit(id, {
          sunbeds: [
            [101, 4],
            [102, 1],
          ],
          deckchairs: 0,
          from,
        }),
      { ok: false, error: "sunbeds" },
    );
    expect(
      await edit(id, {
        sunbeds: [
          [101, 3],
          [102, 2],
        ],
        deckchairs: 0,
        from,
      }),
    ).toEqual({ ok: true });
  });

  it("allows 2 deckchairs per umbrella and refuses one more (2n / 2n+1)", async () => {
    const one = await book();
    const from = { sunbeds: [[101, 2]] as Sunbeds, deckchairs: 0 };
    await expectRefused(() => edit(one, { sunbeds: [[101, 2]], deckchairs: 3, from }), {
      ok: false,
      error: "invalid",
    });
    expect(await edit(one, { sunbeds: [[101, 2]], deckchairs: 2, from })).toEqual({ ok: true });

    const two = await twoUmbrellas({ startDate: jul(20), endDate: jul(20) });
    const pair = {
      sunbeds: [
        [101, 2],
        [102, 1],
      ] as Sunbeds,
      deckchairs: 0,
    };
    await expectRefused(() => edit(two, { sunbeds: pair.sunbeds, deckchairs: 5, from: pair }), {
      ok: false,
      error: "invalid",
    });
    expect(await edit(two, { sunbeds: pair.sunbeds, deckchairs: 4, from: pair })).toEqual({
      ok: true,
    });
  });

  it.each([
    ["no expected values", { bookingId: 1, sunbeds: [{ spotId: 1, sunbeds: 2 }], deckchairs: 0 }],
    [
      "negative deckchairs",
      {
        bookingId: 1,
        sunbeds: [{ spotId: 1, sunbeds: 2 }],
        deckchairs: -1,
        expected: { sunbeds: [{ spotId: 1, sunbeds: 2 }], deckchairs: 0 },
      },
    ],
    [
      "an umbrella twice",
      {
        bookingId: 1,
        sunbeds: [
          { spotId: 1, sunbeds: 2 },
          { spotId: 1, sunbeds: 3 },
        ],
        deckchairs: 0,
        expected: { sunbeds: [{ spotId: 1, sunbeds: 2 }], deckchairs: 0 },
      },
    ],
    ["a string", "x"],
  ])("rejects malformed input: %s", async (_, input) => {
    await book();
    const before = await snapshot();
    expect(await editExtras(db, ANNA.id, input, TODAY)).toEqual({ ok: false, error: "invalid" });
    expect(await snapshot()).toEqual(before);
  });
});

describe("editExtras: stock (AC 4, ADR 0021)", () => {
  it("warns with the days over, writes nothing, then saves when allowed and logs it", async () => {
    await stock(3, 5);
    const id = await book();
    await book(
      { startDate: jul(11), endDate: jul(11), spots: [{ spotId: spot[102], sunbeds: 1 }] },
      BRUNO,
    );
    await expectRefused(() => edit(id, UP), {
      ok: false,
      error: "stock",
      days: [{ date: jul(11), sunbeds: 1, deckchairs: 0 }],
    });
    expect(await edit(id, { ...UP, allowOverStock: true })).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
    expect((await storedEntry("extras")).detail).toEqual({
      fromSunbeds: 2,
      toSunbeds: 3,
      fromDeckchairs: 0,
      toDeckchairs: 1,
      overStockDays: 1,
    });
  });

  it("saves exactly at the stock without a warning", async () => {
    await stock(3, 1);
    const id = await book();
    expect(await edit(id, UP)).toEqual({ ok: true });
  });

  it("checks only the item that goes up", async () => {
    const id = await book({ deckchairs: 1 });
    // Both stocks already over (lowered after booking): sunbeds 2 > 1, deckchairs 1 > 0.
    await stock(1, 0);
    expect(
      await edit(id, {
        sunbeds: [[101, 2]],
        deckchairs: 2,
        from: { sunbeds: [[101, 2]], deckchairs: 1 },
      }),
    ).toEqual({
      ok: false,
      error: "stock",
      days: [jul(10), jul(11), jul(12)].map((date) => ({ date, sunbeds: 0, deckchairs: 2 })),
    });
    expect(
      await edit(id, {
        sunbeds: [[101, 3]],
        deckchairs: 1,
        from: { sunbeds: [[101, 2]], deckchairs: 1 },
      }),
    ).toEqual({
      ok: false,
      error: "stock",
      days: [jul(10), jul(11), jul(12)].map((date) => ({ date, sunbeds: 2, deckchairs: 0 })),
    });
  });

  it("never warns when lowering, even while still over the stock", async () => {
    const id = await book({ spots: [{ spotId: spot[101], sunbeds: 3 }], deckchairs: 2 });
    await stock(1, 0);
    expect(
      await edit(id, {
        sunbeds: [[101, 2]],
        deckchairs: 1,
        from: { sunbeds: [[101, 3]], deckchairs: 2 },
      }),
    ).toEqual({ ok: true });
    expect((await storedEntry("extras")).detail).not.toHaveProperty("overStockDays");
  });

  it("does not warn about a raise that goes over only on a day already past", async () => {
    await stock(2);
    const start = addDays(TODAY, -2);
    const id = await book(
      { startDate: start, endDate: TOMORROW, spots: [{ spotId: spot[101], sunbeds: 1 }] },
      ANNA,
      start,
    );
    await book(
      {
        startDate: addDays(TODAY, -1),
        endDate: addDays(TODAY, -1),
        spots: [{ spotId: spot[102], sunbeds: 1 }],
      },
      BRUNO,
      start,
    );
    expect(
      await edit(id, {
        sunbeds: [[101, 2]],
        deckchairs: 0,
        from: { sunbeds: [[101, 1]], deckchairs: 0 },
      }),
    ).toEqual({ ok: true });
  });

  it("does not count a pass's released days against the stock", async () => {
    await stock(3);
    const pass = await sellPass();
    await releaseDays(
      db,
      ANNA.id,
      { bookingId: pass, startDate: TOMORROW, endDate: TOMORROW },
      TODAY,
    );
    await book({
      startDate: TOMORROW,
      endDate: TOMORROW,
      spots: [{ spotId: spot[101], sunbeds: 3 }],
    });
    expect(
      await edit(pass, {
        sunbeds: [[201, 3]],
        deckchairs: 0,
        from: { sunbeds: [[201, 2]], deckchairs: 0 },
      }),
    ).toEqual({ ok: true });
  });

  it("does not list a released day on which the space is already over the stock", async () => {
    await stock(3);
    const pass = await sellPass();
    await releaseDays(
      db,
      ANNA.id,
      { bookingId: pass, startDate: TOMORROW, endDate: TOMORROW },
      TODAY,
    );
    await book({
      startDate: TOMORROW,
      endDate: TOMORROW,
      spots: [
        { spotId: spot[101], sunbeds: 3 },
        { spotId: spot[102], sunbeds: 1 },
      ],
      allowOverStock: true,
    });
    expect(
      await edit(pass, {
        sunbeds: [[201, 3]],
        deckchairs: 0,
        from: { sunbeds: [[201, 2]], deckchairs: 0 },
      }),
    ).toEqual({ ok: true });
  });

  it("warns about a pass on its booked days from today on", async () => {
    await stock(3);
    const pass = await sellPass();
    const day = addDays(TODAY, 3);
    await book({ startDate: day, endDate: day, spots: [{ spotId: spot[101], sunbeds: 1 }] });
    expect(
      await edit(pass, {
        sunbeds: [[201, 3]],
        deckchairs: 0,
        from: { sunbeds: [[201, 2]], deckchairs: 0 },
      }),
    ).toEqual({ ok: false, error: "stock", days: [{ date: day, sunbeds: 1, deckchairs: 0 }] });
  });

  it("rejects a non-boolean allowOverStock", async () => {
    const id = await book();
    expect(
      await editExtras(db, ANNA.id, { ...editInput(id, UP), allowOverStock: "yes" }, TODAY),
    ).toEqual({ ok: false, error: "invalid" });
  });
});

describe("editExtras: concurrent requests", () => {
  async function resetBookings() {
    await sql`truncate booking, booking_spot, spot_day, audit_log restart identity cascade`.execute(
      db,
    );
  }

  it("lets exactly one of two edits from the same form win; the other answers changed", async () => {
    for (let round = 0; round < 5; round++) {
      await resetBookings();
      const id = await book();
      const results = await Promise.all([
        edit(id, UP),
        edit(
          id,
          { sunbeds: [[101, 1]], deckchairs: 2, from: { sunbeds: [[101, 2]], deckchairs: 0 } },
          BRUNO,
        ),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: "changed" });
      const won = results[0].ok ? { sunbeds: 3, deckchairs: 1 } : { sunbeds: 1, deckchairs: 2 };
      expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: won.sunbeds }]);
      expect(await deckchairsOf(id)).toBe(won.deckchairs);
      expect((await actions()).filter((a) => a === "extras")).toHaveLength(1);
    }
  });

  it("never half-writes an edit racing a cancel", async () => {
    for (let round = 0; round < 5; round++) {
      await resetBookings();
      const id = await book();
      const [edited, cancelled] = await Promise.all([
        edit(id, UP),
        cancelBooking(db, BRUNO.id, { bookingId: id }, TODAY),
      ]);
      expect(cancelled).toEqual({ ok: true });
      expect(await statusOf(id)).toBe("cancelled");
      if (edited.ok) {
        expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
        expect(await deckchairsOf(id)).toBe(1);
        expect(await actions()).toEqual(["book", "extras", "cancel"]);
      } else {
        expect(edited).toEqual({ ok: false, error: "notFound" });
        expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
        expect(await deckchairsOf(id)).toBe(0);
        expect(await actions()).toEqual(["book", "cancel"]);
      }
    }
  });

  it("never half-writes an edit racing a move", async () => {
    for (let round = 0; round < 5; round++) {
      await resetBookings();
      const id = await book();
      const [edited, moved] = await Promise.all([
        edit(id, UP),
        moveBooking(
          db,
          BRUNO.id,
          { bookingId: id, spots: [{ fromSpotId: spot[101], toSpotId: spot[105] }] },
          TODAY,
        ),
      ]);
      expect(moved).toEqual({ ok: true });
      if (edited.ok) {
        // The edit went first; the move carried the new sunbeds along.
        expect(await currentSpots(id)).toEqual([{ number: 105, sunbeds: 3 }]);
        expect(await deckchairsOf(id)).toBe(1);
        expect(await actions()).toEqual(["book", "extras", "move"]);
      } else {
        expect(edited).toEqual({ ok: false, error: "changed" });
        expect(await currentSpots(id)).toEqual([{ number: 105, sunbeds: 2 }]);
        expect(await deckchairsOf(id)).toBe(0);
        expect(await actions()).toEqual(["book", "move"]);
      }
    }
  });
});

describe("undo an edit (AC 5, AC 6)", () => {
  it("restores sunbeds and deckchairs, and marks the entry undone", async () => {
    const id = await twoUmbrellas({ deckchairs: 1 });
    await edit(id, {
      sunbeds: [
        [101, 3],
        [102, 0],
      ],
      deckchairs: 4,
      from: {
        sunbeds: [
          [101, 2],
          [102, 1],
        ],
        deckchairs: 1,
      },
    });
    const entryId = await latestId();
    expect(await undo(entryId)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([
      { number: 101, sunbeds: 2 },
      { number: 102, sunbeds: 1 },
    ]);
    expect(await deckchairsOf(id)).toBe(1);
    const [undoEntryRow, original] = await listActivity(db, new Date(0), 500);
    expect(undoEntryRow).toMatchObject({ action: "undo", undoesAction: "extras" });
    expect(original).toMatchObject({ id: entryId, action: "extras", undone: true });
  });

  it("restores a deckchairs-only edit", async () => {
    const id = await book();
    await edit(id, {
      sunbeds: [[101, 2]],
      deckchairs: 2,
      from: { sunbeds: [[101, 2]], deckchairs: 0 },
    });
    expect(await undo(await latestId())).toEqual({ ok: true });
    expect(await deckchairsOf(id)).toBe(0);
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
  });

  it("re-applies the edit when the undo is undone", async () => {
    const id = await book();
    await edit(id, UP);
    await undo(await latestId());
    expect(await undo(await latestId())).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
    expect(await deckchairsOf(id)).toBe(1);
  });

  it("restores a season pass edited after it started", async () => {
    const pass = await sellPass();
    const later = addDays(TODAY, 5);
    await edit(
      pass,
      { sunbeds: [[201, 1]], deckchairs: 1, from: { sunbeds: [[201, 2]], deckchairs: 0 } },
      ANNA,
      later,
    );
    expect(await undo(await latestId(), ANNA, later)).toEqual({ ok: true });
    expect(await currentSpots(pass)).toEqual([{ number: 201, sunbeds: 2 }]);
    expect(await deckchairsOf(pass)).toBe(0);
  });

  it("does not re-check max_sunbeds or stock (as other undos)", async () => {
    const id = await book({ spots: [{ spotId: spot[101], sunbeds: 3 }], deckchairs: 2 });
    await edit(id, {
      sunbeds: [[101, 1]],
      deckchairs: 0,
      from: { sunbeds: [[101, 3]], deckchairs: 2 },
    });
    const entryId = await latestId();
    await sql`update spot set max_sunbeds = 2 where id = ${spot[101]}`.execute(db);
    await stock(0, 0);
    expect(await undo(entryId)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
    expect(await deckchairsOf(id)).toBe(2);
  });

  it("lets staff undo only their own edit; an admin any", async () => {
    const id = await book();
    await edit(id, UP);
    const entryId = await latestId();
    expect(await undo(entryId, BRUNO)).toEqual({ ok: false, error: "forbidden" });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
    expect(await undo(entryId, ADMIN)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
  });

  it("refuses with changed after a later move, and allows it once that is undone", async () => {
    const id = await book();
    await edit(id, UP);
    const entryId = await latestId();
    await moveBooking(
      db,
      ANNA.id,
      { bookingId: id, spots: [{ fromSpotId: spot[101], toSpotId: spot[105] }] },
      TODAY,
    );
    const before = await snapshot();
    expect(await undo(entryId)).toEqual({ ok: false, error: "changed" });
    expect((await snapshot()).bookingSpot).toEqual(before.bookingSpot);
    expect(await undo(await latestId())).toEqual({ ok: true });
    expect(await undo(entryId)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
    expect(await deckchairsOf(id)).toBe(0);
  });

  it("refuses with changed after a later cancel", async () => {
    const id = await book();
    await edit(id, UP);
    const entryId = await latestId();
    await cancelBooking(db, ANNA.id, { bookingId: id }, TODAY);
    expect(await undo(entryId)).toEqual({ ok: false, error: "changed" });
    expect(await statusOf(id)).toBe("cancelled");
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
    expect(await deckchairsOf(id)).toBe(1);
  });

  it("refuses with changed after a later edit of the same values, and allows it once that is undone", async () => {
    const id = await book();
    await edit(id, UP);
    const first = await latestId();
    await edit(id, {
      sunbeds: [[101, 1]],
      deckchairs: 2,
      from: { sunbeds: [[101, 3]], deckchairs: 1 },
    });
    expect(await undo(first)).toEqual({ ok: false, error: "changed" });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 1 }]);
    expect(await deckchairsOf(id)).toBe(2);
    expect(await undo(await latestId())).toEqual({ ok: true });
    expect(await undo(first)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
    expect(await deckchairsOf(id)).toBe(0);
  });

  it("refuses with changed after a later edit of deckchairs only, when the first changed sunbeds only", async () => {
    const id = await book();
    await edit(id, {
      sunbeds: [[101, 3]],
      deckchairs: 0,
      from: { sunbeds: [[101, 2]], deckchairs: 0 },
    });
    const first = await latestId();
    await edit(id, {
      sunbeds: [[101, 3]],
      deckchairs: 1,
      from: { sunbeds: [[101, 3]], deckchairs: 0 },
    });
    expect(await undo(first)).toEqual({ ok: false, error: "changed" });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 3 }]);
  });

  it("refuses with changed after a later edit of another umbrella only", async () => {
    const id = await twoUmbrellas();
    const from = {
      sunbeds: [
        [101, 2],
        [102, 1],
      ] as Sunbeds,
      deckchairs: 0,
    };
    await edit(id, {
      sunbeds: [
        [101, 3],
        [102, 1],
      ],
      deckchairs: 0,
      from,
    });
    const first = await latestId();
    await edit(id, {
      sunbeds: [
        [101, 3],
        [102, 2],
      ],
      deckchairs: 0,
      from: {
        sunbeds: [
          [101, 3],
          [102, 1],
        ],
        deckchairs: 0,
      },
    });
    expect(await undo(first)).toEqual({ ok: false, error: "changed" });
    expect(await currentSpots(id)).toEqual([
      { number: 101, sunbeds: 3 },
      { number: 102, sunbeds: 2 },
    ]);
  });
});

describe("undo an older move after an edit (AC 6)", () => {
  it("refuses with changed when the edit changed the moved umbrella's sunbeds", async () => {
    const id = await book();
    await moveBooking(
      db,
      ANNA.id,
      { bookingId: id, spots: [{ fromSpotId: spot[101], toSpotId: spot[105] }] },
      TODAY,
    );
    const moveId = await latestId();
    await edit(id, {
      sunbeds: [[105, 3]],
      deckchairs: 0,
      from: { sunbeds: [[105, 2]], deckchairs: 0 },
    });
    expect(await undo(moveId)).toEqual({ ok: false, error: "changed" });
    expect(await currentSpots(id)).toEqual([{ number: 105, sunbeds: 3 }]);
  });

  it("refuses with changed when the edit changed only the deckchairs", async () => {
    const id = await book();
    await moveBooking(
      db,
      ANNA.id,
      { bookingId: id, spots: [{ fromSpotId: spot[101], toSpotId: spot[105] }] },
      TODAY,
    );
    const moveId = await latestId();
    await edit(id, {
      sunbeds: [[105, 2]],
      deckchairs: 2,
      from: { sunbeds: [[105, 2]], deckchairs: 0 },
    });
    expect(await undo(moveId)).toEqual({ ok: false, error: "changed" });
    expect(await currentSpots(id)).toEqual([{ number: 105, sunbeds: 2 }]);
    expect(await deckchairsOf(id)).toBe(2);
  });

  it("allows the move's undo once the edit is undone", async () => {
    const id = await book();
    await moveBooking(
      db,
      ANNA.id,
      { bookingId: id, spots: [{ fromSpotId: spot[101], toSpotId: spot[105] }] },
      TODAY,
    );
    const moveId = await latestId();
    await edit(id, {
      sunbeds: [[105, 2]],
      deckchairs: 2,
      from: { sunbeds: [[105, 2]], deckchairs: 0 },
    });
    expect(await undo(await latestId())).toEqual({ ok: true });
    expect(await undo(moveId)).toEqual({ ok: true });
    expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
    expect(await deckchairsOf(id)).toBe(0);
  });
});

describe("migration 0023_audit_extras", () => {
  const BEFORE = "0022_daily_jolly";

  const insertExtras = () =>
    sql`insert into audit_log (user_id, action) values (${ANNA.id}, 'extras')`.execute(db);

  it("allows the extras action", async () => {
    await expect(insertExtras()).resolves.toBeDefined();
  });

  it("rolls back when no extras entry exists, then migrates up again", async () => {
    const id = await book();
    try {
      const down = await createMigrator(db).migrateTo(BEFORE);
      expect(down.error).toBeUndefined();
      expect(down.results?.at(-1)?.migrationName).toBe("0023_audit_extras");
      expect(down.results?.every((r) => r.direction === "Down" && r.status === "Success")).toBe(
        true,
      );
      await expect(insertExtras()).rejects.toMatchObject({ code: "23514" });
      // Other actions still allowed, and bookings untouched.
      await expect(
        sql`insert into audit_log (user_id, action) values (${ANNA.id}, 'paid')`.execute(db),
      ).resolves.toBeDefined();
      expect(await currentSpots(id)).toEqual([{ number: 101, sunbeds: 2 }]);
    } finally {
      const up = await runMigrations(db, "up");
      if (up.error) throw up.error;
    }
    await expect(insertExtras()).resolves.toBeDefined();
  });

  it("refuses to roll back while an extras entry exists, and keeps it", async () => {
    const id = await book();
    await edit(id, UP);
    try {
      const down = await createMigrator(db).migrateTo(BEFORE);
      expect(down.error).toBeDefined();
      expect(await actions()).toEqual(["book", "extras"]);
    } finally {
      const up = await runMigrations(db, "up");
      if (up.error) throw up.error;
    }
  });
});
