import { createHash, randomUUID } from "node:crypto";
import { opportunityBriefSchema, winStrategySchema, evidenceMapSchema,
  solutionBlueprintSchema, proposalDraftSchema } from "../engines/schemas";
import { z } from "zod";
import { canAccessPursuit, type AccessRequest } from "../auth/pursuit-access";
import type { Pool, QueryResult } from "pg";
import { scopeFor, type Namespace } from "./namespace";
import type { CachedResults, PursuitRecord } from "./store";
import type { StageStats } from "../engines/metrics";
import { validId, type Pilot } from "../auth/policy";

type ScopedClient = { query(sql: string, values?: unknown[]): Promise<QueryResult> };
const stages = ["understand", "strategize", "match", "design", "create"] as const;
// The orchestrator strips internal evidence arrays before saving strategy results.
const strategyEdit = winStrategySchema.extend({
  winThemes: winStrategySchema.shape.winThemes.element.omit({ evidence: true }).array().min(1),
  differentiators: winStrategySchema.shape.differentiators.element.omit({ evidence: true }).array(),
});
const decision = { command: z.uuid(), snapshot: z.uuid() };
const checkpoint = z.discriminatedUnion("checkpoint", [
  z.strictObject({ ...decision, checkpoint: z.literal(1) }),
  z.strictObject({ ...decision, checkpoint: z.literal(2), word: z.uuid(), deck: z.uuid() }),
]);
const editFields = { engine: z.enum(stages), baseRevision: z.number().int().positive() };
const sourceRevision = z.number().int().positive();
const change = z.union([
  z.strictObject({ ...editFields, result: z.unknown() }),
  z.strictObject({ ...editFields, baseRevision: z.number().int().nonnegative(), action: z.literal("restore"), sourceRevision }),
  z.strictObject({ ...editFields, action: z.literal("merge"), sourceRevision, result: z.unknown() }),
]);
const target = z.string().refine(value => value.split(":").length === 2 && value.split(":").every(validId));
export const teamCommand = z.union([
  z.strictObject({ kind: z.enum(["reviewer", "contributor", "transfer", "remove"]), target }),
  z.strictObject({ kind: z.literal("unassign"), target, section: z.enum(stages) }),
  z.strictObject({ kind: z.literal("assign"), target, section: z.enum(stages), due: z.iso.datetime() }),
]);
type Stage = typeof stages[number];
export type StageCommit = {
  runId: string;
  commandId: string;
  inputVersion: number;
  baseRevision: number;
  engine: Stage;
  result: object;
  sources: unknown[];
  stats?: StageStats;
};

// Server only. Supply a restricted runtime pool and a server-validated identity.
// This adapter never chooses a backend from environment variables or retries
// against the prototype store.
export function postgresForPilot(pool: Pool, pilot: Pilot, target: Namespace = "standalone") {
  if (!Number.isFinite(pilot.until) || pilot.until <= Date.now()) throw Error("Pilot session expired");
  return new PostgresPursuitStore(pool, pilot.owner, pilot.until, scopeFor(target));
}

class PostgresPursuitStore {
  constructor(private readonly pool: Pool, private readonly subject: string, private readonly until: number,
    private readonly scope: ReturnType<typeof scopeFor>) {
    const ids = subject.split(":");
    if (ids.length !== 2 || !ids.every(validId)) throw Error("Invalid pilot identity");
  }

  private async transaction<T>(operation: (db: ScopedClient) => Promise<T>): Promise<T> {
    if (this.until <= Date.now()) throw Error("Pilot session expired");
    const connection = await this.pool.connect();
    const db: ScopedClient = {
      query: (sql, values) => connection.query(this.scope.sql(sql), values),
    };
    let discard = false;
    try {
      await db.query("begin");
      const guard = await db.query(
        `select set_config('pursuit.subject', $1, true),
           row_security_active('pursuit.pursuits') and
           pg_has_role(current_user, 'pursuit_runtime', 'usage') and
           ($2::text is null or (current_user = $2 and session_user = $2 and
             not exists(select from pg_roles where rolname=current_user
               and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb)))) as restricted`,
        [this.subject, this.scope.login]);
      if (!guard.rows[0]?.restricted) throw Error("A restricted pursuit database role is required");
      const result = await operation(db);
      if (this.until <= Date.now()) throw Error("Pilot session expired");
      await db.query("commit");
      return result;
    } catch (error) {
      try { await db.query("rollback"); } catch { discard = true; }
      throw error;
    } finally {
      connection.release(discard);
    }
  }

