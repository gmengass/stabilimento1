import { getTranslations } from "next-intl/server";
import { ClockXIcon, UserCheckIcon } from "@/components/icons";
import { KindMark } from "@/components/tile-badges";
import type { LegendCounts } from "@/lib/beach/tile-badge";

type LegendKey =
  | "legendDay"
  | "legendMultiDay"
  | "legendSeason"
  | "legendReleased"
  | "legendCheckedIn"
  | "legendNoShow"
  | "legendJolly";

const statusIcon = "h-5 w-5";

interface Item {
  key: LegendKey;
  count: keyof LegendCounts;
  mark: React.ReactNode;
  /** In the counts line: the multi-day badge without its sample number. */
  short?: React.ReactNode;
}

const items: Item[] = [
  { key: "legendDay", count: "day", mark: <KindMark badge={{ type: "day" }} size="key" /> },
  {
    key: "legendMultiDay",
    count: "multiDay",
    mark: <KindMark badge={{ type: "multiDay", daysLeft: 3 }} size="key" />,
    short: <KindMark badge={{ type: "multiDay", daysLeft: 3 }} size="key" showDays={false} />,
  },
  {
    key: "legendSeason",
    count: "season",
    mark: <KindMark badge={{ type: "season" }} size="key" />,
  },
  {
    key: "legendReleased",
    count: "released",
    mark: <KindMark badge={{ type: "season" }} size="key" faded />,
  },
  { key: "legendCheckedIn", count: "checkedIn", mark: <UserCheckIcon className={statusIcon} /> },
  { key: "legendNoShow", count: "noShow", mark: <ClockXIcon className={statusIcon} /> },
  { key: "legendJolly", count: "jolly", mark: <KindMark badge={{ type: "jolly" }} size="key" /> },
];

/**
 * Umbrellas per badge on the day shown, as the tiles draw them (ADR 0035). Tapping it opens a key
 * in words: tablets have no hover, so a tooltip would never show there.
 */
export async function DayLegend({ counts }: { counts: LegendCounts }) {
  const t = await getTranslations("map");
  const shown = items.filter((item) => counts[item.count] > 0);
  if (shown.length === 0) return null;
  return (
    <details data-testid="day-legend" className="text-sm text-gray-700 dark:text-gray-300">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 [&::-webkit-details-marker]:hidden">
        {shown.map((item) => (
          <span
            key={item.key}
            data-testid={`legend-${item.count}`}
            className="inline-flex items-center gap-1.5"
          >
            <span aria-hidden className="inline-flex items-center gap-1.5 text-base font-semibold">
              {item.short ?? item.mark}
              {counts[item.count]}
            </span>
            <span className="sr-only">{t(item.key, { count: counts[item.count] })}</span>
          </span>
        ))}
        <span className="text-xs underline">{t("legendKey")}</span>
      </summary>
      <ul className="mt-1 flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-2">
            {item.mark}
            {t(`${item.key}Name`)}
          </li>
        ))}
      </ul>
    </details>
  );
}
