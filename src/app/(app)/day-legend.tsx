import { getTranslations } from "next-intl/server";
import { ClockXIcon, UserCheckIcon } from "@/components/icons";
import { KindMark } from "@/components/tile-badges";
import type { LegendCounts } from "@/lib/beach/tile-badge";

type CountKey =
  | "legendDay"
  | "legendMultiDay"
  | "legendSeason"
  | "legendReleased"
  | "legendNoShow"
  | "legendJolly";
type NameKey = `${CountKey}Name` | "legendCheckedInName";

const statusIcon = "h-5 w-5";

interface Item {
  name: NameKey;
  /** Counted in the line under the day counts; check-ins are not (owner, 2026-12-03). */
  count?: { field: keyof LegendCounts; label: CountKey };
  mark: React.ReactNode;
  /** In the counts line: the multi-day badge without its sample number. */
  short?: React.ReactNode;
}

const items: Item[] = [
  {
    name: "legendDayName",
    count: { field: "day", label: "legendDay" },
    mark: <KindMark badge={{ type: "day" }} size="key" />,
  },
  {
    name: "legendMultiDayName",
    count: { field: "multiDay", label: "legendMultiDay" },
    mark: <KindMark badge={{ type: "multiDay", daysLeft: 3 }} size="key" />,
    short: <KindMark badge={{ type: "multiDay", daysLeft: 3 }} size="key" showDays={false} />,
  },
  {
    name: "legendSeasonName",
    count: { field: "season", label: "legendSeason" },
    mark: <KindMark badge={{ type: "season" }} size="key" />,
  },
  {
    name: "legendReleasedName",
    count: { field: "released", label: "legendReleased" },
    mark: <KindMark badge={{ type: "season" }} size="key" faded />,
  },
  { name: "legendCheckedInName", mark: <UserCheckIcon className={statusIcon} /> },
  {
    name: "legendNoShowName",
    count: { field: "noShow", label: "legendNoShow" },
    mark: <ClockXIcon className={statusIcon} />,
  },
  {
    name: "legendJollyName",
    count: { field: "jolly", label: "legendJolly" },
    mark: <KindMark badge={{ type: "jolly" }} size="key" />,
  },
];

/**
 * Umbrellas per badge on the day shown, as the tiles draw them (ADR 0035). Tapping it opens a key
 * in words: tablets have no hover, so a tooltip would never show there. The key names every icon
 * on the tiles, the arrived one too, though the line doesn't count it.
 */
export async function DayLegend({ counts }: { counts: LegendCounts }) {
  const t = await getTranslations("map");
  const shown = items.flatMap(({ count, name, mark, short }) =>
    count && counts[count.field] > 0 ? [{ ...count, name, mark: short ?? mark }] : [],
  );
  if (shown.length === 0) return null;
  return (
    <details data-testid="day-legend" className="text-sm text-gray-700 dark:text-gray-300">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 [&::-webkit-details-marker]:hidden">
        {shown.map((item) => (
          <span
            key={item.name}
            data-testid={`legend-${item.field}`}
            className="inline-flex items-center gap-1.5"
          >
            <span aria-hidden className="inline-flex items-center gap-1.5 text-base font-semibold">
              {item.mark}
              {counts[item.field]}
            </span>
            <span className="sr-only">{t(item.label, { count: counts[item.field] })}</span>
          </span>
        ))}
        <span className="text-xs underline">{t("legendKey")}</span>
      </summary>
      <ul className="mt-1 flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.name} className="flex items-center gap-2">
            {item.mark}
            {t(item.name)}
          </li>
        ))}
      </ul>
    </details>
  );
}
