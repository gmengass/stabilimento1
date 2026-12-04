import type { KindBadge, TileStatus } from "@/lib/beach/tile-badge";
import { CalendarIcon, ClockXIcon, JokerIcon, StarIcon, UserCheckIcon } from "./icons";

/** Badge and icon sizes: small on the plain map tiles, larger on sun tiles and in the key. */
export const badgeSize = {
  tile: "h-3.5 min-w-3.5 text-[10px] sun:h-5 sun:min-w-5 sun:text-[13px]",
  key: "h-5 min-w-5 text-[13px]",
} as const;

const iconSize = {
  tile: "h-2.5 w-2.5 sun:h-3.5 sun:w-3.5",
  key: "h-3.5 w-3.5",
} as const;

type Size = keyof typeof badgeSize;

/**
 * The booking type (ADR 0035): white with a near-black outline and icon, so it reads on any tile
 * colour. Decorative: the tile or the key names it in words.
 */
export function KindMark({
  badge,
  size,
  faded = false,
  showDays = true,
}: {
  badge: KindBadge;
  size: Size;
  faded?: boolean;
  /** Off in the counts line, where a sample number would read as part of the count. */
  showDays?: boolean;
}) {
  const icon = iconSize[size];
  return (
    <span
      aria-hidden
      data-testid="tile-kind"
      data-kind={badge.type}
      className={`inline-flex shrink-0 items-center justify-center gap-px rounded-full bg-white px-0.5 leading-none font-semibold text-[#111] ring-1 ring-[#111] ${badgeSize[size]} ${faded ? "opacity-50" : ""}`}
    >
      {/* "G" for giornaliero (ADR 0035). */}
      {badge.type === "day" && "G"}
      {badge.type === "season" && <StarIcon className={icon} />}
      {badge.type === "jolly" && <JokerIcon className={icon} />}
      {badge.type === "multiDay" && (
        <>
          <CalendarIcon className={icon} />
          {showDays && <span data-testid="days-left">{badge.daysLeft}</span>}
        </>
      )}
    </span>
  );
}

/** "11:00" → "11h", so a hold time on the hour leaves the extras room; "10:30" stays (ADR 0035). */
export function shortTime(time: string): string {
  const [hours, minutes] = time.split(":");
  return minutes === "00" ? `${Number(hours)}h` : time;
}

/** The day's status in the tile's text colour (ADR 0035). */
export function StatusMark({ status, size }: { status: TileStatus; size: Size }) {
  const icon = size === "tile" ? "h-3 w-3" : "h-4 w-4";
  return (
    <span
      aria-hidden
      data-testid="tile-status"
      data-status={status.type}
      className="inline-flex shrink-0 items-center leading-none font-normal"
    >
      {status.type === "checkedIn" && <UserCheckIcon className={icon} />}
      {status.type === "noShow" && <ClockXIcon className={icon} />}
      {status.type === "hold" && (size === "tile" ? shortTime(status.time) : status.time)}
    </span>
  );
}
