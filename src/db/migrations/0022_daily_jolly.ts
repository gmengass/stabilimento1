import { sql, type Kysely } from "kysely";

// Daily jollies (ADR 0037): a jolly is set for one day, not for good. One row per umbrella per
// day replaces `spot.jolly` (ADR 0036). Umbrellas marked jolly before become today's jollies;
// the rollback marks again those that are a jolly today or later.

const TODAY = sql`(now() at time zone 'Europe/Rome')::date`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`create table spot_jolly (
    spot_id integer not null references spot(id) on delete cascade,
    day date not null,
    created_at timestamptz not null default now(),
    primary key (spot_id, day)
  )`.execute(db);
  await sql`insert into spot_jolly (spot_id, day)
    select id, ${TODAY} from spot where jolly`.execute(db);
  await sql`alter table spot drop column jolly`.execute(db);
  await sql`create trigger spot_jolly_map_changed
    after insert or update or delete or truncate on spot_jolly
    for each statement execute function notify_map_changed()`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table spot add column jolly boolean not null default false`.execute(db);
  await sql`update spot set jolly = true
    where id in (select spot_id from spot_jolly where day >= ${TODAY})`.execute(db);
  await sql`drop table spot_jolly`.execute(db);
}
