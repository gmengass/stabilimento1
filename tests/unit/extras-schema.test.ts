import { describe, expect, it } from "vitest";
import { MAX_SPOTS_PER_BOOKING } from "@/lib/booking/bookings";
import { editExtrasSchema } from "@/lib/booking/extras";

// The input of a sunbeds/deckchairs edit (ADR 0038): limits as at creation.

const one = (sunbeds: number) => [{ spotId: 1, sunbeds }];

function input(overrides: Record<string, unknown> = {}) {
  return {
    bookingId: 7,
    sunbeds: one(3),
    deckchairs: 1,
    expected: { sunbeds: one(2), deckchairs: 0 },
    ...overrides,
  };
}

describe("editExtrasSchema", () => {
  it("accepts a valid edit and defaults allowOverStock to false", () => {
    const parsed = editExtrasSchema.safeParse(input());
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ ...input(), allowOverStock: false });
  });

  it("keeps allowOverStock when given", () => {
    expect(editExtrasSchema.parse(input({ allowOverStock: true })).allowOverStock).toBe(true);
  });

  it("allows 2 deckchairs per umbrella and refuses one more (2n / 2n+1)", () => {
    const two = [
      { spotId: 1, sunbeds: 2 },
      { spotId: 2, sunbeds: 2 },
    ];
    const pair = { expected: { sunbeds: two, deckchairs: 0 }, sunbeds: two };
    expect(editExtrasSchema.safeParse(input({ deckchairs: 2 })).success).toBe(true);
    expect(editExtrasSchema.safeParse(input({ deckchairs: 3 })).success).toBe(false);
    expect(editExtrasSchema.safeParse(input({ ...pair, deckchairs: 4 })).success).toBe(true);
    expect(editExtrasSchema.safeParse(input({ ...pair, deckchairs: 5 })).success).toBe(false);
  });

  it("allows 0 to 10 sunbeds per umbrella, as at creation", () => {
    expect(editExtrasSchema.safeParse(input({ sunbeds: one(0) })).success).toBe(true);
    expect(editExtrasSchema.safeParse(input({ sunbeds: one(10) })).success).toBe(true);
    expect(editExtrasSchema.safeParse(input({ sunbeds: one(11) })).success).toBe(false);
    expect(editExtrasSchema.safeParse(input({ sunbeds: one(-1) })).success).toBe(false);
    expect(editExtrasSchema.safeParse(input({ sunbeds: one(1.5) })).success).toBe(false);
  });

  it("needs at least one umbrella, at most the booking limit, each once", () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ spotId: i + 1, sunbeds: 1 }));
    const both = (sunbeds: unknown[]) => input({ sunbeds, expected: { sunbeds, deckchairs: 0 } });
    expect(editExtrasSchema.safeParse(both([])).success).toBe(false);
    expect(editExtrasSchema.safeParse(both(many(MAX_SPOTS_PER_BOOKING))).success).toBe(true);
    expect(editExtrasSchema.safeParse(both(many(MAX_SPOTS_PER_BOOKING + 1))).success).toBe(false);
    const twice = [
      { spotId: 1, sunbeds: 1 },
      { spotId: 1, sunbeds: 2 },
    ];
    expect(editExtrasSchema.safeParse(input({ sunbeds: twice })).success).toBe(false);
  });

  it.each([
    ["a missing expected", { expected: undefined }],
    ["a missing booking id", { bookingId: undefined }],
    ["a booking id of 0", { bookingId: 0 }],
    ["negative deckchairs", { deckchairs: -1 }],
    ["fractional deckchairs", { deckchairs: 0.5 }],
    ["deckchairs as a string", { deckchairs: "1" }],
    ["a non-boolean allowOverStock", { allowOverStock: "yes" }],
    ["malformed expected sunbeds", { expected: { sunbeds: [{ spotId: 1 }], deckchairs: 0 } }],
    ["negative expected deckchairs", { expected: { sunbeds: one(2), deckchairs: -1 } }],
  ])("rejects %s", (_, overrides) => {
    expect(editExtrasSchema.safeParse(input(overrides)).success).toBe(false);
  });
});
