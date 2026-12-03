"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { MapLine, MapSpot } from "@/lib/beach/layout";
import type { KindBadge, SpotView, TileStatus } from "@/lib/beach/tile-badge";
import { gridColumnOf } from "@/lib/beach/columns";
import { covers, type WalkwaySpan } from "@/lib/beach/walkway-cells";
import { JokerIcon, WalkIcon, WavesIcon } from "./icons";
import { KindMark, StatusMark } from "./tile-badges";

export type { SpotView };

const viewClass: Record<SpotView, string> = {
  free: "border-green-600 bg-green-50 text-green-900",
  jolly: "border-dashed border-gray-500 bg-gray-100 text-gray-700",
  released: "border-dashed border-violet-700 bg-green-50 text-green-900",
  noShow: "border-dashed border-amber-600 bg-amber-50 text-amber-950",
  selected: "border-blue-700 bg-blue-600 text-white",
  booked: "border-red-700 bg-red-100 text-red-950",
  checkedIn: "border-teal-800 bg-teal-100 text-teal-950",
  season: "border-violet-700 bg-violet-100 text-violet-950",
  open: "border-red-900 bg-red-700 text-white",
};

/**
 * Sun tiles (Arturo and Sera, ADR 0031): solid fills, a near-black outline (light in Sera). The
 * same in both themes, so the colour code stays the same.
 */
const outline = "sun:border-[#111] sun:dark:border-[#e8eef2]";
const sunClass: Record<SpotView, string> = {
  free: `${outline} sun:bg-white sun:text-[#111] sun:dark:bg-[#e8eef2]`,
  jolly: `${outline} sun:border-dashed sun:bg-[#d4d4d4] sun:text-[#111]`,
  released:
    "sun:border-[#5b21b6] sun:bg-white sun:text-[#111] sun:dark:border-[#a78bfa] sun:dark:bg-[#e8eef2]",
  noShow: `${outline} sun:bg-[#ffc300] sun:text-[#111]`,
  selected: `${outline} sun:bg-blue-700 sun:text-white`,
  booked: `${outline} sun:bg-[#c1121f] sun:text-white`,
  checkedIn: `${outline} sun:bg-[#0b6e4f] sun:text-white`,
  season: `${outline} sun:bg-[#5b21b6] sun:text-white`,
  open: "sun:border-[#e8862a] sun:bg-[#7f1d1d] sun:text-white",
};

/** Free tiles whose badge belongs to a booking that left the day: a released or no-show day. */
const fadedViews: ReadonlySet<SpotView> = new Set(["free", "released", "noShow", "selected"]);

/** The thick sun outline hides the inset ring, so sun tiles get an outer blue ring (WCAG 2.4.7). */
const sunFocus =
  "sun:focus-visible:z-10 sun:focus-visible:shadow-none sun:focus-visible:outline-[3px] sun:focus-visible:outline-offset-2 sun:focus-visible:outline-[#1d4ed8] sun:dark:focus-visible:outline-[#93c5fd]";

/** Screen-reader text per view. A selected spot is a free one being picked. */
const labelKey = {
  free: "spotFree",
  jolly: "spotJolly",
  released: "spotReleased",
  noShow: "spotNoShow",
  selected: "spotFree",
  booked: "spotBooked",
  checkedIn: "spotCheckedIn",
  season: "spotSeason",
  open: "spotBooked",
} as const satisfies Record<SpotView, string>;

interface Props {
  /** Shown large on the sea band, so the space is named right above the umbrellas. */
  areaName: string;
  lines: MapLine[];
  viewOf: (spot: MapSpot) => SpotView;
  /** Short text under the number, e.g. the customer's name. */
  captionOf: (spot: MapSpot) => string | undefined;
  /** The booking type above the top-right corner (ADR 0035), with its words for screen readers. */
  kindOf?: (spot: MapSpot) => { badge: KindBadge; label: string } | undefined;
  /** The day's status: checked in or no-show on the right edge, a hold time on top (ADR 0035). */
  statusOf?: (spot: MapSpot) => { status: TileStatus; label: string } | undefined;
  /** A short mark on the top edge, left: sunbeds or deckchairs beyond the default (ADR 0023). */
  extrasOf?: (spot: MapSpot) => { text: string; label: string } | undefined;
  /**
   * `viaKeyboard`: activated with Enter or Space (click `detail` 0), not tapped or clicked. Assistive
   * tech and `element.click()` give detail 0 too; they want the same focus handling.
   */
  onSpotClick: (spot: MapSpot, viaKeyboard: boolean) => void;
  /** Shown left of the sea band, on its row (the quick-book button). */
  seaStart?: ReactNode;
  /** Position 1 on the right (ADR 0033). */
  numberedFromRight?: boolean;
  /** Paths one umbrella wide (ADR 0034), drawn in the cells they cover. */
  walkways?: WalkwaySpan[];
}

/**
 * The beach drawn as staff stand facing the sea (ADR 0004): sea at the top, line 1 nearest to
 * it, position 1 on the left, or on the right when the space is numbered from the right (ADR 0033).
 * Each spot sits in the grid column of its position, so gaps on the real beach stay visible;
 * cells covered by a walkway are drawn as sand (ADR 0034).
 */
