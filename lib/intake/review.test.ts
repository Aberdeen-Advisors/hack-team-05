import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyRegister,revise,type Entry,type Source } from "./register";
import { checkIntake,identify,reviewedInput } from "./review";

const file:Source={name:"Brief.txt",edition:"1",priority:1,unit:"line",kind:"RFP",
  digest:"a".repeat(64),restrictions:"Synthetic only",parts:[
    "1. Generic playbooks will be rejected.",
    "8(a) Justify staffing changes or receive a lower score.",
    "Internal background.",
  ]};
const initial=revise(emptyRegister(),{type:"files",files:[file]});
const [a,b]=identify(file);
const first:Entry={type:"entry",source:file.digest,location:1,number:"1",quote:file.parts[0],
  category:"Constraint",consequence:"Rejection",mandatory:"Unknown",workstream:"Strategy",
  target:"",owner:"Hidden owner",deadline:"",slide:"",word:"",evidence:"Hidden evidence",format:"",
  coverage:"Gap",depends:[],reason:""};
const one=revise(initial,first);
const approval={type:"approve" as const,checked:[file.digest]};
test("scanner distinguishes scored conditions, explicit rejection and optional wording",()=>{
  assert.equal(a.consequence,"Rejection");
  assert.equal(b.consequence,"Scoring");
  assert.equal(b.number,"8(a)");
  assert.equal(identify(file).length,2);
  const more=identify({...file,parts:["3.1.  You must submit documentation. Attach the form; Costs are not required."]});
  assert.equal(more.length,3);
  assert.equal(more[0].quote,"3.1.  You must submit documentation.");
  assert.equal(more[2].mandatory,"No");
  assert.equal(more[0].mandatory,"Yes");
});
test("reviews require all decisions and document checks, with reversible exclusions",()=>{
  assert.throws(()=>revise(one,approval),/Resolve/);
  assert.throws(()=>reviewedInput(one),/approval/);
  const exclude={type:"exclude" as const,key:b.key,reason:"Superseded by amendment"};
  const excluded=revise(one,exclude);
  assert.throws(()=>revise(excluded,{...approval,checked:[]}),/each original/);
  const approved=revise(excluded,approval);
  assert.ok(checkIntake(approved).warnings.length);
  const restored=revise(approved,{type:"restore",key:b.key});
  assert.equal(restored.approved,null);
  assert.equal(checkIntake(restored).pending.length,1);
  assert.throws(()=>revise(restored,approval),/Resolve/);
  const invalid=revise(one,{...first,location:b.location,quote:b.quote,number:b.number});
  assert.throws(()=>revise(invalid,approval),/explicit rejection/);
});
test("actual strategy and create messages use only reviewed input, with offline model interception",async()=>{
  const approved=revise(revise(one,{type:"exclude",key:b.key,reason:"Replaced"}),approval);
  const key=require.resolve("ai");
  const original=module.require("ai");
  const network=global.fetch;
  const sent:string[]=[];
  try{
    global.fetch=async()=>{throw Error("Network disabled");};
    require.cache[key]!.exports={...original,streamObject:(args:{messages:unknown})=>{
      sent.push(JSON.stringify(args.messages));return {};
    }};
    const {runStrategize,runCreate}=await import("../engines/run");
    const ctx={workerModel:"fixture/offline",clientName:"Test buyer",reviewed:reviewedInput(approved),
      rfp:{fileName:"before",fullText:"STALE INPUT",charCount:11,jurisdiction:"unknown" as const,
        sections:{requirements:"",timeline:"",termsAndConditions:"",evaluationCriteria:""}}};
    await runStrategize(ctx);
    await runCreate(ctx);
    assert.equal(sent.length,2);
    for(const text of sent){
      assert.match(text,/Generic playbooks will be rejected/);
      assert.match(text,/Test buyer/);
      assert.doesNotMatch(text,/STALE INPUT|Justify staffing changes|Hidden evidence|Hidden owner|Internal background/);
    }
    assert.match(sent[0],/Map win themes/);
    assert.match(sent[1],/Use reviewed wording/);
  }finally{global.fetch=network;require.cache[key]!.exports=original;}
});
