import { sql, type Kysely } from "kysely";

// Sunbeds and deckchairs changed on a booking (ADR 0038): a new audit action, `extras`.

const ACTIONS_BEFORE = `'book', 'cancel', 'set_last_day', 'release', 'restore', 'undo', 'beach',
  'season', 'move', 'check_in', 'uncheck', 'hold', 'no_show', 'paid', 'unpaid'`;

async function setActions(db: Kysely<unknown>, actions: string): Promise<void> {
  await sql`alter table audit_log drop constraint audit_log_action_check`.execute(db);
  await sql`alter table audit_log add constraint audit_log_action_check
    check (action in (${sql.raw(actions)}))`.execute(db);
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await setActions(db, `${ACTIONS_BEFORE}, 'extras'`);
}

/**
 * Refuses once a booking's sunbeds or deckchairs were changed: those entries (and undos of them)
 * can't be stored without this migration. Restore the backup taken before the update instead.
 */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`do $$ begin
    if exists (select 1 from audit_log where action = 'extras') then
      raise exception 'sunbed or deckchair changes exist: restore the backup taken before the update';
    end if;
  end $$`.execute(db);
  await setActions(db, ACTIONS_BEFORE);
}