export function BeachMap({
  areaName,
  lines,
  viewOf,
  captionOf,
  kindOf,
  statusOf,
  extrasOf,
  onSpotClick,
  seaStart,
  numberedFromRight = false,
  walkways = [],
}: Props) {
  const t = useTranslations("map");
  const pathCells = lines.map((line) => walkwayPositions(walkways, line.number));
  const columns = Math.max(
    1,
    ...lines.flatMap((line) => line.spots.map((s) => s.position)),
    ...pathCells.flat(),
  );
  return (
    <div data-testid="beach-map" className="@container overflow-x-auto">
      <div className="inline-flex min-w-full flex-col gap-2">
        {/* As wide as the visible map and pinned left, so a wide map scrolls under its name. */}
        <div className="sticky left-0 flex w-[100cqw] self-start items-stretch gap-2">
          {seaStart}
          <div
            data-testid="sea-band"
            className="flex min-w-0 flex-1 items-center justify-center gap-x-2 sm:gap-x-3 rounded bg-sky-200 px-2 py-2 text-sky-900 sun:dark:bg-[#0c3b5e] sun:dark:text-[#bfe3f7]"
          >
            <WavesIcon />
            <span className="text-sm font-semibold tracking-widest uppercase">{t("sea")}</span>
            <span className="min-w-0 truncate text-xl font-bold sm:text-3xl">{areaName}</span>
            <WavesIcon />
          </div>
        </div>
        {lines.map((line, index) => (
          <section key={line.number} aria-label={t("line", { number: line.number })}>
            <h2 className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-400">
              {t("line", { number: line.number })}
            </h2>
            <ol
              className="grid gap-1 pr-1"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(var(--tile-min), 1fr))` }}
            >
              {pathCells[index].map((position) => (
                <li
                  key={`walkway-${position}`}
                  aria-hidden
                  data-testid="walkway"
                  title={t("walkway")}
                  style={{
                    gridColumn: gridColumnOf(position, columns, numberedFromRight),
                    gridRow: 1,
                  }}
                  className="flex h-14 items-center justify-center rounded border-x-2 border-dashed border-amber-700 bg-amber-100 text-amber-800 sun:h-[4.5rem] dark:border-amber-500 dark:bg-amber-950 dark:text-amber-300"
                >
                  <WalkIcon className="h-5 w-5" />
                </li>
              ))}
              {line.spots.map((spot) => {
                const view = viewOf(spot);
                const caption = captionOf(spot);
                const kind = kindOf?.(spot);
                const status = statusOf?.(spot);
                const extras = extrasOf?.(spot);
                // A free jolly has no name: its hat takes the name's place, large (ADR 0036).
                const jolly = kind?.badge.type === "jolly";
                return (
                  <li
                    key={spot.id}
                    style={{
                      gridColumn: gridColumnOf(spot.position, columns, numberedFromRight),
                      // One row per line: without it, a tile placed left of the one before it
                      // (numbered from the right) would wrap onto a new row.
                      gridRow: 1,
                    }}
                  >
                    <button
                      type="button"
                      data-spot-id={spot.id}
                      onClick={(event) => onSpotClick(spot, event.detail === 0)}
                      aria-pressed={view === "selected" || view === "open"}
                      className={`relative flex h-14 focus-visible:outline-black focus-visible:outline-offset-[-2px] focus-visible:shadow-[inset_0_0_0_2px_#fff] w-full flex-col items-center justify-center rounded border pt-3 sun:pt-5 text-sm font-semibold sun:h-[4.5rem] sun:rounded-lg sun:border-[3px] sun:text-[18px] sun:font-medium ${sunFocus} ${viewClass[view]} ${sunClass[view]}`}
                    >
                      <span aria-hidden>{spot.number}</span>
                      {jolly && (
                        <span aria-hidden data-testid="tile-kind" data-kind="jolly">
                          <JokerIcon className="h-5 w-5 sun:h-6 sun:w-6" />
                        </span>
                      )}
                      {caption && (
                        <span
                          aria-hidden
                          className="max-w-full truncate px-0.5 text-[10px] font-normal sun:mt-1 sun:px-1 sun:text-[14px] sun:leading-tight"
                        >
                          {caption}
                        </span>
                      )}
                      <span className="absolute inset-x-0.5 top-0.5 flex items-start gap-0.5 text-[10px] leading-none font-normal sun:inset-x-1 sun:top-1 sun:text-[12px] sun:font-medium">
                        {extras && (
                          <span aria-hidden data-testid="tile-extras" className="min-w-0 truncate">
                            {extras.text}
                          </span>
                        )}
                        {status?.status.type === "hold" && (
                          <span className="ml-auto shrink-0">
                            <StatusMark status={status.status} size="tile" />
                          </span>
                        )}
                      </span>
                      {kind && !jolly && (
                        // Above the corner, over the line's label row, so the top edge stays free
                        // for the extras and the hold time (ADR 0035).
                        <span className="absolute -right-0.5 bottom-[calc(100%-4px)] flex sun:bottom-[calc(100%-3px)]">
                          <KindMark badge={kind.badge} size="tile" faded={fadedViews.has(view)} />
                        </span>
                      )}
                      {status && status.status.type !== "hold" && (
                        // Beside the number, above the name: neither moves (ADR 0035).
                        <span className="absolute top-1/2 right-0.5 flex -translate-y-1/2 sun:right-0">
                          <StatusMark status={status.status} size="tile" />
                        </span>
                      )}
                      <span className="sr-only">
                        {t(labelKey[view], { number: spot.number, name: caption ?? "" })}
                        {kind?.label && <span> {kind.label}</span>}
                        {status?.label && <span> {status.label}</span>}
                        {extras && <span> {extras.label}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Positions in this line that a walkway covers. */
function walkwayPositions(walkways: WalkwaySpan[], line: number): number[] {
  return [...new Set(walkways.map((w) => w.position))].filter((p) => covers(walkways, line, p));
}
