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
  return { env, scope, op, app, store, input, result };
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
  await t.test("restore only Preview", () => recover(p, q));
  await t.test("restore only Production", () => recover(q, p));
  assert.deepEqual((await admin.query("select id from public.quals order by id")).rows.map(x => x.id), [13,20,21]);
  assert.deepEqual((await admin.query('select id from unda_intake."IntakeRequest" order by id')).rows.map(x => x.id), [17,30,31]);
  assert.deepEqual((await admin.query("select * from supabase_migrations.schema_migrations")).rows, [{version:"fixture"}]);
});
