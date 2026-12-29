import { stageStats } from "../../lib/engines/metrics";
import { once } from "node:events";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID, randomInt } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { postgresForPilot } from "../../lib/pursuit/store";

function storeFor(db: Pool, owner: string) {
  return postgresForPilot(db, { owner, admin: false, until: Date.now() + 60000 });
}

// This suite accepts only a binary directory, never a database URL.
const bin = process.env.PURSUIT_TEST_PG_BIN;
if (!bin) throw Error("Set PURSUIT_TEST_PG_BIN to a local PostgreSQL bin directory");
const root = mkdtempSync(join(process.env.PURSUIT_TEST_TEMP || tmpdir(), "pursuit-pg-"));
let data = join(root, "data");
const config = {
  host: "127.0.0.1", port: randomInt(49152, 65000), database: "postgres",
  user: "fixture_admin", password: randomUUID(), ssl: false, connectionTimeoutMillis: 3000,
};
let admin = new Pool(config);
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
  await pool.end();
  await admin.end();
  if (running) stop();
  // Only the fresh directory returned by mkdtempSync belongs to this test.
  rmSync(root, { recursive: true, force: true });
});

test("upgrade keeps Batch C content and transaction rollback returns the original working copy", async () => {
  const client = await admin.connect();
  const id = randomUUID(), run = randomUUID();
  const sql = (name: string) => readFileSync("supabase/migrations/20261223000"+name+".sql","utf8");
  try {
    await client.query("begin");
    await client.query(sql("1_pursuit_state"));
    await client.query(sql("2_team"));
    await client.query("insert into pursuit.pilots values ($1,true)",[alice]);
    await client.query("insert into pursuit.pursuits(id,owner_id,created_at) values ($1,$2,now())",[id,alice]);
    await client.query("insert into pursuit.inputs values ($1,1,'{}')",[id]);
    await client.query("insert into pursuit.runs(pursuit_id,id,input_version) values ($1,$2,1)",[id,run]);
    await client.query(`insert into pursuit.stage_attempts(pursuit_id,run_id,command_id,engine,result,sources)
      values ($1,$2,$3,'design','{"v":1}','[]')`,[id,run,randomUUID()]);
    await client.query(`insert into pursuit.working_copy values ($1,1,'{"v":2}')`,[id]);
    await client.query("savepoint before_upgrade");
    await client.query(sql("3_revisions"));
    const { rows } = await client.query("select content,author from pursuit.sections order by revision");
    assert.deepEqual(rows,[{content:{v:1},author:null},{content:{v:2},author:null}]);
    assert.equal((await client.query("select from pursuit.snapshots")).rowCount,2);
    await client.query("savepoint before_audit");
    await client.query(readFileSync("supabase/migrations/202612250004_audit.sql","utf8"));
    await client.query("rollback to before_audit");
    assert.equal((await client.query("select to_regprocedure('pursuit.confirm_checkpoint(uuid,uuid,uuid,integer,uuid,uuid)') as f")).rows[0].f,null);
    assert.deepEqual((await client.query("select content,author from pursuit.sections order by revision")).rows,rows);
    await client.query("rollback to before_upgrade");
    assert.deepEqual((await client.query("select content from pursuit.working_copy")).rows[0].content,{v:2});
    assert.equal((await client.query("select from pursuit.sections")).rowCount,0);
  } finally {
    await client.query("rollback");
    client.release();
  }
});

test("initialize an empty database with the private workflow schema", async () => {
  const sql = readFileSync("supabase/migrations/202612230001_pursuit_state.sql", "utf8");
  const client = await admin.connect();
  try {
    await client.query("begin");
    await client.query(sql);
    await client.query("rollback");
    assert.equal((await client.query("select to_regclass('pursuit.pursuits') as t")).rows[0].t, null);
  } finally {
    client.release();
  }
  const { migratePursuit } = await import("../../scripts/pursuit-migrate");
  assert.equal(await migratePursuit(admin), 4);
  const result = await admin.query("select count(*)::int as n from pursuit.pursuits");
  assert.equal(result.rows[0].n, 0);
  console.log("PostgreSQL", (await admin.query("show server_version")).rows[0].server_version);
});