  private async authorize(db: ScopedClient, id: string, action: AccessRequest["action"], sectionId?: string) {
    if (this.until <= Date.now()) throw Error("Pilot session expired");
    const pilot = { owner: this.subject, until: this.until, admin: false };
    const allowed = await canAccessPursuit(pilot, { pursuitId: id, action, sectionId }, async () => {
      const { rows } = await db.query(
        `select subject,role,active,pursuit_id as "pursuitId",true as "pilotAssigned",
           array(select section_key from pursuit.assignments where pursuit_id=$1 and subject=$2) as sections
         from pursuit.members where pursuit_id=$1 and subject=$2`, [id, this.subject]);
      return rows[0] ?? null;
    });
    if (!allowed) throw Error("Denied");
    if (action === "view" || action === "verifyEvidence") {
      await db.query("select pursuit.record_access($1,$2)", [id, action]);
    }
  }

  private async access<T>(id: string, action: AccessRequest["action"],
    operation: (db: ScopedClient) => Promise<T>, sectionId?: string): Promise<T> {
    return this.transaction(async db => {
      await db.query("select pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))", [id]);
      await this.authorize(db, id, action, sectionId);
      return operation(db);
    });
  }

  async confirm(id: string, input: unknown) {
    const cmd = checkpoint.parse(input);
    return this.access(id, cmd.checkpoint === 1 ? "confirmStrategy" : "confirmReview", async db => {
      await db.query("select pursuit.confirm_checkpoint($1,$2,$3,$4,$5,$6)",
        [id, cmd.snapshot, cmd.command, cmd.checkpoint, "word" in cmd ? cmd.word : null,
          "deck" in cmd ? cmd.deck : null]);
    });
  }

  async audit(id: string) {
    return this.access(id, "readAudit", async db => (await db.query(
      `select id,actor,action,target,section_key,due_at,snapshot_id,object_id,revision,checkpoint,occurred_at
       from pursuit.audit where pursuit_id=$1 order by id`, [id])).rows);
  }

  async manage(id: string, input: z.infer<typeof teamCommand>) {
    const cmd = teamCommand.parse(input);
    const task = "section" in cmd ? cmd.section : null;
    return this.access(id, task ? "assign" : "invite", async db => {
      await db.query("select pursuit.manage($1,$2,$3,$4,$5)",
        [id, cmd.kind, cmd.target, task, "due" in cmd ? cmd.due : null]);
    });
  }

  async team(id: string) {
    return this.access(id, "view", async db => ({
      comments: (await db.query("select * from pursuit.comments where pursuit_id=$1 order by created_at", [id])).rows,
      members: (await db.query("select * from pursuit.roster($1)", [id])).rows,
      assignments: (await db.query("select * from pursuit.assignments where pursuit_id=$1", [id])).rows,
    }));
  }

  async evidence(id: string, search: string) {
    const query = z.string().trim().min(1).max(200).parse(search);
    return this.access(id, "verifyEvidence", async db => (await db.query(
      `select source_id,version from pursuit.source_access where pursuit_id=$1
       and strpos(lower(source_id),lower($2))>0 order by source_id,version limit 20`,
      [id, query])).rows);
  }

  async selectEvidence(id: string, proposal: unknown) {
    const key = z.string().trim().min(1).max(500);
    const item = z.strictObject({ selection: z.uuid(), claim: z.uuid(), source: key, version: key,
      passage: key, baseRevision: z.number().int().nonnegative() }).parse(proposal);
    return this.access(id, "proposeEvidence", async db => {
      const { rows } = await db.query("select * from pursuit.propose($1,$2,$3,$4,$5,$6,$7)",
        [id, item.selection, item.claim, item.source, item.version, item.passage, item.baseRevision]);
      return { ok: rows[0].accepted_change as boolean, revision: Number(rows[0].revision_no) };
    });
  }

  async selectionHistory(id: string, selection: string) {
    return this.access(id, "verifyEvidence", async db => (await db.query(
      "select * from pursuit.selections where pursuit_id=$1 and id=$2 order by revision desc",
      [id, selection])).rows);
  }

