import test from "node:test";
import assert from "node:assert/strict";
import {reconcileRisks} from "./consequences";
import {prepareExport} from "../export/claims";
import type {OpportunityBrief} from "./schemas";

const terms="reducing crew wages, benefits, or staffing ratios, or relying primarily on a loyalty program or mainstream advertising, must be explicitly justified against brand risk or will score lower";
const risk="Non-negotiable: recommendations "+terms+" - any such lever proposed without justification risks disqualification on the highest-weighted criterion (30%)";
const criterion="Understanding of Brand & Crew Culture";
const requirement="Non-negotiable: any recommendation that reduces crew wages, benefits, or staffing ratios, or that relies primarily on a loyalty program or mainstream advertising, must be explicitly justified against brand risk or will score lower on "+criterion;
const rejection="A generic retail playbook will be rejected outright.";
const brief={risksAndConstraints:[risk,rejection],requirements:[{id:"R24",requirement}],
  evaluationCriteria:[criterion+" - 30%"]} as OpportunityBrief;

test("Wayfarer scoring stays separate from rejection in the export copy",()=>{
  const result=prepareExport({understand:brief}).understand!;
  assert.match(result.risksAndConstraints[0],/score lower on Understanding of Brand & Crew Culture \(30%\)\./);
  assert.doesNotMatch(result.risksAndConstraints[0],/disqualif|reject/i);
  assert.equal(result.risksAndConstraints[1],rejection);
  assert.equal(brief.risksAndConstraints[0],risk);
  assert.deepEqual(reconcileRisks(result),result.risksAndConstraints);
});
test("do not overwrite explicit consequences, unrelated rows or ambiguous matches",()=>{
  for(const rows of [[],[requirement,requirement],[requirement+" or be rejected"],["Late reports will score lower"]]){
    const requirements=rows.map(requirement=>({...brief.requirements[0],requirement}));
    assert.deepEqual(reconcileRisks({...brief,requirements}),brief.risksAndConstraints);
  }
  assert.doesNotMatch(reconcileRisks({...brief,evaluationCriteria:[]})[0],/30%/);
});
