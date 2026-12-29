import {migrateWave2} from "../../scripts/migrate-wave2";
import {exerciseId,exerciseText} from "../../lib/pursuit/wave2";
import {exerciseRecord} from "../../lib/pursuit/exercise-control";
import {blank} from "../../lib/qualification/schema";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID, randomInt } from "node:crypto";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { postgresForPilot } from "../../lib/pursuit/store";

import { migratePursuit } from "../../scripts/pursuit-migrate";
import { namespace, scopeFor } from "../../lib/pursuit/namespace";

const tools = process.env.PURSUIT_TEST_TOOLS || process.env.PURSUIT_TEST_PG_BIN;
const pools: Pool[] = [];
// This suite accepts only a binary directory, never a database URL.
const bin = process.env.PURSUIT_TEST_PG_BIN;
if (!bin) throw Error("Set PURSUIT_TEST_PG_BIN to a local PostgreSQL bin directory");
const root = mkdtempSync(join(process.env.PURSUIT_TEST_TEMP || tmpdir(), "pursuit-pg-"));
const data = join(root, "data");
const config = {
  host: "127.0.0.1", port: randomInt(49152, 65000), database: "postgres",
  user: "fixture_admin", password: randomUUID(), ssl: false, connectionTimeoutMillis: 3000,
};
const admin = new Pool(config);
let running = false;
function pgctl(...args: string[]) {
  execFileSync(join(bin!, "pg_ctl"), ["-D", data, "-w", "-t", "20", ...args],
    { windowsHide: true, stdio: "ignore" });
}
function start() {
  pgctl("-o", "-h 127.0.0.1 -p " + config.port, "-l", join(root, "pg.log"), "start");
  running = true;
}
function stop() {
  pgctl("stop", "-m", "fast");
  running = false;
}
before(() => {
  const pw = join(root, "init.pw");
  writeFileSync(pw, config.password + "\n", { mode: 0o600 });
  execFileSync(join(bin!, "initdb"), ["-D", data, "-U", config.user, "-A", "scram-sha-256",
    "--pwfile=" + pw, "--no-locale", "-E", "UTF8"], { windowsHide: true });
  rmSync(pw);
  start();
});
after(async () => {
  await (await import("../../lib/pursuit/runtime")).closeRepository();
  await Promise.all(pools.map(p => p.end()));
  await admin.end();
  if (running) stop();
  // Only the fresh directory returned by mkdtempSync belongs to this test.
  rmSync(root, { recursive: true, force: true });
});

const alice = "11111111-1111-4111-8111-111111111111:22222222-2222-4222-8222-222222222222";
const bob = "11111111-1111-4111-8111-111111111111:33333333-3333-4333-8333-333333333333";
const fixture = {
  id: randomUUID(), createdAt: "2026-12-23T12:00:00.000Z", opportunityName: "Synthetic",
  rfp: {
    fileName: "synthetic.txt", fullText: "Synthetic scope", charCount: 15,
    sections: { requirements: "Scope", evaluationCriteria: "", timeline: "", termsAndConditions: "" },
    jurisdiction: "private" as const,
  },
};

type Env = "preview" | "production";
function connect(user: string, password: string) {
  const pool = new Pool({ ...config, user, password, max: 1 });
  pools.push(pool);
  return pool;
}
function archive(tool: "pg_dump" | "pg_restore", ...args: string[]) {
  return execFileSync(join(tools!, tool), args, { windowsHide: true, encoding: "utf8",
    env: { NODE_ENV: "test", PGPASSWORD: config.password, SystemRoot: process.env.SystemRoot, PATH: process.env.PATH } });
}
const local = ["-h", config.host, "-p", String(config.port), "-U", config.user, "-d", config.database, "-w"];
const runId = randomUUID(), commandId = randomUUID();
const pilot = (owner: string) => ({ owner, admin: false, until: Date.now() + 60000 });

