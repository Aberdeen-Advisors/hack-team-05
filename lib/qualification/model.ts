export const industries=["Private equity","Technology","Healthcare","Retail","CPG","Telecom","Other","Unconfirmed"];
export const checks=[
 ["Eligibility","All mandatory terms can be met"],
 ["Client size","Within the target size band"],
 ["Strategic initiative","Visible modernization or transformation priority"],
 ["Executive sponsor","An accountable executive is engaged"],
 ["Financial fit","Economics meet the firm's goals"],
 ["Budget authority","Decision maker can authorize spend within 90 days"],
 ["Governance","Buyer will track outcomes and benefits"],
 ["Relationship","Relevant access to the buying team"],
 ["Competitive position","A reason to choose Aberdeen over alternatives"],
 ["Relevant experience","A close credential can be verified"],
 ["Delivery capacity","Named team can meet the timeline"],
] as const;
export const roles=["Aberdeen","Named partner","Exclude peripheral","Core gap","Reframe role","Unconfirmed"];
export const answers=["Confirmed","Open","Failed"] as const;
export const outcomes=["Bid","Bid with conditions","No-bid"] as const;
export type Outcome=typeof outcomes[number];
export type Assessment={
  industry:string; ratings:{status:typeof answers[number];note:string}[];
  scopes:{name:string;role:string;detail:string}[]; exception:string;
  win:string;risk:string;reason:string;condition:string;owner:string;due:string;
};
export function assess(a:Assessment){
  const issues:string[]=[],stops:string[]=[];
  const owned=a.scopes.filter(s=>s.role==="Aberdeen").length;
  const partnered=a.scopes.some(s=>s.role==="Named partner" && s.detail.trim());
  for(const s of a.scopes){
    if(s.role==="Core gap") stops.push(s.name+" falls outside our core offering.");
    else if(s.role!=="Aberdeen") issues.push(s.name+" · "+s.role);
  }
  if(!a.scopes.some(s=>s.role==="Unconfirmed") && owned*2<a.scopes.length && !partnered && !a.scopes.some(s=>s.role==="Reframe role"))
    stops.push("We own less than half the workstreams without a named partner.");
  a.ratings.forEach(({status,note},i)=>{
    if(status==="Failed" && i===0) stops.unshift("A mandatory condition cannot be met.");
    else if(status!=="Confirmed" || !note.trim()) issues.push(checks[i][0]+" · "+(note.trim()||"Add supporting detail"));
  });
  const exception=a.industry==="Other" || a.ratings[1].status==="Failed";
  const pending=a.industry==="Unconfirmed" || a.ratings[1].status==="Open";
  const fit=exception?"Opportunistic":pending?"Fit unconfirmed":"ICP-aligned";
  if(pending) issues.push("Confirm the client profile.");
  if(exception && !a.exception.trim()) issues.push("Explain the strategic exception.");
  const recommendation:Outcome=stops.length?"No-bid":issues.length?"Bid with conditions":"Bid";
  return {owned,exception,fit,issues,stops,recommendation};
}
export function missing(a:Assessment,pick:Outcome){
  const {stops,exception,issues}=assess(a);
  if(stops.length && pick!=="No-bid") return "Resolve the blocking conditions before pursuing.";
  if(!a.reason.trim() || !a.win.trim() || !a.risk.trim()) return "Record the rationale, win driver and biggest risk.";
  if(pick==="No-bid") return "";
  if(exception && !a.exception.trim()) return "Explain the strategic exception.";
  if(a.scopes.some(s=>s.role!=="Aberdeen" && !s.detail.trim())) return "Describe the boundary or name the partner for each outside workstream.";
  if(pick==="Bid" && issues.length) return "Resolve open checks or choose a conditional bid.";
  if(pick==="Bid with conditions" && (!a.condition.trim()||!a.owner.trim()||!a.due))
    return "Add the condition, responsible lead and due date.";
  return "";
}
