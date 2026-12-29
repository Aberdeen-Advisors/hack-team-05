import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {scopeFor} from "../lib/pursuit/namespace";
import type {Pool} from "pg";
import {exerciseId} from "../lib/pursuit/wave2";

// Explicit operator entry point only. The original four migrations remain unchanged.
export async function migrateWave2(pool:Pool){
  const sql=(await readFile("scripts/preview-wave2/001_synthetic.sql","utf8")).replace(/\r\n/g,"\n");
  const digest=createHash("sha256").update(sql).digest("hex");
  const db=await pool.connect();
  try{
    await db.query("begin");
    await db.query("set local lock_timeout='5s'");
    await db.query("select pg_advisory_xact_lock(172104,13)");
    const owners=await db.query(`select from pg_namespace where nspname in ('pursuit_preview','pursuit_preview_history')
      and nspowner=current_user::regrole`);
    if(owners.rowCount!==2)throw Error("Preview operator required");
    const base=await db.query("select file,digest from pursuit_preview_history.migrations order by file");
    if(base.rowCount!==4)throw Error("Unexpected Preview baseline");
    for(const r of base.rows){
      if(!/^\d+_\w+\.sql$/.test(r.file))throw Error("Unexpected migration");
      const original=(await readFile("supabase/migrations/"+r.file,"utf8")).replace(/\r\n/g,"\n");
      if(createHash("sha256").update(scopeFor("preview").sql(original)).digest("hex")!==r.digest)
        throw Error("Changed Preview baseline");
    }
    await db.query(`create table if not exists pursuit_preview_history.wave2(
      version integer primary key,digest text not null,applied timestamptz not null default now());
      revoke all on pursuit_preview_history.wave2 from public,anon,authenticated,service_role,pursuit_preview_runtime`);
    const prior=await db.query("select version,digest from pursuit_preview_history.wave2");
    if(prior.rowCount){
      if(prior.rowCount!==1 || prior.rows[0].version!==1 || prior.rows[0].digest!==digest)
        throw Error("Wave 2 migration mismatch");
    }else{
      if((await db.query("select from pursuit_preview.pursuits where id=$1",[exerciseId])).rowCount)
        throw Error("Reserved pursuit already exists");
      await db.query(sql);
      await db.query("insert into pursuit_preview_history.wave2(version,digest) values(1,$1)",[digest]);
    }
    await db.query("commit");
    return prior.rowCount?0:1;
  }catch(error){
    await db.query("rollback");throw error;
  }finally{db.release();}
}
