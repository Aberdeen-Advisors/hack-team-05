import {wavePilot} from "@/lib/pursuit/wave2";
import {currentPilot} from "@/lib/auth/server";
import {localJobsEnabled} from "@/lib/pursuit/local-queue";
import {guarded,denied} from "@/lib/pursuit/runtime";
import {emptyRegister,revise,changeSchema} from "@/lib/intake/register";
import {decision,traceProposal,validateDecision} from "@/lib/intake/trace";

export const runtime="nodejs";
export const dynamic="force-dynamic";
async function handle(req:Request,{params}:{params:Promise<{id:string}>}){
  const pilot=await currentPilot();
  if(!pilot) return denied();
  const {id}=await params;
  if(!localJobsEnabled() && !wavePilot(id,pilot.owner))return denied();
  return guarded(pilot,async store=>{
    const writing=req.method==="POST";
    if(writing && req.headers.get("content-type")!=="application/json") return denied();
    const d=writing?decision.parse(await req.json()):null;
    return store.jobTransaction(id,async ({db,current})=>{
      const head=await current();
      const job=await db.query("select config from pursuit.jobs where pursuit_id=$1 and run_id=$2 and state='completed'",[id,head.runId]);
      const changes=await db.query("select payload from pursuit.intake_changes where pursuit_id=$1 order by version",[id]);
      let state=emptyRegister();
      for(const r of changes.rows) state=revise(state,changeSchema.parse(r.payload));
      if(!state.approved || state.approved!==job.rows[0]?.config.intake || !head.results.runDone)
        return Response.json({error:"Complete a local run against the current approved register first."},{status:409});
      const history=await db.query("select payload from pursuit.trace_reviews where pursuit_id=$1 and snapshot=$2 order by sequence",[id,head.version]);
      const decisions=history.rows.map(r=>decision.parse(r.payload));
      const report=()=>traceProposal(state,head.version,head.results.create,decisions);
      if(d){
        const view=report();
        try{validateDecision(state,view,d);}
        catch(e){return Response.json({error:(e as Error).message},{status:409});}
        await db.query("insert into pursuit.trace_reviews(pursuit_id,snapshot,sequence,payload) values($1,$2,$3,$4)",
          [id,head.version,d.sequence,d]);
        decisions.push(d);
      }
      return Response.json(report());
    });
  });
}
export {handle as GET,handle as POST};
