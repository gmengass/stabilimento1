# Plan: edit sunbeds and deckchairs on a booking (`feat/edit-extras`)

Follow-up named in [ADR 0020](../decisions/0020-deckchairs.md) §Consequences. New ADR 0038.

## Storage and undo (reused)
- Sunbeds: per umbrella, `booking_spot.sunbeds` (rows with `current = true`). Deckchairs: `booking.deckchairs`.
  Neither is per day, so one number covers the whole booking, past days and season passes included.
- Undo: `audit_log.change` (`RecordedChange`, `src/lib/booking/audit.ts`). Moves already record per-umbrella
  sunbeds (`SpotFlag`), checked by `spotsAsLeft` and written back by `applyFlags`. The edit reuses that, plus an
  optional `BookingState.deckchairs`.
- Migration `0023_audit_extras`: `audit_log_action_check` lists the allowed actions (0007/0008/0009), so
  `extras` must be added; down drops it again (refuses if `extras` rows exist? no: deletes nothing, re-adds the
  old list only when no `extras` rows remain, else errors with a clear message).

## Files
- `src/lib/booking/extras.ts` (new): `editExtras(db, userId, input, today)` + zod schema.
- `src/lib/booking/audit.ts`, `undo.ts`: `extras` action, `deckchairs` in `BookingState` and the unchanged check.
- `src/app/(app)/booking-actions.ts`: `editExtrasAction`.
- `src/app/(app)/extras-form.tsx` (new), `booking-panel.tsx` (button when end date ≥ today), `activity-panel.tsx`.
- `messages/it.json`, `messages/en.json`, `docs/decisions/0038-edit-extras.md`, ARCHITECTURE.

## Server logic (one transaction)
1. Lock the booking `FOR UPDATE`; must be active (else `notFound`); end date < today → `ended`.
2. The form's umbrella ids and opening values (`expected`) must match the stored ones, else `changed`.
3. Sunbeds ≤ each umbrella's `max_sunbeds` (`sunbeds`); deckchairs ≤ 2 × umbrellas (`invalid`); no difference → `unchanged`.
4. Write, then `checkStock` from max(today, start) to end, only for items that go up (ADR 0021). Over → `stock`
   with the days unless `allowOverStock`.
5. Audit entry `extras`, detail from/to sunbeds and deckchairs (+ overStockDays).
Map tiles update through the existing live triggers (migration 0010, ADR 0019).

## Acceptance criteria
1. On an active booking with a day from today on, "Modifica lettini/sdraio" opens pickers with the current values.
2. Saving changes the whole booking (season passes too); tiles' `+L/-L/+S` update on other tablets.
3. Over `max_sunbeds` or over 2 deckchairs per umbrella is refused; nothing written.
4. Stock over on any day from today on → warning listing the days; "Salva comunque" saves. Lowering never warns.
5. Activity: "Rossi: lettini 2→3, sdraio 0→1"; undo restores (own 30 min, admin any).
6. Undo refused (`changed`) after a later cancel, move or edit.
7. No-op, cancelled, ended or outdated-form edits change nothing and show an error.

## Tests
- Unit: schema/caps, activity text it+en, mayUndo for `extras`.
- Integration `tests/integration/extras.test.ts`: no-op; cancelled; all-past; season pass; sunbed cap; deckchair
  cap 2n / 2n+1; stock warn / allowOverStock / lowering / released days; two concurrent edits (one `changed`);
  edit vs cancel and edit vs move races (no half write); undo restores and redo; undo after later
  move/cancel/edit → `changed`; undo of an older move after an edit → `changed`; migration up/down.
- e2e: edit, see tile mark and activity line, undo.

## Notes
- Past days' counts and suggested price follow the edit (one number per booking); an edit after "paid" shows
  the existing "price changed since paid" warning.
- Undo does not re-check `max_sunbeds` (as other undos, ADR 0021).
