import {test} from "node:test";
import assert from "node:assert/strict";
import {guidance,type Facts} from "./guide";

const facts:Facts={approved:true,decision:"Bid",stale:false,blockers:[],warnings:[],proof:[],trace:[],
  current:true,complete:true,strategyValid:true,state:"completed",saved:5};
const read=(patch:Partial<Facts>)=>guidance({...facts,...patch},"2027-01-01");

test("a new or stale pursuit cannot inherit readiness",()=>{
  for(const patch of [{decision:undefined},{stale:true}]){
    assert.equal(read(patch).actions[0].to,"Qualification");
    assert.equal(read(patch).strategy,"Inputs required");
  }
  assert.equal(read({approved:false,blockers:["Check R2"]}).actions[0].title,"Check R2");
});
test("no-bid pauses guidance without hiding an uncertain attempt",()=>{
  const paused=read({decision:"No-bid",proof:["R2"]});
  assert.equal(paused.actions.length,1);assert.equal(paused.proposal,"Paused");
  assert.match(read({decision:"No-bid",state:"uncertain"}).actions[0].title,/unconfirmed/);
});
test("the lead owns a dated condition while the owner controls continuation",()=>{
  for(const [due,label] of [["2026-12-31","Overdue"],["2027-01-01","Due today"],["2027-01-02","Due"]]){
    const view=read({decision:"Bid with conditions",condition:{lead:"Delivery",task:"Verify",due}});
    assert.equal(view.actions[0].timing,label);assert.equal(view.actions[0].lead,"Delivery");
    assert.equal(view.actions[1].lead,"Pursuit owner");assert.match(view.strategy,/paused/);
  }
});
test("progress, strategy review and a superseded draft are distinct",()=>{
  assert.equal(read({complete:false,strategyValid:false,state:"running"}).strategy,"In progress");
  assert.equal(read({complete:false,strategyValid:false,state:"review"}).strategy,"Awaiting owner approval");
  assert.equal(read({current:false}).proposal,"Awaiting current strategy");
});
test("evidence, coverage and trace gaps route to separate reviews",()=>{
  const view=read({proof:["R1"],warnings:["R2"],trace:["R3"]});
  assert.equal(view.proposal,"Review gaps");
  assert.deepEqual(view.actions.map(a=>a.to),["Evidence","Requirements","Review"]);
  assert.equal(read({}).proposal,"Ready for internal review");
  assert.equal(read({}).actions[0].to,"Proposal");
});
