import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { DateBarSearch } from "@/components/date-bar-search";
import { DateJump, DayText } from "@/components/date-jump";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { LiveRefresh } from "@/components/live-refresh";
import { getDb } from "@/db/client";
import { isLocale } from "@/i18n/config";
import {
  addDays,
  formatBookingDate,
  formatShortWeekdayDate,
  formatWeekdayDate,
  isBookingDate,
  venueDayStart,
  venueToday,
} from "@/i18n/format";
import { currentActing, viewerFor } from "@/lib/auth/acting";
import { requireUser } from "@/lib/auth/session";
import { AREA_COOKIE, pickArea } from "@/lib/beach/area-cookie";
import { listAreas, loadBeach } from "@/lib/beach/layout";
import { listActivity } from "@/lib/booking/audit";
import { loadNoShows, loadOccupancy, loadReleased } from "@/lib/booking/bookings";
import { loadDayCounts } from "@/lib/booking/counts";
import { loadStockDay } from "@/lib/booking/stock";
import { loadOpenSeason } from "@/lib/booking/seasons";
import { ActivityPanel } from "./activity-panel";
import { BeachBoard } from "./beach-board";
import { PageMain } from "@/components/page-main";
import { DayCounts } from "./day-counts";
import { DayStrip, calendarToneClass, dayNavClass, dayTone } from "./day-tone";

export default async function Home(props: PageProps<"/">) {
  const user = await requireUser();
  const t = await getTranslations("map");
  const locale = await getLocale();
  const { date: requested, area, booking } = await props.searchParams;
  const today = venueToday();
  const date = isBookingDate(requested) ? requested : today;
  // The space in the URL, else the one last viewed on this device, else the first: the same rule
  // as the banner's space menu, so both always name the same space.
  const picked = pickArea(
    await listAreas(getDb()),
    typeof area === "string" ? area : null,
    (await cookies()).get(AREA_COOKIE)?.value,
  );
  const beach = await loadBeach(getDb(), picked?.id);

  if (!beach) {
    return (
      <PageMain className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
        <h1 className="text-2xl font-semibold">{t("emptyTitle")}</h1>
        {user.role === "admin" ? (
          <Link href="/admin/beach" className="underline">
            {t("emptyAdmin")}
          </Link>
        ) : (
          <p>{t("emptyStaff")}</p>
        )}
      </PageMain>
    );
  }

  const occupancy = await loadOccupancy(getDb(), beach.areaId, date);
  const released = await loadReleased(getDb(), beach.areaId, date);
  const noShows = await loadNoShows(getDb(), beach.areaId, date);
  const openSeason = await loadOpenSeason(getDb(), today);
  const activity = await listActivity(getDb(), venueDayStart(today));
  // From a search result: open that booking's panel, if it is on this day.
  const initialBooking =
    typeof booking === "string" && /^\d{1,9}$/.test(booking) ? Number(booking) : null;
  const at = (day?: string) => {
    const query = new URLSearchParams({ area: String(beach.areaId) });
    if (day) query.set("date", day);
    return `/?${query}`;
  };
  // A stale link to a removed space: show the URL of the space actually shown, never mix them up.
  if (area !== undefined && area !== String(beach.areaId)) redirect(at(date));
  const dayLocale = isLocale(locale) ? locale : "it";
  const day = formatBookingDate(date, dayLocale);
  const tone = dayTone(date, today);
  const isToday = tone === "today";
  const dayLabel = {
    full: formatWeekdayDate(date, dayLocale),
    short: formatShortWeekdayDate(date, dayLocale),
  };
  const [counts, stock] = await Promise.all([
    loadDayCounts(getDb(), beach.areaId, date),
    loadStockDay(getDb(), beach.areaId, date),
  ]);
  const occupants = Object.values(occupancy);
  const passes = occupants.filter((o) => o.kind === "season").length;
  const booked = occupants.length - passes;
  const freeReleased = Object.keys(released).filter((id) => !occupancy[Number(id)]).length;
  const checkedIn = occupants.filter((o) => o.checkedIn).length;
  const freeNoShows = Object.keys(noShows).filter((id) => !occupancy[Number(id)]).length;

  return (
    <PageMain className="flex w-full flex-col gap-4 p-4 max-md:has-[[data-sheet=collapsed]]:pb-24 max-md:has-[[data-sheet=open]]:pb-[60dvh]">
      <LiveRefresh />
      <BeachBoard
        today={today}
        key={`${beach.areaId}:${initialBooking ?? ""}`}
        initialBooking={initialBooking}
        areaId={beach.areaId}
        areaName={beach.areaName}
        date={date}
        lines={beach.lines}
        numberedFromRight={beach.numberedFromRight}
        walkways={beach.walkways}
        occupancy={occupancy}
        released={released}
        noShows={noShows}
        openSeason={openSeason}
        header={
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <h1 className="sr-only">{t("heading", { area: beach.areaName, date: day })}</h1>
              <DateBarSearch date={date} areaId={beach.areaId}>
                <nav
                  aria-label={t("dateNav")}
                  data-testid="date-nav"
                  className="flex max-w-full shrink-0 flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap"
                >
                  <Link
                    href={at(addDays(date, -1))}
                    title={t("previousDay")}
                    className={`flex min-h-11 w-11 shrink-0 items-center justify-center rounded border ${dayNavClass.previous}`}
                  >
                    <ArrowLeftIcon />
                    <span className="sr-only">{t("previousDay")}</span>
                  </Link>
                  {isToday ? (
                    <Link
                      href={at()}
                      className={`flex min-h-11 items-center rounded border px-3 ${dayNavClass.today}`}
                    >
                      <span>
                        {t("todayPrefix")} <DayText label={dayLabel} />
                      </span>
                    </Link>
                  ) : (
                    <Link
                      href={at()}
                      data-testid="go-to-today"
                      className={`flex min-h-11 items-center rounded border-2 border-amber-600 bg-amber-300 px-3 font-semibold text-amber-950 ${dayNavClass.goToToday}`}
                    >
                      <span className="max-sm:sr-only">{t("goToToday")}</span>
                      <span aria-hidden className="sm:hidden">
                        {t("goToTodayShort")}
                      </span>
                    </Link>
                  )}
                  <Link
                    href={at(addDays(date, 1))}
                    title={t("nextDay")}
                    className={`flex min-h-11 w-11 shrink-0 items-center justify-center rounded border ${dayNavClass.next}`}
                  >
                    <ArrowRightIcon />
                    <span className="sr-only">{t("nextDay")}</span>
                  </Link>
                  <DateJump
                    key={date}
                    date={date}
                    areaId={beach.areaId}
                    label={isToday ? undefined : dayLabel}
                    toneClass={calendarToneClass[tone]}
                  />
                </nav>
              </DateBarSearch>
            </div>
            <DayStrip tone={tone} date={date} today={today} day={dayLabel.full} />
            <DayCounts counts={counts} stock={stock} />
            <p className="flex flex-wrap gap-4 text-sm text-gray-700 dark:text-gray-300">
              <span>{t("legendBooked", { count: booked })}</span>
              {passes > 0 && <span>{t("legendSeason", { count: passes })}</span>}
              {freeReleased > 0 && <span>{t("legendReleased", { count: freeReleased })}</span>}
              {checkedIn > 0 && <span>{t("legendCheckedIn", { count: checkedIn })}</span>}
              {freeNoShows > 0 && <span>{t("legendNoShow", { count: freeNoShows })}</span>}
            </p>
          </>
        }
      />
      <ActivityPanel
        entries={activity}
        viewer={viewerFor(user, await currentActing(getDb(), user))}
      />
    </PageMain>
  );
}
