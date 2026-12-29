import {reserved} from "./wave2";
import { changeSchema,emptyRegister,revise } from "../intake/register";
import { reviewedInput } from "../intake/review";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pursuitModel } from "../engines/model";
import { METHOD_VERSION, type StageStats } from "../engines/metrics";
import { diagnose } from "../engines/failure";
import { AttemptFailure, type generateStage } from "../engines/orchestrate";
import type { postgresForPilot } from "./postgres";

type Store = ReturnType<typeof postgresForPilot>;
type Tx = Parameters<Parameters<Store["jobTransaction"]>[1]>[0];
const engines = ["understand","strategize","match","design","create"] as const;
const contract = { method: METHOD_VERSION, schema: "w12-v1", index: "disabled" };
type Job = {
  run_id: string; version: string; state: string; stage: number; tries: number;
  token: string | null; expired: boolean; due: boolean;
  config: typeof contract & { models: string[]; intake:number };
};
type Lease = { run: string; token: string; stage: number };
const deliverySchema = z.strictObject({
  run:z.uuid(), stage:z.int().min(0).max(4), attempt:z.int().min(1).max(3),
});
export type Delivery = z.infer<typeof deliverySchema>;
type Outcome = { result?: object; stats?: StageStats; error?: string };

async function load(tx: Tx, id: string, run: string): Promise<Job> {
  const { rows } = await tx.db.query(
    `select *,expires<=clock_timestamp() expired,ready<=clock_timestamp() due
       from pursuit.jobs where pursuit_id=$1 and run_id=$2 for update`, [id,run]);
  if (!rows.length) throw Error("Job unavailable");
  return rows[0];
}

