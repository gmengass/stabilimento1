# Architecture

> High-level map of the system. Update it when structure changes. Details belong in ADRs.

## Overview
One web app and one PostgreSQL database on a local server at the club, reachable only from the
staff Wi-Fi (and optionally Tailscale), with nightly encrypted backups to OneDrive (ADR 0003).
Single venue with one or more booking areas. 5–10 staff users; changes appear on other staff
screens within seconds. Customers never use the app. They are contact details on a booking.

## Core domain (stack-independent)
- **Venue**: the beach club (exactly one for now; modeled as a table so it isn't hard-coded);
  sunbed_stock and deckchair_stock (null = not tracked; `src/lib/booking/stock.ts`, ADR 0021)
- **Area**: a bookable zone within the venue (e.g. main beach, second area), with its own layout. Adding an area is a data change, not a code change.
- **Line** (table `area_line`): area, number (1 = closest to the shore)
- **Spot**: area, line, number (what staff call it, unique per area; default line × 100 + position), position (order in the line, 1 = leftmost facing the sea), kind (umbrella | sunbed), included_sunbeds (default 2), max_sunbeds (default 3)
- **User**: a staff login (Better Auth, ADR 0007). id, username, name, role (admin | staff),
  banned (= disabled), locale (it | en). Plus Better Auth's `session`, `account`, `verification`
- **Customer**: name, optional phone, email and notes (no login)
- **VenueSettings**: `venue.default_hold_until` (11:00); time zone (Europe/Rome, a constant for now)
- **SpotClosure**: spot, date range, reason (maintenance, reserved by the club)
- **Season**: venue, name, start_date, end_date. One season per calendar year, covering every
  beach space, so a day belongs to at most one season. The next season can only be added once
  the current one has ended
- **Booking**: customer, kind (day | multi_day | season), start_date (a season pass's first day),
  end_date (inclusive local dates), season, status, notes, hold_until (optional override),
  deckchairs (0 to 2 per umbrella, ADR 0020; changed in place with the sunbeds, ADR 0038); paid_at, paid_by, paid_suggested_cents (the
  "paid" tick and the suggested price when it was ticked, ADR 0029)
- **BookingSpot**: booking, spot, sunbeds (how many go with this umbrella), current (false once
  a move took the booking off this umbrella; its used days stay on record)
- **SpotDay**: spot, date, booking_spot, state (booked | released | no_show). Unique per (spot, date)
  while occupied (ADR 0004)
- **CheckIn** (table `check_in`): booking, date, checked-in time, staff user; one per booking per
  day, for all its umbrellas (ADR 0015). A one-day booking for today may be checked in as it is created
  (inside its `book` audit entry)
- **AuditLog**: user (null only for the automatic `no_show` run), action, booking, before/after,
  timestamp
- **Price**: season, days (1 to 31, or null for the season row), single_cents, bundle_cents.
  The suggested price is computed from it, never stored (ADR 0029)
- **Payment** (later): booking, amount, method (cash/card at desk), staff user

## Invariants
- A spot can be occupied by at most one booking per day. This is enforced in the database
  (unique (spot, date) on SpotDay), not only in application code.
- Booking days are local calendar dates (`Europe/Rome`); timestamps are stored in UTC (ADR 0004).
- Status changes go through a single service function so they can be audited.
- Only the hold job (`src/lib/booking/hold.ts`, started every minute by `src/instrumentation.ts`)
  writes `no_show`, and only for today (ADR 0015). Check-in, restore and the job lock the booking
  row first, so a check-in that commits first always wins.
- On the beach map, the date controls (previous day, today, next day, calendar) stay on one
  line: they stay together as one group, never apart, and scroll sideways on a screen too narrow
  for them (`e2e/map-header.spec.ts`).
- The beach space is picked from the banner's map link (`src/components/area-menu.tsx`, ADR 0032);
  the map page and the menu share one rule for which space is shown (`pickArea`).

## Directory layout
- `src/app/`: Next.js routes (App Router), incl. `/health`
- `src/lib/`: shared code (`env.ts` validates environment variables)
- `src/lib/auth/`: Better Auth config (`auth.ts`), `session.ts` (`getCurrentUser`, `requireUser`,
  `requireAdmin`), `staff.ts` (admin account management), `rules.ts` (username/password rules)
- `src/app/(app)/`: everything behind login; `src/app/login/` is the only public page.
  `/api/auth/*` forwards an allowlist to Better Auth (ADR 0007)
- `src/app/(app)/search/`: find active bookings by name or phone (a GET form, `src/lib/booking/search.ts`);
  a result opens `/?area=&date=&booking=` with that booking's panel. Day counts: `counts.ts`
- `src/lib/live/`: live map (ADR 0019): `listener.ts` (one `LISTEN map_changed` connection),
  `sse.ts` (the stream), `refresh-scheduler.ts` (client debounce, backoff), `live-connection.ts` (reconnects, notice). `/api/live` serves
  the stream; `src/components/live-refresh.tsx` refreshes the map and shows "reconnecting"
- `src/db/seed-admin.ts`: creates the first admin (`npm run db:seed-admin`, allowed in production)
- `src/db/client.ts`: Kysely client; `types.ts` is generated by `npm run db:types` (never hand-edit)
- `src/db/migrations/`: numbered migrations, each with `up` and `down`; run by `migrate.ts`
- `src/db/seed-data.ts`, `seed.ts`: idempotent demo seed (`npm run db:seed`, refused in production)
- `src/i18n/`: next-intl setup (ADR 0005): `config.ts` (locales), `resolve-locale.ts`, `request.ts`,
  `actions.ts` (`setLocale`), `format.ts` (booking days, Rome timestamps, EUR)
- `src/components/`: shared UI; `user-menu.tsx` holds `language-switcher.tsx` and
  `theme-switcher.tsx` (ADR 0009, ADR 0017)
- `src/theme/`: theme names and the `setTheme` action (`theme` cookie, per device, ADR 0017);
  `src/lib/preference-cookie.ts` writes both the `locale` and `theme` cookies
- `messages/it.json`, `messages/en.json`: all UI text; a unit test enforces key parity
- `tests/unit/`, `tests/integration/`: Vitest; integration tests only touch a `*_test` database
- `e2e/`: Playwright specs (`npm run test:e2e`, builds and starts the app)
- `deploy/Caddyfile`: HTTPS (internal CA) and the `X-Real-IP` header the app trusts (ADR 0008)
- `scripts/update.sh`, `rollback.sh`, `pre-update-backup.sh`, `setup-wsl.sh` (one-time box setup):
  POSIX sh deploy scripts; operator steps
  in `docs/RUNBOOK.md`
- `android/`: the tablet app (ADR 0010, ADR 0011), a WebView wrapper in Kotlin with no AndroidX.
  `OriginPolicy`, `BoxSelector` and `HealthProbe` are plain Kotlin with JVM tests;
  `android/Dockerfile` pins the SDK and Gradle. Built only by `scripts/build-android.sh`
  (`scripts/lib/android.sh` checks `.env`), on the box and in CI

## Authorization
- Every page, Server Action and route handler checks the user itself (`requireUser`,
  `requireAdmin`, or `readCurrentUser` in actions). Layout guards are not a security boundary.

## Rendering
- The root layout reads the `locale` and `theme` cookies, so it sets `export const instant = false` (ADR 0006) and every
  route renders per request. Fine for a staff-only LAN app; revisit if a static page is ever needed.

## Live updates
- Triggers from migration `0010_live_notify` send an empty `map_changed` notification on every
  commit to the tables the map shows; open maps call `router.refresh()` (ADR 0019). A new table
  the map reads needs a trigger too.

## UI conventions
- Colours: every fixed colour class has a `dark:` partner. `dark:` follows `<html data-theme>`
  (`light`, `dark`, `sera`, or `system` = the device), set from the `theme` cookie (ADR 0017).
  `sun:` matches Arturo and Sera, which use larger high-contrast map tiles (ADR 0031); otherwise
  map tiles keep the same colours in both themes.
- Tap targets are at least 44×44 CSS px (`min-h-11`); `e2e/phone.spec.ts` measures the map page.
- Below Tailwind's `md` (768px) the map's booking panel is a bottom sheet (`beach-board.tsx`);
  wider screens keep it beside or under the map. Phone-width e2e runs in the `phone` project.
