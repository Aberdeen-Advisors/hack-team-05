import {wavePilot} from "@/lib/pursuit/wave2";
import { z } from "zod";
import { currentPilot } from "@/lib/auth/server";
import { localJobsEnabled } from "@/lib/pursuit/local-queue";
import { guarded,denied } from "@/lib/pursuit/runtime";
import { changeSchema,emptyRegister,reviewCommand,revise,ReviewError,type Change } from "@/lib/intake/register";
import {recordedChoices} from "@/lib/synthetic/recorded";
import {search,allowsSynthetic} from "@/lib/synthetic/search";
import {reviewedInput} from "@/lib/intake/review";
import { extractSource } from "@/lib/intake/files";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const base=z.int().nonnegative();
async function parse(req:Request):Promise<{version:number;change:Change}>{
  const mime=req.headers.get("content-type")?.split(";")[0];
  if(mime==="application/json"){
    return z.strictObject({version:base,change:reviewCommand}).parse(await req.json());
  }
  if(mime!=="multipart/form-data" || req.headers.get("x-intake")!=="local") throw new ReviewError("Invalid upload.");
  const form=await req.formData();
  const metadata=JSON.parse(String(form.get("metadata")));
  const inputs=form.getAll("files");
  if(!inputs.length || inputs.length>12 || inputs.length!==metadata.length ||
    inputs.reduce((n,f)=>n+(typeof f==="string"?0:f.size),0)>4000000) throw new ReviewError("Choose 1–12 files up to 4 MB total.");
  const files=[];
  for(const [i,file] of inputs.entries()){
    if(typeof file==="string") throw new ReviewError("Invalid file.");
    files.push(await extractSource(file,metadata[i]));
  }
  return {version:base.parse(Number(form.get("version")??-1)),change:{type:"files",files}};
}
async function handle(req:Request,{params}:{params:Promise<{id:string}>}){
  const pilot=await currentPilot();
  if(!pilot) return denied();
  const {id}=await params;
  if(!localJobsEnabled() && !wavePilot(id,pilot.owner))return denied();
  return guarded(pilot,async store=>{
    const writing=req.method==="POST";
    if(writing && store.previewExercise(id) && req.headers.get("content-type")!=="application/json")return denied();
    if(writing) await store.jobTransaction(id,async()=>true);
    let command;
    try { command=writing?await parse(req):null; }
    catch(e){return Response.json({error:e instanceof ReviewError?e.message:"Check file readability and required fields."},{status:400});}
    return store.jobTransaction(id,async ({db})=>{
      const {rows}=await db.query("select payload from pursuit.intake_changes where pursuit_id=$1 order by version",[id]);
      let state=emptyRegister();
      for(const r of rows) state=revise(state,changeSchema.parse(r.payload));
      if(command){
        if(command.version!==state.version)
          return Response.json({error:"Another change was saved. Refresh the register and review your edit."},{status:409});
        try {state=revise(state,command.change);}
        catch(e){if(e instanceof ReviewError) return Response.json({error:e.message},{status:422});throw e;}
        await db.query(`update pursuit.jobs set state='superseded',expires=null
          where pursuit_id=$1 and state in ('queued','leased','running','review','completed')`,[id]);
        await db.query("insert into pursuit.intake_changes(pursuit_id,version,payload) values($1,$2,$3)",
          [id,state.version,command.change]);
      }
      if(!writing && state.approved && state.files.every(f=>allowsSynthetic(f.restrictions))){
        const history=await db.query("select payload,actor,recorded,fingerprint from pursuit.fixture_choices where pursuit_id=$1 order by sequence",[id]);
        if(history.rows.length){
          const {links}=search(reviewedInput(state),recordedChoices(history));
          return Response.json({...state,links});
        }
      }
      return Response.json(state);
    });
  });
}
export {handle as GET,handle as POST};
