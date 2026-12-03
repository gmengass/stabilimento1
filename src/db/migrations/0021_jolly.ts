import { sql, type Kysely } from "kysely";

// Jolly umbrellas (ADR 0036): a spare umbrella kept free for emergencies. Any staff member sets
// or clears it from the map. A jolly can't be booked or moved onto, and isn't counted as free.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table spot add column jolly boolean not null default false`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table spot drop column jolly`.execute(db);
}
