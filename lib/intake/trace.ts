import {z} from "zod";
import {passageIssues} from "./obligations";
import {reviewedInput} from "./review";
import type {Register} from "./register";

const proposal=z.object({draftSections:z.object({executiveSummary:z.string(),ourUnderstanding:z.string(),
  proposedApproach:z.string()}),whyAberdeen:z.string()});
export const decision=z.strictObject({
  version:z.string().min(1),register:z.int().positive(),sequence:z.int().nonnegative(),
  row:z.string().min(1),passage:z.string(),reason:z.string().trim().min(1).max(500),
});
export type Decision=z.infer<typeof decision>;
export type Trace={version:string;register:number;sequence:number;passages:{key:string;section:string;text:string}[];
  links:{id:string;suggested:string[];decision?:Decision;flags:Record<string,string[]>}[]};

function terms(s:string){
  return new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g)??[])
    .filter(w=>!["the","and","for","our","are","will","shall","must","provide","that","with","from","this","their","they","has","have","required","submit","include","within","ensure"].includes(w)));
}
export function traceProposal(state:Register,version:string,draft:unknown,decisions:Decision[]):Trace{
  const input=reviewedInput(state);
  const {draftSections,whyAberdeen}=proposal.parse(draft);
  const passages=Object.entries({...draftSections,whyAberdeen}).flatMap(([section,body])=>
    body.split(/\n+/).map((p,i)=>({key:section+"/"+i,section,text:p.trim()})).filter(p=>p.text));
  const indexed=passages.map(p=>({...p,words:terms(p.text)}));
  const active=decisions.filter(d=>d.version===version && d.register===input.version);
  const links=state.rows.map(r=>{
    const tokens=terms(r.quote);
    const results=indexed.map(p=>{
      const hits=[...tokens].filter(t=>p.words.has(t)).length;
      return {key:p.key,hits,score:hits/Math.sqrt(tokens.size*Math.max(1,p.words.size))};
    }).filter(p=>p.hits>=2 && p.score>=0.2).sort((a,b)=>b.score-a.score);
    const selected=active.filter(d=>d.row===r.id).at(-1);
    const suggested=results.slice(0,3).map(p=>p.key);
    const flags=Object.fromEntries(passages.filter(p=>suggested.includes(p.key)||p.key===selected?.passage)
      .map(p=>[p.key,passageIssues(r,p.text)]));
    return {id:r.id,suggested,decision:selected,flags};
  });
  return {version,register:input.version,sequence:active.length,passages,links};
}
export function validateDecision(state:Register,trace:Trace,d:Decision){
  if(d.version!==trace.version || d.register!==trace.register || d.sequence!==trace.sequence)
    throw Error("Review has changed. Reload the proposal.");
  const row=state.rows.find(r=>r.id===d.row);
  if(!row) throw Error("Unknown requirement.");
  if(!d.passage) return;
  const p=trace.passages.find(p=>p.key===d.passage);
  if(!p) throw Error("Unknown passage.");
  const issues=passageIssues(row,p.text);
  if(issues.length) throw Error(issues.join(" "));
}
