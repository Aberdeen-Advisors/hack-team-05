import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import { scopeFor, type Namespace } from "../lib/pursuit/namespace";

// Operator-only entry point. Never invoked on application start or via HTTP.
// The supplied connection must own migrations, never the application pool.
export async function migratePursuit(pool: Pool, directory = "supabase/migrations",
  target: Namespace = "standalone") {
  const scope = scopeFor(target);
  const files = (await readdir(directory)).filter(f => /^\d+_.+\.sql$/.test(f)).sort();
  if (!files.length) throw Error("No pursuit migrations");
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query("begin");
    await db.query("select pg_advisory_xact_lock(172104, $1::int)", [scope.lock]);
    if (scope.login) {
      const { rows: [state] } = await db.query(
        `select to_regnamespace($1) is not null as workflow, to_regnamespace($2) is not null as ledger,
          to_regrole($3) is not null as runtime, to_regrole($4) is not null as login,
          exists(select from pg_namespace where nspname=$2 and nspowner=current_user::regrole) as owns_history,
          exists(select from pg_namespace where nspname=$1 and nspowner=current_user::regrole) as owns_workflow`,
        [scope.schema, scope.history, scope.runtime, scope.login]);
      if (state.ledger ? !(state.owns_history && state.owns_workflow && state.runtime)
        : state.workflow || state.runtime || state.login) throw Error("Pursuit namespace collision");
    }
    await db.query(`create schema if not exists ${scope.history};
      revoke all on schema ${scope.history} from public;
      create table if not exists ${scope.history}.migrations (
        file text primary key, digest text not null, applied_at timestamptz not null default now()
      )`);
    const { rows } = await db.query(`select file,digest from ${scope.history}.migrations order by file`);
    if (rows.length > files.length) throw Error("Missing migration history");
    for (const [index, file] of files.entries()) {
      const sql = scope.sql((await readFile(join(directory, file), "utf8")).replace(/\r\n/g, "\n"));
      const digest = createHash("sha256").update(sql).digest("hex");
      if (index < rows.length) {
        if (rows[index].file !== file || rows[index].digest !== digest) {
          throw Error("Migration history mismatch: " + file);
        }
        continue;
      }
      await db.query(sql);
      await db.query(`insert into ${scope.history}.migrations(file,digest) values ($1,$2)`, [file,digest]);
    }
    await db.query("commit");
    return files.length - rows.length;
  } catch (error) {
    try { await db.query("rollback"); } catch { discard = true; }
    throw error;
  } finally {
    db.release(discard);
  }
}