test("runtime role is restricted, without access to another pilot's pursuit", async () => {
  const client = await admin.connect();
  try {
    await client.query("begin");
    await client.query("set local role pursuit_runtime");
    const access = await client.query("select * from pursuit.pursuits");
    assert.equal(access.rowCount, 0);
  } finally {
    await client.query("rollback");
    client.release();
  }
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
const appConfig = { ...config, user: "fixture_app", password: randomUUID() };
let pool = new Pool(appConfig);


test("create, replay and read an immutable first input with a non-owner database login", async () => {
  await admin.query("insert into pursuit.pilots values ($1,true),($2,true)", [alice,bob]);
  await admin.query(`create role fixture_app login password '${appConfig.password}' in role pursuit_runtime`);

  const store = storeFor(pool, alice);
  assert.equal(await store.loadPursuit(fixture.id), null);
  await store.savePursuit(fixture);
  await store.savePursuit(fixture);
  assert.deepEqual(await store.loadPursuit(fixture.id), fixture);
  assert.equal((await admin.query("select * from pursuit.inputs")).rowCount, 1);
  assert.equal(await storeFor(pool, bob).loadPursuit(fixture.id), null);
  await assert.rejects(store.savePursuit({ ...fixture, clientName: "changed" }), /conflict/i);
});

test("a repeated stage command commits one result, sources and usage together", async () => {

  const store = storeFor(pool, alice);
  const command = {
    runId: randomUUID(), commandId: randomUUID(), inputVersion: 1, baseRevision: 0, engine: "design" as const,
    result: { approach: "x".repeat(70000) }, sources: [{ docName: "Synthetic" }],
    stats: { model: "fake", method: "test", started: 1, elapsedMs: 10, retries: 0,
      input: 1, output: 2, read: 0, written: 0, missing: false, cost: null },
  };
  await Promise.all([store.saveStage(fixture.id, command), store.saveStage(fixture.id, command)]);
  const result = await store.loadCachedResults(fixture.id, command.runId);
  assert.deepEqual(result?.design, command.result);
  assert.deepEqual(result?.sources?.design, command.sources);
  assert.deepEqual(result?.stats?.design, command.stats);
  await assert.rejects(store.saveStage(fixture.id, { ...command, result: {} }), /conflict/i);
  assert.equal((await admin.query("select * from pursuit.stage_attempts")).rowCount, 1);
  assert.equal(await storeFor(pool, bob).loadCachedResults(fixture.id, command.runId), null);
});

test("a late usage constraint failure rolls back the run and its stage", async () => {

  const store = storeFor(pool, alice);
  const runId = randomUUID();
  await assert.rejects(store.saveStage(fixture.id, {
    runId, inputVersion: 1, baseRevision: 0, commandId: randomUUID(), engine: "match", result: {}, sources: [],
    stats: { model: "fake", method: "test", started: 1, elapsedMs: 10, retries: 0,
      input: -1, output: 2, read: 0, written: 0, missing: false, cost: null },
  }), { code: "23514" });
  assert.equal(await store.loadCachedResults(fixture.id, runId), null);
  assert.equal((await admin.query("select * from pursuit.stage_attempts where run_id=$1", [runId])).rowCount, 0);
});

test("all relational contracts exist with row security and no direct public access", async () => {
  const tables = await admin.query(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='pursuit' and c.relkind='r' and c.relrowsecurity
    and not has_table_privilege('public',c.oid,'select')`);
  const names = new Set(tables.rows.map(row => row.relname));
  for (const name of ["pilots","pursuits","members","inputs","runs","stage_attempts","usage",
    "assignments","comments","requirements","sources","claims","selections","sections","snapshots",
    "artifacts","findings","approvals","audit"]) assert.ok(names.has(name), name);
});

test("migrations replay without data loss and reject changed history", async () => {
  const { migratePursuit } = await import("../../scripts/pursuit-migrate");
  assert.equal(await migratePursuit(admin), 0);
  const { rows } = await admin.query("select digest from pursuit_history.migrations order by file");
  try {
    await admin.query("update pursuit_history.migrations set digest='changed' where file='202612230001_pursuit_state.sql'");
    await assert.rejects(migratePursuit(admin), /history mismatch/i);
  } finally {
    await admin.query("update pursuit_history.migrations set digest=$1 where file='202612230001_pursuit_state.sql'", [rows[0].digest]);
  }
  const result = await admin.query("select count(*)::int as n from pursuit.inputs");
  assert.equal(result.rows[0].n, 1);
});

test("refuse a privileged connection even if the caller supplies a valid subject", async () => {

  await assert.rejects(storeFor(admin, bob).loadPursuit(fixture.id), /restricted/i);
});

test("a failed database operation is distinct from a missing pursuit", async () => {

  const closed = new Pool(appConfig);
  await closed.end();
  await assert.rejects(storeFor(closed, alice).loadPursuit(fixture.id), /pool/i);
});

test("cross-pursuit writes, self-enrolment, revoked reads and direct unscoped reads are denied", async () => {

  const second = storeFor(pool, bob);
  const next = { ...fixture, id: randomUUID() };
  await second.savePursuit(next);
  assert.equal((await pool.query("select * from pursuit.pursuits")).rowCount, 0);
  await assert.rejects(pool.query(
    "insert into pursuit.members(pursuit_id,subject,role) values ($1,$2,'owner')",
    [fixture.id,bob]), { code: "42501" });
  await assert.rejects(second.saveStage(fixture.id, {
    runId: randomUUID(), commandId: randomUUID(), inputVersion: 1, baseRevision: 0,
    engine: "design", result: {}, sources: [],
  }), { code: "42501" });
  await assert.rejects(admin.query(
    "insert into pursuit.assignments(pursuit_id,section_key,subject) values ($1,'scope',$2)",
    [fixture.id,bob]), { code: "23503" });
  await admin.query("update pursuit.members set active=false where pursuit_id=$1", [next.id]);
  assert.equal(await second.loadPursuit(next.id), null);
  await admin.query("update pursuit.pilots set active=false where subject=$1", [bob]);
  await assert.rejects(second.savePursuit({ ...next, id: randomUUID() }), { code: "42501" });
});

test("a failed input insert leaves neither a pursuit nor an owner membership", async () => {

  const id = randomUUID();
  await assert.rejects(storeFor(pool, alice).savePursuit({
    ...fixture, id, rfp: null as unknown as typeof fixture.rfp,
  }), { code: "23514" });
  for (const query of ["select from pursuit.pursuits where id=$1",
    "select from pursuit.members where pursuit_id=$1"]) {
    assert.equal((await admin.query(query, [id])).rowCount, 0);
  }
});

test("restart and isolated cold restore retain state and access boundaries", async () => {

  const { rows } = await admin.query("select run_id as id from pursuit.stage_attempts where pursuit_id=$1 and engine='design' order by attempt_id limit 1", [fixture.id]);
  const runId = rows[0].id;
  const backup = join(root, "backup");
  const later = { ...fixture, id: randomUUID() };
  async function check() {
    const store = storeFor(pool, alice);
    assert.deepEqual(await store.loadPursuit(fixture.id), fixture);
    const snapshot = await store.loadCachedResults(fixture.id, runId);
    assert.deepEqual(snapshot?.design, { approach: "x".repeat(70000) });
    assert.equal(snapshot?.stats?.design.cost, null);
    assert.equal(await storeFor(pool, bob).loadPursuit(fixture.id), null);
  }
  await Promise.all([pool.end(), admin.end()]);
  stop();
  cpSync(data, backup, { recursive: true });
  start();
  admin = new Pool(config);
  pool = new Pool(appConfig);
  await check();
  await storeFor(pool, alice).savePursuit(later);
  await Promise.all([pool.end(), admin.end()]);
  stop();
  data = join(root, "restored");
  cpSync(backup, data, { recursive: true });
  start();
  admin = new Pool(config);
  pool = new Pool(appConfig);
  await check();
  assert.equal(await storeFor(pool, alice).loadPursuit(later.id), null);
});

test("repository boundary rejects expired pilots and keeps completed and partial runs separate", async () => {

  const pilot = { owner: alice, admin: false, until: Date.now() + 60000 };
  assert.throws(() => postgresForPilot(pool, { ...pilot, until: 0 }), /expired/i);
  const store = postgresForPilot(pool, pilot);
  const runId = randomUUID();
  const stages = ["understand", "strategize", "match", "design", "create"] as const;
  for (const engine of stages) {
    await store.saveStage(fixture.id, {
      runId, inputVersion: 1, baseRevision: 0, commandId: randomUUID(), engine, result: { engine }, sources: [],
    });
    const current = await store.loadCachedResults(fixture.id, runId);
    assert.equal(current?.runDone, engine === "create");
  }
  const next = randomUUID();
  await store.saveStage(fixture.id, {
    runId: next, inputVersion: 1, baseRevision: 0, commandId: randomUUID(), engine: "understand",
    result: { message: "rerun" }, sources: [],
  });
  assert.deepEqual(await store.loadCachedResults(fixture.id, next), {
    understand: { message: "rerun" }, sources: { understand: [] }, runDone: false,
  });
  assert.equal((await store.loadCachedResults(fixture.id, runId))?.runDone, true);
});

const shared = { ...fixture, id: randomUUID() };
const member = () => alice.split(":")[0] + ":" + randomUUID();
const writer = member(), reader = member();
test("only the owner can invite active tenant pilots and assign dated work", async () => {
  const owner = storeFor(pool, alice);
  await admin.query("insert into pursuit.pilots values ($1,true),($2,true)", [writer, reader]);
  await owner.savePursuit(shared);
  const id = shared.id;
  const invite = { kind: "contributor", target: writer } as const;
  await assert.rejects(owner.manage(id, { ...invite, target: bob }));
  await owner.manage(id, invite);
  await owner.manage(id, { kind: "reviewer", target: reader });
  const due = "2027-01-02T00:00:00.000Z";
  const work = { kind: "assign", target: writer, section: "design", due } as const;
  await assert.rejects(storeFor(pool, writer).manage(id, work));
  await assert.rejects(owner.manage(id, { ...work, target: reader }));
  await owner.manage(id, work);
  const team = await storeFor(pool, reader).team(id);
  assert.equal(team.members.length, 3);
  assert.equal(team.assignments[0].due_at.toISOString(), due);
  await assert.rejects(storeFor(pool, writer).team(fixture.id));
  assert.equal((await admin.query("select action from pursuit.audit where pursuit_id=$1 and action in ('contributor','reviewer','assign')", [id])).rowCount, 3);
});

test("transfer preserves a single owner and removal clears access and assignments", async () => {
  const id = shared.id;
  const owner = storeFor(pool, alice), author = storeFor(pool, writer);
  await assert.rejects(owner.manage(id, { kind: "remove", target: alice }));
  await assert.rejects(owner.manage(id, { kind: "transfer", target: member() }));
  const results = await Promise.allSettled([reader, writer].map(target =>
    owner.manage(id, { kind: "transfer", target })));
  assert.equal(results.filter(x => x.status === "fulfilled").length, 1);
  const owners = (await owner.team(id)).members.filter(m => m.role === "owner");
  assert.equal(owners.length, 1);
  await storeFor(pool, owners[0].subject).manage(id, { kind: "transfer", target: alice });
  await owner.manage(id, { kind: "remove", target: writer });
  await assert.rejects(author.team(id));
  assert.equal(await author.loadPursuit(id), null);
  await owner.manage(id, { kind: "contributor", target: writer });
  assert.deepEqual((await author.team(id)).assignments, []);
});

import { scenarios } from "../sprint0/fixtures";
const runId = randomUUID();
test("reviewers comment, contributors edit only assigned results and demotion clears assignments", async () => {
  const id = shared.id;
  const owner = storeFor(pool, alice), author = storeFor(pool, writer), reviewer = storeFor(pool, reader);
  const data = scenarios[0].results;
  for (const engine of ["understand","strategize","match","design","create"] as const) {
    await owner.saveStage(id, { runId, inputVersion: 1, baseRevision: 0, commandId: randomUUID(), engine,
      result: engine === "strategize" || engine === "create" ? {} : data[engine],
      sources: [{ docName: "private source" }] });
  }
  await reviewer.comment(id, "Please verify");
  assert.equal((await author.team(id)).comments[0].author, reader);
  const patch = { engine: "design", baseRevision: 1, result: { ...data.design, approach: "Revised" } };
  await assert.rejects(author.edit(id, patch));
  await assert.rejects(reviewer.edit(id, patch));
  const work = { kind: "assign", target: writer, section: "design", due: "2027-02-01T00:00:00Z" } as const;
  await owner.manage(id, work);
  await author.edit(id, patch);
  assert.deepEqual((await reviewer.current(id)).results.design, patch.result);
  await assert.rejects(author.edit(id, { engine: "match", baseRevision: 1, result: data.match }));
  await owner.manage(id, { kind: "reviewer", target: writer });
  await assert.rejects(author.edit(id, patch));
  await owner.manage(id, { kind: "contributor", target: writer });
  await assert.rejects(author.edit(id, patch));
});

let acting = reader;
const context = (id = shared.id) => ({ params: Promise.resolve({ id }) });
const request = (body?: unknown) => new Request("http://localhost/", body ? {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" },
} : {});
test("live routes reject unrelated administrators and stop an open stream on removal", async () => {
  process.env.PURSUIT_DATABASE_URL =
    `postgres://fixture_app:${appConfig.password}@127.0.0.1:${config.port}/postgres?sslmode=disable`;
  // Replace only the identity provider in the isolated Node test process.
  const key = require.resolve("../../lib/auth/server");
  await import("../../lib/auth/server");
  require.cache[key]!.exports = { currentPilot: async () =>
    acting ? { owner: acting, until: Date.now()+60000, admin: true } : null };
  const team = await import("../../app/api/pursuit/[id]/team/route");
  const results = await import("../../app/api/pursuit/[id]/results/route");
  const stream = await import("../../app/api/analyze/[id]/stream/route");
  assert.equal((await team.GET(request(), context())).status, 200);
  const denied = await results.GET(request(), context(fixture.id));
  assert.equal(denied.status, 404);
  assert.equal(await denied.text(), await (await results.GET(request(), context(randomUUID()))).text());
  assert.equal((await results.PATCH(request({ engine: "design", baseRevision: 2, result: scenarios[0].results.design }), context())).status, 404);
  const response = await stream.GET(request(), context());
  assert.equal(response.status, 200);
  const events = response.body!.getReader();
  assert.match(new TextDecoder().decode((await events.read()).value), /engine.done/);
  acting = alice;
  assert.equal((await team.POST(request({ kind: "remove", target: reader }), context())).status, 200);
  acting = reader;
  assert.equal((await events.read()).done, true);
  assert.equal((await stream.GET(request(), context())).status, 404);
  assert.equal((await results.GET(request(), context())).status, 404);
  acting = "";
  assert.equal((await team.GET(request(), context())).status, 401);
  acting = alice;
  assert.equal((await team.POST(request({ kind: "reviewer", target: reader }), context())).status, 200);
});

test("source verification requires both membership and per-version eligibility", async () => {
  const id = shared.id, reviewer = storeFor(pool, reader);
  await admin.query("insert into pursuit.sources values ($1,'paper','v1'),($1,'paper','v2')", [id]);
  assert.deepEqual(await reviewer.evidence(id, "paper"), []);
  await admin.query("insert into pursuit.source_access values ($1,'paper','v2',$2)", [id, reader]);
  const search = await import("../../app/api/armory/search/route");
  const query = () => search.GET(new Request("http://localhost/?pursuitId="+id+"&q=paper"));
  acting = reader;
  assert.deepEqual((await (await query()).json()).hits, [{ source_id: "paper", version: "v2" }]);
  assert.deepEqual(await storeFor(pool, alice).evidence(id, "paper"), []);
  assert.doesNotMatch(JSON.stringify(await reviewer.current(id)), /private source/);
  await storeFor(pool, alice).manage(id, { kind: "remove", target: reader });
  assert.equal((await query()).status, 404);
  await storeFor(pool, alice).manage(id, { kind: "reviewer", target: reader });
  assert.deepEqual(await reviewer.evidence(id, "paper"), []);
});

test("Word and deck require current server version, draft authority and no substituted content", async () => {
  const id = shared.id;
  const owner = storeFor(pool, alice);
  const version = (await owner.current(id)).version;
  const args = { pursuitId: id, version, mode: "internal" };
  for (const route of [await import("../../app/api/export/docx/route"), await import("../../app/api/export/pptx/route")]) {
    acting = reader;
    assert.equal((await route.POST(request(args))).status, 404);
    acting = writer;
    assert.equal((await route.POST(request({ ...args, mode: "client" }))).status, 404);
    assert.equal((await route.POST(request({ ...args, results: {} }))).status, 404);
    assert.equal((await route.POST(request({ ...args, pursuitId: fixture.id }))).status, 404);
    const file = await route.POST(request(args));
    assert.equal(file.status, 200);
    assert.match(file.headers.get("cache-control")!, /no-store/);
    assert.equal(Buffer.from(await file.arrayBuffer()).subarray(0,2).toString(), "PK");
  }
  acting = alice;
  await owner.edit(id, { engine: "design", baseRevision: 2, result: scenarios[0].results.design });
  const doc = await import("../../app/api/export/docx/route");
  assert.equal((await doc.POST(request(args))).status, 404);
  const updated = { ...args, mode: "client", version: (await owner.current(id)).version };
  assert.equal((await doc.POST(request(updated))).status, 200);
});

test("workspace supplies current capabilities and withholds data after pilot deactivation", async () => {
  const owner = storeFor(pool, alice), author = storeFor(pool, writer);
  await owner.manage(shared.id, { kind: "assign", target: writer, section: "design", due: "2027-01-02T00:00:00Z" });
  const page = await author.workspace(shared.id);
  assert.equal(page.pursuit.id, shared.id);
  assert.deepEqual(page.access, { role: "contributor", sections: ["design"] });
  await assert.rejects(author.workspace(fixture.id));
  const { download } = await import("../../lib/pursuit/download");
  const version = (await author.current(shared.id)).version;
  await assert.rejects(download(author, request({ version, pursuitId: shared.id, mode: "internal" }),
    "docx", async () => {
      await admin.query("update pursuit.pilots set active=false where subject=$1", [writer]);
      return Buffer.from("withheld");
    }));
  await assert.rejects(author.workspace(shared.id));
  await admin.query("update pursuit.pilots set active=true where subject=$1", [writer]);
});

test("owner alone can request execution or reset, with no loss of the earlier run", async () => {
  const { execute } = await import("../../lib/pursuit/execute");
  const reset = await import("../../app/api/pursuit/[id]/reset/route");
  const analyze = await import("../../app/api/analyze/route");
  const upload = () => {
    const data = new FormData();
    data.set("file", new File(["Requirements: synthetic planning exercise. ".repeat(40)], "test.txt"));
    return analyze.POST(new Request("http://localhost/", { method: "POST", body: data }));
  };
  acting = bob;
  assert.equal((await upload()).status, 404);
  acting = alice;
  const { pursuitId } = await (await upload()).json();
  const owner = storeFor(pool, alice);
  assert.ok((await owner.loadPursuit(pursuitId))?.rfp.fullText.includes("synthetic"));
  await owner.manage(pursuitId, { kind: "contributor", target: writer });
  let starts = 0;
  const fake: NonNullable<Parameters<typeof execute>[4]> = async () => {
    starts++;
    return { result: { clientDescriptor: "Synthetic" }, stats: undefined };
  };
  const signal = new AbortController().signal;
  const start = { kind: "start", version: (await owner.current(pursuitId)).version };
  acting = writer;
  await assert.rejects(execute(storeFor(pool, writer), pursuitId, start, signal, fake));
  assert.equal((await reset.POST(request({}), context(pursuitId))).status, 404);
  assert.equal(starts, 0);
  acting = alice;
  const state = await execute(owner, pursuitId, start, signal, fake);
  await execute(owner, pursuitId, { kind: "step", version: state.version }, signal, fake);
  assert.equal(starts, 1);
  assert.ok((await owner.current(pursuitId)).results.understand);
  assert.equal((await reset.POST(request({}), context())).status, 200);
  assert.deepEqual((await owner.current(shared.id)).results, { runDone: false });
  assert.ok((await owner.loadCachedResults(shared.id, runId))?.runDone);
});

test("assigned strategy edits use the scrubbed workspace shape and owners can withdraw just one task", async () => {
  const owner = storeFor(pool, alice), author = storeFor(pool, writer);
  const id = shared.id;
  const angle = { summary: "Test", bullets: [{ headline: "Plan", body: "Verify" }] };
  const result = { pointOfView: "Proposed", competitivePositioning: "Local",
    winThemes: [{ title: "Theme", humanAngle: angle, technicalAngle: angle }], differentiators: [] };
  await owner.saveStage(id, { runId: randomUUID(), inputVersion: 1, baseRevision: 0, commandId: randomUUID(),
    engine: "strategize", result, sources: [] });
  const task = { target: writer, section: "strategize" } as const;
  await owner.manage(id, { ...task, kind: "assign", due: "2027-02-01T00:00:00Z" });
  const patch = { engine: task.section, baseRevision: (await author.current(id)).revisions.strategize, result: { ...result, pointOfView: "Reviewed" } };
  await author.edit(id, patch);
  assert.deepEqual((await author.current(id)).results.strategize, patch.result);
  await owner.manage(id, { ...task, kind: "unassign" });
  await assert.rejects(author.edit(id, patch));
  assert.deepEqual((await author.workspace(id)).access.sections, ["design"]);
});

const versioned = { ...fixture, id: randomUUID() };
const design = scenarios[0].results.design;
const stageRun = randomUUID();
const generated = { engine: "design", result: design, runId: stageRun, inputVersion: 1, baseRevision: 0,
  commandId: randomUUID(), sources: [] as unknown[] } as const;
test("generated sections and human edits are attributed immutable revisions with frozen snapshots", async () => {
  const store = storeFor(pool, alice), id = versioned.id;
  await store.savePursuit(versioned);
  await store.saveStage(id, generated);
  await store.saveStage(id, generated);
  const first = await store.current(id);
  assert.equal(first.revisions.design, 1);
  await store.edit(id, { engine: "design", result: { ...design, approach: "Second" }, baseRevision: 1 });
  const next = await store.current(id);
  assert.equal(next.revisions.design, 2);
  assert.notEqual(first.snapshotId, next.snapshotId);
  assert.deepEqual((await store.snapshot(id, first.snapshotId!)).design, design);
  assert.deepEqual((await store.history(id, "design")).map(r => [r.revision,r.kind,r.author]),
    [[2,"edit",alice],[1,"generated",alice]]);
  await assert.rejects(pool.query("update pursuit.sections set revision=99"), { code: "42501" });
  await assert.rejects(pool.query("delete from pursuit.snapshot_sections"), { code: "42501" });
});

test("independent edits succeed, overlapping edits retain both proposals and return HTTP 409", async () => {
  const id = versioned.id, store = storeFor(pool, alice);
  await store.saveStage(id, { ...generated, engine: "match", commandId: randomUUID(), result: scenarios[0].results.match });
  const { PATCH } = await import("../../app/api/pursuit/[id]/results/route");
  acting = alice;
  const save = (approach: string) => PATCH(request({ engine: "design", baseRevision: 2,
    result: { ...design, approach } }), context(id));
  const [a,b,c] = await Promise.all([save("A"), save("B"), PATCH(request({ engine: "match", baseRevision: 1,
    result: { matches: [], gaps: ["Verify"] } }), context(id))]);
  assert.deepEqual([a.status,b.status].sort(), [200,409]);
  assert.equal(c.status,200);
  const conflict = await (a.status === 409 ? a : b).json();
  assert.equal(conflict.currentRevision,3);
  assert.equal(conflict.revision,4);
  const history = await store.history(id, "design");
  assert.equal(history[0].accepted,false);
  assert.deepEqual(history.slice(0,2).map(r => r.content.approach).sort(), ["A","B"]);
  assert.equal((await store.current(id)).revisions.design,3);
  await assert.rejects(store.edit(id, { engine: "design", result: design }));
  await assert.rejects(store.edit(id, { engine: "design", result: design, baseRevision: 999 }));
});

test("history supports explicit merge, authorized restore and stale approval detection", async () => {
  const id = versioned.id, store = storeFor(pool, alice);
  const first = await store.current(id);
  await admin.query("insert into pursuit.approvals(pursuit_id,snapshot_id,id,actor,checkpoint) values ($1,$2,$3,$4,2)",
    [id, first.snapshotId, randomUUID(), alice]);
  const route = await import("../../app/api/pursuit/[id]/history/route");
  const read = () => route.GET(new Request("http://localhost/?engine=design"), context(id));
  const apply = (body: object) => route.POST(request({ engine: "design", ...body }), context(id));
  acting = reader;
  assert.equal((await read()).status,404);
  await store.manage(id, { kind: "reviewer", target: reader });
  const { history, currentRevision } = await (await read()).json();
  assert.equal(currentRevision,3);
  assert.equal(history[0].revision,4);
  const merge = { action: "merge", sourceRevision: 4, baseRevision: 3, result: { ...design, approach: "A and B" } };
  assert.equal((await apply(merge)).status,404);
  acting = alice;
  assert.equal((await apply(merge)).status,200);
  assert.equal((await store.history(id,"design"))[0].content.approach,"A and B");
  assert.ok((await admin.query("select stale_at from pursuit.approvals where pursuit_id=$1", [id])).rows[0].stale_at);
  const restore = { action: "restore", baseRevision: 5, sourceRevision: 1 };
  assert.equal((await apply(restore)).status,200);
  const now = await store.current(id);
  assert.deepEqual(now.results.design,design);
  assert.equal(now.revisions.design,6);
  assert.equal(now.revisions.match,2);
  assert.equal((await apply(restore)).status,409);
  assert.equal((await store.current(id)).snapshotId,now.snapshotId);
  assert.equal((await store.history(id,"design"))[1].source_revision,1);
  assert.notDeepEqual((await store.snapshot(id,first.snapshotId!)).design,design);
});

test("late generation and superseded runs cannot replace a human revision or charge usage", async () => {
  const id = versioned.id, owner = storeFor(pool, alice);
  const before = await owner.current(id);
  const late = { ...generated, commandId: randomUUID(), baseRevision: 1 };
  await assert.rejects(owner.saveStage(id, late), /stale/i);
  await assert.rejects(owner.saveStage(id, { ...late, baseRevision: 6 }), /stale/i);
  assert.equal((await owner.current(id)).snapshotId,before.snapshotId);
  await owner.saveStage(id, generated);
  const next = await owner.beginRun(id, "reset");
  await assert.rejects(owner.saveStage(id, { ...late, engine: "create", baseRevision: 0 }), /stale/i);
  assert.equal((await admin.query("select from pursuit.stage_attempts where command_id=$1",[late.commandId])).rowCount,0);
  await owner.saveStage(id, { ...generated, ...next, commandId: randomUUID() });
  assert.equal((await owner.current(id)).revisions.design,8);
  assert.deepEqual((await owner.snapshot(id,before.snapshotId!)).design,design);
});

test("selection revisions retain overlapping choices, bind snapshots and recheck source visibility", async () => {
  const id = versioned.id, owner = storeFor(pool,alice);
  const claim = randomUUID(), selection = randomUUID();
  await admin.query("insert into pursuit.requirements values ($1,1,'req','Example')", [id]);
  await admin.query("insert into pursuit.claims values ($1,$2,1,'req','Example')", [id, claim]);
  await admin.query("insert into pursuit.sources values ($1,'fixture','v1')", [id]);
  const choice = { selection, claim, source: "fixture", version: "v1", passage: "p1", baseRevision: 0 };
  await assert.rejects(owner.selectEvidence(id, choice));
  await admin.query("insert into pursuit.source_access values ($1,'fixture','v1',$2)", [id,alice]);
  const initial = await owner.current(id);
  const a = await owner.selectEvidence(id, choice);
  assert.equal(a.ok,true);
  const first = await owner.current(id);
  assert.notEqual(first.snapshotId,initial.snapshotId);
  const b = await owner.selectEvidence(id,{ ...choice, passage: "p2" });
  assert.equal(b.ok,false);
  assert.equal((await owner.current(id)).snapshotId,first.snapshotId);
  await owner.selectEvidence(id,{ ...choice, passage: "p3", baseRevision: 1 });
  const latest = await owner.current(id);
  assert.deepEqual(latest.revisions,first.revisions);
  assert.deepEqual((await owner.selectionHistory(id,selection)).map(x => x.passage_key),["p3","p2","p1"]);
  assert.equal((await admin.query("select revision from pursuit.snapshot_selections where snapshot_id=$1",
    [first.snapshotId])).rows[0].revision,1);
  assert.deepEqual(await storeFor(pool,reader).selectionHistory(id,selection),[]);
  await admin.query("delete from pursuit.source_access where pursuit_id=$1",[id]);
  assert.deepEqual(await owner.selectionHistory(id,selection),[]);
});

test("reset invalidates approval immediately and permits explicit recovery before regeneration", async () => {
  const id = versioned.id, owner = storeFor(pool, alice);
  const old = await owner.current(id);
  await admin.query("insert into pursuit.approvals(pursuit_id,snapshot_id,id,actor,checkpoint) values ($1,$2,$3,$4,1)",
    [id,old.snapshotId,randomUUID(),alice]);
  const run = await owner.beginRun(id,"reset");
  assert.ok((await admin.query("select stale_at from pursuit.approvals where snapshot_id=$1",[old.snapshotId])).rows[0].stale_at);
  assert.equal((await owner.edit(id, { engine:"design", baseRevision:0, action:"restore", sourceRevision:2 })).ok,true);
  await assert.rejects(owner.saveStage(id,{ ...generated,...run,commandId:randomUUID() }),/stale/i);
  assert.deepEqual((await owner.current(id)).results.design,{ ...design,approach:"Second" });
});

test("checkpoint decisions require the live owner, current basis and exact reviewed pair", async () => {
  const id = randomUUID(), owner = storeFor(pool, alice), runId = randomUUID();
  await owner.savePursuit({ ...fixture, id });
  await owner.manage(id, { kind: "reviewer", target: reader });
  for (const engine of ["understand","strategize","match","design","create"] as const) {
    await owner.saveStage(id, { ...generated, engine, commandId: randomUUID(), runId,
      result: { private: "secret proposal wording" } });
  }
  const snapshot = (await owner.current(id)).snapshotId!;
  const first = { checkpoint: 1, snapshot, command: randomUUID() };
  const pair = { checkpoint: 2, snapshot, command: randomUUID(), word: randomUUID(), deck: randomUUID() };
  await assert.rejects(storeFor(pool, reader).confirm(id, first));
  await assert.rejects(storeFor(pool, bob).confirm(id, first));
  await assert.rejects(owner.confirm(id, { ...first, exception: true }));
  await assert.rejects(owner.confirm(id, { ...first, actor: reader }));
  await assert.rejects(owner.confirm(id, { ...first, snapshot: randomUUID() }));
  await assert.rejects(owner.confirm(id, pair));
  await Promise.all([owner.confirm(id, first), owner.confirm(id, first)]);
  await assert.rejects(owner.confirm(id, pair));
  const artifact = async (key: string, format: string) => admin.query(
    "insert into pursuit.artifacts(pursuit_id,snapshot_id,id,format,file_version) values ($1,$2,$3,$4,$5)",
    [id,snapshot,key,format,randomUUID()]);
  await artifact(pair.word, "docx");
  await artifact(pair.deck, "pptx");
  await assert.rejects(owner.confirm(id, { ...pair, word: pair.deck, deck: pair.word }));
  await assert.rejects(owner.confirm(id, { ...pair, command: first.command }));
  await admin.query("insert into pursuit.findings values ($1,$2,$3,'open')",[id,snapshot,randomUUID()]);
  await assert.rejects(owner.confirm(id, pair));
  await admin.query("update pursuit.findings set status='resolved' where pursuit_id=$1",[id]);
  await owner.confirm(id, pair);
  const active = async () => (await admin.query(
    "select checkpoint from pursuit.approvals where pursuit_id=$1 and stale_at is null order by checkpoint",[id]))
    .rows.map(r => r.checkpoint);
  assert.deepEqual(await active(), [1,2]);
  await assert.rejects(admin.query("update pursuit.artifacts set file_version='replaced' where pursuit_id=$1", [id]));
  await artifact(randomUUID(),"docx");
  assert.deepEqual(await active(),[1]);
  await assert.rejects(owner.confirm(id, pair));
  await assert.rejects(owner.confirm(id, { ...pair, command: randomUUID() }));
  await owner.edit(id, { engine: "design", baseRevision: 1, result: design });
  assert.deepEqual(await active(),[1]);
  await assert.rejects(owner.confirm(id, first));
  await owner.edit(id, { engine: "match", baseRevision: 1, result: scenarios[0].results.match });
  assert.deepEqual(await active(),[]);
  const events = await owner.audit(id);
  assert.equal(events.filter(e => e.action === "approval.recorded").length,2);
  assert.equal(events.filter(e => e.action === "approval.stale").length,2);
  assert.ok(events.some(e => e.action === "section.edit" && e.revision === 2));
  assert.doesNotMatch(JSON.stringify(events), /secret proposal wording/);
  await assert.rejects(storeFor(pool, reader).audit(id));
  await assert.rejects(storeFor(pool, bob).audit(id));
  for (const table of ["audit","approvals"]) {
    for (const op of ["delete from ", "insert into "]) {
      await assert.rejects(pool.query(op + "pursuit." + table + (op.startsWith("insert") ? " default values" : "")), {code:"42501"});
    }
    await assert.rejects(pool.query("update pursuit." + table + " set actor='other'"), {code:"42501"});
  }
});

test("audit tracks real exports and conflicts without draft contents", async () => {
  const owner = storeFor(pool,alice);
  const events = await owner.audit(shared.id);
  for (const action of ["export.internal.docx","export.internal.pptx","export.client.docx"]) {
    assert.equal(events.filter(e => e.action === action && e.snapshot_id).length, 1);
  }
  assert.doesNotMatch(JSON.stringify(events), /Please verify|private source/);
  const revisions = await owner.audit(versioned.id);
  for (const action of ["section.conflict","section.merge","section.restore","selection.accepted","selection.conflict"])
    assert.ok(revisions.some(e => e.action === action), action);
});

test("revoke selected proof, invalidate strategy and refuse downstream reuse", async () => {
  const id = randomUUID(), owner = storeFor(pool, alice), runId = randomUUID();
  await owner.savePursuit({ ...fixture, id });
  const first = { checkpoint: 1, command: randomUUID() };
  for (const engine of ["understand","strategize","match","design","create"] as const) {
    await owner.saveStage(id, { ...generated, engine, commandId: randomUUID(), runId });
    if (engine === "understand") await assert.rejects(owner.confirm(id, {
      ...first, snapshot: (await owner.current(id)).snapshotId,
    }));
  }
  const claim = randomUUID();
  await admin.query("insert into pursuit.requirements values ($1,1,'req','Example')", [id]);
  await admin.query("insert into pursuit.claims values ($1,$2,1,'req','Example')", [id,claim]);
  await admin.query("insert into pursuit.sources values ($1,'confidential source','v1')", [id]);
  await admin.query("insert into pursuit.source_access values ($1,'confidential source','v1',$2)", [id,alice]);
  await owner.selectEvidence(id, { selection: randomUUID(), claim, source:"confidential source",
    version:"v1", passage:"p1", baseRevision:0 });
  const current = await owner.current(id);
  await owner.confirm(id, { ...first, snapshot: current.snapshotId });
  await owner.draft(id, current.version, "internal");
  const { download } = await import("../../lib/pursuit/download");
  await assert.rejects(download(owner, request({ pursuitId: id, version: current.version, mode: "internal" }),
    "docx", async () => {
      await admin.query("delete from pursuit.source_access where pursuit_id=$1", [id]);
      return Buffer.from("discard this output");
    }));
  assert.ok(!(await owner.audit(id)).some(e => e.action.startsWith("export.")));
  await assert.rejects(owner.draft(id, current.version, "internal"));
  await assert.rejects(owner.confirm(id, { ...first, snapshot: current.snapshotId, command: randomUUID() }));
  assert.ok((await owner.audit(id)).some(e => e.action === "approval.stale"));
  assert.doesNotMatch(JSON.stringify(await owner.audit(id)), /confidential source/);
});

test("recovery retains the human decision and audit trail without restoring later access", async () => {
  const id = randomUUID(), owner = storeFor(pool,alice), runId = randomUUID();
  await owner.savePursuit({ ...fixture, id });
  for (const engine of ["understand","match","strategize"] as const)
    await owner.saveStage(id, { ...generated, engine, commandId: randomUUID(), runId });
  const cmd = { command: randomUUID(), checkpoint: 1, snapshot: (await owner.current(id)).snapshotId };
  await owner.confirm(id, cmd);
  const backup = join(root, "review-backup");
  await (await import("../../lib/pursuit/runtime")).closeRepository();
  await Promise.all([pool.end(),admin.end()]);
  stop();
  cpSync(data,backup,{ recursive:true });
  start();
  admin = new Pool(config);
  pool = new Pool(appConfig);
  await storeFor(pool,alice).manage(id,{kind:"reviewer",target:reader});
  await storeFor(pool,reader).current(id);
  await Promise.all([pool.end(),admin.end()]);
  stop();
  data = join(root, "review-restored");
  cpSync(backup,data,{ recursive:true });
  start();
  admin = new Pool(config);
  pool = new Pool(appConfig);
  const restored = storeFor(pool,alice);
  await assert.rejects(storeFor(pool,reader).current(id));
  assert.equal((await restored.current(id)).snapshotId,cmd.snapshot);
  await restored.confirm(id,cmd);
  const records = (await restored.audit(id)).filter(e => e.action === "approval.recorded");
  assert.equal(records.length,1);
  assert.equal(records[0].object_id,cmd.command);
  await restored.manage(id,{kind:"reviewer",target:reader});
  await restored.manage(id,{kind:"transfer",target:reader});
  await assert.rejects(restored.audit(id));
  assert.ok((await storeFor(pool,reader).audit(id)).some(e => e.action === "approval.stale"));
});

test("a queued edit rechecks membership after removal and leaves no revision or success event", async () => {
  const id = randomUUID(), owner = storeFor(pool,alice), author = storeFor(pool,writer);
  await owner.savePursuit({ ...fixture,id });
  await owner.saveStage(id, { ...generated, runId:randomUUID(), commandId:randomUUID() });
  await owner.manage(id,{kind:"contributor",target:writer});
  await owner.manage(id,{kind:"assign",target:writer,section:"design",due:"2027-02-01T00:00:00Z"});
  const before = await author.current(id);
  const lock = await admin.connect();
  try {
    await lock.query("begin");
    await lock.query("select pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))",[id]);
    const queued = assert.rejects(author.edit(id,{engine:"design",baseRevision:1,result:design}),/Denied/);
    let waiting = false;
    for (let attempt=0; attempt<100 && !waiting; attempt++) {
      waiting = (await admin.query(
        "select from pg_locks where locktype='advisory' and not granted")).rowCount! > 0;
      if (!waiting) await new Promise(resolve => setTimeout(resolve,10));
    }
    assert.ok(waiting, "edit did not queue");
    await lock.query("select set_config('pursuit.subject',$1,true)",[alice]);
    await lock.query("select pursuit.manage($1,'remove',$2,null,null)",[id,writer]);
    await lock.query("commit");
    await queued;
  } finally {
    await lock.query("rollback");
    lock.release();
  }
  assert.equal((await owner.current(id)).snapshotId,before.snapshotId);
  assert.ok(!(await owner.audit(id)).some(e => e.action === "section.edit"));
});

test("saved PostgreSQL stages replay costs and export named or masked without browser-supplied results", async () => {
  const id = randomUUID(), runId = randomUUID(), owner = storeFor(pool, alice);
  await owner.savePursuit({ ...fixture, id, clientName: "Cascadia Outdoor Brands",
    opportunityName: "Cascadia ERP — QA" });
  const stats = { model: "fake", method: "test", started: 1, elapsedMs: 10, retries: 0,
    input: 1, output: 2, read: 0, written: 0, missing: false, cost: 0.15 };
  const data = scenarios[0].results;
  for (const engine of ["understand","match","strategize","design","create"] as const) {
    const result = engine === "understand" ? { ...data.understand, clientDescriptor: "Cascadia and Driftline" }
      : engine === "strategize" || engine === "create" ? {} : data[engine];
    await owner.saveStage(id, { ...generated, runId, engine, result, commandId: randomUUID(),
      sources: [{ docName: "hidden provenance" }], stats });
  }
  acting = alice;
  const { replay } = await import("../../lib/pursuit/runtime");
  const stream = await (await replay(owner,id)).text();
  assert.equal(stream.match(/"cost":0.15/g)?.length,5);
  assert.doesNotMatch(stream,/hidden provenance/);
  const state = await owner.current(id);
  const args = { pursuitId:id, version:state.version, mode:"internal" };
  const { extractTextFromBuffer } = await import("../../lib/armory/extract");
  for (const [ext, route] of [["docx", await import("../../app/api/export/docx/route")],
    ["pptx", await import("../../app/api/export/pptx/route")]] as const) {
    for (const invalid of [{ maskBuyer:"true" }, {aliases:"x".repeat(1001)}, {results:{}}, {clientName:"other"}])
      assert.equal((await route.POST(request({ ...args,...invalid }))).status,404);
    for (const maskBuyer of [false,true]) {
      const response = await route.POST(request(maskBuyer ? { ...args,maskBuyer,aliases:"Cascadia, Driftline" } : args));
      assert.equal(response.status,200);
      const filename = response.headers.get("content-disposition")!;
      const text = await extractTextFromBuffer(Buffer.from(await response.arrayBuffer()), "draft." + ext);
      if (maskBuyer) {
        assert.doesNotMatch(filename + text, /cascadia|driftline/i);
        assert.match(filename, /Confidential/);
      } else {
        assert.match(filename, /Cascadia-ERP-%E2%80%94-QA/);
        assert.match(text,/Cascadia/);
      }
    }
  }
  assert.deepEqual(await owner.current(id),state);
  assert.equal((await owner.audit(id)).filter(e => e.action.startsWith("export.")).length,4);
});

test("stage checkpoints survive interruption, reject duplicates and resume without repeating saved work", async () => {
  const { execute } = await import("../../lib/pursuit/execute");
  const { replay } = await import("../../lib/pursuit/runtime");
  const id = randomUUID(), owner = storeFor(pool, alice);
  await owner.savePursuit({ ...fixture, id });
  const start = { kind: "start", version: (await owner.current(id)).version };
  const signal = new AbortController().signal;
  const initial = await execute(owner, id, start, signal);
  const step = (version: string) => ({ kind: "step", version });
  await assert.rejects(execute(owner, id, start, signal), /Stale/);
  const calls: string[] = [];
  const run: NonNullable<Parameters<typeof execute>[4]> = async (_, engine, prior) => {
    calls.push(engine);
    if (engine !== "understand") assert.ok(prior.understand);
    return { result: { name: engine }, stats: undefined };
  };
  const first = await execute(owner, id, step(initial.version), signal, run);
  await assert.rejects(execute(owner, id, step(initial.version), signal, run), /Stale/);
  await assert.rejects(execute(owner, id, { ...step(first.version), results: {} }, signal, run));
  const aborted = new AbortController();
  await assert.rejects(execute(owner, id, step(first.version), aborted.signal, async (_, engine) => {
    assert.equal(engine, "strategize");
    aborted.abort();
    return { result: { incomplete: true }, stats: undefined };
  }));
  assert.equal((await owner.current(id)).version, first.version);
  const stream = await (await replay(owner, id)).text();
  assert.match(stream, /run.paused/);
  assert.match(stream, /"engine":"understand"/);
  const next = await execute(owner, id, step(first.version), signal, async (...args) => {
    await assert.rejects(execute(storeFor(pool, alice), id, step(first.version), signal, run), /in progress/);
    return run(...args);
  });
  let state = next;
  for (let n = 0; n < 3; n++) state = await execute(owner, id, step(state.version), signal, run);
  assert.ok(state.results.runDone);
  assert.equal(state.runId, initial.runId);
  await execute(owner, id, step(state.version), signal, run);
  assert.deepEqual(calls, ["understand", "strategize", "match", "design", "create"]);
  assert.equal((await owner.audit(id)).filter(row => row.action === "section.generated").length, 5);
});

test("a reset or loss of owner access during generation discards the late result", async () => {
  const { execute } = await import("../../lib/pursuit/execute");
  const id = randomUUID(), owner = storeFor(pool, alice), signal = new AbortController().signal;
  await owner.savePursuit({ ...fixture, id });
  const advance = async (interrupt: () => Promise<unknown>) => {
    const state = await execute(owner, id, { kind: "start", version: (await owner.current(id)).version }, signal);
    return execute(owner, id, { kind: "step", version: state.version }, signal, async () => {
      await interrupt();
      return { result: { late: true }, stats: undefined };
    });
  };
  await assert.rejects(advance(() => owner.beginRun(id, "reset")), /Stale/);
  try {
    await assert.rejects(advance(() => admin.query("update pursuit.pilots set active=false where subject=$1", [alice])), /Denied/);
  } finally {
    await admin.query("update pursuit.pilots set active=true where subject=$1", [alice]);
  }
  assert.equal((await admin.query("select * from pursuit.stage_attempts where pursuit_id=$1", [id])).rowCount, 0);
});

async function qualifyFixture(store:ReturnType<typeof storeFor>,id:string,conditional=false){
  const {blank}=await import("../../lib/qualification/schema");
  const a=blank(["Delivery"]);
  a.industry="Retail";a.scopes[0].role="Aberdeen";
  for(const r of a.ratings){r.status="Confirmed";r.note="Fixture checked";}
  Object.assign(a,{reason:conditional?"Pending confirmation":"Confirmed for rehearsal",win:"Experience",risk:"Schedule",
    condition:"Confirm capacity",owner:"Delivery lead",due:"2026-01-01"});
  const q=await store.qualification(id);
  if(!("history" in q) || !q.history) throw Error("Missing history");
  const result=await store.qualification(id,{command:randomUUID(),base:q.history.length,input:q.input!,intake:q.intake!,
    assessment:a,outcome:conditional?"Bid with conditions":"Bid"});
  assert.ok("history" in result);
}

// W1.3 uses only this suite's disposable cluster, with no hosted migration.
test("W1.3 isolated queue", async t => {
  const { jobs, workOnce } = await import("../../lib/pursuit/jobs");
  const { fork } = await import("node:child_process");
  await admin.query(readFileSync("scripts/local-jobs.sql","utf8"));
  await admin.query(readFileSync("scripts/local-intake.sql","utf8"));
  await admin.query(readFileSync("scripts/local-evidence.sql","utf8"));
  await admin.query(readFileSync("scripts/local-qualification.sql","utf8"));
  const setup = async () => {
    const store = storeFor(pool,alice), id = randomUUID();
    await store.savePursuit({...fixture,id});
    await qualifyFixture(store,id);
    const version = (await store.current(id)).version, cmd = randomUUID();
    const queue = jobs(store,id);
    const run = await queue.start(cmd,version);
    assert.equal(await queue.start(cmd,version),run);
    return {store,id,queue,run};
  };
  async function child(id:string,run:string,mode:string) {
    const worker = fork("tests/postgres/job-child.ts",[], {
      execArgv:["--import","tsx"],stdio:["ignore","ignore","inherit","ipc"],
    });
    const exit = once(worker,"exit");
    const message = once(worker,"message");
    worker.send({id,run,mode,owner:alice,port:config.port,password:appConfig.password});
    const timer = setTimeout(() => worker.kill(),30000);
    try {
      const [result] = await Promise.race([message,exit.then(() => {throw Error("Worker exited early");})]);
      if (mode !== "run") worker.kill();
      const [code] = await exit;
      if (mode === "run") assert.equal(code,0);
      return result;
    } finally {
      clearTimeout(timer);
      if (worker.exitCode === null && !worker.killed) worker.kill();
    }
  }
  const expire = (id:string) => admin.query(
    "update pursuit.jobs set expires=clock_timestamp()-interval '1 second' where pursuit_id=$1",[id]);

  await t.test("process killed before dispatch, fenced takeover, checkpoint and restart", async () => {
    const {store,id,queue,run} = await setup();
    await assert.rejects(jobs(storeFor(pool,bob),id).status(run));
    const dead = await child(id,run,"leased");
    assert.equal((await jobs(storeFor(pool,alice),id).currentRun()).run,run);
    assert.equal(await queue.claim(run),null);
    await expire(id);
    assert.equal(await child(id,run,"run"),"review");
    assert.equal(await queue.dispatch(dead),null);
    const status = await queue.status(run);
    assert.equal(status.saved,3);
    assert.equal(status.attempts.length,3);
    assert.equal(await queue.claim(run),null);
    await assert.rejects(queue.approve(run,"stale",randomUUID()));
    const decision = randomUUID();
    assert.ok(await queue.approve(run,status.version,decision));
    assert.ok(await queue.approve(run,status.version,decision));
    await assert.rejects(queue.approve(run,"different",decision));
    assert.equal((await queue.status(run)).events.filter(e=>e.event==="approved").length,1);
    await assert.rejects(queue.approve(run,status.version,randomUUID()));
    assert.equal(await child(id,run,"run"),"completed");
    assert.equal((await store.current(id)).results.runDone,true);
    const final = await queue.status(run);
    assert.equal(final.attempts.length,5);
    assert.equal(final.events.filter(e=>e.event==="committed").length,5);
    assert.equal((await store.audit(id)).filter(e=>e.action==="section.generated").length,5);
  });

  await t.test("process loss after dispatch requires reconciliation, no blind retry",async () => {
    const {id,queue,run} = await setup();
    const dead = await child(id,run,"sent");
    await expire(id);
    assert.equal(await queue.claim(run),null);
    assert.equal((await queue.status(run)).state,"uncertain");
    await assert.rejects(queue.start(randomUUID(),(await queue.currentRun()).version),/Resolve/);
    assert.equal((await queue.status(run)).unknown,1);
    await assert.rejects(queue.reconcile(run,dead.token,1,true));
    await queue.reconcile(run,dead.token,0,true);
    await assert.rejects(queue.reconcile(run,dead.token,0,true));
    const next = await queue.claim(run);
    assert.ok(next && next.token !== dead.token);
    await queue.finish(dead,{result:{late:true}});
    assert.equal((await queue.status(run)).saved,0);
    assert.equal((await queue.status(run)).unknown,0);
  });

  await t.test("lost and duplicate notifications cannot authorize a different stage or retry",async () => {
    const {queue,run,id,store}=await setup();
    const first=(await queue.nextDelivery(run))!;
    assert.deepEqual(first,{run,stage:0,attempt:1});
    const recovered=jobs(store,id);
    assert.deepEqual(await recovered.nextDelivery(run),first);
    let calls=0;
    const generate=async () => {
      calls++;
      return {result:{ok:true},stats:stageStats("fixture/model",Date.now(),[])};
    };
    await assert.rejects(workOnce(queue,Object.assign({model:"override"},first),generate));
    const delivered=await Promise.all([workOnce(queue,first,generate),workOnce(recovered,first,generate)]);
    assert.equal(delivered.filter(Boolean).length,1);
    assert.equal(await workOnce(queue,first,generate),false);
    const second=(await recovered.nextDelivery(run))!;
    assert.deepEqual(second,{run,stage:1,attempt:1});
    await workOnce(queue,second,async ()=>{throw {statusCode:429};});
    assert.equal(await queue.nextDelivery(run),null);
    await admin.query("update pursuit.jobs set ready=clock_timestamp() where pursuit_id=$1",[id]);
    assert.equal(await workOnce(queue,second,generate),false);
    const retry=(await queue.nextDelivery(run))!;
    assert.deepEqual(retry,{run,stage:1,attempt:2});
    await workOnce(queue,retry,generate);
    await workOnce(queue,run,generate);
    assert.equal(await queue.nextDelivery(run),null);
    assert.equal((await queue.status(run)).state,"review");
    assert.equal(calls,3);
  });

  await t.test("two contenders, duplicate delivery and pinned stage routing",async () => {
    const previous = process.env.PURSUIT_MODEL_UNDERSTAND;
    try {
      process.env.PURSUIT_MODEL_UNDERSTAND="fixture/first";
      const {queue,run} = await setup();
      process.env.PURSUIT_MODEL_UNDERSTAND="fixture/later";
      const claims = (await Promise.all([queue.claim(run),queue.claim(run)])).filter(x=>x!==null);
      assert.equal(claims.length,1);
      const lease=claims[0];
      assert.equal((await queue.dispatch(lease))?.model,"fixture/first");
      assert.equal(await queue.dispatch(lease),null);
      await Promise.all([queue.finish(lease,{result:{first:true}}),queue.finish(lease,{result:{second:true}})]);
      assert.equal((await queue.status(run)).saved,1);
      assert.equal((await queue.status(run)).attempts.length,1);
    } finally {
      if (previous === undefined) delete process.env.PURSUIT_MODEL_UNDERSTAND;
      else process.env.PURSUIT_MODEL_UNDERSTAND=previous;
    }
  });

  await t.test("bounded throttle backoff, no retries on authentication or billing errors",async () => {
    for(const statusCode of [429,401,402,403,400]) {
      const {id,queue,run} = await setup();
      const reject = async () => {throw {statusCode};};
      const max = statusCode===429 ? 3 : 1;
      for(let i=0;i<max;i++) {
        assert.ok(await workOnce(queue,run,reject));
        assert.equal(await queue.claim(run),null);
        await admin.query("update pursuit.jobs set ready=clock_timestamp() where pursuit_id=$1",[id]);
      }
      const s=await queue.status(run);
      assert.equal(s.attempts.length,max);
      assert.equal(s.state,"failed");
      assert.equal(s.unknown,max);
    }
  });

  await t.test("timeout, cancel, concurrent independent runs and late completion",async () => {
    const a=await setup(), b=await setup();
    const slow = async () => {
      await new Promise(resolve=>setTimeout(resolve,120));
      return {result:{late:true},stats:undefined};
    };
    await Promise.all([workOnce(a.queue,a.run,slow,20),workOnce(b.queue,b.run,async () => {
      await b.queue.cancel(b.run);
      return slow();
    },1000,10)]);
    await new Promise(resolve=>setTimeout(resolve,200));
    for(const {queue,run,store,id} of [a,b]) {
      const s=await queue.status(run);
      assert.equal(s.state,run===a.run?"uncertain":"canceled");
      assert.equal(s.unknown,1);
      assert.equal(s.events.filter(e=>e.event==="returned").length,1);
      assert.equal((await store.current(id)).results.runDone,false);
      assert.equal(s.saved,0);
      await queue.reconcile(run,s.attempts[0].token,0.03);
      assert.equal((await queue.status(run)).unknown,0);
      assert.equal((await queue.status(run)).billed,0.03);
      assert.equal(await queue.claim(run),null);
    }
  });

  await t.test("reset or pilot revocation during work prevents stale writes",async () => {
    const {queue,run,store,id}=await setup();
    const lease=(await queue.claim(run))!;
    await queue.dispatch(lease);
    await store.beginRun(id,"reset");
    await queue.finish(lease,{result:{late:true}});
    assert.equal((await queue.status(run)).state,"superseded");
    const second=await setup();
    const live=(await second.queue.claim(second.run))!;
    await second.queue.dispatch(live);
    try {
      await admin.query("update pursuit.pilots set active=false where subject=$1",[alice]);
      await assert.rejects(second.queue.finish(live,{result:{late:true}}));
    } finally {
      await admin.query("update pursuit.pilots set active=true where subject=$1",[alice]);
    }
    assert.equal((await second.queue.status(second.run)).saved,0);
  });

  await t.test("local controls deny hosted targets, wrong owners and model overrides",async () => {
    const {localJobsEnabled} = await import("../../lib/pursuit/local-queue");
    const route = await import("../../app/api/pursuit/[id]/jobs/route");
    const store = storeFor(pool,alice), id = randomUUID();
    await store.savePursuit({...fixture,id,opportunityName:"Synthetic Sonora"});
    const prev = acting;
    const params = Promise.resolve({id});
    const get = () => route.GET(new Request("http://localhost"),{params});
    const post = (body:object) => route.POST(new Request("http://localhost",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify(body)}),{params});
    try {
      acting=alice;
      assert.equal((await get()).status,404);
      process.env.PURSUIT_LOCAL_JOBS="fixture";
      process.env.VERCEL_ENV="preview";
      assert.throws(localJobsEnabled);
      delete process.env.VERCEL_ENV;
      acting=bob;
      assert.equal((await get()).status,404);
      acting=alice;
      const initial = await (await get()).json();
      assert.equal(initial.state,"idle");
      const cmd={kind:"start",command:randomUUID(),version:initial.version};
      assert.equal((await post({...cmd,model:"override"})).status,404);
      assert.equal((await post(cmd)).status,404);
      await qualifyFixture(storeFor(pool,alice),id);
      const started=await (await post(cmd)).json();
      assert.equal(started.state,"queued");
      assert.equal((await (await post(cmd)).json()).run,started.run);
      if (process.env.PURSUIT_REPLAY_TEST) {
        const worker=fork("scripts/local-worker.ts",[id,process.env.PURSUIT_REPLAY_TEST],{
          execArgv:["--import","tsx"],env:{...process.env,PURSUIT_LOCAL_OWNER:alice}});
        const exit=once(worker,"exit");
        try {
          for(let i=0;i<60;i++){
            if((await (await get()).json()).state==="review" || worker.exitCode!==null) break;
            await new Promise(resolve=>setTimeout(resolve,200));
          }
          const review=await (await get()).json();
          assert.equal(review.state,"review");
          assert.equal((await post({kind:"approve",run:started.run,version:review.version,command:randomUUID()})).status,200);
          for(let i=0;i<60;i++){
            if((await (await get()).json()).state==="completed" || worker.exitCode!==null) break;
            await new Promise(resolve=>setTimeout(resolve,200));
          }
          const done=await (await get()).json();
          assert.equal(done.state,"completed");
          assert.equal(done.saved,5);
          assert.equal(done.attempts.length,5);
          started.run=(await (await post({...cmd,version:done.version,command:randomUUID()})).json()).run;
        } finally {worker.kill();await exit;}
      }
      assert.equal((await (await post({kind:"cancel",run:started.run})).json()).state,"canceled");
    } finally {
      acting=prev;
      delete process.env.VERCEL_ENV;
      delete process.env.PURSUIT_LOCAL_JOBS;
      await (await import("../../lib/pursuit/runtime")).closeRepository();
    }
  });
});

test("W2.1–W2.3B owner intake, qualification gates, evidence and proposal readiness",async()=>{
  const route=await import("../../app/api/pursuit/[id]/intake/route");
  const store=storeFor(pool,alice),id=randomUUID(),prev=acting;
  await store.savePursuit({...fixture,id});
  const params=Promise.resolve({id});
  const get=()=>route.GET(new Request("http://localhost"),{params});
  try{
    acting=alice;
    assert.equal((await get()).status,404);
    process.env.PURSUIT_LOCAL_JOBS="fixture";
    acting=bob;
    assert.equal((await get()).status,404);
    acting=alice;
    assert.equal((await (await get()).json()).version,0);
    if(process.env.PURSUIT_TEST_INTAKE_UI){
      const {intakeBrowser}=await import("./intake-browser.mjs");
      await intakeBrowser((req:Request)=>route.GET(req,{params}),id);
      const state=await (await get()).json();
      assert.equal(state.version,3);
      const {id:key,revision,needsReview,...entry}=state.rows[0];
      assert.equal(key,"R1");
      assert.equal(revision,2);
      assert.equal(needsReview,true);
      const save=(version:number,change:object)=>route.POST(new Request("http://localhost",{
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({version,change})
      }),{params});
      assert.equal((await save(3,{...entry,quote:"unsupported"})).status,422);
      const replies=await Promise.all([save(3,entry),save(3,entry)]);
      assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
      assert.equal((await (await get()).json()).rows[0].needsReview,false);
      acting=bob;
      assert.equal((await save(4,entry)).status,404);
      acting=alice;
      const {jobs,workOnce}=await import("../../lib/pursuit/jobs");
      const {stageInput}=await import("../../lib/intake/review");
      const queue=jobs(store,id);
      const start=async()=>queue.start(randomUUID(),(await store.current(id)).version);
      await assert.rejects(start(),/qualification|approval/);
      const approval={type:"approve",checked:state.files.map((f:{digest:string})=>f.digest)};
      assert.equal((await save(4,{...approval,checked:[]})).status,422);
      assert.equal((await save(4,approval)).status,200);
      const guide=await import("../../app/api/pursuit/[id]/guide/route");
      const openGuide=()=>guide.GET(new Request("http://localhost"),{params});
      const facts=async()=>{const r=await openGuide();assert.equal(r.status,200);return r.json();};
      assert.equal((await facts()).approved,true);
      await qualifyFixture(store,id,true);
      assert.equal((await facts()).condition.lead,"Delivery lead");
      acting=bob;
      assert.equal((await openGuide()).status,404);
      acting=alice;
      const evidence=await import("../../app/api/pursuit/[id]/evidence/route");
      const list=(query="")=>evidence.GET(new Request("http://localhost/"+query),{params});
      const matches=await (await list()).json();
      const source=matches.needs[0].hits[0].source;
      const open="?register=5&requirement=R1&source="+encodeURIComponent(source);
      const decide=(sequence:number,action:string)=>evidence.POST(new Request("http://localhost",{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({sequence,register:5,requirement:"R1",source,action,reason:"Synthetic review"})}),{params});
      assert.match((await (await list(open)).json()).text,/scoring rubrics/);
      acting=bob;
      assert.equal((await list()).status,404);
      assert.equal((await list(open)).status,404);
      assert.equal((await decide(0,"select")).status,404);
      acting=alice;
      assert.equal((await decide(0,"select")).status,200);
      assert.equal((await decide(0,"reject")).status,409);
      const saved=(await (await list()).json()).needs[0].decisions[0];
      assert.equal((await facts()).decision,"Bid with conditions");
      assert.equal(saved.verifier,alice);
      assert.equal(saved.action,"select");
      assert.equal((await decide(1,"withdraw")).status,200);
      assert.equal((await list(open)).status,404);
      const removed=await (await list()).json();
      assert.equal(removed.needs[0].decisions[0].action,"unavailable");
      assert.ok((await facts()).proof.some((x:string)=>x.startsWith("R1")));
      assert.doesNotMatch(JSON.stringify(removed),/Copper Field|Synthetic review|scoring rubrics/);
      assert.equal((await decide(2,"select")).status,409);
      const recorded=await admin.query("select coverage from pursuit.fixture_choices where pursuit_id=$1 order by sequence",[id]);
      assert.deepEqual(recorded.rows.map(r=>r.coverage.rows[0].empty),[false,true]);
      assert.doesNotMatch(JSON.stringify(recorded.rows),/Copper Field|Synthetic review|scoring rubrics/);
      const run=await start();
      const inputs=new Map<string,string>();
      const generate:Parameters<typeof workOnce>[2]=async (_p,stage,_prior,_signal,model,reviewed)=>{
        assert.equal(reviewed?.version,5);
        inputs.set(stage,stageInput(reviewed!,stage));
        return {result:stage==="create"?{draftSections:{executiveSummary:"Updated scoring applies.",
          ourUnderstanding:"Read the terms.",proposedApproach:"Document changes."},whyAberdeen:"Synthetic"}:{stage},
          stats:stageStats(model!,Date.now(),[])};
      };
      for(let i=0;i<3;i++) assert.ok(await workOnce(queue,run,generate));
      const checkpoint=await queue.status(run);
      assert.equal(checkpoint.state,"review");
      assert.equal((await facts()).state,"review");
      await assert.rejects(queue.approve(run,checkpoint.version,randomUUID()),/qualification/);
      await qualifyFixture(store,id);
      await queue.approve(run,checkpoint.version,randomUUID());
      for(let i=0;i<2;i++) assert.ok(await workOnce(queue,run,generate));
      assert.equal((await queue.status(run)).state,"completed");
      for(const stage of ["strategize","create"]){
        assert.match(inputs.get(stage)!,/2 Updated scoring/);
        assert.doesNotMatch(inputs.get(stage)!,/8\(a\) Lower score/);
      }
      const trace=await import("../../app/api/pursuit/[id]/trace/route");
      const read=()=>trace.GET(new Request("http://localhost"),{params});
      const view=await (await read()).json();
      assert.equal((await facts()).strategyValid,true);
      assert.equal((await facts()).complete,true);
      assert.ok((await facts()).trace.length);
      const postTrace=()=>trace.POST(new Request("http://localhost",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({version:view.version,register:view.register,sequence:0,row:"R1",
          passage:"executiveSummary/0",reason:"Reviewed scoring"})}),{params});
      assert.deepEqual(view.links[0].suggested,["executiveSummary/0"]);
      acting=bob;
      assert.equal((await read()).status,404);
      assert.equal((await postTrace()).status,404);
      acting=alice;
      assert.equal((await postTrace()).status,200);
      assert.equal((await postTrace()).status,409);
      assert.equal((await facts()).trace.some((x:string)=>x.startsWith("R1 ")),false);
      assert.equal((await (await read()).json()).links[0].decision.reason,"Reviewed scoring");
      const next=await start();
      assert.equal((await read()).status,409);
      const lease=(await queue.claim(next))!;
      await queue.dispatch(lease);
      assert.equal((await save(5,{...entry,workstream:"Changed"})).status,200);
      assert.equal((await facts()).stale,true);
      assert.equal((await facts()).current,false);
      assert.equal((await list()).status,409);
      await queue.finish(lease,{result:{late:true}});
      assert.equal((await queue.status(next)).state,"superseded");
      assert.equal((await queue.status(next)).saved,0);
      await assert.rejects(start(),/qualification|approval/);
    }
  }finally{
    acting=prev;
    delete process.env.PURSUIT_LOCAL_JOBS;
    await (await import("../../lib/pursuit/runtime")).closeRepository();
  }
});

test("Wave 2 acceptance · Alder Lane retail controls, from decision to internal review",async()=>{
  const intake=await import("../../app/api/pursuit/[id]/intake/route");
  const guide=await import("../../app/api/pursuit/[id]/guide/route");
  const evidence=await import("../../app/api/pursuit/[id]/evidence/route");
  const trace=await import("../../app/api/pursuit/[id]/trace/route");
  const {guidance}=await import("../../lib/qualification/guide");
  const {checkIntake}=await import("../../lib/intake/review");
  const {jobs,workOnce}=await import("../../lib/pursuit/jobs");
  const id=randomUUID(),previous=acting,store=storeFor(pool,alice),ctx={params:Promise.resolve({id})};
  const quote="1. The supplier must deliver a retail controls report across 12 stores within 5 business days.";
  const path="http://localhost";
  const request=(body?:object)=>new Request(path,body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{});
  async function ok(response:Promise<Response>){
    const r=await response,body=await r.json();assert.equal(r.status,200,JSON.stringify(body.error));return body;
  }
  const read=async()=>guidance(await ok(guide.GET(request(),ctx)),"2027-01-01");
  const write=(version:number,change:object)=>ok(intake.POST(request({version,change}),ctx));
  try{
    acting=alice;process.env.PURSUIT_LOCAL_JOBS="fixture";
    await store.savePursuit({...fixture,id,opportunityName:"Alder Lane retail controls",rfp:{...fixture.rfp,
      fullText:quote,charCount:quote.length,sections:{...fixture.rfp.sections,requirements:quote}}});
    assert.equal((await read()).actions[0].to,"Qualification");
    await qualifyFixture(store,id,true);
    assert.equal((await read()).actions[0].timing,"Overdue");
    const body=new FormData();
    body.set("version","0");body.set("files",new File([quote],"Alder.txt",{type:"text/plain"}));
    body.set("metadata",JSON.stringify([{kind:"RFP",priority:1,edition:"1",restrictions:"Synthetic only"}]));
    const register=await ok(intake.POST(new Request(path,{method:"POST",headers:{"x-intake":"local"},body}),ctx));
    const {key,...suggestion}=checkIntake(register).pending[0];
    assert.ok(key);
    assert.equal(suggestion.mandatory,"Yes");
    const initial={...suggestion,type:"entry",category:"Contractual deliverable",target:"",workstream:"Controls",
      owner:"Delivery lead",deadline:"5 business days",format:"Report",word:"Approach",slide:"Delivery",evidence:"",
      coverage:"Gap",depends:[],reason:"Reviewed original wording"};
    await assert.rejects(write(1,{...initial,coverage:"Covered"}),/supporting evidence/);
    await write(1,initial);
    await write(2,{type:"approve",checked:[register.files[0].digest]});
    const queue=jobs(store,id);
    const start=async()=>queue.start(randomUUID(),(await store.current(id)).version);
    await assert.rejects(start(),/qualification/);
    await qualifyFixture(store,id,true);
    const matches=await ok(evidence.GET(request(),ctx));
    const direct=matches.needs[0].hits.find((h:{kind:string})=>h.kind==="direct");
    assert.ok(direct);
    const source=await ok(evidence.GET(new Request(path+"?register=3&requirement=R1&source="+encodeURIComponent(direct.source)),ctx));
    const choice={sequence:0,register:3,requirement:"R1",source:direct.source,action:"link",fingerprint:source.fingerprint,reason:"Same scale and timing"};
    const post=(data:object)=>evidence.POST(request(data),ctx);
    assert.equal((await post({...choice,fingerprint:"0".repeat(64)})).status,409);
    assert.equal((await post({...choice,register:2})).status,409);
    acting=bob;assert.equal((await post(choice)).status,404);acting=alice;
    const before=await store.qualification(id);
    if(process.env.PURSUIT_TEST_INTAKE_UI){
      const {intakeBrowser}=await import("./intake-browser.mjs");
      await intakeBrowser((req:Request)=>(req.url.includes("/evidence")?evidence:intake).GET(req,ctx),id,true);
    }else await ok(post(choice));
    assert.equal((await post(choice)).status,409);
    const linked=await ok(intake.GET(request(),ctx));
    assert.deepEqual(linked.links.R1,[direct.source]);
    assert.equal(linked.approved,3);
    assert.equal(linked.rows[0].coverage,"Gap");
    assert.deepEqual(await store.qualification(id),before);
    assert.ok(!(await read()).actions.some(a=>a.to==="Evidence" || a.to==="Requirements"));
    const run=await start();
    const proposal="We will deliver a retail controls report across 12 stores within 5 business days.";
    const outputs={understand:{scope:quote,clientDescriptor:"Alder Lane",objectives:["Deliver controls reports"],
      painPoints:["Reporting delays"],risksAndConstraints:["Report due in 5 business days"],requirements:[
        {id:"R1",requirement:quote,responseAction:"Deliverable if Awarded",mandatory:true}]},strategize:{winThemes:[{title:"Timely reporting"}]},
      match:{matches:[],gaps:["Verify credentials before use"]},design:{approach:proposal,workstreams:[{name:"Controls",objective:proposal,keyActivities:["Check store records"]}]},
      create:{draftSections:{executiveSummary:"Alder Lane retail controls",ourUnderstanding:"Reporting across 12 stores",
        proposedApproach:proposal},whyAberdeen:"Credentials require review."}};
    const generate:Parameters<typeof workOnce>[2]=async(_p,stage,_prior,_signal,model,reviewed)=>{
      assert.equal(reviewed?.requirements[0].quote,quote);
      return {result:outputs[stage],stats:stageStats(model!,Date.now(),[])};
    };
    for(let i=0;i<3;i++)assert.ok(await workOnce(queue,run,generate));
    const checkpoint=await queue.status(run);
    await assert.rejects(queue.approve(run,checkpoint.version,randomUUID()),/qualification/);
    await qualifyFixture(store,id);
    assert.equal((await read()).strategy,"Awaiting owner approval");
    assert.ok(await queue.approve(run,checkpoint.version,randomUUID()));
    for(let i=0;i<2;i++)assert.ok(await workOnce(queue,run,generate));
    assert.equal((await read()).proposal,"Review gaps");
    const view=await ok(trace.GET(request(),ctx));
    assert.ok(view.links[0].suggested.includes("proposedApproach/0"));
    await ok(trace.POST(request({register:3,version:view.version,sequence:0,row:"R1",passage:"proposedApproach/0",
      reason:"Deliverable, scale and timing match"}),ctx));
    assert.equal((await read()).proposal,"Ready for internal review");
    const snapshot=await store.current(id);
    const draft=await store.draft(id,snapshot.version,"internal");
    const {buildProposal}=await import("../../lib/export/docx");
    const {buildDeck}=await import("../../lib/export/pptx");
    const {default:Zip}=await import("jszip");
    for(const build of [buildProposal,buildDeck]){
      const zip=await Zip.loadAsync(await build(draft as Parameters<typeof buildProposal>[0]));
      const xml=(await Promise.all(zip.file(/^(word\/document|ppt\/slides\/slide\d+)\.xml$/).map(f=>f.async("string")))).join(" ");
      assert.match(xml,/12 stores within 5 business days/);
      assert.doesNotMatch(xml,/Willow Quay|SYN-01/);
    }
    await ok(post({...choice,sequence:1,action:"select"}));
    assert.equal((await read()).proposal,"Review gaps");
    await ok(post({...choice,sequence:2}));
    assert.equal((await read()).proposal,"Ready for internal review");
    assert.equal((await store.current(id)).version,snapshot.version);
    await ok(post({...choice,sequence:3,action:"withdraw",reason:"Source expired"}));
    assert.deepEqual((await ok(intake.GET(request(),ctx))).links,{});
    assert.equal((await post({...choice,sequence:4})).status,409);
    const changed=await read();
    assert.equal(changed.proposal,"Review gaps");assert.equal(changed.actions[0].to,"Evidence");
  }finally{
    acting=previous;delete process.env.PURSUIT_LOCAL_JOBS;
    await (await import("../../lib/pursuit/runtime")).closeRepository();
  }
});

test("W2.3A qualification decisions persist, conflict safely and follow current roles",async t=>{
  const route=await import("../../app/api/pursuit/[id]/qualification/route");
  const {example}=await import("../../prototypes/w23a/qualification");
  const {jobs}=await import("../../lib/pursuit/jobs");
  const {closeRepository}=await import("../../lib/pursuit/runtime");
  const id=randomUUID(),previous=acting,params=Promise.resolve({id});
  const owner=()=>storeFor(pool,alice);
  await owner().savePursuit({...fixture,id});
  await owner().manage(id,{kind:"contributor",target:writer});
  await owner().manage(id,{kind:"reviewer",target:reader});
  const read=()=>route.GET(new Request("http://localhost"),{params});
  const get=async()=>{const r=await read();assert.equal(r.status,200);return r.json();};
  const post=(body:object)=>route.POST(new Request("http://localhost",{method:"POST",
    headers:{"content-type":"application/json"},body:JSON.stringify(body)}),{params});
  try{
    acting=alice;
    assert.equal((await read()).status,404);
    process.env.PURSUIT_LOCAL_JOBS="fixture";
    const {input,intake}=await get();
    const first={command:randomUUID(),base:0,input,intake,outcome:"Bid with conditions" as const,
      assessment:{...example(),reason:"Pending buyer confirmation"}};
    await t.test("server validation and exact retry",async()=>{
      assert.equal((await post({...first,outcome:"Bid"})).status,422);
      assert.equal((await post({...first,actor:bob})).status,404);
      assert.equal((await post(first)).status,200);
      assert.equal((await post(first)).status,200);
      assert.equal((await post({...first,outcome:"No-bid"})).status,409);
      const state=await get();
      assert.equal(state.history.length,1);
      assert.equal(state.history[0].actor,alice);
      assert.equal(state.history[0].evaluation.recommendation,first.outcome);
    });
    await t.test("members read only, unrelated administrator denied",async()=>{
      for(const who of [writer,reader]){
        acting=who;
        assert.equal((await get()).history.length,1);
        assert.equal((await post(first)).status,404);
      }
      acting=bob;
      assert.equal((await read()).status,404);
      assert.equal((await post(first)).status,404);
      acting=alice;
    });
    const next={...first,command:randomUUID(),base:1,outcome:"No-bid" as const,
      assessment:{...first.assessment,reason:"Delivery team unavailable"}};
    await t.test("one concurrent revision wins and no-bid stops queued work",async()=>{
      const queue=jobs(owner(),id);
      const run=await queue.start(randomUUID(),(await owner().current(id)).version);
      const results=await Promise.all([post(next),post({...next,command:randomUUID()})]);
      assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
      assert.equal((await queue.status(run)).state,"canceled");
      await assert.rejects(queue.start(randomUUID(),(await owner().current(id)).version),/qualification/);
    });
    await t.test("physical restart retains actor, version history and append-only permissions",async()=>{
      await closeRepository();
      await Promise.all([pool.end(),admin.end()]);
      stop();start();
      admin=new Pool(config);pool=new Pool(appConfig);
      const state=await get();
      assert.deepEqual(state.history.map((r:{revision:number})=>r.revision),[2,1]);
      assert.equal(state.history[1].assessment.reason,first.assessment.reason);
      await assert.rejects(pool.query("delete from pursuit.qualification_decisions where pursuit_id=$1",[id]),/permission denied/);
      await assert.rejects(pool.query("update pursuit.qualification_decisions set revision=3 where pursuit_id=$1",[id]),/permission denied/);
    });
    const restore={...first,base:2,command:randomUUID()};
    await t.test("queued former owner loses write authority and new owner restores as a revision",async()=>{
      const lock=await admin.connect();
      try{
        await lock.query("begin");
        await lock.query("select pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))",[id]);
        const queued=post(restore);
        for(let i=0;i<100;i++){
          if((await admin.query("select from pg_locks where locktype='advisory' and not granted")).rowCount) break;
          await new Promise(r=>setTimeout(r,10));
        }
        assert.ok((await admin.query("select from pg_locks where locktype='advisory' and not granted")).rowCount);
        await lock.query("select set_config('pursuit.subject',$1,true)",[alice]);
        await lock.query("select pursuit.manage($1,'transfer',$2,null,null)",[id,reader]);
        await lock.query("commit");
        assert.equal((await queued).status,404);
      }finally{await lock.query("rollback");lock.release();}
      acting=reader;
      assert.equal((await post(restore)).status,200);
      const current=await get();
      assert.equal(current.history[0].actor,reader);
      assert.equal(current.history.length,3);
      await storeFor(pool,reader).manage(id,{kind:"remove",target:writer});
      acting=writer;
      assert.equal((await read()).status,404);
      acting=reader;
    });
    if(process.env.PURSUIT_TEST_INTAKE_UI)await t.test("guided browser opens qualification, records, rebases and restores with read-only reviewer history",async()=>{
      const other=randomUUID();
      await owner().savePursuit({...fixture,id:other});
      await owner().manage(other,{kind:"reviewer",target:reader});
      acting=alice;
      const {exerciseQualification}=await import("./qualification-browser.mjs");
      const guide=await import("../../app/api/pursuit/[id]/guide/route");
      await exerciseQualification(other,(req:Request)=>(req.url.endsWith("/guide")?guide:route).GET(req,{params:Promise.resolve({id:other})}),()=>{acting=reader;});
    });
    await t.test("intake revision makes an earlier decision stale for all members",async()=>{
      acting=reader;
      await admin.query("insert into pursuit.intake_changes(pursuit_id,version,actor,payload) values($1,1,$2,'{}')",[id,reader]);
      assert.equal((await get()).stale,true);
      assert.equal((await post({...restore,command:randomUUID(),base:3})).status,409);
      acting=alice;
      assert.equal((await get()).stale,true);
      acting=reader;
    });
  }finally{
    await closeRepository();acting=previous;delete process.env.PURSUIT_LOCAL_JOBS;
  }
});
