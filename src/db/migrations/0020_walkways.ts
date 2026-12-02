import { sql, type Kysely } from "kysely";

// Walkways (ADR 0034): a path one umbrella wide at one position, from one line to another, in a
// beach space. Covered cells hold no umbrella. Open maps and admin pages hear of changes like any
// other layout change (ADR 0019, ADR 0030).

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`create table walkway (
    id integer generated always as identity primary key,
    area_id integer not null references area (id) on delete cascade,
    position smallint not null check (position between 1 and 99),
    from_line smallint not null check (from_line between 1 and 30),
    to_line smallint not null check (to_line between from_line and 30),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`.execute(db);
  await sql`create index walkway_area_id_idx on walkway (area_id)`.execute(db);
  await sql`create trigger walkway_set_updated_at before update on walkway
    for each row execute function set_updated_at()`.execute(db);
  await sql`create trigger walkway_map_changed
    after insert or update or delete or truncate on walkway
    for each statement execute function notify_map_changed()`.execute(db);
  await sql`create trigger walkway_setup_changed
    after insert or update or delete or truncate on walkway
    for each statement execute function notify_setup_changed()`.execute(db);
}

/** Drops the walkways. Their cells stay empty; umbrellas can be added back by hand. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop table walkway`.execute(db);
}
