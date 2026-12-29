import {z} from "zod";
import type {ReviewedInput} from "../intake/review";
import {library,type Example} from "./library";

type Need=ReviewedInput["requirements"][number];
export const weights={problem:30,scope:25,industry:15,scale:15,outcome:10,recency:5};
const aliases:Record<string,string>={
  "internal control summaries":"controls report","labor scheduling":"workforce scheduling",
  "enterprise resource planning":"erp modernization","package spend":"packaging cost",
};
const fields=["problem","scope","industry","scale","outcome"] as const;
const normalize=(s:string)=>" "+s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" ";
const key=(e:Example)=>[e.document,e.version,e.chunk].join("/");
export const command=z.strictObject({register:z.int().positive(),sequence:z.int().nonnegative(),
  requirement:z.string().min(1),source:z.string().min(1),action:z.enum(["select","reject","manual","withdraw","link"]),
  fingerprint:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  reason:z.string().trim().min(1).max(500)});
export type Choice=z.infer<typeof command>;
export type Recorded=Choice & {actor:string;time:string};
export function eligible(e:Example,now:number){
  return e.collection==="synthetic-w22" && e.common && e.classification==="training" &&
    e.status==="approved" && e.version===e.current && e.use==="Internal synthetic rehearsal only" &&
    e.verified && !!e.passage.trim() && e.locator==="Paragraph 2" && e.text.split("\n\n")[1]===e.passage &&
    (e.expires===undefined || Date.parse(e.expires)>now);
}
function score(need:Need,e:Example,year:number,expanded:boolean){
  let text=normalize(need.quote);
  if(expanded) for(const [from,to] of Object.entries(aliases)) if(text.includes(normalize(from))) text+=normalize(to);
  const query=text+normalize(need.workstream+" "+need.format+" "+need.deadline);
  const points={problem:0,scope:0,industry:0,scale:0,outcome:0,recency:0};
  const reasons:string[]=[];
  for(const field of fields){
    const hit=e[field].find(tag=>(field==="problem"?text:query).includes(normalize(tag)));
    if(hit && (field!=="outcome" || e.result==="achieved")){
      points[field]=weights[field];reasons.push(field+" · "+hit);
    }
  }
  if(!points.problem) return null;
  points.recency=Math.round(weights.recency/(1+Math.max(0,year-e.year)/5));
  const total=Object.values(points).reduce((a,b)=>a+b,0);
  const limits=[...need.quote.matchAll(/\b\d+\s+(?:(?:business|calendar)\s+)?(?:days?|hours?|weeks?|months?|stores|sites)\b/gi)];
  const mismatch=limits.some(m=>!normalize(e.passage).includes(normalize(m[0])));
  if(mismatch) reasons.push("Timing or scale differs");
  const direct=!mismatch && !!points.scope && e.result==="achieved" && !expanded &&
    !/\b(?:benefits|wages|brand risk|rate card|savings guarantee)\b/i.test(text);
  return {source:key(e),engagement:e.engagement,points,reasons,total,kind:direct?"direct":"adjacent",expanded};
}
export function allowsSynthetic(restrictions:string){
  return /^(?:synthetic only|synthetic training only|internal synthetic rehearsal only|synthetic)$/i.test(restrictions.trim());
}
export function search(input:ReviewedInput,history:Recorded[],examples:readonly Example[]=library,now=Date.now()){
  const removed=new Set(history.filter(h=>h.action==="withdraw").map(h=>h.source.split("/")[0]));
  const current=new Map<string,number>();
  for(const e of examples) current.set(e.document,Math.max(e.current,current.get(e.document)??0));
  const permitted=examples.filter(e=>eligible(e,now) && current.get(e.document)===e.version && !removed.has(e.document));
  const sources=permitted.map(e=>({key:key(e),filename:e.filename,document:e.document,version:e.version,
    chunk:e.chunk,locator:e.locator,passage:e.passage,result:e.result,year:e.year,use:e.use,limitation:e.limitation}));
  let followups=0;
  const year=new Date(now).getUTCFullYear();
  const needs=input.requirements.map(n=>{
    const enabled=allowsSynthetic(n.restrictions);
    function matches(expanded:boolean){
      const list=permitted.map(e=>score(n,e,year,expanded)).filter(m=>m!==null)
        .sort((a,b)=>Number(b.kind==="direct")-Number(a.kind==="direct") || b.total-a.total || a.source.localeCompare(b.source));
      const seen=new Set<string>();
      return list.filter(m=>{
        const doc=m.source.split("/").slice(0,2).join("/");
        if(seen.has(m.engagement)||seen.has(doc)) return false;
        seen.add(m.engagement);seen.add(doc);return true;
      });
    }
    let hits=enabled?matches(false):[];
    let followup=false;
    if(enabled && n.mandatory==="Yes" && !hits.length && followups<2){
      followup=true;followups++;hits=matches(true);
    }
    const prior=history.filter(h=>h.register===input.version && h.requirement===n.id && h.action!=="withdraw");
    const latest=new Map(prior.map(h=>[h.source,h]));
    const decisions=[...latest.values()].map(d=>{
      const citation=enabled && sources.find(s=>s.key===d.source);
      if(!citation) return {action:"unavailable" as const,claim:n.id+"-"+d.sequence};
      return {action:d.action,claim:n.id+"-"+d.sequence,source:d.source,reason:d.reason,
        verifier:d.actor,time:d.time};
    });
    const available=hits.filter(m=>latest.get(m.source)?.action!=="reject");
    return {id:n.id,workstream:n.workstream,enabled,followup,hits,decisions,
      gap:!available.some(m=>m.kind==="direct"),empty:!available.length};
  });
  // An owner's explicit link applies only to this register revision. Never
  // promote a legacy shortlist, a manual choice or a merely adjacent hit.
  const links:Record<string,string[]>={};
  for(const n of needs){
    const selected=n.decisions.flatMap(d=>d.action==="link" &&
      n.hits.some(h=>h.kind==="direct" && h.source===d.source) ? [d.source] : []);
    if(selected.length)links[n.id]=selected;
  }
  return {register:input.version,sequence:history.length,needs,followups,links,
    sources:needs.some(n=>n.enabled)?sources:[]};
}
export type Results=ReturnType<typeof search>;
// Store only aggregate query outcomes and requirement IDs with review events.
export function coverage(view:Results){
  return {register:view.register,followups:view.followups,rows:view.needs.map(n=>({
    requirement:n.id,expanded:n.followup,enabled:n.enabled,
    direct:n.hits.filter(h=>h.kind==="direct").length,adjacent:n.hits.filter(h=>h.kind==="adjacent").length,
    gap:n.gap,empty:n.empty,
  }))};
}
export function validate(view:Results,d:Choice){
  const row=view.needs.find(n=>n.id===d.requirement);
  if(!row?.enabled || d.sequence!==view.sequence || d.register!==view.register ||
      !view.sources.some(s=>s.key===d.source)) throw Error("Reload the current authorized library.");
  if(d.action==="link" && (!d.fingerprint || !row.hits.some(h=>h.source===d.source && h.kind==="direct")))
    throw Error("Open a current direct match before linking.");
  if(d.action==="select" && !row.hits.some(h=>h.source===d.source))
    throw Error("Use manual review for a source outside the recommendations.");
}
export function openSource(view:Results,requirement:string,source:string,examples:readonly Example[]=library,now=Date.now()){
  if(!view.needs.some(n=>n.id===requirement && n.enabled) || !view.sources.some(s=>s.key===source))
    throw Error("Unavailable");
  const old=view.sources.find(s=>s.key===source);
  const e=examples.find(item=>key(item)===source && eligible(item,now) &&
    old?.passage===item.passage && old.filename===item.filename &&
    !examples.some(other=>other.document===item.document && other.current>item.version));
  if(!e) throw Error("Unavailable");
  return {key:source,text:e.text};
}
