import { sql, type Kysely } from "kysely";

// Numbering direction per beach space (ADR 0033): when true, position 1 is the rightmost spot
// facing the sea. Existing spaces keep false, so their map is drawn as before.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table area add column numbered_from_right boolean not null default false`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`alter table area drop column numbered_from_right`.execute(db);
}