  async comment(id: string, body: string) {
    const text = z.string().trim().min(1).max(4000).parse(body);
    return this.access(id, "comment", async db => {
      await db.query("insert into pursuit.comments(pursuit_id,id,author,body) values ($1,$2,$3,$4)",
        [id, randomUUID(), this.subject, text]);
    });
  }

  async history(id: string, section: string) {
    return this.access(id, "view", async db => (await db.query(
      `select revision,kind,author,recorded_at,base_revision,source_revision,accepted,content
       from pursuit.sections where pursuit_id=$1 and section_key=$2 order by revision desc`,
      [id, section])).rows);
  }

  async snapshot(id: string, snapshotId: string) {
    return this.access(id, "view", async db => {
      const { rows } = await db.query(
        `select m.section_key,s.content from pursuit.snapshot_sections m
         join pursuit.sections s using(pursuit_id,section_key,revision)
         where m.pursuit_id=$1 and m.snapshot_id=$2`, [id, snapshotId]);
      if (!rows.length) throw Error("Denied");
      return Object.fromEntries(rows.map(row => [row.section_key, row.content]));
    });
  }

  private async latest(db: ScopedClient, id: string) {
    const { rows } = await db.query(
      `select r.id,r.input_version,b.id as snapshot_id,s.section_key as engine,s.revision,s.content as result,
         (select u.stats from pursuit.stage_attempts a
          left join pursuit.usage u using(pursuit_id,attempt_id)
          where a.pursuit_id=$1 and a.run_id=r.id and a.engine=s.section_key
          order by a.attempt_id desc limit 1) as stats
       from (select * from pursuit.runs where pursuit_id=$1 order by started_at desc,id limit 1) r
       left join lateral (select id from pursuit.snapshots where pursuit_id=$1 and run_id=r.id
         order by sequence_no desc limit 1) b on true
       left join pursuit.snapshot_sections m on m.pursuit_id=$1 and m.snapshot_id=b.id
       left join pursuit.sections s on s.pursuit_id=$1 and s.section_key=m.section_key and s.revision=m.revision`,
      [id]);
    const results: CachedResults = {};
    const revisions: Partial<Record<Stage, number>> = {};
    for (const row of rows) if (row.engine) {
      results[row.engine as Stage] = row.result;
      revisions[row.engine as Stage] = row.revision;
      if (row.stats) (results.stats ??= {})[row.engine] = row.stats;
    }
    results.runDone = stages.every(stage => !!results[stage]);
    const snapshotId: string | null = rows[0]?.snapshot_id ?? null;
    const version = createHash("sha256").update(JSON.stringify([id, rows[0]?.id, snapshotId])).digest("hex");
    return { results, revisions, snapshotId, version, runId: (rows[0]?.id ?? null) as string | null,
      inputVersion: Number(rows[0]?.input_version ?? 0) };
  }

  async beginRun(id: string, action: "execute" | "reset", expectedVersion?: string) {
    return this.access(id, action, async db => {
      if (expectedVersion && (await this.latest(db, id)).version !== expectedVersion) throw Error("Stale run");
      const runId = randomUUID();
      const { rows } = await db.query(
        `insert into pursuit.runs(pursuit_id,id,input_version,started_at)
         select pursuit_id,$2,version,clock_timestamp() from pursuit.inputs
         where pursuit_id=$1 order by version desc limit 1 returning input_version`, [id, runId]);
      return { runId, inputVersion: Number(rows[0].input_version) };
    });
  }

  async checkRun(id: string, runId: string) {
    return this.access(id, "execute", async db => {
      const { rows } = await db.query(
        "select id from pursuit.runs where pursuit_id=$1 order by started_at desc,id limit 1", [id]);
      if (rows[0]?.id !== runId) throw Error("Superseded");
    });
  }

  async current(id: string) {
    return this.access(id, "view", async db => {
      return this.latest(db, id);
    });
  }

