import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Document,Table,TableCell,TableRow,Paragraph,Packer} from "docx";
import {extractSource} from "./files";
import {contractIssues,passageIssues} from "./obligations";
import {emptyRegister,revise,type Entry} from "./register";
import {identify,checkIntake,reviewedInput} from "./review";
import {traceProposal,validateDecision} from "./trace";

const meta={kind:"RFP" as const,edition:"1",priority:1,restrictions:"Synthetic only"};
const parts=["4.2(a) The contractor shall deliver a controls report","within 5 business days."];
const file={...meta,name:"Agreement.txt",digest:"b".repeat(64),parts,unit:"line" as const};
const initial=revise(emptyRegister(),{type:"files",files:[file]});
const entry:Entry={type:"entry",source:file.digest,location:1,end:2,number:"4.2(a)",quote:parts.join("\n"),
  category:"Contractual deliverable",consequence:"Unspecified",mandatory:"Yes",workstream:"Controls",
  target:"",owner:"Lead",deadline:"5 business days",slide:"3",word:"Approach",evidence:"",format:"PDF",
  coverage:"Gap",depends:[],reason:""};
const state=revise(initial,entry);
const approval={type:"approve" as const,checked:[file.digest]};
test("multi-location citations preserve exact wording and both boundaries",()=>{
  assert.equal(checkIntake(state).pending.length,0);
  assert.equal(reviewedInput(revise(state,approval)).requirements[0].location,"line 1–2");
  assert.throws(()=>revise(initial,{...entry,quote:parts[0]}),/span/);
  assert.throws(()=>revise(initial,{...entry,end:3}),/range/);
});
test("contractual output requires ownership, status and consistent timing",()=>{
  assert.equal(identify(file)[0].category,"Contractual deliverable");
  for(const bad of [{owner:""},{mandatory:"No" as const},{deadline:"15 business days"},
    {deadline:""},{category:"Activity" as const}]){
    assert.throws(()=>revise(revise(initial,{...entry,...bad}),approval));
  }
  assert.ok(contractIssues({...entry,quote:"The supplier shall not share credentials."}).length);
  assert.ok(passageIssues({...entry,quote:"The supplier shall not share credentials."},"We share credentials.").length);
});
test("proposal flags weaker promises, changed timing, invented pricing and scoring penalties",()=>{
  for(const sentence of ["We will discuss controls within 5 business days.",
    "We will deliver a controls report in 15 business days.",
    "We will not deliver a controls report in 5 business days.",
    "We deliver in 5 business days for $200."]){
    assert.ok(passageIssues(entry,sentence).length);
  }
  assert.ok(passageIssues({...entry,category:"Evaluation criterion",consequence:"Scoring",
    quote:"Omission reduces the score."},"Omission means disqualification.").length);
});
test("suggestion, manual confirmation, gap and superseded proposal are distinct",()=>{
  const approved=revise(state,approval);
  const draft={draftSections:{executiveSummary:"We discuss the controls report.",
    ourUnderstanding:"Operational context.",proposedApproach:"We deliver findings in 5 business days."},whyAberdeen:"Team"};
  const report=traceProposal(approved,"v1",draft,[]);
  assert.equal(report.links[0].decision,undefined);
  assert.ok(report.links[0].suggested.includes("executiveSummary/0"));
  const d={register:approved.version,version:"v1",sequence:0,row:"R1",passage:"proposedApproach/0",reason:"Verified"};
  validateDecision(approved,report,d);
  assert.throws(()=>validateDecision(approved,report,{...d,passage:"executiveSummary/0"}),/Activity/);
  assert.throws(()=>validateDecision(approved,report,{...d,passage:"fake"}),/Unknown/);
  assert.throws(()=>validateDecision(approved,report,{...d,sequence:1}),/changed/);
  assert.equal(traceProposal(approved,"v1",draft,[d]).links[0].decision?.reason,"Verified");
  assert.equal(traceProposal(approved,"v2",draft,[d]).links[0].decision,undefined);
  validateDecision(approved,report,{...d,passage:""});
});
test("Word table with split obligation retains adjacent cells for range review",async()=>{
  const cells=parts.map(s=>new TableCell({children:[new Paragraph(s)]}));
  const doc=new Document({sections:[{children:[new Table({rows:[new TableRow({children:cells})]})]}]});
  const source=await extractSource(new File([new Uint8Array(await Packer.toBuffer(doc))],"Terms.docx"),meta);
  assert.deepEqual(source.parts.map(s=>s.trim()).filter(Boolean),parts);
  assert.equal(identify(source)[0].category,"Contractual deliverable");
});
for(const name of ["cascadia-outdoor-brands","sonora-iced-tea","wayfarer-market"]){
  test(name+" original synthetic five-page brief preserves citations",async()=>{
    const pdf=readFileSync("reference/mock-rfps/"+name+"-rfp.pdf");
    const f=await extractSource(new File([new Uint8Array(pdf)],name+".pdf"),meta);
    const found=identify(f);
    assert.equal(f.parts.length,5);
    assert.ok(found.length>=10);
    assert.ok(found.every(c=>f.parts[c.location-1].includes(c.quote)));
    console.log(name,found.length,"candidate passages");
    if(name==="wayfarer-market"){
      const scoring=found.find(c=>c.quote.includes("score lower"));
      assert.equal(scoring?.location,5);
      assert.equal(scoring?.consequence,"Scoring");
      assert.match(scoring!.quote,/reduces crew wages/);
      const rejected=found.find(c=>c.quote.includes("playbook will be rejected"));
      assert.equal(rejected?.consequence,"Rejection");
      assert.match(rejected!.quote,/generic/);
    }
  });
}
