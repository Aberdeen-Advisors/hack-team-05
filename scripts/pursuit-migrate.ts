import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";

// Operator-only entry point. Never invoked on application start or via HTTP.
// The supplied connection must own migrations, never the application pool.
export async function migratePursuit(pool: Pool, directory = "supabase/migrations") {
  const files = (await readdir(directory)).filter(f => /^\d+_.+\.sql$/.test(f)).sort();
  if (!files.length) throw Error("No pursuit migrations");
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query("begin");
    await db.query("select pg_advisory_xact_lock(172104, 12)");
    await db.query(`create schema if not exists pursuit_history;
      revoke all on schema pursuit_history from public;
      create table if not exists pursuit_history.migrations (
        file text primary key, digest text not null, applied_at timestamptz not null default now()
      )`);
    const { rows } = await db.query("select file,digest from pursuit_history.migrations order by file");
    if (rows.length > files.length) throw Error("Missing migration history");
    for (const [index, file] of files.entries()) {
      const sql = (await readFile(join(directory, file), "utf8")).replace(/\r\n/g, "\n");
      const digest = createHash("sha256").update(sql).digest("hex");
      if (index < rows.length) {
        if (rows[index].file !== file || rows[index].digest !== digest) {
          throw Error("Migration history mismatch: " + file);
        }
        continue;
      }
      await db.query(sql);
      await db.query("insert into pursuit_history.migrations(file,digest) values ($1,$2)", [file,digest]);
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