async function provision(env: Env) {
  const scope = scopeFor(env);
  const user = env + "_operator", password = randomUUID();
  await admin.query(`create role ` + user + " login createrole password '" + password + "';" +
    "grant create on database postgres to " + user + ";" +
    "alter default privileges for role " + user + " in schema public grant all on tables to anon, authenticated, service_role");
  const op = connect(user, password);
  const broken = join(root, env);
  cpSync("supabase/migrations", broken, { recursive: true });
  writeFileSync(join(broken, "999999999999_stop.sql"), "select 1/0");
  await assert.rejects(migratePursuit(op, broken, env), { code: "22012" });
  assert.deepEqual((await admin.query("select to_regnamespace($1) a,to_regnamespace($2) b,to_regrole($3) c",
    [scope.schema, scope.history, scope.runtime])).rows, [{ a: null, b: null, c: null }]);
  assert.equal(await migratePursuit(op, undefined, env), 4);
  assert.equal(await migratePursuit(op, undefined, env), 0);
  assert.equal((await admin.query("select * from pg_tables where schemaname=$1", [scope.schema])).rowCount, 23);
  const pass = randomUUID();
  await op.query("create role " + scope.login + " login password '" + pass + "' in role " + scope.runtime);
  await op.query(scope.sql("insert into pursuit.pilots values ($1,true),($2,true)"), [alice, bob]);
  const app = connect(scope.login!, pass);
  const store = postgresForPilot(app, pilot(alice), env);
  const input = { ...fixture, opportunityName: env + " pursuit.subject" };
  await store.savePursuit(input);
  const result = { approach: env };
  await store.saveStage(input.id, { engine: "design", runId, commandId, inputVersion: 1,
    baseRevision: 0, result, sources: [{ docName: env }] });
  return { env, scope, op, app, store, input, result, pass };
}
type Setup = Awaited<ReturnType<typeof provision>>;
async function verify(a: Setup, b: Setup) {
  assert.deepEqual(await a.store.loadPursuit(fixture.id), a.input);
  assert.deepEqual((await a.store.loadCachedResults(fixture.id, runId))?.design, a.result);
  assert.equal(await postgresForPilot(a.app, pilot(bob), a.env).loadPursuit(fixture.id), null);
  await assert.rejects(postgresForPilot(a.app, pilot(alice), b.env).loadPursuit(fixture.id), { code: "42501" });
  for (const table of [b.scope.schema + ".inputs", b.scope.history + ".migrations", a.scope.history + ".migrations",
    "public.quals", 'unda_intake."IntakeRequest"', "supabase_migrations.schema_migrations"]) {
    for (const prefix of ["select * from ", "delete from "]) {
      await assert.rejects(a.app.query(prefix + table + " where false"), { code: "42501" });
    }
  }
  for (const name of [a.scope.schema, a.scope.history]) {
    assert.equal((await admin.query(`select rolname from pg_roles where rolname in
      ('anon','authenticated','service_role','unda_intake_app',$1) and has_schema_privilege(rolname,$2,'usage,create')`,
    [b.scope.login, name])).rowCount, 0);
  }
  assert.equal(await migratePursuit(a.op, undefined, a.env), 0);
}
async function recover(a: Setup, b: Setup) {
  const file = join(root, a.env + ".dump");
  const path = a.scope.schema;
  const count = async (x: Setup) => (await admin.query("select 1 from " + x.scope.schema + ".comments")).rowCount!;
  const before = await count(a), other = await count(b);
  const snapshot = await a.store.current(fixture.id);
  archive("pg_dump", ...local, "-Fc", "-n", path, "-n", a.scope.history, "-f", file);
  const contents = archive("pg_restore", "-l", file);
  assert.ok(contents.includes(path + " inputs") && contents.includes(a.scope.history + " migrations"));
  assert.doesNotMatch(contents, new RegExp(b.scope.schema + "|unda_intake|public quals|supabase_migrations"));
  await a.store.comment(fixture.id, "after backup");
  await b.store.comment(fixture.id, "keep this");
  assert.equal(await count(a), before + 1);
  await admin.query('insert into public.quals values ($1)', [before + 20]);
  await admin.query('insert into unda_intake."IntakeRequest" values ($1)', [before + 30]);
  // Only this disposable loopback cluster. Roles already exist outside the archive.
  archive("pg_restore", ...local, "--single-transaction", "--exit-on-error", "--clean", "--if-exists", file);
  assert.equal(await count(a), before);
  assert.equal(await count(b), other + 1);
  assert.deepEqual(await a.store.current(fixture.id), snapshot);
  await verify(a, b);
  await verify(b, a);
  await a.store.comment(fixture.id, "after recovery");
  assert.equal(await count(a), before + 1);
}
test("local shared project", async t => {
  assert.throws(() => namespace("preview", "production"));
  assert.throws(() => namespace("production", "preview"));
  assert.throws(() => namespace("public"));
  await admin.query("create role anon; create role authenticated; create role service_role bypassrls");
  await admin.query(`
    create role unda_intake_app nologin;
    create schema unda_intake authorization unda_intake_app;
    create table unda_intake."IntakeRequest"(id int primary key);
    alter table unda_intake."IntakeRequest" owner to unda_intake_app;
    insert into unda_intake."IntakeRequest" values (17);
    create table public.quals(id int primary key);
    alter table public.quals enable row level security;
    grant select on public.quals to service_role;
    insert into public.quals values (13);
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key);
    insert into supabase_migrations.schema_migrations values ('fixture');
  `);

  const p = await provision("preview");
  const q = await provision("production");
  await t.test("separate ledgers, roles, same IDs and synthetic neighbours", async () => {
    await assert.rejects(migratePursuit(q.op, undefined, p.env), /collision/);
    await verify(p, q);
    await verify(q, p);
  });
  await t.test("Wave 2 Preview upgrade is atomic, scoped and repeatable", async()=>{
    await assert.rejects(migrateWave2(q.op),/operator/);
    await assert.rejects(migrateWave2(p.app),/operator/);
    await p.op.query("create table pursuit_preview.fixture_choices(collision int)");
    await assert.rejects(migrateWave2(p.op),{code:"42P07"});
    assert.equal((await p.op.query("select to_regclass('pursuit_preview.jobs') t")).rows[0].t,null);
    await p.op.query("drop table pursuit_preview.fixture_choices");
    assert.equal(await migrateWave2(p.op),1);
    assert.equal(await migrateWave2(p.op),0);
    await verify(p,q);await verify(q,p);
    assert.equal((await admin.query("select from pg_tables where schemaname='pursuit_production'")).rowCount,23);
    assert.equal((await admin.query("select from pg_tables where schemaname='pursuit_preview' and rowsecurity")).rowCount,29);
    await assert.rejects(q.app.query("select * from pursuit_preview.jobs"),{code:"42501"});
    await assert.rejects(p.app.query("select * from pursuit_preview_history.wave2"),{code:"42501"});
  });
  await t.test("Wave 2 Preview routes keep W1.2 and external execution separate",async()=>exercise(p,q));
  await t.test("restore only Preview", () => recover(p, q));
  await t.test("Wave 2 history survives scoped restore",async()=>{
    assert.equal(await migrateWave2(p.op),0);
    assert.equal((await p.op.query("select state from pursuit_preview.jobs where pursuit_id=$1",[exerciseId])).rows[0].state,"completed");
    assert.equal((await p.op.query("select from pursuit_preview.usage where pursuit_id=$1",[exerciseId])).rowCount,0);
    assert.equal((await p.op.query("select from pursuit_preview.qualification_decisions where pursuit_id=$1",[exerciseId])).rowCount,2);
    assert.equal((await p.op.query("select from pursuit_preview.fixture_choices where pursuit_id=$1",[exerciseId])).rowCount,2);
    assert.equal((await p.op.query("select from pursuit_preview.trace_reviews where pursuit_id=$1",[exerciseId])).rowCount,1);
    assert.equal((await p.op.query("select from pursuit_preview.job_events where pursuit_id=$1",[exerciseId])).rowCount,2);
  });
  await t.test("restore only Production", () => recover(q, p));
  assert.deepEqual((await admin.query("select id from public.quals order by id")).rows.map(x => x.id), [13,20,21]);
  assert.deepEqual((await admin.query('select id from unda_intake."IntakeRequest" order by id')).rows.map(x => x.id), [17,30,31]);
  assert.deepEqual((await admin.query("select * from supabase_migrations.schema_migrations")).rows, [{version:"fixture"}]);
});

