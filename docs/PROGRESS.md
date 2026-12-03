# Progress
> Rewritten (not appended) at every `/wrap-up`. Keep under 40 lines. Git history keeps old versions.
## Current state
- `v0.30.1` tagged and released 2026-12-03 on `main` at `bb90359` after #156 `feat/edit-extras` (sunbeds and deckchairs changed on a booking, migration `0023`; no new APK). Not yet deployed on the test box. Open: #158 `feat/tile-corners` (tile badges moved, no migration).
- On the test box: `v0.30.0` (#150, #151, #153, #154: daily jollies, migration 0022; panel buttons), deployed by the owner 2026-12-03. 0.20.3 was never tagged; its changes are in 0.30.0.
- Earlier on the test box: `v0.20.2` (jollies #147/#148, migration 0021), `v0.20.1` (#146 badges), `v0.20.0` (numbering from the right #138, walkways #142, staircase #141; migrations 0019, 0020), `v0.19.3`, `v0.19.2` (new APK), `v0.19.1`, `v0.19.0`, `v0.18.7`, `v0.18.6`, `v0.18.4`, `v0.18.3`. `v0.18.5`: docs-only, tagged by mistake. Only the test box for now; the club box comes next year, for the season (owner, 2026-12-02). No backups on the box yet.
## Done this session
- `feat/tile-corners` (PR open): extras were cut to nothing on booked tiles. The booking-type badge now sits above the top-right corner (over the line label row), check-in/no-show on the right edge beside the number, extras and the hold time on the top edge; a time on the hour shows as "11h" (ADR 0035 amendment). `src/components/beach-map.tsx`, `tile-badges.tsx` (`shortTime`). Reviewer: approved; fixes applied. Counts: 1806 unit/integration; full e2e 159 passed on a clean database.
- Earlier today: #156 `feat/edit-extras` (`v0.30.1`, ADR 0038); #153, #154, #150, #151 (`v0.30.0`).
## Next up
1. Owner: review and merge `feat/tile-corners` (#158), then tag it in a new patch release (`v0.30.1` is already tagged without it). Deploy `v0.30.1` on the box (`scripts/update.sh v0.30.1`, migration 0023) and test "Modifica lettini/sdraie"; then Regular-customer history (`feat/customer-history`, Milestone 2). Cabins (`feat/cabins`) need the owner's description (how many, day or season, tied to an umbrella?).
2. Owner: test `v0.30.0` on the box: daily jolly switch, book button in the header on the OnePlus and in Arturo/Sera, badges on SM-T220/OnePlus/Surface.
3. Owner: finish testing v0.20.0 walkways; before the season set up the club box (RUNBOOK, backups). GDPR retention and phone masking; till make and model on hold. Stray tags `v.0.20.0` and `v.0.18.1` on GitHub: owner to delete.
## Open questions
- Badges: white with a black outline; owner to confirm or pick Arturo colours (ADR 0017). Badge size on the plain 52px tiles is small.
- Jolly: no e2e for a jolly set from another tablet while a form is open.
- Tile corners: "+2L +2S" with a hold time is cut ("+2…") in Arturo/Sera; a wide corner badge can cover a long line label ("Fila 10") at the narrowest map; no e2e bounding-box check of the badge.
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
- Deckchairs: "+N" on tiles? Stock (ADR 0021/0026): no warning on undo/restore or on lowering it; date moves warn on all days; no venue-wide total.
- Search: `unaccent`? ADR 0018: an earlier own hold wins; no e2e for the no-show tile. Moves: a pass's first day?
- Accessibility: screen readers out of scope (owner, 2026-11-20); the season-tile badge is deferred; palette changes need owner OK (ADR 0017).
- Live map: midnight "today" rolls over at the next refresh. Phones: portrait-tablet sheet? Android: DayNight, min 7.0, auto-retry? Tailscale terms: who signs up?
- Also open: two no-shows on one umbrella/day show as one; bookings vs area spots; FK restrict; "Ripristina" undo; initials for cancelled names; quick book "Another suggestion" resets the form.
- Space menu: free counts per space in the list? Its space list refreshes only on a reload. Map search now needs JS; iOS closes an empty search on "Cerca". Logo (#113, low): Caddy re-compresses PNGs; no per-response sandbox CSP on `/branding/logo`.
- RUNBOOK firewall `192.168.1.0/24` (box `.0.0/24`). New specs that sign in need their own `ownSignInBucket`.
- Edit extras (#156): undo doesn't re-check `max_sunbeds` or stock (ADR 0038); a standalone sunbed spot can be set to 0 sunbeds (as in the booking form); no test for undoing an older `book` after an edit.
## Known issues
- Sessions can't pull Docker images, reach Google Maven or push tags. e2e: local Postgres 16 (`service postgresql start`), `.env` from the example, migrate + `db:seed-admin` only (the demo seed's 18-umbrella lines break `quick-book.spec`), export `.env` before `npx playwright test`; symlink `/opt/pw-browsers/*-1243` to `-1254`. Full e2e run: 159 passed (2026-12-03, clean database, setup project included). e2e needs `AUTH_SECRET` (32+ chars) and `ADMIN_USERNAME`/`ADMIN_PASSWORD` in `.env`. Stop leftover `next-server` on :3000 (`fuser -k 3000/tcp`) before a new build.
- Re-running e2e on a used database: once a day's first line is full, a just-booked umbrella's panel closes with "no longer free"; reset the database between full runs. `check-in.spec` takes the last free umbrella; the others take the first. Session background processes (Postgres, `npm run dev`) stop between turns: restart before tests.
