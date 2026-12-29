import assert from "node:assert/strict";
import {test} from "node:test";
import type {ReviewedInput} from "../intake/review";
import {library} from "./library";
import {search,validate,command,weights,openSource,type Recorded} from "./search";

const now=Date.UTC(2026,11,28);
function make(...quotes:string[]):ReviewedInput{
  return {version:5,requirements:quotes.map((quote,i)=>({
    id:"R"+(i+1),revision:1,source:"Test",edition:"1",priority:1,restrictions:"Synthetic only",location:"line 1",
    number:"",quote,category:"Requirement",mandatory:"Yes",consequence:"Unspecified",workstream:"Stream "+i,
    deadline:"",format:"",depends:[],coverage:"Gap",word:"",slide:""}))};
}
const req=make("Deliver the retail controls report for 12 stores within 5 business days.",
  "Justify staffing changes and benefits.","Attach a rate card.");
const view=search(req,[],library,now);
const choice:Recorded={sequence:0,register:5,source:"SYN-01/1/p2",requirement:"R1",action:"select",
  actor:"fixture",time:new Date(now).toISOString(),reason:"Verified scope"};
test("blueprint weights, direct versus adjacent, missing support and target distinction",()=>{
  assert.deepEqual(weights,{problem:30,scope:25,industry:15,scale:15,outcome:10,recency:5});
  const [a,b,c]=view.needs;
  assert.deepEqual(a.hits.map(m=>m.kind),["direct","adjacent"]);
  assert.equal(a.hits[0].total,99);
  assert.equal(a.hits[1].points.outcome,0);
  assert.equal(view.sources.find(s=>s.key===a.hits[1].source)?.result,"target");
  assert.equal(b.hits[0].kind,"adjacent");
  assert.ok(b.gap && c.empty);
  assert.equal(view.followups,1);
  assert.ok(search(make("Deliver controls report within 2 business days."),[]).needs[0].gap);
});
test("deduplicate by engagement or document and keep an older relevant case",()=>{
  const copies=[{...library[0],document:"SYN-COPY"},{...library[0],chunk:"p3",engagement:"copy"}];
  const a=search(req,[],[library[0],...copies],now);
  assert.equal(a.needs[0].hits.length,1);
  const old=search(make("ERP modernization for outdoor retail inventory interfaces"),[],library,now);
  assert.equal(old.needs[0].hits[0].source,"SYN-04/1/p2");
});
test("follow-up budget is deterministic and excludes optional gaps",()=>{
  const r=make("Enterprise resource planning inventory","Missing certification","Unusual requirement","Package spend","Other");
  r.requirements[1].mandatory="No";
  const a=search(r,[]);
  assert.deepEqual(a.needs.map(n=>n.followup),[true,false,true,false,false]);
  assert.ok(a.needs[0].hits[0].expanded && a.needs[0].gap);
});
test("filter access, use, expiry, uncertain extraction and stale versions before disclosing text",()=>{
  for(const patch of [{collection:"armory"},{common:false},{status:"withdrawn"},{classification:"restricted"},
      {verified:false},{use:"private"},{expires:"invalid"},{expires:new Date(now).toISOString()},
      {current:2},{text:"different"},{locator:"uncertain"}]){
    const cases=[{...library[0],...patch}];
    const r=search(req,[choice],cases,now);
    assert.equal(r.sources.length,0);
    assert.doesNotMatch(JSON.stringify(r),/Willow Quay|Verified scope|SYN-01/);
    assert.throws(()=>openSource(view,"R1",choice.source,cases,now));
  }
  const restricted=make("controls report");
  restricted.requirements[0].restrictions="No permission";
  assert.equal(search(restricted,[]).sources.length,0);
  const v2={...library[0],version:2,current:2};
  assert.throws(()=>openSource(view,"R1",choice.source,[...library,v2],now));
  assert.equal(search(req,[choice],[...library,v2],now).needs[0].decisions[0].action,"unavailable");
});
test("reject, manual fallback, withdrawal and changed intake preserve decision boundaries",()=>{
  const manual={...choice,requirement:"R3",source:"SYN-05/1/p2",action:"manual" as const,sequence:1};
  assert.throws(()=>validate(view,{...manual,action:"select",sequence:0}));
  validate(view,{...manual,sequence:0});
  const {actor,time,...payload}=choice;
  assert.ok(actor && time);
  assert.throws(()=>command.parse({...payload,actor:"override"}));
  const rejected=search(req,[{...choice,action:"reject"}]);
  assert.ok(rejected.needs[0].gap);
  const after=search(req,[choice,manual,{...choice,sequence:2,action:"withdraw"}]);
  assert.throws(()=>openSource(after,"R1",choice.source));
  assert.equal(after.needs[0].decisions[0].action,"unavailable");
  assert.equal(after.needs[2].decisions[0].action,"manual");
  assert.ok(after.needs[2].gap);
  assert.throws(()=>validate(after,choice));
  assert.equal(search({...req,version:6},[choice]).needs[0].decisions.length,0);
});

test("only current direct links supply internal support",()=>{
  const link={...choice,action:"link" as const,fingerprint:"a".repeat(64)};
  validate(view,link);
  assert.throws(()=>validate(view,{...link,fingerprint:undefined}));
  assert.throws(()=>validate(view,{...link,requirement:"R2",source:view.needs[1].hits[0].source}));
  assert.deepEqual(search(req,[link],library,now).links,{R1:[link.source]});
  assert.deepEqual(search({...req,version:6},[link],library,now).links,{});
  for(const action of ["manual","select","reject","withdraw"] as const){
    assert.deepEqual(search(req,[link,{...link,action,sequence:1}],library,now).links,{});
  }
});
