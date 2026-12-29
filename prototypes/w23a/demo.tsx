import {createRoot} from 'react-dom/client';
import {Desk} from './workspace';
import {traceProposal,validateDecision,decision,type Decision} from '../../lib/intake/trace';
import type {Recorded} from '../../lib/synthetic/search';
declare const BRAND_LOGO:string;
import {emptyRegister,revise,entrySchema,sourceSchema} from '../../lib/intake/register';
import {search,openSource,validate,command} from '../../lib/synthetic/search';
import {reviewedInput} from '../../lib/intake/review';
const files=sourceSchema.array().parse([
 ['RFP','Brief.txt',['4.2 The contractor shall deliver a controls report within 5 business days.','8(a) Justify staffing changes and benefits or receive a lower score.']],
 ['Appendix','Pricing.txt',['8(a) Attach a rate card.']]
].map(([kind,name,parts],i)=>({name,kind,parts,unit:'line',edition:'v1',priority:i+1,digest:String(i+1).repeat(64),restrictions:'Synthetic training only'})));
let state=revise(emptyRegister(),{type:'files',files});
for(const [file,location,number,category,consequence,workstream,depends] of [
  [0,1,'4.2','Contractual deliverable','Unspecified','Controls',[]],
  [0,2,'8(a)','Evaluation criterion','Scoring','Operations',[]],
  [1,1,'8(a)','Requirement','Unspecified','Pricing',[]],

] as const){
 const f=files[file];
 state=revise(state,entrySchema.parse({type:'entry',target:'',source:f.digest,location,number,quote:f.parts[location-1],
 category,consequence,mandatory:file===0&&location===1?'Yes':'Unknown',owner:'Proposal lead',format:'',workstream,deadline:file===0&&location===1?'5 business days':'',word:'Approach',slide:'',evidence:'',coverage:'Gap',
 depends,reason:file===1 && number?'Independent pricing appendix':''}));
}
state=revise(state,{type:'approve',checked:files.map(f=>f.digest)});
const approved=state.version;
const draft={draftSections:{executiveSummary:'We will discuss the controls report within 5 business days.',
ourUnderstanding:'Staffing changes that lack justification will result in disqualification.',
proposedApproach:'Our lead will deliver the controls report within 5 business days.'},whyAberdeen:'Our team works alongside client leads.'};
const reviews:Decision[]=[];
const choices:Recorded[]=[];
const input=reviewedInput(state);
function update(){
  window.dispatchEvent(new CustomEvent("demo-progress",{detail:{
    evidence:search(input,choices).needs.flatMap(n=>n.decisions).filter(d=>d.action!=="unavailable").length,
    review:new Set(reviews.map(r=>r.row)).size
  }}));
}
window.fetch=async(resource,opts={})=>{
 const url=String(resource);
 try{
  if(url.endsWith('/trace')){
    if(state.approved!==approved) throw Error('Refresh the demo to restore the sample draft.');
    const view=()=>traceProposal(state,'Demo',draft,reviews);
    if(opts.body){
      const d=decision.parse(JSON.parse(String(opts.body)));
      validateDecision(state,view(),d);reviews.push(d);update();
    }
    return Response.json(view());
  }
   const query=new URL(url,"https://fixture.invalid/").searchParams;
   const view=()=>search(input,choices);
   if(query.has("source"))return Response.json(openSource(view(),query.get("requirement")!,query.get("source")!));
   if(opts.body){
     const d=command.parse(JSON.parse(String(opts.body)));
     validate(view(),d);
     choices.push({...d,actor:"Demo reviewer",time:new Date().toISOString()});update();
   }
   return Response.json(view());
 }catch{ return Response.json({error:"Review the current sample and try again."},{status:422});}
};
const sections={"Executive summary":draft.draftSections.executiveSummary,"Our understanding":draft.draftSections.ourUnderstanding,
 "Proposed approach":draft.draftSections.proposedApproach,"Why Aberdeen":draft.whyAberdeen};
createRoot(document.querySelector("#root")!).render(<Desk data={state} draft={sections} logo={BRAND_LOGO}/>);
