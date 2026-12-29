import {test} from "node:test";
import assert from "node:assert/strict";
import {traceRequirements,type Clause} from "./requirements";

// Invented language for intake tests only. No original buyer documents.
const pages = new Map([
  ["RFP",["1. Generic playbooks will be rejected.","8(a). Missing rationale reduces the score."]],
  ["Appendix",["8(a). Attach the pricing sheet."]],
  ["Addendum 1",["2. Justify staffing changes or receive a lower score."]],
]);
const rows:Clause[] = [
  {id:"R1",source:{file:"RFP",page:1,number:"1",quote:"Generic playbooks will be rejected."},
    consequence:"rejection",workstreams:["Strategy"]},
  {id:"R2",source:{file:"RFP",page:2,number:"8(a)",quote:"Missing rationale reduces the score."},
    consequence:"scoring",workstreams:["Operations"]},
  {id:"A1",source:{file:"Appendix",page:1,number:"8(a)",quote:"Attach the pricing sheet."},
    consequence:"unspecified",workstreams:["Pricing"]},
  {id:"D1",replaces:"R2",source:{file:"Addendum 1",page:1,number:"2",
    quote:"Justify staffing changes or receive a lower score."},
    consequence:"scoring",workstreams:["Staffing"]},
];

test("explicit addendum preserves numbering, citations and independent penalty types",()=>{
  const {history,current,changes}=traceRequirements(pages,rows);
  assert.deepEqual([...current.keys()],["R1","A1","D1"]);
  assert.equal(history.get("R2")?.source.number,"8(a)");
  assert.equal(current.get("A1")?.source.file,"Appendix");
  assert.equal(current.get("R1")?.consequence,"rejection");
  assert.equal(current.get("D1")?.consequence,"scoring");
  assert.deepEqual(changes,[{previous:"R2",replacement:"D1",review:["Operations","Staffing"]}]);
});
test("stale targets, conflicting IDs and unsupported quotations require review",()=>{
  assert.throws(()=>traceRequirements(pages,[...rows,{...rows[3],id:"D2"}]),/conflicting/);
  assert.throws(()=>traceRequirements(pages,[...rows,rows[0]]),/Duplicate/);
  assert.throws(()=>traceRequirements(pages,[{...rows[1],source:{...rows[1].source,page:1}}]),/missing/);
  assert.throws(()=>traceRequirements(pages,[{...rows[1],source:{...rows[1].source,quote:"Rejected."}}]),/missing/);
});
