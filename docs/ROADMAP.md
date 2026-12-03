# Roadmap

One item = one branch = ideally one session. Tick items when merged.
Draft milestones below. Adjust them after PROJECT_BRIEF.md is filled in.

## Milestone 0 — Foundations
- [x] Repo, license, agents, workflow docs
- [x] Confirm tech stack (ADR 0002 → Accepted)
- [x] Hosting decision (ADR 0003)
- [x] Scaffold app, lint/format, test runner, CI green
- [x] Deploy: Docker Compose stack (app, PostgreSQL, Caddy), update/rollback scripts, RUNBOOK (ADR 0003)
- [x] Backups: nightly encrypted pg_dump to box disk + OneDrive (rclone), 14 days, restore test,
      failure alert (owner, 2026-11-19, ADR 0022)
- [x] Database + first migration (Venue, Area, Spot), seed data
- [x] Interface languages: Italian + English, switchable anytime incl. after login (ADR 0005;
      after login the switcher is in the user menu, ADR 0009)
- [x] Auth (log in, roles, staff accounts) (ADR 0007)
- [x] Umbrella numbering: line × 100 + position, position 1 = leftmost facing the sea by
      default (ADR 0004; from the right per space since v0.20.0, ADR 0033)
- [x] Android app for club tablets: WebView wrapper that bundles the club's root certificate,
      built on the box by `scripts/build-android.sh`, screen pinning (ADR 0010);
      falls back to the box's Tailscale address off the club network (ADR 0011)
- [x] Communal accounts for shared tablets: a staff account flagged communal, "who is doing this?"
      pop-up on the first action and after 2 minutes idle, actions recorded under the person
      chosen (owner, 2026-11-20, ADR 0025)
- [x] Sign-in remembers the last username on the device, tablet app and browser (owner,
      2026-11-23)
