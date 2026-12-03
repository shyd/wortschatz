import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
export async function database() {
  const db = new PGlite();
  // Replace only the Supabase-owned transport plumbing. Run the real room migration.
  await db.exec(`create role anon;create role authenticated;create schema realtime;
 create table realtime.messages(extension text);
 create function realtime.topic() returns text language sql as 'select null::text';
 create function realtime.send(jsonb,text,text,boolean) returns void language sql as 'select';`);
  for (const migration of [
    "001_wortschatz.sql",
    "003_board_coordinates.sql",
    "20261130194331_random_room_animals.sql",
    "20261201093555_named_members.sql",
    "20261202205239_shared_ipads.sql",
    "20261202213420_room_extra.sql",
    "20261203210143_classroom_feedback.sql",
  ]) {
    await db.exec(
      await readFile(
        new URL("../supabase/migrations/" + migration, import.meta.url),
        "utf8",
      ),
    );
  }
  return {
    db,
    call: async (action, payload) =>
      (
        await db.query("select public.kiste($1,$2) as result", [
          action,
          JSON.stringify(payload),
        ])
      ).rows[0].result,
  };
}
