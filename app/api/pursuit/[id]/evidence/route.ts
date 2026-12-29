import {wavePilot} from "@/lib/pursuit/wave2";
import {fingerprint,recordedChoices} from "@/lib/synthetic/recorded";
import {currentPilot} from "@/lib/auth/server";
import {localJobsEnabled} from "@/lib/pursuit/local-queue";
import {guarded,denied} from "@/lib/pursuit/runtime";
import {emptyRegister,revise,changeSchema} from "@/lib/intake/register";
import {reviewedInput} from "@/lib/intake/review";
import {command,coverage,search,validate,openSource,allowsSynthetic} from "@/lib/synthetic/search";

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
    const choice=writing?command.parse(await req.json()):null;
    const query=new URL(req.url).searchParams;
    return store.jobTransaction(id,async ({db})=>{
      const changes=await db.query("select payload from pursuit.intake_changes where pursuit_id=$1 order by version",[id]);
      let register=emptyRegister();
      for(const r of changes.rows) register=revise(register,changeSchema.parse(r.payload));
      if(!register.approved || register.files.some(f=>!allowsSynthetic(f.restrictions)))
        return Response.json({error:"Approve a synthetic-only register before searching."},{status:409});
      const input=reviewedInput(register);
      const history=await db.query("select payload,actor,recorded,fingerprint from pursuit.fixture_choices where pursuit_id=$1 order by sequence",[id]);
      const decisions=recordedChoices(history);
      const report=search(input,decisions);
      if(query.has("source")){
        if(writing || query.get("register")!==String(input.version)) return denied();
        const file=openSource(report,query.get("requirement")??"",query.get("source")!);
        return Response.json({...file,fingerprint:fingerprint(file.key)});
      }
      if(!choice) return Response.json(report);
      if(choice.action==="link" && choice.fingerprint!==fingerprint(choice.source))
        return Response.json({error:"The source changed. Reopen it before linking."},{status:409});
      try{validate(report,choice);}
      catch{return Response.json({error:"Source or review changed. Reload the library."},{status:409});}
      const next=search(input,[...decisions,{...choice,actor:pilot.owner,time:new Date().toISOString()}]);
      const {rows}=await db.query(
        "insert into pursuit.fixture_choices(pursuit_id,sequence,payload,fingerprint,coverage) values($1,$2,$3,$4,$5) returning actor,recorded",
        [id,choice.sequence,choice,fingerprint(choice.source),coverage(next)]);
      decisions.push({...choice,actor:rows[0].actor,time:rows[0].recorded.toISOString()});
      return Response.json(search(input,decisions));
    });
  });
}
export {handle as GET,handle as POST};
