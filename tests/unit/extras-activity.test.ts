import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { mayUndo, UNDO_WINDOW_MS, type Viewer } from "@/lib/booking/audit";

// A sunbeds/deckchairs edit in the activity (ADR 0038): its text and who may undo it.

type Messages = Record<string, unknown>;

function messages(locale: string): Messages {
  const path = fileURLToPath(new URL(`../../messages/${locale}.json`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as Messages;
}

function activity(locale: "it" | "en") {
  return createTranslator({ locale, messages: messages(locale), namespace: "activity" });
}

const VALUES = {
  user: "Anna",
  name: "Rossi",
  spots: "ombrellone 101",
  fromSunbeds: 2,
  toSunbeds: 3,
  fromDeckchairs: 0,
  toDeckchairs: 1,
};

describe("activity text for an extras edit", () => {
  it("reads 'lettini 2→3, sdraie 0→1' in Italian, with who and whose booking", () => {
    const text = activity("it")("extras" as never, VALUES as never);
    expect(text).toContain("lettini 2→3, sdraie 0→1");
    expect(text).toContain("Anna");
    expect(text).toContain("Rossi");
  });

  it("reads 'sunbeds 2→3, deckchairs 0→1' in English, with who and whose booking", () => {
    const text = activity("en")("extras" as never, VALUES as never);
    expect(text).toContain("sunbeds 2→3, deckchairs 0→1");
    expect(text).toContain("Anna");
    expect(text).toContain("Rossi");
  });

  it.each(["it", "en"] as const)("names an undone extras edit in %s, not a generic undo", (l) => {
    const t = activity(l);
    const undo = (action: string) =>
      t("undo" as never, { user: "Anna", name: "Rossi", spots: "101", action } as never);
    expect(undo("extras")).not.toEqual(undo("other"));
  });
});

describe("mayUndo for an extras entry (ADR 0013)", () => {
  const ANNA: Viewer = { id: "u-anna", role: "staff" };
  const BRUNO: Viewer = { id: "u-bruno", role: "staff" };
  const ADMIN: Viewer = { id: "u-admin", role: "admin" };
  const at = new Date("2027-06-20T08:00:00Z");
  const entry = { action: "extras", userId: ANNA.id, at, undoable: true, undone: false };
  const after = (ms: number) => new Date(at.getTime() + ms);

  it("lets staff undo their own edit for 30 minutes, not longer", () => {
    expect(mayUndo(entry, ANNA, after(UNDO_WINDOW_MS))).toBe(true);
    expect(mayUndo(entry, ANNA, after(UNDO_WINDOW_MS + 1))).toBe(false);
  });

  it("refuses staff someone else's edit; lets an admin undo it any time", () => {
    expect(mayUndo(entry, BRUNO, after(60_000))).toBe(false);
    expect(mayUndo(entry, ADMIN, after(10 * UNDO_WINDOW_MS))).toBe(true);
  });

  it("refuses an edit already undone", () => {
    expect(mayUndo({ ...entry, undone: true }, ADMIN, after(60_000))).toBe(false);
  });
});
