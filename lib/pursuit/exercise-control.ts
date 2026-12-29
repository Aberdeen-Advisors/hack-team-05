import {randomUUID} from "node:crypto";
import type {postgresForPilot} from "./postgres";
import {qualificationHold} from "./jobs";
import {exerciseId,exerciseText} from "./wave2";
import {emptyRegister,changeSchema,revise} from "../intake/register";
import {opportunityBriefSchema,winStrategySchema,evidenceMapSchema,solutionBlueprintSchema,proposalDraftSchema} from "../engines/schemas";

type Store=ReturnType<typeof postgresForPilot>;
type Command={kind:"start";command:string;version:string}|{kind:"cancel";run:string}|
  {kind:"approve";run:string;version:string;command:string};

export function exerciseRecord(){
  return {id:exerciseId,createdAt:"2026-12-24T00:00:00.000Z",clientName:"Alder Lane",
    opportunityName:"Synthetic retail controls",rfp:{fileName:"Alder.txt",fullText:exerciseText,
    charCount:exerciseText.length,jurisdiction:"private" as const,
    sections:{requirements:exerciseText,evaluationCriteria:"",timeline:"",termsAndConditions:""}}};
}

const commitment="We will deliver a retail controls report across 12 stores within 5 business days.";
const angle=(headline:string,body:string)=>({summary:body,bullets:[{headline,body}]});
function stages(){
  return [
    ["understand",opportunityBriefSchema.parse({responseProfile:"RFP",profileRationale:"Fixed exercise",
      clientDescriptor:"Alder Lane",objectives:["Report controls across 12 stores"],painPoints:["Inconsistent reporting"],
      scope:exerciseText,requirements:[{id:"R1",requirement:exerciseText,mandatory:true,category:"functional",
        responseAction:"Deliverable if Awarded"}],evaluationCriteria:[],timeline:[],risksAndConstraints:["Five business days"],
      jurisdiction:"private",complianceNotes:"Synthetic exercise only",stakeholderQuestions:[]})],
    ["strategize",winStrategySchema.parse({pointOfView:"Make reporting exceptions visible early.",
      winThemes:[{title:"Timely store reporting",humanAngle:angle("Accountability","Assign a reviewer to every store."),
      technicalAngle:angle("Coverage","Reconcile all 12 submissions before delivery."),evidence:[]}],
      differentiators:[],competitivePositioning:"Review missing stores daily."})],
    ["match",evidenceMapSchema.parse({matches:[],gaps:["Synthetic exercises cannot verify client credentials."]})],
    ["design",solutionBlueprintSchema.parse({approach:commitment,workstreams:[{name:"Controls",objective:commitment,
      keyActivities:["Collect store submissions","Review exceptions"]}],staffingModel:[{role:"Exercise lead",
      responsibility:"Reconcile all stores",allocationPct:50}],deliveryTimeline:[]})],
    ["create",proposalDraftSchema.parse({draftSections:{executiveSummary:"Alder Lane retail controls",
      ourUnderstanding:"Reporting spans 12 stores.",proposedApproach:commitment},whyAberdeen:"Internal exercise only.",
      proposalOutline:[],deckSpec:[]})]
  ] as const;
}

// Persist each half of the rehearsal atomically. No lease, external dispatch or model.
export async function exerciseControl(store:Store,id:string,cmd?:Command){
  if(!store.previewExercise(id))throw Error("Preview exercise only");
  return store.jobTransaction(id,async tx=>{
    const {db}=tx;
    const input=await tx.input();
    if(input?.rfp.fullText!==exerciseText)throw Error("Exercise mismatch");
    let register=emptyRegister();
    for(const row of (await db.query("select payload from pursuit.intake_changes where pursuit_id=$1 order by version",[id])).rows)
      register=revise(register,changeSchema.parse(row.payload));
    const ready=register.approved===register.version && register.rows.length===1 && register.rows[0].quote===exerciseText;
    const hold=ready?await qualificationHold(tx,id):"Approve the supplied Alder Lane requirement first.";
    const approvalHold=hold??await qualificationHold(tx,id,true);
    const current=await tx.current();
    const job=async(run:string|null)=>(await db.query("select * from pursuit.jobs where pursuit_id=$1 and run_id=$2",[id,run])).rows[0];
    const before=await job(current.runId);
    if(cmd?.kind==="cancel"){
      if(cmd.run!==current.runId || before?.state!=="review")throw Error("No active review");
      await db.query("update pursuit.jobs set state='canceled' where pursuit_id=$1 and run_id=$2",[id,cmd.run]);
    }else if(cmd){
      const prior=(await db.query(`select run_id,event,detail from pursuit.job_events
        where pursuit_id=$1 and token=$2`,[id,cmd.command])).rows[0];
      const approving=cmd.kind==="approve";
      if(prior){
        if(prior.detail.version!==cmd.version || prior.event!==(approving?"approved":"started") ||
          (approving && prior.run_id!==cmd.run))throw Error("Command conflict");
      }else{
        if(hold || current.version!==cmd.version)throw Error("Refresh the decision");
        let run:string;
        if(approving){
          if(approvalHold || current.runId!==cmd.run || before?.state!=="review" || before.version!==cmd.version ||
            before.config.intake!==register.version)throw Error("No matching checkpoint");
          run=cmd.run;
          await db.query("select pursuit.confirm_checkpoint($1,$2,$3,1,null,null)",[id,current.snapshotId,cmd.command]);
        }else{
          if(before?.state==="review")throw Error("Review already pending");
          run=(await tx.begin()).runId;
          await db.query(`insert into pursuit.jobs(pursuit_id,run_id,command,initial_version,version,config)
            values($1,$2,$3,$4,$4,$5)`,[id,run,cmd.command,cmd.version,{intake:register.version,synthetic:true}]);
        }
        await db.query(`insert into pursuit.job_events(pursuit_id,run_id,token,stage,event,detail) values($1,$2,$3,$4,$5,$6)`,
          [id,run,cmd.command,approving?3:0,approving?"approved":"started",{version:cmd.version}]);
        for(const [engine,result] of stages().slice(approving?3:0,approving?5:3))
          await tx.save({runId:run,commandId:randomUUID(),engine,result,sources:[],inputVersion:(await tx.current()).inputVersion,baseRevision:0});
        await db.query("update pursuit.jobs set state=$3,stage=$4,version=$5 where pursuit_id=$1 and run_id=$2",
          [id,run,approving?"completed":"review",approving?5:3,(await tx.current()).version]);
      }
    }
    const head=await tx.current();
    const last=await job(head.runId);
    const stale=last?.state==="review" && last.version!==head.version;
    return {run:last?.run_id??null,version:head.version,state:last?.state??"idle",saved:last?.stage??0,
      hold,approvalHold:stale?"The strategy changed. Cancel and restart the rehearsal.":approvalHold,intake:register.version,unknown:0,attempts:[],synthetic:true};
  });
}
