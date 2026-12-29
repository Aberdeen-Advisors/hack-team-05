import {wavePilot} from "@/lib/pursuit/wave2";
import {currentPilot} from "@/lib/auth/server";
import {localJobsEnabled} from "@/lib/pursuit/local-queue";
import {guarded,denied} from "@/lib/pursuit/runtime";
import {changeSchema,emptyRegister,revise} from "@/lib/intake/register";
import {checkIntake,reviewedInput} from "@/lib/intake/review";
import {traceProposal,decision} from "@/lib/intake/trace";
import {recordedChoices} from "@/lib/synthetic/recorded";
import {search,allowsSynthetic} from "@/lib/synthetic/search";
import type {Facts} from "@/lib/qualification/guide";

export const dynamic="force-dynamic";
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
  const pilot=await currentPilot();
  if(!pilot)return denied();
  const {id}=await params;
  if(!localJobsEnabled() && !wavePilot(id,pilot.owner))return denied();
  return guarded(pilot,store=>store.jobTransaction(id,async({db,current})=>{
    const head=await current();
    const d=(await db.query(`select d.*,q.input,q.intake from pursuit.qualification_decisions d
      join pursuit.qualification_versions q on q.id=d.pursuit_id
      where d.pursuit_id=$1 order by revision desc limit 1`,[id])).rows[0];
    const job=(await db.query(`select j.*,exists(select from pursuit.job_events e
      where e.pursuit_id=j.pursuit_id and e.run_id=j.run_id and e.event='approved') as approved,
      pursuit.valid_basis($1,$3) as valid from pursuit.jobs j where pursuit_id=$1 and run_id=$2`,
      [id,head.runId,head.snapshotId])).rows[0];
    const changes=await db.query("select payload from pursuit.intake_changes where pursuit_id=$1 order by version",[id]);
    let register=emptyRegister();
    for(const r of changes.rows)register=revise(register,changeSchema.parse(r.payload));
    let linked:Record<string,string[]>={};
    const approved=!!register.approved && register.approved===register.version;
    const fresh=!!job && job.config.intake===register.version && job.version===head.version &&
      head.inputVersion===Number(d?.input) && (!head.snapshotId || job.valid);
    const complete=fresh && job.state==="completed" && !!head.results.runDone;
    const proof:string[]=[],trace:string[]=[];
    if(approved){
      if(register.files.some(f=>!allowsSynthetic(f.restrictions)))proof.push("Source restrictions prevent synthetic matching.");
      else{
        const history=await db.query("select payload,actor,recorded,fingerprint from pursuit.fixture_choices where pursuit_id=$1 order by sequence",[id]);
        const view=search(reviewedInput(register),recordedChoices(history));
        linked=view.links;
        for(const n of view.needs){
          if(!linked[n.id]?.length)
            proof.push(n.id+" · "+(n.gap?"No direct match":"Link direct evidence"));
        }
      }
      if(complete){
        const records=await db.query("select payload from pursuit.trace_reviews where pursuit_id=$1 and snapshot=$2 order by sequence",[id,head.version]);
        const report=traceProposal(register,head.version,head.results.create,records.rows.map(r=>decision.parse(r.payload)));
        for(const link of report.links)if(!link.decision?.passage)trace.push(link.id+" · "+(link.decision?"Gap recorded":"Review passage"));
      }
    }
    const {blockers,warnings}=checkIntake(register,linked);
    const a=d?.assessment;
    return Response.json({decision:d?.outcome,stale:!!d && (d.input_version!==d.input || d.intake_version!==d.intake),
      condition:d?.outcome==="Bid with conditions"?{task:a.condition,lead:a.owner,due:a.due}:undefined,
      approved,blockers,warnings,proof,trace,state:job?.state??"idle",saved:job?.stage??0,
      current:fresh,complete,strategyValid:fresh && !!job.approved && ["queued","leased","running","completed"].includes(job.state)
    } satisfies Facts);
  }));
}
