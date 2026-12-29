import { checkIntake,reviewedInput } from "./review";
import { z } from "zod";

const text = z.string().trim().max(500);
const required = text.min(1);
export const kinds = ["RFP","Appendix","Addendum"] as const;
export const categories = ["Requirement","Contractual deliverable","Activity","Evaluation criterion","Constraint"] as const;
export const sourceSchema = z.strictObject({
  name:required, edition:required, kind:z.enum(kinds), priority:z.int().min(1).max(999),
  restrictions:required, digest:z.string().regex(/^[a-f0-9]{64}$/),
  unit:z.enum(["page","paragraph","line"]), parts:z.array(z.string()).min(1).max(20000),
});
export const entrySchema = z.strictObject({
  type:z.literal("entry"), target:text, source:required, location:z.int().positive(),end:z.int().positive().optional(),
  number:text, quote:z.string().trim().min(1).max(10000), category:z.enum(categories),
  consequence:z.enum(["Unspecified","Scoring","Rejection"]), mandatory:z.enum(["Unknown","Yes","No"]),
  workstream:required, owner:text, deadline:text, format:text, word:text, slide:text, evidence:text,
  coverage:z.enum(["Gap","Partial","Covered"]), depends:z.array(required).max(100), reason:text,
});
const exclude=z.strictObject({type:z.literal("exclude"),key:required,reason:required});
export const reviewCommand=z.discriminatedUnion("type",[
  entrySchema,exclude,z.strictObject({type:z.literal("restore"),key:required}),
  z.strictObject({type:z.literal("approve"),checked:z.array(required).max(25)}),
]);
export const changeSchema = z.discriminatedUnion("type",[
  z.strictObject({type:z.literal("files"),files:z.array(sourceSchema).min(1).max(12)}),
  ...reviewCommand.options,
]);
export type Source = z.infer<typeof sourceSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Change = z.infer<typeof changeSchema>;
type Row = Entry & {id:string; revision:number; needsReview:boolean};
export type Register = {
  approved:number|null; exclusions:z.infer<typeof exclude>[];
  version:number; files:Source[]; rows:Row[];
  history:{row:Row; affected:string[]; streams:string[]}[];
};
export const emptyRegister = ():Register=>({approved:null,exclusions:[],version:0,files:[],rows:[],history:[]});
export class ReviewError extends Error {}
function check(ok:unknown,message:string): asserts ok {
  if (!ok) throw new ReviewError(message);
}
export function revise(state:Register,change:Change):Register {
  const version=state.version+1;
  if(change.type==="approve" && state.approved) throw new ReviewError("Already approved.");
  state={...state,approved:null};
  if(change.type==="approve"){
    const report=checkIntake(state);
    check(!report.blockers.length,report.blockers[0]??"Review incomplete.");
    check(state.files.every(f=>change.checked.includes(f.digest)),"Confirm each original source.");
    const snapshot={...state,version,approved:version};
    check(JSON.stringify(reviewedInput(snapshot)).length<=68000,"Reviewed input exceeds the local generation limit. Narrow the scope without dropping obligations.");
    return snapshot;
  }
  if(change.type==="exclude"){
    check(checkIntake(state).pending.some(c=>c.key===change.key),"Suggestion changed.");
    return {...state,version,exclusions:[...state.exclusions,change]};
  }
  if(change.type==="restore"){
    check(state.exclusions.some(c=>c.key===change.key),"Exclusion missing.");
    return {...state,version,exclusions:state.exclusions.filter(c=>c.key!==change.key)};
  }
  if(change.type==="files"){
    const files=[...state.files,...change.files];
    check(files.length<=25 && files.reduce((n,f)=>n+f.parts.join("\n").length,0)<=500000,
      "Split the package. Limit is 25 files and 500,000 extracted characters.");
    check(new Set(files.map(f=>f.digest)).size===files.length,"This file is already registered.");
    check(new Set(files.map(f=>JSON.stringify([f.name.toLowerCase(),f.edition.toLowerCase()]))).size===files.length,
      "Give each revision of a file a distinct version.");
    return {...state,version,files};
  }
  const row=change;
  const file=state.files.find(f=>f.digest===row.source);
  check(file,"Choose a registered file.");
  const end=row.end??row.location;
  check(end>=row.location && end<=file.parts.length,"Invalid citation range.");
  const part=file.parts.slice(row.location-1,end).join("\n");
  if(end>row.location){
    const at=part.indexOf(row.quote);
    check(at>=0 && at<file.parts[row.location-1].length && at+row.quote.length>part.length-file.parts[end-1].length,
      "The quote must span both ends of the citation.");
  }
  check(part?.includes(row.quote),"Quote must match the selected location.");
  const offset=part.indexOf(row.number);
  const adjacent=(i:number)=>/[\p{L}\p{N}]/u.test(part[i]??"");
  check(!row.number || (offset>=0 && !adjacent(offset-1) && !adjacent(offset+row.number.length)),"Original ID must appear in the selected passage.");
  const prior=state.rows.find(r=>r.id===row.target);
  check(!row.target || prior,"Missing replacement target.");
  const id=prior?.id ?? "R"+(state.rows.length+1);
  const repeated=state.rows.some(r=>r.id!==id && row.number && r.number===row.number);
  check(!repeated || row.reason,"Repeated source ID. Explain why it is separate or select the row to replace.");
  check(!prior || row.reason,"Explain the correction or addendum.");
  if(prior && prior.source!==row.source){
    const previous=state.files.find(f=>f.digest===prior.source)!;
    check(file.priority>previous.priority,"Conflicting precedence. Only a higher priority source can replace this row.");
  }
  check(!prior || prior.category!=="Contractual deliverable" || row.category!=="Activity",
    "Keep a contractual deliverable separate from its activities.");
  check(row.coverage!=="Covered" || row.evidence,"Record supporting evidence before marking covered.");
  const impacted=new Set([id]);
  for(let n=0;n<state.rows.length;n++){
    const size=impacted.size;
    for(const r of state.rows) if(r.depends.some(d=>impacted.has(d))) impacted.add(r.id);
    if(size===impacted.size) break;
  }
  for(const d of row.depends) check(!impacted.has(d) && state.rows.some(r=>r.id===d),
    "Dependency is missing or circular.");
  const changed=!!prior && (["source","location","end","quote","number","consequence","mandatory","category",
    "workstream","deadline","format","word","slide","evidence","depends"] as const)
    .some(k=>JSON.stringify(prior[k])!==JSON.stringify(row[k]));
  const updated:Row={...row,id,revision:(prior?.revision??0)+1,needsReview:changed};
  const affected=changed?state.rows.filter(r=>impacted.has(r.id)):[];
  const rows=state.rows.map(r=>r.id===id?updated:
    changed && impacted.has(r.id)?{...r,needsReview:true}:r);
  if(!prior) rows.push(updated);
  const streams=[...new Set([row.workstream,...affected.map(r=>r.workstream)])];
  return {...state,rows,version,history:[...state.history,{row:updated,streams,affected:affected.map(r=>r.id)}]};
}
