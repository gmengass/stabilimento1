# Progress
> Rewritten (not appended) at every `/wrap-up`. Keep under 40 lines. Git history keeps old versions.
## Current state
- `v0.20.3` ready to tag on `main` after #150 and #151 (panel buttons; no migration, no new APK).
- `v0.20.2` tagged 2026-12-03 on `main` after #147 and #148 (jolly umbrellas, jester's hat; migration 0021; no new APK), deployed on the test box (stabilimento.local) (owner, 2026-12-03); owner testing. `v0.20.1` (#146 badges) tagged earlier the same day.
- `v0.20.0` tagged 2026-12-02 (numbering from the right #138, walkways #142, staircase fix #141; migrations 0019, 0020; no new APK), deployed on the test box, first checks fine (owner, 2026-12-02).
  There is only the test box for now; the club (production) box comes next year, for the season (owner, 2026-12-02). Earlier on the test box: `v0.19.3`, `v0.19.2` (new APK), `v0.19.1`, `v0.19.0`, `v0.18.7`, `v0.18.6`, `v0.18.4`, `v0.18.3`. `v0.18.5`: docs-only, tagged by mistake. No backups on the box yet.
## Done this session
- #153 `feat/jolly-switch-badge` (merged 2026-12-03): the jolly switch shows just "Jolly" and the hat badge.
- #154 `feat/daily-jolly` (open): a jolly is for one day, the day shown (ADR 0037, migration `0022`, table `spot_jolly`); only on an empty day; refused for bookings, passes, moves and undo on that day; upgrade turns v0.20.2 jollies into today's. Review + security: findings fixed. Last full counts: 1727 unit/integration, 156 e2e (clean database).
- #150 `feat/remove-button-multi` (merged 2026-12-03): the panel's Remove button shows only with two or more umbrellas.
- #151 `feat/book-in-header` (merged 2026-12-03): the book button sits in the panel's header band on phones and in Arturo/Sera (`panel-action.tsx` portal, `form=`); Light/Dark on a tablet keep it at the bottom. e2e helper `BOOKING_SUBMIT`. Last full counts: 1720 unit/integration (2026-12-03), 156 e2e (clean database). No reviewer pass (small UI change).
- #146 `feat/tile-badges` (merged 2026-12-03, in `v0.20.1`): booking-type badges on every tile (sun, calendar + days left, star; faded when the booking left), status icons (arrived, no-show, hold time), free-only counts, a tappable key under them (ADR 0035). Reviewed, findings fixed.
- #147 `feat/jolly` and #148 `feat/jolly-icon` (merged 2026-12-03, in `v0.20.2`): jolly umbrellas, spares kept free (ADR 0036, migration `0021`). Any staff member flips the "Jolly" switch in a free umbrella's panel; the form greys out; not bookable, not counted free, skipped by quick book. Review + security: no blockers, findings fixed.
## Next up
1. Regular-customer history (`feat/customer-history`, Milestone 2, unblocked). Cabins (`feat/cabins`) still need the owner's description (how many, day or season, tied to an umbrella?).
2. Owner: merge #154; then tag (v0.20.3 was never tagged: tag `v0.21.0` for everything, migrations 0022) and test it with `v0.20.2` on the box (book button in the header on the OnePlus and in Arturo/Sera; badges on SM-T220/OnePlus/Surface, jolly switch).
3. Owner: finish testing v0.20.0 walkways; before the season set up the club box (RUNBOOK, backups). GDPR retention and phone masking; till make and model on hold. Stray tag/release `v.0.20.0` on GitHub: owner to delete.
## Open questions
- Badges: white with a black outline; owner to confirm or pick Arturo colours (ADR 0017). Badge size on the plain 52px tiles is small.
- Jolly: a day at a time only (no from–to range in the panel, ADR 0037); no e2e for a jolly set from another tablet while a form is open.
- Walkways: a past date's map and counts show today's layout (retired umbrellas hidden on every date).
- Themes: book button in the header for Light/Dark on a tablet too (no band there)? With a panel open on a 1280px tablet the map scrolls sideways, and tiles reflow when the panel opens (a quick second tap can miss); fixed track widths? Theme the activity list's "Ripristina" buttons? Day colours on the date bar in Light/Dark too? Remove Light/Dark later? Android full brightness in sun themes (APK rebuild)?
- Till (fiscal receipts): can the app send each sale to the club's registered till (RT) on the local network? Needs the till's make and model (owner).
- Prices next: refunds on cancelled bookings; a paid badge on map tiles (ADR 0017/0031); a payment PIN (ADR 0025); cabins (roadmap item).
- Prices review notes: a price-list change logs no before/after amounts; admin actions have no rate limit (ADR 0027); no test prices a standalone sunbed spot; Android full screen for Prezzi?
- Security (plan "Not closed by Batch 1"): the map sends names, phones and notes for any date, unthrottled; the fix needs decision 3. Parallel sign-ins can burst past the lock check (5/min per address). Check that Caddy sees real client IPs on the box (RUNBOOK).
- Not done: encrypted pre-update dumps (BitLocker instead); Gradle `verification-metadata.xml`; `booking_before_restore` stays until the owner drops it.
- Communal tablets: no PIN (owner: attribution only); `audit_log` has no tablet id (`via_user_id`).
- Multi-day bookings keep the 11:00 hold rule (ADR 0004/0015) but are never checked in, so each day is flagged `no_show`. Hold rule for one-day bookings only (new ADR)? Owner left it open 2026-11-19.
- Review notes, not fixed: today's list renders up to 500 rows on every refresh; `venueDayStart` assumes UTC+1/+2; migration `0014` left stock warnings effectively off until set per space; an 11th live stream shows "connection lost".
- Backups: tenant SMTP AUTH (else Brevo)? apt may downgrade `rclone selfupdate`; "last backup" in admin?
- Deckchairs: edit on a booking (audited, undo)? "+N" on tiles? Stock (ADR 0021/0026): no warning on undo/restore or on lowering it; date moves warn on all days; no venue-wide total.
- Search: `unaccent`? ADR 0018: an earlier own hold wins; no e2e for the no-show tile. Moves: a pass's first day?
- Accessibility: screen readers out of scope (owner, 2026-11-20); the season-tile badge is deferred; palette changes need owner OK (ADR 0017).
- Live map: midnight "today" rolls over at the next refresh. Phones: portrait-tablet sheet? Android: DayNight, min 7.0, auto-retry? Tailscale terms: who signs up?
- Also open: two no-shows on one umbrella/day show as one; bookings vs area spots; FK restrict; "Ripristina" undo; initials for cancelled names; quick book "Another suggestion" resets the form.
- Space menu: free counts per space in the list? Its space list refreshes only on a reload. Map search now needs JS; iOS closes an empty search on "Cerca". Logo (#113, low): Caddy re-compresses PNGs; no per-response sandbox CSP on `/branding/logo`.
- RUNBOOK firewall `192.168.1.0/24` (box `.0.0/24`). New specs that sign in need their own `ownSignInBucket`.
## Known issues
- Sessions can't pull Docker images, reach Google Maven or push tags. e2e: local Postgres 16 (`service postgresql start`), `.env` from the example, migrate + `db:seed-admin` only (the demo seed's 18-umbrella lines break `quick-book.spec`), export `.env` before `npx playwright test`; symlink `/opt/pw-browsers/*-1243` to `-1254`. Full e2e run: 151 passed (2026-12-02, setup project included). Stop leftover `next-server` on :3000 (`fuser -k 3000/tcp`) before a new build.
- Re-running e2e on a used database: once a day's first line is full, a just-booked umbrella's panel closes with "no longer free"; reset the database between full runs. `check-in.spec` takes the last free umbrella; the others take the first. Session background processes (Postgres, `npm run dev`) stop between turns: restart before tests.
