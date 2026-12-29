import {test} from "node:test";
import assert from "node:assert/strict";
import {example,assess,missing} from "./qualification";

function clear(){
 const a=example();
 a.ratings.forEach(r=>{r.status="Confirmed";r.note="Reviewed";});
 a.reason="Verified with buyer";
 return a;
}
test("sample highlights budget, proof and staffing while leaving fit independent",()=>{
 const a=example();
 assert.equal(assess(a).issues.length,3);
 assert.equal(assess(a).recommendation,"Bid with conditions");
 assert.equal(assess(a).fit,"ICP-aligned");
 assert.ok(missing(a,"Bid with conditions"));
 a.reason="Review at sponsor meeting";
 assert.equal(missing(a,"Bid with conditions"),"");
 assert.ok(missing(a,"Bid"));
 a.owner="";
 assert.ok(missing(a,"Bid with conditions"));
});
test("impossible eligibility takes precedence over client attractiveness",()=>{
 const a=clear();
 assert.equal(assess(a).recommendation,"Bid");
 a.ratings[0].status="Failed";
 assert.equal(assess(a).recommendation,"No-bid");
 assert.ok(missing(a,"Bid with conditions"));
 assert.equal(missing(a,"No-bid"),"");
});
test("core gaps, minority ownership and role reframing remain distinct",()=>{
 const a=clear();
 a.scopes[0].role="Core gap";
 assert.equal(assess(a).recommendation,"No-bid");
 a.scopes[0].role="Exclude peripheral";
 a.scopes[1].role="Named partner";
 assert.equal(assess(a).recommendation,"No-bid");
 a.scopes[1].detail="Fictional partner";
 assert.equal(assess(a).recommendation,"Bid with conditions");
 assert.ok(missing(a,"Bid with conditions"));
 a.scopes[0].detail="No licensing";
 a.scopes[1].role="Reframe role";
 assert.equal(missing(a,"Bid with conditions"),"");
});
test("portfolio target cannot disqualify an exception with a rationale",()=>{
 const a=clear();
 a.industry="Other";
 assert.equal(assess(a).fit,"Opportunistic");
 assert.ok(missing(a,"Bid"));
 a.exception="Entry into adjacent training market";
 assert.equal(assess(a).recommendation,"Bid");
 a.ratings[3].note="";
 assert.ok(missing(a,"Bid"));
});