// No prompts, raw errors, provider headers or generated text in the ledger.
async function event(tx: Tx, id: string, lease: Lease, name: string, detail: object = {}) {
  const r = await tx.db.query(
    `insert into pursuit.job_events(pursuit_id,run_id,token,stage,event,detail)
     values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
    [id,lease.run,lease.token,lease.stage,name,detail]);
  return r.rowCount === 1;
}

async function transition(tx: Tx, id: string, job: Job, state: string, delay = 0) {
  await tx.db.query(
    `update pursuit.jobs set state=$3,expires=null,ready=clock_timestamp()+$4*interval '1 second'
     where pursuit_id=$1 and run_id=$2`,[id,job.run_id,state,delay]);
}

export async function qualificationHold(tx:Tx,id:string,approval=false){
  const last=await tx.db.query(
    `select d.outcome,d.input_version,d.intake_version,q.input,q.intake
       from pursuit.qualification_decisions d join pursuit.qualification_versions q on q.id=d.pursuit_id
      where d.pursuit_id=$1 order by d.revision desc limit 1`,[id]);
  const d=last.rows[0];
  if(!d) return "Record a qualification decision first.";
  return d.outcome==="No-bid"?"Pursuit paused by a No-bid decision.":
    d.input_version!==d.input || d.intake_version!==d.intake?"Reconfirm qualification against the current intake.":
    approval && d.outcome!=="Bid"?"Resolve conditions and record a Bid before approving strategy.":null;
}

async function intake(tx:Tx,id:string){
  const {rows}=await tx.db.query("select payload from pursuit.intake_changes where pursuit_id=$1 order by version",[id]);
  if(!rows.length) return undefined;
  let register=emptyRegister();
  for(const r of rows) register=revise(register,changeSchema.parse(r.payload));
  return reviewedInput(register);
}

async function valid(tx: Tx, id: string, job: Job) {
  const current = await tx.current();
  const input = await tx.db.query(
    "select max(version) as v from pursuit.inputs where pursuit_id=$1",[id]);
  const revision=await tx.db.query("select coalesce(max(version),0) v from pursuit.intake_changes where pursuit_id=$1",[id]);
  if (revision.rows[0].v === job.config.intake && current.version === job.version && current.runId === job.run_id &&
      current.inputVersion === Number(input.rows[0].v)) return current;
  await transition(tx,id,job,"superseded");
  return null;
}

// The authenticated owner and pursuit are fixed by the caller. A worker
// cannot discover other tenants' jobs or use an administrator pool.
export function jobs(store: Store, id: string) {
  if(reserved(id))throw Error("No worker for synthetic Preview");
  const atomic = <T>(fn: (tx: Tx) => Promise<T>) => store.jobTransaction(id,fn);
  return {
    // A supervisor can rediscover work after restarting without the browser.
    async currentRun() {
      return atomic(async tx => {
        const head = await tx.current();
        const r = await tx.db.query(
          "select run_id from pursuit.jobs where pursuit_id=$1 and run_id=$2",[id,head.runId]);
        return {run:r.rowCount ? head.runId : null, version:head.version,hold:await qualificationHold(tx,id),approvalHold:await qualificationHold(tx,id,true)};
      });
    },

    async start(command: string, version: string) {
      z.uuid().parse(command);
      return atomic(async tx => {
        const prior = await tx.db.query(
          "select run_id,initial_version from pursuit.jobs where pursuit_id=$1 and command=$2",[id,command]);
        if (prior.rows.length) {
          if (prior.rows[0].initial_version !== version) throw Error("Command conflict");
          return String(prior.rows[0].run_id);
        }
        const current = await tx.current();
        if (current.version !== version) throw Error("Stale run");
        if(await qualificationHold(tx,id)) throw Error("Review qualification first");
        const active = await tx.db.query(
          `select state,version from pursuit.jobs where pursuit_id=$1 and run_id=$2
           and state in ('queued','leased','running','review','uncertain')`,[id,current.runId]);
        if (active.rowCount && active.rows[0].version === version) throw Error("Resolve the current job first");
        const config = { ...contract, intake:(await intake(tx,id))?.version??0, models: engines.map(stage => pursuitModel(stage)) };
        await tx.db.query(
          `update pursuit.jobs set state='superseded',expires=null where pursuit_id=$1
           and state in ('queued','leased','running','review','uncertain')`,[id]);
        const { runId } = await tx.begin();
        const head = await tx.current();
        await tx.db.query(
          `insert into pursuit.jobs(pursuit_id,run_id,command,initial_version,version,config)
           values ($1,$2,$3,$4,$5,$6)`,[id,runId,command,version,head.version,config]);
        return runId;
      });
    },

    status(run: string) {
      return atomic(async tx => {
        const j = await load(tx,id,run);
        const { rows } = await tx.db.query(
          `select token,stage,event,detail,recorded from pursuit.job_events
           where pursuit_id=$1 and run_id=$2 order by sequence`,[id,run]);
        const attempts = rows.filter(e => e.event === "sent").map(e => {
          const entries = rows.filter(r => r.token === e.token);
          const outcome = entries.find(r => r.event === "returned")?.detail;
          const receipt = entries.find(r => r.event === "receipt")?.detail;
          return { ...e, engine: engines[e.stage], outcome, receipt,
            unknown: !receipt && outcome?.stats?.cost == null };
        });
        const head = await tx.current();
        const active = ["leased","queued","running","review","uncertain"].includes(j.state);
        const state = active && head.version !== j.version ? "superseded" : j.state;
        return { state, intake:j.config.intake, saved:j.stage, version:j.version, expired:j.expired,
          attempts, events:rows, unknown:attempts.filter(a => a.unknown).length,
          billed: attempts.reduce((sum,a) => sum + (a.receipt?.usd ?? 0),0),
          estimated: attempts.reduce((sum,a) => sum + (a.receipt ? 0 : a.outcome?.stats?.cost ?? 0),0) };
      });
    },

    // The job row is the durable intent. A lost notification can be rebuilt
    // without exposing the owner, input, model, or previous results.
    nextDelivery(run: string) {
      return atomic(async tx => {
        const j = await load(tx,id,run);
        if (!["queued","leased","running"].includes(j.state) || !j.due ||
            (j.state !== "queued" && !j.expired) || !await valid(tx,id,j)) return null;
        return deliverySchema.parse({run,stage:j.stage,attempt:j.tries+(j.state==="running"?0:1)});
      });
    },

    claim(run: string, expected?: Delivery) {
      return atomic(async tx => {
        const j = await load(tx,id,run);
        if (expected) {
          const message = deliverySchema.parse(expected);
          if (message.run !== run || message.stage !== j.stage ||
              message.attempt !== j.tries+(j.state==="running"?0:1)) return null;
        }
        if (!["leased","queued","running"].includes(j.state) || !(await valid(tx,id,j))) return null;
        if (j.state !== "queued") {
          if (!j.expired) return null;
          await event(tx,id,{run,token:j.token!,stage:j.stage},"expired");
          if (j.state === "running") {
            await transition(tx,id,j,"uncertain");
            return null;
          }
        }
        if (!j.due) return null;
        if (j.config.method !== contract.method || j.config.schema !== contract.schema ||
            j.config.index !== contract.index) throw Error("Worker contract changed");
        const token = randomUUID();
        await tx.db.query(
          `update pursuit.jobs set state='leased',token=$3,expires=clock_timestamp()+interval '30 seconds'
           where pursuit_id=$1 and run_id=$2`,[id,run,token]);
        const lease = {run,token,stage:j.stage};
        await event(tx,id,lease,"leased");
        return lease;
      });
    },

    dispatch(lease: Lease) {
      return atomic(async tx => {
        const j = await load(tx,id,lease.run);
        if (j.state !== "leased" || j.token !== lease.token || j.stage !== lease.stage || j.expired) return null;
        const head = await valid(tx,id,j);
        if (!head) return null;
        const pursuit = await tx.input();
        if (!pursuit) throw Error("Missing input");
        const reviewed=await intake(tx,id);
        const model = j.config.models[j.stage];
        await tx.db.query(
          `update pursuit.jobs set state='running',tries=tries+1,expires=clock_timestamp()+interval '270 seconds'
            where pursuit_id=$1 and run_id=$2`,[id,lease.run]);
        await event(tx,id,lease,"sent",{model,attempt:j.tries+1});
        return { pursuit,reviewed,engine:engines[j.stage],prior:head.results,model };
      });
    },

    interrupt(lease: Lease) {
      return atomic(async tx => {
        const j = await load(tx,id,lease.run);
        if (j.state !== "running" || j.token !== lease.token) return;
        await event(tx,id,lease,"interrupted");
        await transition(tx,id,j,"uncertain");
      });
    },

    finish(lease: Lease, output: Outcome) {
      return atomic(async tx => {
        const j = await load(tx,id,lease.run);
        const sent = await tx.db.query(
          `select 1 from pursuit.job_events where pursuit_id=$1 and run_id=$2 and token=$3
           and stage=$4 and event='sent'`,[id,lease.run,lease.token,lease.stage]);
        if (!sent.rowCount) throw Error("Unknown attempt");
        const {stats,error} = output;
        if (!await event(tx,id,lease,"returned",{stats,error})) return;
        if (j.state !== "running" || j.token !== lease.token || j.stage !== lease.stage) return;
        if (j.expired) return transition(tx,id,j,"uncertain");
        const current = await valid(tx,id,j);
        if (!current) return;
        if (error || !output.result) {
          if (error === "rate" && j.tries < 3) return transition(tx,id,j,"queued",2 ** j.tries);
          return transition(tx,id,j,["timeout","unavailable"].includes(error ?? "") ? "uncertain" : "failed");
        }
        await tx.save({runId:lease.run,commandId:lease.token,inputVersion:current.inputVersion,
          baseRevision:0,engine:engines[j.stage],sources:[],result:output.result,stats});
        const next = await tx.current();
        const state = next.results.runDone ? "completed" : j.stage === 2 ? "review" : "queued";
        await tx.db.query(
          `update pursuit.jobs set state=$3,version=$4,stage=stage+1,tries=0,expires=null,
           ready=clock_timestamp() where pursuit_id=$1 and run_id=$2`,[id,lease.run,state,next.version]);
        await event(tx,id,lease,"committed",{snapshot:next.snapshotId});
      });
    },

    async approve(run: string, version: string, decision: string) {
      z.uuid().parse(decision);
      return atomic(async tx => {
        const j = await load(tx,id,run);
        const prior = await tx.db.query(
          "select detail from pursuit.job_events where pursuit_id=$1 and run_id=$2 and token=$3 and event='approved'",
          [id,run,decision]);
        if (prior.rowCount) {
          if (prior.rows[0].detail.version !== version) throw Error("Decision conflict");
          return true;
        }
        if (j.state !== "review" || j.version !== version) throw Error("No matching checkpoint");
        const current = await valid(tx,id,j);
        if (!current) return false;
        if(await qualificationHold(tx,id,true)) throw Error("Review qualification before approval");
        await tx.db.query("select pursuit.confirm_checkpoint($1,$2,$3,1,null,null)",[id,current.snapshotId,decision]);
        await event(tx,id,{run,stage:j.stage,token:decision},"approved",{version});
        await transition(tx,id,j,"queued");
        return true;
      });
    },

    cancel(run: string) {
      return atomic(async tx => {
        const j = await load(tx,id,run);
        if (["completed","canceled","superseded","failed"].includes(j.state)) return;
        await transition(tx,id,j,"canceled");
        await event(tx,id,{run,token:j.token ?? randomUUID(),stage:j.stage},"canceled");
      });
    },

    // A receipt never replaces the estimate. Only confirmed non-execution
    // permits an ambiguous attempt to be redelivered.
    async reconcile(run: string, token: string, usd: number, notExecuted = false) {
      if (!Number.isFinite(usd) || usd < 0 || (notExecuted && usd !== 0)) throw Error("Invalid receipt");
      return atomic(async tx => {
        const j = await load(tx,id,run);
        const r = await tx.db.query(
          `select stage from pursuit.job_events where pursuit_id=$1 and run_id=$2 and token=$3 and event='sent'`,
          [id,run,token]);
        if (!r.rowCount || !await event(tx,id,{run,token,stage:r.rows[0].stage},"receipt",{usd,notExecuted}))
          throw Error("Unknown or reconciled attempt");
        if (j.state === "uncertain" && j.token === token && notExecuted && j.tries < 3 && await valid(tx,id,j))
          await transition(tx,id,j,"queued");
      });
    },
  };
}

export type Queue = ReturnType<typeof jobs>;

// One invocation consumes at most one delivery. The supervisor can restart
// this loop with just the pursuit and run IDs, without any HTTP request.
export async function workOnce(queue: Queue, target: string | Delivery, generate: typeof generateStage,
  timeoutMs = 240_000, pollMs = 1_000) {
  const message = typeof target === "string" ? await queue.nextDelivery(target) : deliverySchema.parse(target);
  if (!message) return false;
  const {run} = message;
  const lease = await queue.claim(run,message);
  if (!lease) return false;
  const task = await queue.dispatch(lease);
  if (!task) return false;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(timeoutMs)]);
  const poll = setInterval(() => {
    void queue.status(run).then(s => {
      if (s.state !== "running" || s.expired || s.attempts.at(-1)?.token !== lease.token) controller.abort();
    }).catch(() => controller.abort());
  },pollMs);
  const operation: Promise<Outcome> = Promise.resolve().then(() => {
    signal.throwIfAborted();
    return generate(task.pursuit,task.engine,task.prior as Parameters<typeof generateStage>[2],signal,task.model,task.reviewed);
  }).catch(error => ({
    error: error instanceof AttemptFailure ? error.code : diagnose("generation",error).code,
    stats: error instanceof AttemptFailure ? error.stats : undefined,
  }));
  const interrupted = new Promise<null>(resolve => {
    signal.addEventListener("abort",() => resolve(null),{once:true});
  });
  try {
    const outcome = await Promise.race([operation,interrupted]);
    if (!outcome || signal.aborted) {
      await queue.interrupt(lease);
      // If the SDK eventually reports usage, retain it without the result.
      void operation.then(late => queue.finish(lease,{stats:late.stats,error:"timeout"})).catch(() => {
        // The durable dispatch remains unpriced if access was revoked.
      });
    } else await queue.finish(lease,outcome);
    return true;
  } finally {
    clearInterval(poll);
  }
}