async function exercise(p:Setup,q:Setup){
  // Only the isolated test process substitutes identity and TLS transport.
  const previous={...process.env};
  let acting=alice;
  const auth=require.resolve("../../lib/auth/server"),tls=require.resolve("../../lib/pursuit/preview-tls");
  await import("../../lib/auth/server");await import("../../lib/pursuit/preview-tls");
  const oldAuth=require.cache[auth]!.exports,oldTls=require.cache[tls]!.exports;
  require.cache[auth]!.exports={currentPilot:async()=>acting?pilot(acting):null};
  require.cache[tls]!.exports={previewConnection:()=>({...config,user:p.scope.login,password:p.pass})};
  const runtime=await import("../../lib/pursuit/runtime");
  try{
    const intake=await import("../../app/api/pursuit/[id]/intake/route");
    const jobs=await import("../../app/api/pursuit/[id]/jobs/route");
    const guide=await import("../../app/api/pursuit/[id]/guide/route");
    const qualify=await import("../../app/api/pursuit/[id]/qualification/route");
    const legacy=await import("../../app/api/analyze/[id]/stream/route");
    const ctx={params:Promise.resolve({id:exerciseId})};
    const req=(body?:object)=>new Request("http://localhost/",body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{});
    async function ok(r:Promise<Response>){const res=await r;assert.equal(res.status,200);return res.json();}
    const app=postgresForPilot(p.app,pilot(alice),"preview");
    const record=exerciseRecord();
    process.env.PURSUIT_NAMESPACE="preview";process.env.VERCEL_ENV="preview";
    process.env.PURSUIT_DATABASE_URL="postgresql://localhost/fixture";
    delete process.env.PURSUIT_LOCAL_JOBS;delete process.env.PURSUIT_WAVE2_PILOTS;
    await assert.rejects(app.savePursuit(record));
    process.env.PURSUIT_WAVE2_PILOTS=alice;
    process.env.VERCEL_GIT_COMMIT_REF="main";
    await assert.rejects(app.savePursuit(record));
    process.env.VERCEL_GIT_COMMIT_REF="feature/entra-sign-in";
    const {jobs:worker}=await import("../../lib/pursuit/jobs");
    assert.throws(()=>worker(app,exerciseId),/No worker/);
    await assert.rejects(q.store.savePursuit(record));
    await app.savePursuit(record);
    await app.savePursuit(record);
    await assert.rejects(app.manage(exerciseId,{kind:"reviewer",target:bob}));
    process.env.PURSUIT_WAVE2_PILOTS=alice+","+bob;
    await app.manage(exerciseId,{kind:"reviewer",target:bob});
    acting=bob;
    assert.equal((await intake.GET(req(),ctx)).status,404);
    assert.equal((await ok(qualify.GET(req(),ctx))).role,"reviewer");
    acting=alice;
    assert.equal((await jobs.GET(req(),{params:Promise.resolve({id:fixture.id})})).status,404);
    assert.equal((await legacy.POST(req({kind:"start"}),ctx)).status,404);
    await assert.rejects(app.beginRun(exerciseId,"reset"));
    let dispatched=false;
    await assert.rejects(app.advance(exerciseId,"",async()=>{dispatched=true;return {result:{}};}));
    assert.equal(dispatched,false);
    assert.equal((await intake.POST(new Request("http://localhost",{method:"POST",body:new FormData()}),ctx)).status,404);
    const legacyClient=await p.app.connect();
    try{
      await legacyClient.query("begin");
      await legacyClient.query("select set_config('pursuit_preview.subject',$1,true)",[alice]);
      for(const name of ["members","inputs","intake_changes"]){
        assert.equal((await legacyClient.query("select from pursuit_preview."+name+" where pursuit_id=$1",[exerciseId])).rowCount,0);
      }
      assert.equal((await legacyClient.query("select from pursuit_preview.pursuits where id=$1",[fixture.id])).rowCount,1);
    }finally{await legacyClient.query("rollback");legacyClient.release();}
    const state=await ok(intake.GET(req(),ctx));assert.equal(state.version,1);
    const digest=state.files[0].digest;
    const save=(version:number,change:object)=>ok(intake.POST(req({version,change}),ctx));
    await save(1,{type:"entry",target:"",source:digest,location:1,number:"1",quote:exerciseText,
      category:"Contractual deliverable",mandatory:"Yes",consequence:"Unspecified",workstream:"Controls",
      owner:"Lead",deadline:"5 business days",format:"Report",word:"Approach",slide:"Delivery",
      coverage:"Gap",evidence:"",depends:[],reason:"Checked"});
    await save(2,{type:"approve",checked:[digest]});
    const evidence=await import("../../app/api/pursuit/[id]/evidence/route");
    const hits=await ok(evidence.GET(req(),ctx));
    const source=hits.needs[0].hits[0].source;
    const file=await ok(evidence.GET(new Request("http://localhost/?register=3&requirement=R1&source="+encodeURIComponent(source)),ctx));
    const choice={register:3,sequence:0,requirement:"R1",action:"link",reason:"Equivalent scope and delivery",
      source,fingerprint:file.fingerprint};
    assert.deepEqual((await ok(evidence.POST(req(choice),ctx))).links.R1,[source]);
    const a=blank(["Controls"]);a.industry="Retail";a.scopes[0].role="Aberdeen";
    for(const r of a.ratings){r.status="Confirmed";r.note="Checked";}
    Object.assign(a,{win:"Controls",risk:"Timing",condition:"Confirm lead",owner:"Lead",due:"2027-03-01",reason:"Reviewed"});
    const decision=(base:number)=>ok(qualify.POST(req({command:randomUUID(),base,input:1,intake:3,assessment:a,
      outcome:base?"Bid":"Bid with conditions"}),ctx));
    await decision(0);
    const initial=await ok(jobs.GET(req(),ctx));
    const begin={kind:"start",version:initial.version,command:randomUUID()};
    const post=(data:object)=>jobs.POST(req(data),ctx);
    const review=await ok(post(begin));
    assert.equal(review.saved,3);assert.equal(review.state,"review");
    assert.equal((await ok(post(begin))).run,review.run);
    const approve={kind:"approve",command:randomUUID(),run:review.run,version:review.version};
    assert.equal((await post({...approve,model:"external"})).status,404);
    assert.equal((await post(approve)).status,404);
    await decision(1);
    assert.equal((await post({...approve,version:initial.version})).status,404);
    const final=await ok(post(approve));
    assert.equal(final.saved,5);assert.equal((await ok(post(approve))).version,final.version);
    assert.equal((await ok(guide.GET(req(),ctx))).complete,true);
    assert.equal((await app.current(exerciseId)).results.runDone,true);
    const trace=await import("../../app/api/pursuit/[id]/trace/route");
    const report=await ok(trace.GET(req(),ctx));
    await ok(trace.POST(req({sequence:0,version:report.version,register:3,row:"R1",passage:"proposedApproach/0",reason:"Exact obligation"}),ctx));
    const ready=await ok(guide.GET(req(),ctx));
    assert.deepEqual([ready.proof,ready.warnings,ready.trace],[[],[],[]]);
    assert.equal(ready.strategyValid,true);
    const {default:Zip}=await import("jszip");
    for(const endpoint of [await import("../../app/api/export/docx/route"),await import("../../app/api/export/pptx/route")]){
      const base={pursuitId:exerciseId,version:final.version};
      assert.equal((await endpoint.POST(req({...base,mode:"client"}))).status,404);
      for(const maskBuyer of [false,true]){
        const response=await endpoint.POST(req({...base,mode:"internal",maskBuyer}));
        assert.equal(response.status,200);
        const zip=await Zip.loadAsync(await response.arrayBuffer());
        const text=(await Promise.all(zip.file(/\.xml$/).map(file=>file.async("text")))).join(" ");
        assert.equal(/Alder Lane/i.test(text),!maskBuyer);
        assert.match(text,/12 stores within 5 business days/);
        assert.doesNotMatch(text,/SYN-01|Willow Quay/);
      }
    }
    await ok(evidence.POST(req({...choice,sequence:1,action:"withdraw"}),ctx));
    assert.equal((await ok(guide.GET(req(),ctx))).proof.length,1);
    assert.equal((await app.current(exerciseId)).version,final.version);
    assert.equal((await p.op.query("select from pursuit_preview.stage_attempts where pursuit_id=$1",[exerciseId])).rowCount,5);
    delete process.env.PURSUIT_WAVE2_PILOTS;
    assert.equal((await jobs.GET(req(),ctx)).status,404);
    process.env.PURSUIT_WAVE2_PILOTS=alice;process.env.VERCEL_ENV="production";
    assert.equal((await jobs.GET(req(),ctx)).status,404);
    process.env.VERCEL_ENV="preview";delete process.env.PURSUIT_WAVE2_PILOTS;
    await assert.rejects(app.workspace(exerciseId));
    assert.equal((await app.workspace(fixture.id)).pursuit?.id,fixture.id);
  }finally{
    await runtime.closeRepository();
    require.cache[auth]!.exports=oldAuth;require.cache[tls]!.exports=oldTls;
    for(const name of ["VERCEL_GIT_COMMIT_REF","PURSUIT_NAMESPACE","VERCEL_ENV","PURSUIT_DATABASE_URL","PURSUIT_LOCAL_JOBS","PURSUIT_WAVE2_PILOTS"]){
      if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];
    }
  }
}