  async draft(id: string, version: string, mode: "internal" | "client", rendered?: "docx" | "pptx") {
    return this.access(id, mode === "internal" ? "internalDraft" : "clientDraft", async db => {
      const current = await this.latest(db, id);
      if (current.version !== version || !current.results.runDone) throw Error("Denied");
      const { rows } = await db.query(
        "select opportunity_name,client_name from pursuit.pursuits where id=$1 and pursuit.valid_basis(id,$2)",
        [id, current.snapshotId]);
      if (!rows.length) throw Error("Denied");
      if (rendered) await db.query("select pursuit.record_access($1,$2,$3)",
        [id, "export." + mode + "." + rendered, current.snapshotId]);
      return { opportunityName: rows[0].opportunity_name ?? undefined,
        clientName: rows[0].client_name ?? undefined, results: current.results };
    });
  }

  async edit(id: string, patch: unknown) {
    const input = change.parse(patch);
    const { engine, baseRevision } = input;
    const schemas = { understand: opportunityBriefSchema, strategize: strategyEdit,
      match: evidenceMapSchema, design: solutionBlueprintSchema, create: proposalDraftSchema };
    return this.access(id, "editSection", async db => {
      const current = (await this.latest(db, id)).revisions[engine] ?? 0;
      const body = "result" in input ? schemas[engine].parse(input.result) : null;
      const { rows } = await db.query("select pursuit.write_section($1,$2,$3,$4,$5,$6) as revision",
        [id, engine, JSON.stringify(body), baseRevision, "action" in input ? input.action : "edit",
          "sourceRevision" in input ? input.sourceRevision : null]);
      const revision = Number(rows[0].revision);
      const ok = current === baseRevision;
      return { ok, revision, currentRevision: ok ? revision : current };
    }, engine);
  }

  async savePursuit(record: PursuitRecord): Promise<void> {
    await this.transaction(async db => {
      const values = [record.id, this.subject, record.createdAt, record.opportunityName ?? null,
        record.clientName ?? null];
      const insert = await db.query(
        `insert into pursuit.pursuits(id,owner_id,created_at,opportunity_name,client_name)
         values ($1,$2,$3,$4,$5) on conflict do nothing`, values);
      if (insert.rowCount) {
        await db.query("insert into pursuit.inputs(pursuit_id,version,rfp) values ($1,1,$2)",
          [record.id, JSON.stringify(record.rfp)]);
        return;
      }
      const replay = await db.query(
        `select 1 from pursuit.pursuits p join pursuit.inputs i on i.pursuit_id=p.id
         where p.id=$1 and p.owner_id=$2 and p.created_at=$3
         and p.opportunity_name is not distinct from $4 and p.client_name is not distinct from $5
         and i.version=1 and i.rfp=$6::jsonb`, [...values, JSON.stringify(record.rfp)]);
      if (!replay.rowCount) throw Error("Pursuit creation conflict");
    });
  }

  async saveStage(id: string, command: StageCommit): Promise<void> {
    const { runId, inputVersion } = command;
    await this.transaction(async db => {
      await db.query(
        "select pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))", [id]);
      await db.query(
        "insert into pursuit.runs(pursuit_id,id,input_version) values ($1,$2,$3) on conflict do nothing",
        [id, runId, inputVersion]);
      const run = await db.query(
        "select 1 from pursuit.runs where pursuit_id=$1 and id=$2 and input_version=$3",
        [id, runId, inputVersion]);
      if (!run.rowCount) throw Error("Run input conflict");
      await this.insertStage(db, id, command);
    });
  }

  private async insertStage(db: ScopedClient, id: string, command: StageCommit) {
    const { runId, commandId, engine, result, sources, stats } = command;
    const values = [id, runId, commandId, engine, JSON.stringify(result), JSON.stringify(sources), command.baseRevision];
    const inserted = await db.query(
      `insert into pursuit.stage_attempts(pursuit_id,run_id,command_id,engine,result,sources,base_revision)
       values ($1,$2,$3,$4,$5,$6,$7) on conflict (pursuit_id,command_id) do nothing returning attempt_id`,
      values);
    if (!inserted.rowCount) {
      const same = await db.query(
        `select 1 from pursuit.stage_attempts a left join pursuit.usage u using(pursuit_id,attempt_id)
         where a.pursuit_id=$1 and a.run_id=$2 and a.command_id=$3 and a.engine=$4
         and a.result=$5::jsonb and a.sources=$6::jsonb and a.base_revision=$7 and u.stats is not distinct from $8::jsonb`,
        [...values, JSON.stringify(stats)]);
      if (!same.rowCount) throw Error("Stage command conflict");
      return;
    }
    if (stats) await db.query(
      "insert into pursuit.usage(pursuit_id,attempt_id,stats) values ($1,$2,$3)",
      [id, inserted.rows[0].attempt_id, JSON.stringify(stats)]);
  }

