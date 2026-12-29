import {wavePilot} from "@/lib/pursuit/wave2";
import {currentPilot} from "@/lib/auth/server";
import {localJobsEnabled} from "@/lib/pursuit/local-queue";
import {guarded,denied} from "@/lib/pursuit/runtime";
import {recordDecision} from "@/lib/qualification/schema";

export const runtime="nodejs";
export const dynamic="force-dynamic";
async function handle(req:Request,{params}:{params:Promise<{id:string}>}){
  const pilot=await currentPilot();
  if(!pilot) return denied();
  const {id}=await params;
  if(!localJobsEnabled() && !wavePilot(id,pilot.owner))return denied();
  return guarded(pilot,async store=>{
    const post=req.method==="POST";
    if(post && req.headers.get("content-type")!=="application/json") return denied();
    const result=await store.qualification(id,post?recordDecision.parse(await req.json()):undefined);
    if("conflict" in result) return Response.json({error:"A decision or source has changed. Compare the latest revision before saving."},{status:409});
    if("problem" in result) return Response.json({error:result.problem},{status:422});
    return Response.json(result);
  });
}
export {handle as GET,handle as POST};
