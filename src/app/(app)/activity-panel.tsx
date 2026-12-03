import { getLocale, getTranslations } from "next-intl/server";
import { defaultLocale, isLocale } from "@/i18n/config";
import { formatBookingDate, formatCents, formatTimestamp } from "@/i18n/format";
import { ACTIVITY_CAP, mayUndo, type ActivityEntry, type Viewer } from "@/lib/booking/audit";
import { UndoButton } from "./undo-button";

interface Props {
  entries: ActivityEntry[];
  /** Null on a communal tablet while nobody is acting: no one to undo for (ADR 0025). */
  viewer: Viewer | null;
}

/** Activity text for each walkway change (ADR 0034). */
const WALKWAY_KEYS = {
  addWalkway: "beachWalkwayAdd",
  updateWalkway: "beachWalkwayMove",
  removeWalkway: "beachWalkwayRemove",
} as const;

/** Today's actions for the whole venue, with Undo where this viewer may use it (ADR 0024). */
export async function ActivityPanel({ entries, viewer }: Props) {
  const t = await getTranslations("activity");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : defaultLocale;
  const now = new Date();
  const day = (date: unknown) => formatBookingDate(String(date), locale);
  const range = (from: unknown, to: unknown) =>
    from === to ? day(from) : t("range", { from: day(from), to: day(to) });
  /** A stock in the log: a number, or "" for not tracked (ADR 0021). */
  const stockText = (count: unknown) =>
    count === "" || count === undefined ? t("stockOff") : String(count);

  function describe(entry: ActivityEntry): string {
    const user = entry.userName ?? t("system");
    const name = entry.customerName ?? "";
    const spots = t("spots", { count: entry.spots.length, numbers: entry.spots.join(", ") });
    const { detail } = entry;
    /** Saved over the stock after the warning (ADR 0021). */
    const overStock = (text: string) =>
      Number(detail.overStockDays ?? 0) > 0 ? t("overStock", { text }) : text;
    switch (entry.action) {
      case "book": {
        const text =
          entry.kind === "season"
            ? t("sellPass", { user, spots, name, from: day(entry.startDate) })
            : t("book", { user, spots, name, dates: range(entry.startDate, entry.endDate) });
        const deckchairs = Number(detail.deckchairs ?? 0);
        const withChairs = deckchairs > 0 ? t("withDeckchairs", { text, count: deckchairs }) : text;
        return overStock(
          Number(detail.checkedIn ?? 0) > 0 ? t("checkedIn", { text: withChairs }) : withChairs,
        );
      }
      case "cancel":
        return t("cancel", { user, name, spots });
      case "set_last_day":
        return t("setLastDay", { user, name, date: day(detail.lastDay) });
      case "restore":
        if (detail.from === "no_show") {
          return t("restoreNoShow", { user, name, spots });
        }
        return t("restore", {
          user,
          name,
          days: Number(detail.days),
          dates: range(detail.startDate, detail.endDate),
        });
      case "release":
        return t(entry.action, {
          user,
          name,
          days: Number(detail.days),
          dates: range(detail.startDate, detail.endDate),
        });
      case "move": {
        const list = (numbers: unknown) =>
          t("spots", { count: String(numbers).split(",").length, numbers: String(numbers) });
        return overStock(
          t("move", {
            user,
            name,
            fromSpots: list(detail.fromSpots),
            toSpots: list(detail.toSpots),
            // Same dates: only the umbrellas moved, from `fromDay` on.
            dates:
              detail.fromStart === detail.toStart && detail.fromEnd === detail.toEnd
                ? range(detail.fromDay, detail.toEnd)
                : range(detail.toStart, detail.toEnd),
          }),
        );
      }
      case "check_in":
      case "uncheck":
        return t(entry.action === "check_in" ? "checkIn" : "uncheck", { user, name, spots });
      case "hold":
        return detail.holdUntil
          ? t("hold", { user, name, time: String(detail.holdUntil) })
          : t("holdCleared", { user, name });
      case "no_show":
        return t("noShow", {
          bookings: Number(detail.bookings),
          umbrellas: Number(detail.umbrellas),
        });
      case "paid":
        return detail.suggestedCents === undefined
          ? t("paid", { user, name, spots })
          : t("paidAt", {
              user,
              name,
              spots,
              price: formatCents(Number(detail.suggestedCents), locale),
            });
      case "unpaid":
        return t("unpaid", { user, name, spots });
      case "extras":
        return overStock(
          t("extras", {
            user,
            name,
            spots,
            fromSunbeds: Number(detail.fromSunbeds),
            toSunbeds: Number(detail.toSunbeds),
            fromDeckchairs: Number(detail.fromDeckchairs),
            toDeckchairs: Number(detail.toDeckchairs),
          }),
        );
      case "undo":
        return t("undo", { user, name, spots, action: entry.undoesAction ?? "other" });
      case "beach":
        if (detail.what === "setStock") {
          return t(detail.area === undefined ? "beachStockVenue" : "beachStock", {
            user,
            area: String(detail.area ?? ""),
            sunbeds: stockText(detail.toSunbeds),
            deckchairs: stockText(detail.toDeckchairs),
          });
        }
        if (Object.hasOwn(WALKWAY_KEYS, detail.what)) {
          const text = t(WALKWAY_KEYS[detail.what as keyof typeof WALKWAY_KEYS], {
            user,
            area: String(detail.area),
            position: String(detail.position),
            fromLine: String(detail.fromLine),
            toLine: String(detail.toLine),
          });
          const umbrellas = [
            detail.removed ? t("beachWalkwayRemoved", { numbers: String(detail.removed) }) : "",
            detail.restored ? t("beachWalkwayRestored", { numbers: String(detail.restored) }) : "",
          ].filter(Boolean);
          return umbrellas.length > 0 ? `${text} (${umbrellas.join("; ")})` : text;
        }
        if (detail.what === "setJolly") {
          const on = detail.to === "on";
          const values = { user, area: String(detail.area), numbers: String(detail.numbers) };
          // Entries from before daily jollies (ADR 0037) have no day.
          if (detail.day === undefined) return t(on ? "beachJollyOn" : "beachJollyOff", values);
          return t(on ? "beachJollyDayOn" : "beachJollyDayOff", {
            ...values,
            day: day(detail.day),
          });
        }
        if (detail.what === "setNumbering") {
          const key = detail.to === "right" ? "beachNumberingRight" : "beachNumberingLeft";
          return t(key, { user, area: String(detail.area) });
        }
        return detail.what === "setDefaultHold" && detail.to
          ? t("beachHold", { user, from: String(detail.from), to: String(detail.to) })
          : t("beach", { user });
      case "season":
        return t("season", { user, what: String(detail.what) });
    }
  }

  return (
    // Native disclosure: works without client code, and a re-render after an undo keeps the
    // state the staff member chose, because React only sets `open` when the prop changes.
    <details open data-testid="activity" className="rounded border p-3">
      <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold">{t("title")}</summary>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{t("empty")}</p>
      ) : (
        <>
          {entries.length >= ACTIVITY_CAP && (
            <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">
              {t("capped", { count: ACTIVITY_CAP })}
            </p>
          )}
          <ol className="mt-2 flex max-h-[60vh] flex-col divide-y overflow-y-auto">
            {entries.map((entry) => {
              const text = describe(entry);
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
                >
                  <time
                    dateTime={entry.at.toISOString()}
                    className="text-gray-600 dark:text-gray-400 tabular-nums"
                  >
                    {formatTimestamp(entry.at, locale)}
                  </time>
                  <span
                    className={
                      entry.undone
                        ? "flex-1 text-gray-500 dark:text-gray-400 line-through sun:text-gray-600 sun:dark:text-gray-400"
                        : "flex-1"
                    }
                  >
                    {text}
                  </span>
                  {entry.undone ? (
                    <span className="text-gray-600 dark:text-gray-400">{t("undone")}</span>
                  ) : (
                    viewer &&
                    mayUndo(entry, viewer, now) && (
                      <UndoButton entryId={entry.id} label={t("undoLabel", { text })} />
                    )
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </details>
  );
}