  // Only the stage lock spans generation. Reads, edits and revocation use the
  // ordinary pursuit lock, acquired here only for the final recheck and write.
  async advance(id: string, version: string, generate: (pursuit: PursuitRecord, engine: Stage,
    prior: CachedResults) => Promise<{ result: object; stats?: StageStats }>) {
    return this.transaction(async db => {
      await this.authorize(db, id, "execute");
      const lock = await db.query(
        "select pg_try_advisory_xact_lock(hashtextextended('stage:' || $1::uuid::text,0)) as acquired", [id]);
      if (!lock.rows[0].acquired) throw Error("Stage already in progress");
      const before = await this.latest(db, id);
      const { runId, inputVersion, results } = before;
      if (!runId || before.version !== version) throw Error("Stale run");
      const engine = stages.find(stage => !results[stage]);
      if (!engine) return before;
      const pursuit = await this.readPursuit(db, id);
      if (!pursuit) throw Error("Denied");
      // Bound orphan lock lifetime even if the worker disappears mid-request.
      await db.query("set local idle_in_transaction_session_timeout = '270s'");
      const generated = await generate(pursuit, engine, results);
      await db.query("select pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))", [id]);
      await this.authorize(db, id, "execute");
      if ((await this.latest(db, id)).version !== version) throw Error("Stale run");
      await this.insertStage(db, id, { runId, inputVersion, commandId: randomUUID(), engine,
        baseRevision: 0, sources: [], ...generated });
      return this.latest(db, id);
    });
  }

  // Read a single run in a single statement so results and costs cannot drift apart.
  async loadCachedResults(id: string, runId: string): Promise<CachedResults | null> {
    return this.transaction(async db => {
      const { rows } = await db.query(
        `select distinct on (a.engine) a.engine,a.result,a.sources,u.stats
         from pursuit.runs r left join pursuit.stage_attempts a
           on a.pursuit_id=r.pursuit_id and a.run_id=r.id
         left join pursuit.usage u on u.pursuit_id=a.pursuit_id and u.attempt_id=a.attempt_id
         where r.pursuit_id=$1 and r.id=$2 order by a.engine,a.attempt_id desc`, [id, runId]);
      if (!rows.length) return null;
      const cache: CachedResults = {};
      for (const row of rows) {
        if (!row.engine) continue;
        cache[row.engine as Stage] = row.result;
        (cache.sources ??= {})[row.engine] = row.sources;
        if (row.stats) (cache.stats ??= {})[row.engine] = row.stats;
      }
      cache.runDone = stages.every(stage => cache[stage] != null);
      return cache;
    });
  }

  async loadPursuit(id: string): Promise<PursuitRecord | null> {
    return this.transaction(db => this.readPursuit(db, id));
  }

  async workspace(id: string) {
    return this.access(id, "view", async db => {
      const pursuit = await this.readPursuit(db, id);
      if (!pursuit) throw Error("Denied");
      const { rows } = await db.query(
        `select role,array(select section_key from pursuit.assignments where pursuit_id=$1 and subject=$2)
           as sections from pursuit.members where pursuit_id=$1 and subject=$2`, [id, this.subject]);
      if (!rows[0]) throw Error("Denied");
      return { pursuit, access: rows[0] as { role: string; sections: string[] } };
    });
  }

  private async readPursuit(db: ScopedClient, id: string): Promise<PursuitRecord | null> {
    const { rows } = await db.query(
      `select p.id,p.created_at,p.opportunity_name,p.client_name,i.rfp
       from pursuit.pursuits p join pursuit.inputs i on i.pursuit_id=p.id
       where p.id=$1 order by i.version desc limit 1`, [id]);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id, createdAt: row.created_at.toISOString(), rfp: row.rfp,
      ...(row.client_name == null ? {} : { clientName: row.client_name }),
      ...(row.opportunity_name == null ? {} : { opportunityName: row.opportunity_name }),
    };
  }
}