- [x] Tablet app icon; the club's name and icon come from the box's `.env`, not the public repo
      (owner, 2026-11-23, #100)
- [ ] Trusted certificate (deferred by ADR 0010; for staff personal phones in a plain browser):
      Let's Encrypt via DNS-01 on the club's own domain (new ADR amending ADR 0008)

## Milestone 1 — Core booking (MVP, PROJECT_BRIEF.md and ADR 0004)
Each item ships something staff can use on the box.
- [x] Beach settings (admin: spaces, lines, umbrellas, numbers, sunbeds; editable any time) and
      beach map per date and space, sea at the top
- [x] Bookings: create and cancel day / multi-day bookings from the map; SpotDay rows make
      double booking impossible (unique constraint + transaction)
- [x] Quick book: name, phone, umbrellas, sunbeds → suggested spots, one-tap confirm
- [x] Seasons (admin) and season passes, with released days
- [x] Activity stream: last 10 actions on the map, undo (own 30 min, admin any) (ADR 0013)
- [x] Move a booking to another spot or dates
- [x] Check-in and the 11:00 hold rule (no-shows flagged on the map, restore) (ADR 0015)
- [x] Date view counts (free / total umbrellas and sunbeds), search by name or phone
- [x] Live map: changes show on every device within seconds (ADR 0019)
- [x] Phone layout: the booking panel as a bottom sheet over the map on narrow screens, larger
      tap targets, phone-width e2e tests for booking and quick book (owner, 2026-11-16)
- [x] Light / dark theme in the user menu, per device (owner, 2026-11-18, ADR 0017)
- [x] Map header: date on the Today button, no space name or date title above the map (owner,
      2026-11-18)
- [x] Admin sets the check-in time for day bookings in Beach settings (owner, 2026-11-18,
      ADR 0018)
- [x] Deckchairs: a booking keeps its sunbeds (2 per umbrella by default) and can add up to 2
      deckchairs (sdraie) per umbrella (owner, 2026-11-19, ADR 0020)
- [x] Sunbed and deckchair stock in Beach settings: free / stock per day, warning before a
      booking goes over (owner, 2026-11-19, ADR 0021)
- [x] Map tiles show sunbeds and deckchairs beyond the default: `+L`, `-L`, `+S` (owner,
      2026-11-19, ADR 0023)
- [x] Check in at creation: a one-day booking for today can be checked in as it is made
      (owner, 2026-11-19, ADR 0015 amendment)
- [x] Activity stream and undo cover the whole day, not only the last 10 entries (owner,
      2026-11-20, ADR 0024)
- [x] Sunbed and deckchair stock per beach space, entered in each space's panel in Beach settings
      (owner, 2026-11-20, ADR 0026, PR #77)

## Milestone 2 — Business features
- [x] Prices, first version (owner, 2026-11-24): a suggested price from the club's price list
  (2027 prices) and a "paid" tick box on the booking; receipts stay on the club's till (#102,
  v0.17.0, ADR 0029)
- [x] Arturo (sand) and Sera (night blue) themes with sun tiles and status marks (owner,
  2026-11-24, #105, v0.18.0, ADR 0031)
- [x] Arturo and Sera booking panel: green band, orange main button, outlined buttons (owner,
  2026-11-24, #107)
- [x] Club logo on sign-in, top bar and Prezzi, from files in `BRANDING_DIR` on the box (owner,
  2026-11-25, PR #113)
- [x] Date bar coloured by day in Arturo and Sera, and a strip naming the day being viewed (owner,
  2026-11-26, PR #116)
- [x] Icon buttons for previous day, next day, calendar and search (owner, 2026-11-26, PR #117)
- [x] "Esci" inside the logged-in user's menu (owner, 2026-11-26, PR #118)
- [x] Icons instead of words in the day counts (owner, 2026-11-26, PR #121)
- [x] Beach space picked from a menu in the banner instead of tabs above the map; the sea band
  names the space (owner, 2026-11-26, PR #123, v0.18.7, ADR 0032)
- [x] A wave on each side of the sea band (owner, 2026-11-26, PR #124, v0.19.0)
- [x] Booking search opens from a magnifier next to the calendar (owner, 2026-11-26, PR #125,
  v0.19.0)
- [x] User button in the banner shows only the name (owner, 2026-11-26, PR #126, v0.19.0)
- [ ] Payments recorded at the desk (amounts, method), daily cash-up report. Season passes are paid
  at the end, once the holder knows their last day (owner, 2026-11-14) (shelved by owner 2026-11-24)
- [ ] Cabins: book and price the club's cabins (on the price list; not modelled yet, owner
  2026-11-24)
- [ ] Regular-customer history (who had which spot last season)
- [x] Umbrella numbering from the right, set per beach space (owner, 2026-12-01, ADR 0033)
- [x] Walkways: a path one umbrella wide in chosen lines, numbers skip it; add, change, remove
  (owner, 2026-12-01, ADR 0034, PR #142)
- [x] Map badges: booking type on each tile (sun, days left, star), free counts only, a key
  under the counts (owner, 2026-12-03, ADR 0035)
- [x] Jolly umbrellas: spares kept free for emergencies, set by any staff member from the map
  (owner, 2026-12-03, ADR 0036); a jolly is for one day since v0.30.0 (ADR 0037)
- [x] Change sunbeds and deckchairs on a booking, audited and undoable (owner, 2026-12-03,
  ADR 0038, PR #156)
- [ ] Reports for the admin
- [ ] Remote access via Tailscale: box setup, `.env` addresses, RUNBOOK steps (ADR 0003, ADR 0011)

## Milestone 3 — Release v1.0
- [ ] Security review (security agent) and fixes (review redone 2026-11-23; batches 1 and 2
      merged: #83, #84, ADRs 0027/0028, plan `docs/plans/security-fixes.md`. Still open, waiting
      on owner decisions: customer data retention/erasure (GDPR ADR) and masking phones on the
      map and in search, which closes the last Medium)
- [x] Accessibility pass: keyboard, contrast, focus, target size, zoom; screen readers out of scope
      (owner, 2026-11-21, PR #80)
- [ ] Self-hosting docs (Docker)
- [ ] Tag v1.0.0
